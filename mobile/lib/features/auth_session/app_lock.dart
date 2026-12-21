import 'package:flutter/material.dart';
import 'dart:convert';
import 'dart:math';

import 'package:cryptography/cryptography.dart';
import 'package:flutter/foundation.dart' show visibleForTesting;
import 'package:flutter/services.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:local_auth/local_auth.dart';

import '../notifications/toast.dart';

class _StoredPinVerifier {
  const _StoredPinVerifier({
    required this.iterations,
    required this.salt,
    required this.hash,
  });

  final int iterations;
  final List<int> salt;
  final List<int> hash;
}

class AppLockService {
  AppLockService._();

  static const FlutterSecureStorage _storage = FlutterSecureStorage();
  static const String _enabledKey = 'mobile_app_lock_enabled';
  static const String _pinKey = 'mobile_app_lock_pin';
  static const String _legacyPinMigrationKey =
      'mobile_app_lock_legacy_pin_migration_v1';
  static const String _pinHashVersion = 'pbkdf2-sha256-v1';
  static const int _pinHashSaltLength = 16;
  static const int _pinHashLength = 32;
  static const int _minimumPinHashIterations = 10_000;
  static const int _maximumPinHashIterations = 1_000_000;
  @visibleForTesting
  static const int defaultPinHashIterations = 120_000;
  @visibleForTesting
  static int pinHashIterationsForTesting = defaultPinHashIterations;
  static final Random _secureRandom = Random.secure();
  static final RegExp _fourDigitPin = RegExp(r'^\d{4}  static const String _biometricKey = 'mobile_app_lock_biometric';
  static const String _pinFailedAttemptsKey =
      'mobile_app_lock_pin_failed_attempts';
  static const String _pinLockedUntilKey = 'mobile_app_lock_pin_locked_until';
  static const int _pinLockoutThreshold = 5;
  static const int _initialPinLockoutSeconds = 30;
  static const int _maximumPinLockoutSeconds = 15 * 60;
  static final LocalAuthentication _authentication = LocalAuthentication();

  static Future<bool> isEnabled() async {
    final enabled = await _storage.read(key: _enabledKey) == 'true';
    if (enabled) return true;

    // A saved PIN always implies an enabled lock. This also repairs older or
    // partially written settings that would otherwise bypass the lock screen.
    return hasPin();
  }

  static Future<bool> hasPin() async =>
      (await _storage.read(key: _pinKey))?.isNotEmpty ?? false;

  static Future<bool> isBiometricEnabled() async =>
      await _storage.read(key: _biometricKey) == 'true';

  static Future<bool> hasLegacyPin() async {
    final storedPin = await _storage.read(key: _pinKey);
    if (storedPin == null || storedPin.isEmpty) return false;

    if (storedPin.startsWith(_pinHashPrefix)) {
      return await _storage.read(key: _legacyPinMigrationKey) == 'true';
    }

    // Migrate old plaintext values as soon as the secure store is available.
    // Eight-digit legacy PINs retain a separate migration marker so the user
    // must still replace them with the current four-digit PIN.
    final requiresUserMigration = !_fourDigitPin.hasMatch(storedPin);
    if (requiresUserMigration) {
      await _storage.write(key: _legacyPinMigrationKey, value: 'true');
    }

    final verifier = await _createStoredPinVerifier(storedPin);
    await _storage.write(key: _pinKey, value: verifier);
    if (!requiresUserMigration) {
      await _storage.delete(key: _legacyPinMigrationKey);
    }
    return requiresUserMigration;
  }

  static Future<void> savePin(String pin) async {
    if (!_fourDigitPin.hasMatch(pin)) {
      throw const FormatException('يجب أن يتكون رمز PIN من 4 أرقام بالضبط.');
    }
    try {
      final verifier = await _createStoredPinVerifier(pin);
      await _storage.write(key: _pinKey, value: verifier);
      await _storage.delete(key: _legacyPinMigrationKey);
      await _storage.write(key: _enabledKey, value: 'true');
      await _storage.write(key: _pinFailedAttemptsKey, value: '0');
      await _storage.write(key: _pinLockedUntilKey, value: '0');
    } finally {
      // Refresh the overlay even if the second write fails. Since a stored PIN
      // itself enforces the lock, a partial settings write must fail closed.
      AppLockRuntime.notifySettingsChanged();
    }
  }

  static String get _pinHashPrefix => _pinHashVersion + r'$';

  static Future<List<int>> _derivePinHash(
    String pin,
    List<int> salt,
    int iterations,
  ) async {
    final algorithm = Pbkdf2(
      macAlgorithm: Hmac.sha256(),
      iterations: iterations,
      bits: _pinHashLength * 8,
    );
    final key = await algorithm.deriveKeyFromPassword(
      password: pin,
      nonce: salt,
    );
    return key.extractBytes();
  }

  static Future<String> _createStoredPinVerifier(String pin) async {
    final iterations = pinHashIterationsForTesting;
    if (iterations < _minimumPinHashIterations ||
        iterations > _maximumPinHashIterations) {
      throw StateError('PIN hash iteration count is outside the safe range.');
    }

    final salt = List<int>.generate(
      _pinHashSaltLength,
      (_) => _secureRandom.nextInt(256),
    );
    final hash = await _derivePinHash(pin, salt, iterations);
    return [
      _pinHashVersion,
      iterations.toString(),
      base64Url.encode(salt),
      base64Url.encode(hash),
    ].join(r'$');
  }

  static _StoredPinVerifier? _parseStoredPinVerifier(String stored) {
    final parts = stored.split(r'$');
    if (parts.length != 4 || parts[0] != _pinHashVersion) return null;

    final iterations = int.tryParse(parts[1]);
    if (iterations == null ||
        iterations < _minimumPinHashIterations ||
        iterations > _maximumPinHashIterations) {
      return null;
    }

    try {
      final salt = base64Url.decode(parts[2]);
      final hash = base64Url.decode(parts[3]);
      if (salt.length != _pinHashSaltLength || hash.length != _pinHashLength) {
        return null;
      }
      return _StoredPinVerifier(
        iterations: iterations,
        salt: salt,
        hash: hash,
      );
    } catch (_) {
      return null;
    }
  }

  static Future<bool> _verifyStoredPin(String pin, String stored) async {
    final verifier = _parseStoredPinVerifier(stored);
    if (verifier == null) return false;

    final candidate = await _derivePinHash(
      pin,
      verifier.salt,
      verifier.iterations,
    );
    if (candidate.length != verifier.hash.length) return false;

    var difference = 0;
    for (var index = 0; index < candidate.length; index += 1) {
      difference |= candidate[index] ^ verifier.hash[index];
    }
    return difference == 0;
  }

  /// Returns the remaining local PIN lockout, if a previous attempt triggered it.
  static Future<Duration> pinLockRemaining() async {
    final lockedUntil = int.tryParse(
      await _storage.read(key: _pinLockedUntilKey) ?? '',
    );
    if (lockedUntil == null) return Duration.zero;

    final remainingMilliseconds =
        lockedUntil - DateTime.now().millisecondsSinceEpoch;
    if (remainingMilliseconds <= 0) return Duration.zero;

    return Duration(milliseconds: remainingMilliseconds);
  }

  /// Verifies a PIN and persists escalating delays after repeated failures.
  ///
  /// The lockout survives app restarts because both the failed-attempt count
  /// and expiry timestamp are stored in the device's secure storage.
  static Future<bool> verifyPin(String pin) async {
    if (await pinLockRemaining() > Duration.zero) return false;

    final storedPin = await _storage.read(key: _pinKey);
    var verified = false;
    if (storedPin != null && storedPin.isNotEmpty) {
      if (storedPin.startsWith(_pinHashPrefix)) {
        verified = await _verifyStoredPin(pin, storedPin);
      } else if (pin == storedPin) {
        final requiresUserMigration = !_fourDigitPin.hasMatch(storedPin);
        if (requiresUserMigration) {
          await _storage.write(key: _legacyPinMigrationKey, value: 'true');
        }
        final verifier = await _createStoredPinVerifier(storedPin);
        await _storage.write(key: _pinKey, value: verifier);
        if (!requiresUserMigration) {
          await _storage.delete(key: _legacyPinMigrationKey);
        }
        verified = true;
      }
    }

    if (verified) {
      await _storage.write(key: _pinFailedAttemptsKey, value: '0');
      await _storage.write(key: _pinLockedUntilKey, value: '0');
      return true;
    }

    final previousAttempts =
        int.tryParse(await _storage.read(key: _pinFailedAttemptsKey) ?? '') ??
        0;
  static Future<void> setEnabled(bool enabled) async {
    if (!enabled) {
      throw StateError('رمز PIN إلزامي لحماية التطبيق ولا يمكن تعطيل القفل.');
    }
    if (!await hasPin()) {
      throw StateError('أنشئ رمز PIN أولاً قبل فتح التطبيق.');
    }
    await _storage.write(key: _enabledKey, value: 'true');
    AppLockRuntime.notifySettingsChanged();
  }

  static Future<bool> canUseBiometrics() async {
    try {
      final supported = await _authentication.isDeviceSupported();
      final canCheck = await _authentication.canCheckBiometrics;
      return supported && canCheck;
    } on MissingPluginException {
      // Biometric authentication is unavailable when the platform plugin is
      // not registered (for example, on unsupported platforms or in tests).
      return false;
    } on PlatformException {
      return false;
    }
  }

  static Future<void> setBiometricEnabled(bool enabled) async {
    if (enabled && !await hasPin()) {
      throw StateError('أنشئ رمز PIN أولاً قبل تفعيل المصادقة بالبصمة.');
    }
    if (enabled && !await canUseBiometrics()) {
      throw StateError('لا تتوفر مصادقة بالبصمة على هذا الجهاز.');
    }
    if (enabled && !await authenticateBiometric()) {
      throw StateError('تعذر التحقق بالبصمة؛ لم يتم تفعيل الخيار.');
    }
    await _storage.write(key: _biometricKey, value: enabled ? 'true' : 'false');
    AppLockRuntime.notifySettingsChanged();
  }

  static Future<bool> authenticateBiometric() async {
    try {
      return await _authentication.authenticate(
        localizedReason: 'تحقق من هويتك لفتح تطبيق برقيات الشرطة',
        options: const AuthenticationOptions(
          biometricOnly: true,
          stickyAuth: true,
          useErrorDialogs: true,
        ),
      );
    } on MissingPluginException {
      return false;
    } on PlatformException {
      return false;
    }
  }
}

Future<bool> showMandatoryPinSetupDialog(BuildContext context) async =>
    await showDialog<bool>(
      context: context,
      barrierDismissible: false,
      builder: (_) => const _MandatoryPinSetupDialog(),
    ) ??
    false;

class _MandatoryPinSetupDialog extends StatefulWidget {
  const _MandatoryPinSetupDialog();

  @override
  State<_MandatoryPinSetupDialog> createState() =>
      _MandatoryPinSetupDialogState();
}

class _MandatoryPinSetupDialogState extends State<_MandatoryPinSetupDialog> {
  final _pinController = TextEditingController();
  final _confirmationController = TextEditingController();
  bool _saving = false;
  bool _biometricAvailable = false;
  bool _enableBiometric = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    _loadBiometricAvailability();
  }

  Future<void> _loadBiometricAvailability() async {
    final available = await AppLockService.canUseBiometrics();
    if (mounted) setState(() => _biometricAvailable = available);
  }

  @override
  void dispose() {
    _pinController.dispose();
    _confirmationController.dispose();
    super.dispose();
  }

  Future<void> _savePin() async {
    final pin = _pinController.text;
    if (!RegExp(r'^\d{4}$').hasMatch(pin)) {
      setState(() => _error = 'يجب أن يتكون الرمز من 4 أرقام بالضبط.');
      return;
    }
    if (pin != _confirmationController.text) {
      setState(() => _error = 'تأكيد الرمز غير مطابق.');
      return;
    }

    setState(() {
      _saving = true;
      _error = null;
    });
    try {
      await AppLockService.savePin(pin);
      if (_enableBiometric) {
        try {
          await AppLockService.setBiometricEnabled(true);
        } catch (_) {
          // PIN setup remains successful if the optional biometric prompt is
          // cancelled; it can be enabled later from settings.
        }
      }
      if (mounted) Navigator.of(context).pop(true);
    } catch (_) {
      if (mounted) {
        setState(() {
          _error = 'تعذر حفظ الرمز في التخزين الآمن. حاول مجددًا.';
          _saving = false;
        });
      }
    }
  }

  @override
  Widget build(BuildContext context) => PopScope(
    canPop: false,
    child: Directionality(
      textDirection: TextDirection.rtl,
      child: AlertDialog(
        scrollable: true,
        title: const Text('إنشاء رمز PIN إلزامي'),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            const Text(
              'للمتابعة إلى التطبيق، أنشئ رمز PIN من 4 أرقام بالضبط وأكّده. سيُحفظ الرمز في التخزين الآمن للجهاز.',
            ),
            const SizedBox(height: 12),
            TextField(
              controller: _pinController,
              autofocus: true,
              keyboardType: TextInputType.number,
              obscureText: true,
              maxLength: 4,
              inputFormatters: [FilteringTextInputFormatter.digitsOnly],
              decoration: const InputDecoration(labelText: 'رمز PIN الجديد'),
            ),
            TextField(
              controller: _confirmationController,
              keyboardType: TextInputType.number,
              obscureText: true,
              maxLength: 4,
              inputFormatters: [FilteringTextInputFormatter.digitsOnly],
              decoration: const InputDecoration(labelText: 'تأكيد رمز PIN'),
            ),
            if (_biometricAvailable)
              CheckboxListTile(
                contentPadding: EdgeInsets.zero,
                value: _enableBiometric,
                onChanged: _saving
                    ? null
                    : (value) =>
                          setState(() => _enableBiometric = value ?? false),
                title: const Text('تفعيل البصمة عند فتح التطبيق'),
                subtitle: const Text(
                  'يمكن تغيير هذا الخيار لاحقًا من الإعدادات.',
                ),
                controlAffinity: ListTileControlAffinity.leading,
              ),
            if (_error != null) ...[
              const SizedBox(height: 8),
              Text(
                _error!,
                style: TextStyle(color: Theme.of(context).colorScheme.error),
              ),
            ],
          ],
        ),
        actions: [
          FilledButton(
            onPressed: _saving ? null : _savePin,
            child: Text(_saving ? 'جارٍ الحفظ...' : 'حفظ ومتابعة'),
          ),
        ],
      ),
    ),
  );
}

class AppLockRuntime {
  AppLockRuntime._();

  static final ValueNotifier<bool> sessionActive = ValueNotifier<bool>(false);
  static final ValueNotifier<int> settingsChanged = ValueNotifier<int>(0);

  static void setSessionActive(bool active) {
    sessionActive.value = active;
  }

  static void notifySettingsChanged() {
    settingsChanged.value++;
  }
}

class AppLockOverlayHost extends StatefulWidget {
  const AppLockOverlayHost({super.key, required this.child});

  final Widget child;

  @override
  State<AppLockOverlayHost> createState() => _AppLockOverlayHostState();
}

class _AppLockOverlayHostState extends State<AppLockOverlayHost> {
  late final OverlayEntry _entry = OverlayEntry(
    builder: (_) => AppLockOverlay(child: widget.child),
  );

  @override
  void didUpdateWidget(covariant AppLockOverlayHost oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.child != widget.child) _entry.markNeedsBuild();
  }

  @override
  Widget build(BuildContext context) => Overlay(initialEntries: [_entry]);

  @override
  void dispose() {
    _entry.remove();
    _entry.dispose();
    super.dispose();
  }
}

class AppLockOverlay extends StatefulWidget {
  const AppLockOverlay({super.key, required this.child});

  final Widget child;

  @override
  State<AppLockOverlay> createState() => _AppLockOverlayState();
}

class _AppLockOverlayState extends State<AppLockOverlay>
    with WidgetsBindingObserver {
  final TextEditingController _pinController = TextEditingController();
  final FocusNode _pinFocusNode = FocusNode();
  bool _settingsLoaded = false;
  bool _enabled = false;
  bool _biometricEnabled = false;
  bool _legacyPin = false;
  bool _settingsLoadFailed = false;
  bool _locked = false;
  bool _busy = false;
  bool _biometricInProgress = false;
  bool _ignoreLifecycleUntilNextFrame = false;
  int _unlockGeneration = 0;
  String _pin = '';
  String? _error;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    AppLockRuntime.sessionActive.addListener(_onSessionChanged);
    AppLockRuntime.settingsChanged.addListener(_onSettingsChanged);
    _loadSettings();
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _pinController.dispose();
    _pinFocusNode.dispose();
    AppLockRuntime.sessionActive.removeListener(_onSessionChanged);
    AppLockRuntime.settingsChanged.removeListener(_onSettingsChanged);
    super.dispose();
  }

  Future<void> _loadSettings({bool forceLock = false}) async {
    final unlockGenerationAtStart = _unlockGeneration;
    try {
      final values = await Future.wait([
        AppLockService.isEnabled(),
        AppLockService.isBiometricEnabled(),
        AppLockService.hasLegacyPin(),
      ]);
      if (!mounted) return;
      final wasLoaded = _settingsLoaded;
      final wasEnabled = _enabled;
      final enabled = values[0];
      setState(() {
        _enabled = enabled;
        _biometricEnabled = values[1];
        _legacyPin = values[2];
        _settingsLoadFailed = false;
        _settingsLoaded = true;
        _locked =
            enabled &&
            AppLockRuntime.sessionActive.value &&
            ((forceLock && unlockGenerationAtStart == _unlockGeneration) ||
                !wasLoaded ||
                (!wasEnabled && enabled) ||
                _locked);
      });
    } catch (error) {
      if (!mounted) return;

      // A settings read started before a successful unlock must not put the
      // user back on the lock screen if its storage request fails late.
      if (unlockGenerationAtStart != _unlockGeneration && !_locked) return;

      // Fail closed for every storage error, including an unregistered
      // platform plugin. Never disable an existing lock because its settings
      // could not be read; tests should mock secure storage explicitly.
      setState(() {
        _enabled = true;
        _biometricEnabled = false;
        // Do not permit PIN or biometric authentication against incomplete
        // settings: in particular, that could skip legacy-PIN migration.
        _legacyPin = false;
        _settingsLoadFailed = true;
        _settingsLoaded = true;
        _locked = AppLockRuntime.sessionActive.value;
        _error =
            'تعذر الوصول إلى التخزين الآمن. أعد تشغيل التطبيق وحاول مجددًا.';
      });
    }
  }

  void _onSettingsChanged() {
    _loadSettings();
  }

  void _onSessionChanged() {
    if (!mounted) return;
    setState(() {
      _locked = _enabled && AppLockRuntime.sessionActive.value;
      _pin = '';
      _pinController.clear();
      _error = null;
    });
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    // Keep the unlock state for the lifetime of the running application. A
    // short background/paused/hidden transition is not an app close and must
    // not ask for the fingerprint again. AppLockRuntime starts locked again
    // when the process is created after the application is opened anew.
    if (state == AppLifecycleState.resumed &&
        !_biometricInProgress &&
        !_ignoreLifecycleUntilNextFrame) {
      _loadSettings();
    }
  }

  String _pinLockoutMessage(Duration remaining) {
    final seconds =
        remaining.inSeconds + (remaining.inMilliseconds % 1000 == 0 ? 0 : 1);
    return 'تم إيقاف محاولات PIN مؤقتًا. حاول مجددًا بعد $seconds ثانية.';
  }

  Future<void> _submitPin() async {
    if (_settingsLoadFailed) {
      setState(() {
        _error = 'تعذر تحميل إعدادات الحماية. أعد المحاولة قبل فتح التطبيق.';
      });
      return;
    }
    if (_busy || _pin.length < 4) return;
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      if (await AppLockService.verifyPin(_pin)) {
        if (!mounted) return;
        if (_legacyPin) {
          _pinFocusNode.unfocus();
          if (mounted) setState(() => _busy = false);
          final pinUpdated = await showMandatoryPinSetupDialog(context);
          if (!pinUpdated) {
            if (mounted) {
              setState(() {
                _pin = '';
                _pinController.clear();
                _error = 'يجب تحديث الرمز السابق إلى PIN من 4 أرقام للمتابعة.';
              });
            }
            return;
          }
          _legacyPin = false;
        }
        _unlockGeneration++;
        _pinFocusNode.unfocus();
        if (mounted) {
          setState(() {
            _locked = false;
            _pin = '';
            _pinController.clear();
            _error = null;
          });
        }
      } else if (mounted) {
        final lockRemaining = await AppLockService.pinLockRemaining();
        if (!mounted) return;
        setState(() {
          _pin = '';
          _pinController.clear();
          _error = lockRemaining > Duration.zero
              ? _pinLockoutMessage(lockRemaining)
              : 'رمز PIN غير صحيح. حاول مرة أخرى.';
        });
      }
    } catch (_) {
      if (mounted) setState(() => _error = 'تعذر التحقق من الرمز الآمن.');
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _submitBiometric() async {
    if (_settingsLoadFailed || _busy) return;
    _biometricInProgress = true;
    setState(() {
      _busy = true;
      _error = null;
    });

    try {
      final authenticated = await AppLockService.authenticateBiometric();
      if (!authenticated) {
        if (mounted) {
          setState(() => _error = 'لم تكتمل المصادقة بالبصمة.');
        }
        return;
      }

      if (!mounted) return;

      // Some platforms deliver the final lifecycle callback just after the
      // authentication future completes. Let the unlock render before
      // treating a subsequent background transition as a real app departure.
      _ignoreLifecycleUntilNextFrame = true;
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted) _ignoreLifecycleUntilNextFrame = false;
      });

      // Biometric unlock must not bypass migration of a legacy PIN.
      if (_legacyPin) {
        _pinFocusNode.unfocus();
        if (mounted) setState(() => _busy = false);
        final pinUpdated = await showMandatoryPinSetupDialog(context);
        if (!pinUpdated) {
          if (mounted) {
            setState(() {
              _error = 'يجب تحديث الرمز السابق إلى PIN من 4 أرقام للمتابعة.';
            });
          }
          return;
        }
        _legacyPin = false;
      }

      _unlockGeneration++;
      _pinFocusNode.unfocus();
      if (mounted) {
        setState(() {
          _locked = false;
          _pin = '';
          _pinController.clear();
          _error = null;
        });
      }
    } catch (_) {
      if (mounted) {
        setState(() => _error = 'تعذر إكمال المصادقة الآمنة. حاول مجددًا.');
      }
    } finally {
      _biometricInProgress = false;
      if (mounted) {
        setState(() => _busy = false);
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final colors = Theme.of(context).colorScheme;
    final background = colors.surface;
    final slotFill = colors.surfaceContainerHighest;
    final slotBorder = colors.outline;
    final pinLength = _legacyPin ? 8 : 4;

    return Stack(
      fit: StackFit.expand,
      children: [
        widget.child,
        if (!_settingsLoaded && AppLockRuntime.sessionActive.value)
          Positioned.fill(
            child: Material(
              color: background,
              child: Center(
                child: CircularProgressIndicator(color: colors.primary),
              ),
            ),
          ),
        if (_settingsLoaded &&
            _enabled &&
            AppLockRuntime.sessionActive.value &&
            _locked)
          Positioned.fill(
            child: Material(
              color: background,
              child: Directionality(
                textDirection: TextDirection.rtl,
                child: SafeArea(
                  child: LayoutBuilder(
                    builder: (context, constraints) {
                      final bottomInset = MediaQuery.viewInsetsOf(context)
                          .bottom;
                      final viewportHeight =
                          (constraints.maxHeight - bottomInset)
                              .clamp(0.0, constraints.maxHeight)
                              .toDouble();
                      final slotMargin = pinLength == 4 ? 5.0 : 2.0;
                      final slotWidth =
                          ((constraints.maxWidth - pinLength * slotMargin * 2) /
                                  pinLength)
                              .clamp(24.0, pinLength == 4 ? 76.0 : 40.0)
                              .toDouble();
                      final rowWidth = pinLength * (slotWidth + slotMargin * 2);
                      return SingleChildScrollView(
                        padding: EdgeInsets.fromLTRB(
                          20,
                          20,
                          20,
                          bottomInset + 20,
                        ),
                        child: ConstrainedBox(
                          constraints: BoxConstraints(
                            minHeight: (viewportHeight - 40)
                                .clamp(0.0, double.infinity)
                                .toDouble(),
                          ),
                          child: Align(
                            alignment: const Alignment(0, -0.12),
                            child: ConstrainedBox(
                              constraints: const BoxConstraints(maxWidth: 390),
                              child: Column(
                                mainAxisSize: MainAxisSize.min,
                                children: [
                                  Icon(
                                    Icons.lock_rounded,
                                    size: 132,
                                    color: colors.onSurfaceVariant.withValues(
                                      alpha: .86,
                                    ),
                                  ),
                                  const SizedBox(height: 14),
                                  Text(
                                    _settingsLoadFailed
                                        ? 'تعذر التحقق الآمن'
                                        : _legacyPin
                                        ? 'أدخل رمز PIN السابق'
                                        : 'قم بإدخال رمز PIN',
                                    textAlign: TextAlign.center,
                                    style: TextStyle(
                                      fontSize: 22,
                                      fontWeight: FontWeight.w800,
                                      color: colors.onSurface,
                                    ),
                                  ),
                                  const SizedBox(height: 28),
                                  SizedBox(
                                    width: rowWidth,
                                    height: pinLength == 4 ? 72 : 52,
                                    child: Stack(
                                      alignment: Alignment.center,
                                      children: [
                                        Row(
                                          mainAxisAlignment:
                                              MainAxisAlignment.center,
                                          children: List.generate(pinLength, (
                                            index,
                                          ) {
                                            final filled = index < _pin.length;
                                            return AnimatedContainer(
                                              duration: const Duration(
                                                milliseconds: 140,
                                              ),
                                              width: slotWidth,
                                              height: pinLength == 4 ? 72 : 52,
                                              margin: EdgeInsets.symmetric(
                                                horizontal: slotMargin,
                                              ),
                                              decoration: BoxDecoration(
                                                color: slotFill,
                                                borderRadius:
                                                    BorderRadius.circular(17),
                                                border: Border.all(
                                                  color: filled
                                                      ? colors.primary
                                                      : slotBorder,
                                                  width: filled ? 1.6 : 1,
                                                ),
                                              ),
                                              child: filled
                                                  ? Center(
                                                      child: Container(
                                                        width: 12,
                                                        height: 12,
                                                        decoration:
                                                            BoxDecoration(
                                                              color: colors
                                                                  .primary,
                                                              shape: BoxShape
                                                                  .circle,
                                                            ),
                                                      ),
                                                    )
                                                  : null,
                                            );
                                          }),
                                        ),
                                        Semantics(
                                          label:
                                              'رمز PIN: ${_pin.length} من $pinLength أرقام',
                                          textField: true,
                                          child: Opacity(
                                            opacity: 0.01,
                                            child: TextField(
                                              controller: _pinController,
                                              focusNode: _pinFocusNode,
                                              keyboardType:
                                                  TextInputType.number,
                                              textInputAction:
                                                  TextInputAction.done,
                                              textAlign: TextAlign.center,
                                              obscureText: true,
                                              maxLength: pinLength,
                                              enabled:
                                                  !_settingsLoadFailed &&
                                                  !_busy,
                                              enableInteractiveSelection: false,
                                              enableSuggestions: false,
                                              autocorrect: false,
                                              inputFormatters: [
                                                FilteringTextInputFormatter
                                                    .digitsOnly,
                                              ],
                                              onChanged: (value) {
                                                setState(() {
                                                  _pin = value;
                                                  _error = null;
                                                });
                                                if (!_legacyPin &&
                                                    value.length == 4) {
                                                  _submitPin();
                                                }
                                              },
                                              onSubmitted: (_) => _submitPin(),
                                              decoration: InputDecoration(
                                                labelText: _legacyPin
                                                    ? 'رمز PIN السابق'
                                                    : 'رمز PIN (4 أرقام)',
                                                counterText: '',
                                                isDense: true,
                                                contentPadding: EdgeInsets.zero,
                                                border: InputBorder.none,
                                                enabledBorder: InputBorder.none,
                                                focusedBorder: InputBorder.none,
                                              ),
                                            ),
                                          ),
                                        ),
                                      ],
                                    ),
                                  ),
                                  if (_busy) ...[
                                    const SizedBox(height: 14),
                                    const SizedBox.square(
                                      dimension: 22,
                                      child: CircularProgressIndicator(
                                        strokeWidth: 2.5,
                                      ),
                                    ),
                                    const SizedBox(height: 8),
                                    Text(
                                      'جارٍ التحقق...',
                                      style: TextStyle(
                                        color: colors.onSurfaceVariant,
                                      ),
                                    ),
                                  ],
                                  if (_error != null) ...[
                                    const SizedBox(height: 12),
                                    Container(
                                      width: double.infinity,
                                      padding: const EdgeInsets.symmetric(
                                        horizontal: 14,
                                        vertical: 10,
                                      ),
                                      decoration: BoxDecoration(
                                        color: colors.errorContainer,
                                        borderRadius: BorderRadius.circular(12),
                                      ),
                                      child: Text(
                                        _error!,
                                        textAlign: TextAlign.center,
                                        style: TextStyle(
                                          color: colors.onErrorContainer,
                                          height: 1.45,
                                        ),
                                      ),
                                    ),
                                  ],
                                  if (_settingsLoadFailed) ...[
                                    const SizedBox(height: 14),
                                    OutlinedButton.icon(
                                      onPressed: _busy
                                          ? null
                                          : () =>
                                                _loadSettings(forceLock: true),
                                      icon: const Icon(Icons.refresh),
                                      label: const Text(
                                        'إعادة تحميل إعدادات الحماية',
                                      ),
                                    ),
                                  ],
                                  if (_legacyPin && !_settingsLoadFailed) ...[
                                    const SizedBox(height: 12),
                                    FilledButton.icon(
                                      onPressed: _busy || _pin.length < 4
                                          ? null
                                          : _submitPin,
                                      icon: const Icon(Icons.lock_open),
                                      label: const Text(
                                        'التحقق من الرمز السابق',
                                      ),
                                    ),
                                  ],
                                  if (_biometricEnabled &&
                                      !_settingsLoadFailed) ...[
                                    const SizedBox(height: 36),
                                    IconButton(
                                      tooltip:
                                          'استخدام البصمة أو التعرّف على الوجه',
                                      onPressed: _busy
                                          ? null
                                          : _submitBiometric,
                                      style: IconButton.styleFrom(
                                        foregroundColor:
                                            colors.onSurfaceVariant,
                                        backgroundColor: slotFill,
                                        fixedSize: const Size(82, 82),
                                      ),
                                      icon: const Icon(
                                        Icons.fingerprint_rounded,
                                        size: 48,
                                      ),
                                    ),
                                    const SizedBox(height: 7),
                                    Text(
                                      'استخدام البصمة أو الوجه',
                                      style: TextStyle(
                                        color: colors.onSurfaceVariant,
                                        fontSize: 13,
                                      ),
                                    ),
                                  ],
                                ],
                              ),
                            ),
                          ),
                        ),
                      );
                    },
                  ),
                ),
              ),
            ),
          ),
      ],
    );
  }
}

class AppLockSettingsSection extends StatefulWidget {
  const AppLockSettingsSection({super.key});

  @override
  State<AppLockSettingsSection> createState() => _AppLockSettingsSectionState();
}

class _AppLockSettingsSectionState extends State<AppLockSettingsSection> {
  bool _loading = true;
  bool _hasPin = false;
  bool _biometric = false;
  bool _busy = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    try {
      final values = await Future.wait([
        AppLockService.hasPin(),
        AppLockService.isBiometricEnabled(),
      ]);
      if (!mounted) return;
      setState(() {
        _hasPin = values[0];
        _biometric = values[1];
        _loading = false;
      });
    } catch (_) {
      if (mounted) {
        setState(() {
          _loading = false;
          _error = 'تعذر قراءة إعدادات القفل الآمن.';
        });
      }
    }
  }

  Future<String?> _requestPin({required bool confirm}) async {
    final controller = TextEditingController();
    final confirmController = TextEditingController();
    try {
      return await showDialog<String>(
        context: context,
        barrierDismissible: false,
        builder: (dialogContext) => Directionality(
          textDirection: TextDirection.rtl,
          child: AlertDialog(
            scrollable: true,
            title: Text(confirm ? 'تغيير رمز PIN' : 'إعداد رمز PIN'),
            content: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                const Text(
                  'استخدم 4 أرقام بالضبط. سيُحفظ الرمز في التخزين الآمن للجهاز.',
                ),
                const SizedBox(height: 12),
                TextField(
                  controller: controller,
                  autofocus: true,
                  keyboardType: TextInputType.number,
                  obscureText: true,
                  maxLength: 4,
                  inputFormatters: [FilteringTextInputFormatter.digitsOnly],
                  decoration: const InputDecoration(labelText: 'رمز PIN'),
                ),
                TextField(
                  controller: confirmController,
                  keyboardType: TextInputType.number,
                  obscureText: true,
                  maxLength: 4,
                  inputFormatters: [FilteringTextInputFormatter.digitsOnly],
                  decoration: const InputDecoration(labelText: 'تأكيد رمز PIN'),
                ),
              ],
            ),
            actions: [
              TextButton(
                onPressed: () => Navigator.pop(dialogContext),
                child: const Text('إلغاء'),
              ),
              FilledButton(
                onPressed: () {
                  if (!RegExp(r'^\d{4}$').hasMatch(controller.text)) {
                    Toast.warning(
                      dialogContext,
                      'يجب أن يتكون الرمز من 4 أرقام بالضبط.',
                    );
                    return;
                  }
                  if (controller.text != confirmController.text) {
                    Toast.warning(dialogContext, 'تأكيد الرمز غير مطابق.');
                    return;
                  }
                  Navigator.pop(dialogContext, controller.text);
                },
                child: const Text('حفظ الرمز'),
              ),
            ],
          ),
        ),
      );
    } finally {
      controller.dispose();
      confirmController.dispose();
    }
  }

  Future<void> _setPin() async {
    final pin = await _requestPin(confirm: _hasPin);
    if (pin == null || !mounted) return;
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await AppLockService.savePin(pin);
      await _load();
      await _refreshOverlay();
      if (mounted) {
        Toast.success(context, 'تم حفظ رمز PIN وتفعيل قفل التطبيق.');
      }
    } catch (_) {
      if (mounted) {
        setState(() => _error = 'تعذر حفظ رمز PIN في التخزين الآمن.');
      }
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _toggleBiometric(bool value) async {
    if (_busy) return;
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await AppLockService.setBiometricEnabled(value);
      if (mounted) setState(() => _biometric = value);
    } catch (exception) {
      if (mounted) {
        setState(
          () => _error = exception.toString().replaceFirst('Bad state: ', ''),
        );
      }
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _refreshOverlay() async {
    AppLockRuntime.notifySettingsChanged();
  }

  @override
  Widget build(BuildContext context) => Card(
    child: Padding(
      padding: const EdgeInsets.all(16),
      child: _loading
          ? const Center(child: CircularProgressIndicator())
          : Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    Icon(
                      Icons.phonelink_lock_outlined,
                      color: Theme.of(context).colorScheme.primary,
                    ),
                    SizedBox(width: 8),
                    Text(
                      'قفل التطبيق',
                      style: TextStyle(
                        fontWeight: FontWeight.w800,
                        fontSize: 16,
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 6),
                const Text(
                  'قفل PIN إلزامي دائمًا. يمكنك تفعيل البصمة اختياريًا كوسيلة فتح إضافية.',
                ),
                const Divider(height: 24),
                ListTile(
                  contentPadding: EdgeInsets.zero,
                  leading: const Icon(Icons.password),
                  title: Text(_hasPin ? 'تغيير رمز PIN' : 'إعداد رمز PIN'),
                  subtitle: const Text('4 أرقام بالضبط'),
                  trailing: const Icon(Icons.chevron_left),
                  onTap: _busy ? null : _setPin,
                ),
                SwitchListTile(
                  contentPadding: EdgeInsets.zero,
                  value: _biometric,
                  onChanged: _busy || !_hasPin ? null : _toggleBiometric,
                  title: const Text('فتح التطبيق بالبصمة'),
                  subtitle: const Text(
                    'اختياري؛ يتطلب PIN مُعدًّا ومصادقة مدعومة على الجهاز.',
                  ),
                ),
                if (_error != null) ...[
                  const SizedBox(height: 8),
                  Text(
                    _error!,
                    style: TextStyle(
                      color: Theme.of(context).colorScheme.error,
                    ),
                  ),
                ],
                if (_busy) const LinearProgressIndicator(),
              ],
            ),
    ),
  );
}
);

  static const String _biometricKey = 'mobile_app_lock_biometric';
  static const String _pinFailedAttemptsKey =
      'mobile_app_lock_pin_failed_attempts';
  static const String _pinLockedUntilKey = 'mobile_app_lock_pin_locked_until';
  static const int _pinLockoutThreshold = 5;
  static const int _initialPinLockoutSeconds = 30;
  static const int _maximumPinLockoutSeconds = 15 * 60;
  static final LocalAuthentication _authentication = LocalAuthentication();

  static Future<bool> isEnabled() async {
    final enabled = await _storage.read(key: _enabledKey) == 'true';
    if (enabled) return true;

    // A saved PIN always implies an enabled lock. This also repairs older or
    // partially written settings that would otherwise bypass the lock screen.
    return hasPin();
  }

  static Future<bool> hasPin() async =>
      (await _storage.read(key: _pinKey))?.isNotEmpty ?? false;

  static Future<bool> isBiometricEnabled() async =>
      await _storage.read(key: _biometricKey) == 'true';

  static Future<bool> hasLegacyPin() async {
    final pin = await _storage.read(key: _pinKey);
    return pin != null && !RegExp(r'^\d{4}$').hasMatch(pin);
  }

  static Future<void> savePin(String pin) async {
    if (!RegExp(r'^\d{4}$').hasMatch(pin)) {
      throw const FormatException('يجب أن يتكون رمز PIN من 4 أرقام بالضبط.');
    }
    try {
      await _storage.write(key: _pinKey, value: pin);
      await _storage.write(key: _enabledKey, value: 'true');
      await _storage.write(key: _pinFailedAttemptsKey, value: '0');
      await _storage.write(key: _pinLockedUntilKey, value: '0');
    } finally {
      // Refresh the overlay even if the second write fails. Since a stored PIN
      // itself enforces the lock, a partial settings write must fail closed.
      AppLockRuntime.notifySettingsChanged();
    }
  }

  /// Returns the remaining local PIN lockout, if a previous attempt triggered it.
  static Future<Duration> pinLockRemaining() async {
    final lockedUntil = int.tryParse(
      await _storage.read(key: _pinLockedUntilKey) ?? '',
    );
    if (lockedUntil == null) return Duration.zero;

    final remainingMilliseconds =
        lockedUntil - DateTime.now().millisecondsSinceEpoch;
    if (remainingMilliseconds <= 0) return Duration.zero;

    return Duration(milliseconds: remainingMilliseconds);
  }

  /// Verifies a PIN and persists escalating delays after repeated failures.
  ///
  /// The lockout survives app restarts because both the failed-attempt count
  /// and expiry timestamp are stored in the device's secure storage.
  static Future<bool> verifyPin(String pin) async {
    if (await pinLockRemaining() > Duration.zero) return false;

    final storedPin = await _storage.read(key: _pinKey);
    if (storedPin != null && pin == storedPin) {
      await _storage.write(key: _pinFailedAttemptsKey, value: '0');
      await _storage.write(key: _pinLockedUntilKey, value: '0');
      return true;
    }

    final previousAttempts =
        int.tryParse(await _storage.read(key: _pinFailedAttemptsKey) ?? '') ??
        0;
    final failedAttempts = (previousAttempts + 1).clamp(0, 1000000).toInt();
    await _storage.write(
      key: _pinFailedAttemptsKey,
      value: failedAttempts.toString(),
    );

    if (failedAttempts >= _pinLockoutThreshold) {
      final exponent = (failedAttempts - _pinLockoutThreshold)
          .clamp(0, 5)
          .toInt();
      final multiplier = 1 << exponent;
      final lockoutSeconds = (_initialPinLockoutSeconds * multiplier)
          .clamp(_initialPinLockoutSeconds, _maximumPinLockoutSeconds)
          .toInt();
      final lockedUntil = DateTime.now()
          .add(Duration(seconds: lockoutSeconds))
          .millisecondsSinceEpoch;
      await _storage.write(
        key: _pinLockedUntilKey,
        value: lockedUntil.toString(),
      );
    }

    return false;
  }

  static Future<void> setEnabled(bool enabled) async {
    if (!enabled) {
      throw StateError('رمز PIN إلزامي لحماية التطبيق ولا يمكن تعطيل القفل.');
    }
    if (!await hasPin()) {
      throw StateError('أنشئ رمز PIN أولاً قبل فتح التطبيق.');
    }
    await _storage.write(key: _enabledKey, value: 'true');
    AppLockRuntime.notifySettingsChanged();
  }

  static Future<bool> canUseBiometrics() async {
    try {
      final supported = await _authentication.isDeviceSupported();
      final canCheck = await _authentication.canCheckBiometrics;
      return supported && canCheck;
    } on MissingPluginException {
      // Biometric authentication is unavailable when the platform plugin is
      // not registered (for example, on unsupported platforms or in tests).
      return false;
    } on PlatformException {
      return false;
    }
  }

  static Future<void> setBiometricEnabled(bool enabled) async {
    if (enabled && !await hasPin()) {
      throw StateError('أنشئ رمز PIN أولاً قبل تفعيل المصادقة بالبصمة.');
    }
    if (enabled && !await canUseBiometrics()) {
      throw StateError('لا تتوفر مصادقة بالبصمة على هذا الجهاز.');
    }
    if (enabled && !await authenticateBiometric()) {
      throw StateError('تعذر التحقق بالبصمة؛ لم يتم تفعيل الخيار.');
    }
    await _storage.write(key: _biometricKey, value: enabled ? 'true' : 'false');
    AppLockRuntime.notifySettingsChanged();
  }

  static Future<bool> authenticateBiometric() async {
    try {
      return await _authentication.authenticate(
        localizedReason: 'تحقق من هويتك لفتح تطبيق برقيات الشرطة',
        options: const AuthenticationOptions(
          biometricOnly: true,
          stickyAuth: true,
          useErrorDialogs: true,
        ),
      );
    } on MissingPluginException {
      return false;
    } on PlatformException {
      return false;
    }
  }
}

Future<bool> showMandatoryPinSetupDialog(BuildContext context) async =>
    await showDialog<bool>(
      context: context,
      barrierDismissible: false,
      builder: (_) => const _MandatoryPinSetupDialog(),
    ) ??
    false;

class _MandatoryPinSetupDialog extends StatefulWidget {
  const _MandatoryPinSetupDialog();

  @override
  State<_MandatoryPinSetupDialog> createState() =>
      _MandatoryPinSetupDialogState();
}

class _MandatoryPinSetupDialogState extends State<_MandatoryPinSetupDialog> {
  final _pinController = TextEditingController();
  final _confirmationController = TextEditingController();
  bool _saving = false;
  bool _biometricAvailable = false;
  bool _enableBiometric = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    _loadBiometricAvailability();
  }

  Future<void> _loadBiometricAvailability() async {
    final available = await AppLockService.canUseBiometrics();
    if (mounted) setState(() => _biometricAvailable = available);
  }

  @override
  void dispose() {
    _pinController.dispose();
    _confirmationController.dispose();
    super.dispose();
  }

  Future<void> _savePin() async {
    final pin = _pinController.text;
    if (!RegExp(r'^\d{4}$').hasMatch(pin)) {
      setState(() => _error = 'يجب أن يتكون الرمز من 4 أرقام بالضبط.');
      return;
    }
    if (pin != _confirmationController.text) {
      setState(() => _error = 'تأكيد الرمز غير مطابق.');
      return;
    }

    setState(() {
      _saving = true;
      _error = null;
    });
    try {
      await AppLockService.savePin(pin);
      if (_enableBiometric) {
        try {
          await AppLockService.setBiometricEnabled(true);
        } catch (_) {
          // PIN setup remains successful if the optional biometric prompt is
          // cancelled; it can be enabled later from settings.
        }
      }
      if (mounted) Navigator.of(context).pop(true);
    } catch (_) {
      if (mounted) {
        setState(() {
          _error = 'تعذر حفظ الرمز في التخزين الآمن. حاول مجددًا.';
          _saving = false;
        });
      }
    }
  }

  @override
  Widget build(BuildContext context) => PopScope(
    canPop: false,
    child: Directionality(
      textDirection: TextDirection.rtl,
      child: AlertDialog(
        scrollable: true,
        title: const Text('إنشاء رمز PIN إلزامي'),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            const Text(
              'للمتابعة إلى التطبيق، أنشئ رمز PIN من 4 أرقام بالضبط وأكّده. سيُحفظ الرمز في التخزين الآمن للجهاز.',
            ),
            const SizedBox(height: 12),
            TextField(
              controller: _pinController,
              autofocus: true,
              keyboardType: TextInputType.number,
              obscureText: true,
              maxLength: 4,
              inputFormatters: [FilteringTextInputFormatter.digitsOnly],
              decoration: const InputDecoration(labelText: 'رمز PIN الجديد'),
            ),
            TextField(
              controller: _confirmationController,
              keyboardType: TextInputType.number,
              obscureText: true,
              maxLength: 4,
              inputFormatters: [FilteringTextInputFormatter.digitsOnly],
              decoration: const InputDecoration(labelText: 'تأكيد رمز PIN'),
            ),
            if (_biometricAvailable)
              CheckboxListTile(
                contentPadding: EdgeInsets.zero,
                value: _enableBiometric,
                onChanged: _saving
                    ? null
                    : (value) =>
                          setState(() => _enableBiometric = value ?? false),
                title: const Text('تفعيل البصمة عند فتح التطبيق'),
                subtitle: const Text(
                  'يمكن تغيير هذا الخيار لاحقًا من الإعدادات.',
                ),
                controlAffinity: ListTileControlAffinity.leading,
              ),
            if (_error != null) ...[
              const SizedBox(height: 8),
              Text(
                _error!,
                style: TextStyle(color: Theme.of(context).colorScheme.error),
              ),
            ],
          ],
        ),
        actions: [
          FilledButton(
            onPressed: _saving ? null : _savePin,
            child: Text(_saving ? 'جارٍ الحفظ...' : 'حفظ ومتابعة'),
          ),
        ],
      ),
    ),
  );
}

class AppLockRuntime {
  AppLockRuntime._();

  static final ValueNotifier<bool> sessionActive = ValueNotifier<bool>(false);
  static final ValueNotifier<int> settingsChanged = ValueNotifier<int>(0);

  static void setSessionActive(bool active) {
    sessionActive.value = active;
  }

  static void notifySettingsChanged() {
    settingsChanged.value++;
  }
}

class AppLockOverlayHost extends StatefulWidget {
  const AppLockOverlayHost({super.key, required this.child});

  final Widget child;

  @override
  State<AppLockOverlayHost> createState() => _AppLockOverlayHostState();
}

class _AppLockOverlayHostState extends State<AppLockOverlayHost> {
  late final OverlayEntry _entry = OverlayEntry(
    builder: (_) => AppLockOverlay(child: widget.child),
  );

  @override
  void didUpdateWidget(covariant AppLockOverlayHost oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.child != widget.child) _entry.markNeedsBuild();
  }

  @override
  Widget build(BuildContext context) => Overlay(initialEntries: [_entry]);

  @override
  void dispose() {
    _entry.remove();
    _entry.dispose();
    super.dispose();
  }
}

class AppLockOverlay extends StatefulWidget {
  const AppLockOverlay({super.key, required this.child});

  final Widget child;

  @override
  State<AppLockOverlay> createState() => _AppLockOverlayState();
}

class _AppLockOverlayState extends State<AppLockOverlay>
    with WidgetsBindingObserver {
  final TextEditingController _pinController = TextEditingController();
  final FocusNode _pinFocusNode = FocusNode();
  bool _settingsLoaded = false;
  bool _enabled = false;
  bool _biometricEnabled = false;
  bool _legacyPin = false;
  bool _settingsLoadFailed = false;
  bool _locked = false;
  bool _busy = false;
  bool _biometricInProgress = false;
  bool _ignoreLifecycleUntilNextFrame = false;
  int _unlockGeneration = 0;
  String _pin = '';
  String? _error;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    AppLockRuntime.sessionActive.addListener(_onSessionChanged);
    AppLockRuntime.settingsChanged.addListener(_onSettingsChanged);
    _loadSettings();
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _pinController.dispose();
    _pinFocusNode.dispose();
    AppLockRuntime.sessionActive.removeListener(_onSessionChanged);
    AppLockRuntime.settingsChanged.removeListener(_onSettingsChanged);
    super.dispose();
  }

  Future<void> _loadSettings({bool forceLock = false}) async {
    final unlockGenerationAtStart = _unlockGeneration;
    try {
      final values = await Future.wait([
        AppLockService.isEnabled(),
        AppLockService.isBiometricEnabled(),
        AppLockService.hasLegacyPin(),
      ]);
      if (!mounted) return;
      final wasLoaded = _settingsLoaded;
      final wasEnabled = _enabled;
      final enabled = values[0];
      setState(() {
        _enabled = enabled;
        _biometricEnabled = values[1];
        _legacyPin = values[2];
        _settingsLoadFailed = false;
        _settingsLoaded = true;
        _locked =
            enabled &&
            AppLockRuntime.sessionActive.value &&
            ((forceLock && unlockGenerationAtStart == _unlockGeneration) ||
                !wasLoaded ||
                (!wasEnabled && enabled) ||
                _locked);
      });
    } catch (error) {
      if (!mounted) return;

      // A settings read started before a successful unlock must not put the
      // user back on the lock screen if its storage request fails late.
      if (unlockGenerationAtStart != _unlockGeneration && !_locked) return;

      // Fail closed for every storage error, including an unregistered
      // platform plugin. Never disable an existing lock because its settings
      // could not be read; tests should mock secure storage explicitly.
      setState(() {
        _enabled = true;
        _biometricEnabled = false;
        // Do not permit PIN or biometric authentication against incomplete
        // settings: in particular, that could skip legacy-PIN migration.
        _legacyPin = false;
        _settingsLoadFailed = true;
        _settingsLoaded = true;
        _locked = AppLockRuntime.sessionActive.value;
        _error =
            'تعذر الوصول إلى التخزين الآمن. أعد تشغيل التطبيق وحاول مجددًا.';
      });
    }
  }

  void _onSettingsChanged() {
    _loadSettings();
  }

  void _onSessionChanged() {
    if (!mounted) return;
    setState(() {
      _locked = _enabled && AppLockRuntime.sessionActive.value;
      _pin = '';
      _pinController.clear();
      _error = null;
    });
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    // Keep the unlock state for the lifetime of the running application. A
    // short background/paused/hidden transition is not an app close and must
    // not ask for the fingerprint again. AppLockRuntime starts locked again
    // when the process is created after the application is opened anew.
    if (state == AppLifecycleState.resumed &&
        !_biometricInProgress &&
        !_ignoreLifecycleUntilNextFrame) {
      _loadSettings();
    }
  }

  String _pinLockoutMessage(Duration remaining) {
    final seconds =
        remaining.inSeconds + (remaining.inMilliseconds % 1000 == 0 ? 0 : 1);
    return 'تم إيقاف محاولات PIN مؤقتًا. حاول مجددًا بعد $seconds ثانية.';
  }

  Future<void> _submitPin() async {
    if (_settingsLoadFailed) {
      setState(() {
        _error = 'تعذر تحميل إعدادات الحماية. أعد المحاولة قبل فتح التطبيق.';
      });
      return;
    }
    if (_busy || _pin.length < 4) return;
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      if (await AppLockService.verifyPin(_pin)) {
        if (!mounted) return;
        if (_legacyPin) {
          _pinFocusNode.unfocus();
          if (mounted) setState(() => _busy = false);
          final pinUpdated = await showMandatoryPinSetupDialog(context);
          if (!pinUpdated) {
            if (mounted) {
              setState(() {
                _pin = '';
                _pinController.clear();
                _error = 'يجب تحديث الرمز السابق إلى PIN من 4 أرقام للمتابعة.';
              });
            }
            return;
          }
          _legacyPin = false;
        }
        _unlockGeneration++;
        _pinFocusNode.unfocus();
        if (mounted) {
          setState(() {
            _locked = false;
            _pin = '';
            _pinController.clear();
            _error = null;
          });
        }
      } else if (mounted) {
        final lockRemaining = await AppLockService.pinLockRemaining();
        if (!mounted) return;
        setState(() {
          _pin = '';
          _pinController.clear();
          _error = lockRemaining > Duration.zero
              ? _pinLockoutMessage(lockRemaining)
              : 'رمز PIN غير صحيح. حاول مرة أخرى.';
        });
      }
    } catch (_) {
      if (mounted) setState(() => _error = 'تعذر التحقق من الرمز الآمن.');
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _submitBiometric() async {
    if (_settingsLoadFailed || _busy) return;
    _biometricInProgress = true;
    setState(() {
      _busy = true;
      _error = null;
    });

    try {
      final authenticated = await AppLockService.authenticateBiometric();
      if (!authenticated) {
        if (mounted) {
          setState(() => _error = 'لم تكتمل المصادقة بالبصمة.');
        }
        return;
      }

      if (!mounted) return;

      // Some platforms deliver the final lifecycle callback just after the
      // authentication future completes. Let the unlock render before
      // treating a subsequent background transition as a real app departure.
      _ignoreLifecycleUntilNextFrame = true;
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted) _ignoreLifecycleUntilNextFrame = false;
      });

      // Biometric unlock must not bypass migration of a legacy PIN.
      if (_legacyPin) {
        _pinFocusNode.unfocus();
        if (mounted) setState(() => _busy = false);
        final pinUpdated = await showMandatoryPinSetupDialog(context);
        if (!pinUpdated) {
          if (mounted) {
            setState(() {
              _error = 'يجب تحديث الرمز السابق إلى PIN من 4 أرقام للمتابعة.';
            });
          }
          return;
        }
        _legacyPin = false;
      }

      _unlockGeneration++;
      _pinFocusNode.unfocus();
      if (mounted) {
        setState(() {
          _locked = false;
          _pin = '';
          _pinController.clear();
          _error = null;
        });
      }
    } catch (_) {
      if (mounted) {
        setState(() => _error = 'تعذر إكمال المصادقة الآمنة. حاول مجددًا.');
      }
    } finally {
      _biometricInProgress = false;
      if (mounted) {
        setState(() => _busy = false);
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final colors = Theme.of(context).colorScheme;
    final background = colors.surface;
    final slotFill = colors.surfaceContainerHighest;
    final slotBorder = colors.outline;
    final pinLength = _legacyPin ? 8 : 4;

    return Stack(
      fit: StackFit.expand,
      children: [
        widget.child,
        if (!_settingsLoaded && AppLockRuntime.sessionActive.value)
          Positioned.fill(
            child: Material(
              color: background,
              child: Center(
                child: CircularProgressIndicator(color: colors.primary),
              ),
            ),
          ),
        if (_settingsLoaded &&
            _enabled &&
            AppLockRuntime.sessionActive.value &&
            _locked)
          Positioned.fill(
            child: Material(
              color: background,
              child: Directionality(
                textDirection: TextDirection.rtl,
                child: SafeArea(
                  child: LayoutBuilder(
                    builder: (context, constraints) {
                      final bottomInset = MediaQuery.viewInsetsOf(context)
                          .bottom;
                      final viewportHeight =
                          (constraints.maxHeight - bottomInset)
                              .clamp(0.0, constraints.maxHeight)
                              .toDouble();
                      final slotMargin = pinLength == 4 ? 5.0 : 2.0;
                      final slotWidth =
                          ((constraints.maxWidth - pinLength * slotMargin * 2) /
                                  pinLength)
                              .clamp(24.0, pinLength == 4 ? 76.0 : 40.0)
                              .toDouble();
                      final rowWidth = pinLength * (slotWidth + slotMargin * 2);
                      return SingleChildScrollView(
                        padding: EdgeInsets.fromLTRB(
                          20,
                          20,
                          20,
                          bottomInset + 20,
                        ),
                        child: ConstrainedBox(
                          constraints: BoxConstraints(
                            minHeight: (viewportHeight - 40)
                                .clamp(0.0, double.infinity)
                                .toDouble(),
                          ),
                          child: Align(
                            alignment: const Alignment(0, -0.12),
                            child: ConstrainedBox(
                              constraints: const BoxConstraints(maxWidth: 390),
                              child: Column(
                                mainAxisSize: MainAxisSize.min,
                                children: [
                                  Icon(
                                    Icons.lock_rounded,
                                    size: 132,
                                    color: colors.onSurfaceVariant.withValues(
                                      alpha: .86,
                                    ),
                                  ),
                                  const SizedBox(height: 14),
                                  Text(
                                    _settingsLoadFailed
                                        ? 'تعذر التحقق الآمن'
                                        : _legacyPin
                                        ? 'أدخل رمز PIN السابق'
                                        : 'قم بإدخال رمز PIN',
                                    textAlign: TextAlign.center,
                                    style: TextStyle(
                                      fontSize: 22,
                                      fontWeight: FontWeight.w800,
                                      color: colors.onSurface,
                                    ),
                                  ),
                                  const SizedBox(height: 28),
                                  SizedBox(
                                    width: rowWidth,
                                    height: pinLength == 4 ? 72 : 52,
                                    child: Stack(
                                      alignment: Alignment.center,
                                      children: [
                                        Row(
                                          mainAxisAlignment:
                                              MainAxisAlignment.center,
                                          children: List.generate(pinLength, (
                                            index,
                                          ) {
                                            final filled = index < _pin.length;
                                            return AnimatedContainer(
                                              duration: const Duration(
                                                milliseconds: 140,
                                              ),
                                              width: slotWidth,
                                              height: pinLength == 4 ? 72 : 52,
                                              margin: EdgeInsets.symmetric(
                                                horizontal: slotMargin,
                                              ),
                                              decoration: BoxDecoration(
                                                color: slotFill,
                                                borderRadius:
                                                    BorderRadius.circular(17),
                                                border: Border.all(
                                                  color: filled
                                                      ? colors.primary
                                                      : slotBorder,
                                                  width: filled ? 1.6 : 1,
                                                ),
                                              ),
                                              child: filled
                                                  ? Center(
                                                      child: Container(
                                                        width: 12,
                                                        height: 12,
                                                        decoration:
                                                            BoxDecoration(
                                                              color: colors
                                                                  .primary,
                                                              shape: BoxShape
                                                                  .circle,
                                                            ),
                                                      ),
                                                    )
                                                  : null,
                                            );
                                          }),
                                        ),
                                        Semantics(
                                          label:
                                              'رمز PIN: ${_pin.length} من $pinLength أرقام',
                                          textField: true,
                                          child: Opacity(
                                            opacity: 0.01,
                                            child: TextField(
                                              controller: _pinController,
                                              focusNode: _pinFocusNode,
                                              keyboardType:
                                                  TextInputType.number,
                                              textInputAction:
                                                  TextInputAction.done,
                                              textAlign: TextAlign.center,
                                              obscureText: true,
                                              maxLength: pinLength,
                                              enabled:
                                                  !_settingsLoadFailed &&
                                                  !_busy,
                                              enableInteractiveSelection: false,
                                              enableSuggestions: false,
                                              autocorrect: false,
                                              inputFormatters: [
                                                FilteringTextInputFormatter
                                                    .digitsOnly,
                                              ],
                                              onChanged: (value) {
                                                setState(() {
                                                  _pin = value;
                                                  _error = null;
                                                });
                                                if (!_legacyPin &&
                                                    value.length == 4) {
                                                  _submitPin();
                                                }
                                              },
                                              onSubmitted: (_) => _submitPin(),
                                              decoration: InputDecoration(
                                                labelText: _legacyPin
                                                    ? 'رمز PIN السابق'
                                                    : 'رمز PIN (4 أرقام)',
                                                counterText: '',
                                                isDense: true,
                                                contentPadding: EdgeInsets.zero,
                                                border: InputBorder.none,
                                                enabledBorder: InputBorder.none,
                                                focusedBorder: InputBorder.none,
                                              ),
                                            ),
                                          ),
                                        ),
                                      ],
                                    ),
                                  ),
                                  if (_busy) ...[
                                    const SizedBox(height: 14),
                                    const SizedBox.square(
                                      dimension: 22,
                                      child: CircularProgressIndicator(
                                        strokeWidth: 2.5,
                                      ),
                                    ),
                                    const SizedBox(height: 8),
                                    Text(
                                      'جارٍ التحقق...',
                                      style: TextStyle(
                                        color: colors.onSurfaceVariant,
                                      ),
                                    ),
                                  ],
                                  if (_error != null) ...[
                                    const SizedBox(height: 12),
                                    Container(
                                      width: double.infinity,
                                      padding: const EdgeInsets.symmetric(
                                        horizontal: 14,
                                        vertical: 10,
                                      ),
                                      decoration: BoxDecoration(
                                        color: colors.errorContainer,
                                        borderRadius: BorderRadius.circular(12),
                                      ),
                                      child: Text(
                                        _error!,
                                        textAlign: TextAlign.center,
                                        style: TextStyle(
                                          color: colors.onErrorContainer,
                                          height: 1.45,
                                        ),
                                      ),
                                    ),
                                  ],
                                  if (_settingsLoadFailed) ...[
                                    const SizedBox(height: 14),
                                    OutlinedButton.icon(
                                      onPressed: _busy
                                          ? null
                                          : () =>
                                                _loadSettings(forceLock: true),
                                      icon: const Icon(Icons.refresh),
                                      label: const Text(
                                        'إعادة تحميل إعدادات الحماية',
                                      ),
                                    ),
                                  ],
                                  if (_legacyPin && !_settingsLoadFailed) ...[
                                    const SizedBox(height: 12),
                                    FilledButton.icon(
                                      onPressed: _busy || _pin.length < 4
                                          ? null
                                          : _submitPin,
                                      icon: const Icon(Icons.lock_open),
                                      label: const Text(
                                        'التحقق من الرمز السابق',
                                      ),
                                    ),
                                  ],
                                  if (_biometricEnabled &&
                                      !_settingsLoadFailed) ...[
                                    const SizedBox(height: 36),
                                    IconButton(
                                      tooltip:
                                          'استخدام البصمة أو التعرّف على الوجه',
                                      onPressed: _busy
                                          ? null
                                          : _submitBiometric,
                                      style: IconButton.styleFrom(
                                        foregroundColor:
                                            colors.onSurfaceVariant,
                                        backgroundColor: slotFill,
                                        fixedSize: const Size(82, 82),
                                      ),
                                      icon: const Icon(
                                        Icons.fingerprint_rounded,
                                        size: 48,
                                      ),
                                    ),
                                    const SizedBox(height: 7),
                                    Text(
                                      'استخدام البصمة أو الوجه',
                                      style: TextStyle(
                                        color: colors.onSurfaceVariant,
                                        fontSize: 13,
                                      ),
                                    ),
                                  ],
                                ],
                              ),
                            ),
                          ),
                        ),
                      );
                    },
                  ),
                ),
              ),
            ),
          ),
      ],
    );
  }
}

class AppLockSettingsSection extends StatefulWidget {
  const AppLockSettingsSection({super.key});

  @override
  State<AppLockSettingsSection> createState() => _AppLockSettingsSectionState();
}

class _AppLockSettingsSectionState extends State<AppLockSettingsSection> {
  bool _loading = true;
  bool _hasPin = false;
  bool _biometric = false;
  bool _busy = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    try {
      final values = await Future.wait([
        AppLockService.hasPin(),
        AppLockService.isBiometricEnabled(),
      ]);
      if (!mounted) return;
      setState(() {
        _hasPin = values[0];
        _biometric = values[1];
        _loading = false;
      });
    } catch (_) {
      if (mounted) {
        setState(() {
          _loading = false;
          _error = 'تعذر قراءة إعدادات القفل الآمن.';
        });
      }
    }
  }

  Future<String?> _requestPin({required bool confirm}) async {
    final controller = TextEditingController();
    final confirmController = TextEditingController();
    try {
      return await showDialog<String>(
        context: context,
        barrierDismissible: false,
        builder: (dialogContext) => Directionality(
          textDirection: TextDirection.rtl,
          child: AlertDialog(
            scrollable: true,
            title: Text(confirm ? 'تغيير رمز PIN' : 'إعداد رمز PIN'),
            content: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                const Text(
                  'استخدم 4 أرقام بالضبط. سيُحفظ الرمز في التخزين الآمن للجهاز.',
                ),
                const SizedBox(height: 12),
                TextField(
                  controller: controller,
                  autofocus: true,
                  keyboardType: TextInputType.number,
                  obscureText: true,
                  maxLength: 4,
                  inputFormatters: [FilteringTextInputFormatter.digitsOnly],
                  decoration: const InputDecoration(labelText: 'رمز PIN'),
                ),
                TextField(
                  controller: confirmController,
                  keyboardType: TextInputType.number,
                  obscureText: true,
                  maxLength: 4,
                  inputFormatters: [FilteringTextInputFormatter.digitsOnly],
                  decoration: const InputDecoration(labelText: 'تأكيد رمز PIN'),
                ),
              ],
            ),
            actions: [
              TextButton(
                onPressed: () => Navigator.pop(dialogContext),
                child: const Text('إلغاء'),
              ),
              FilledButton(
                onPressed: () {
                  if (!RegExp(r'^\d{4}$').hasMatch(controller.text)) {
                    Toast.warning(
                      dialogContext,
                      'يجب أن يتكون الرمز من 4 أرقام بالضبط.',
                    );
                    return;
                  }
                  if (controller.text != confirmController.text) {
                    Toast.warning(dialogContext, 'تأكيد الرمز غير مطابق.');
                    return;
                  }
                  Navigator.pop(dialogContext, controller.text);
                },
                child: const Text('حفظ الرمز'),
              ),
            ],
          ),
        ),
      );
    } finally {
      controller.dispose();
      confirmController.dispose();
    }
  }

  Future<void> _setPin() async {
    final pin = await _requestPin(confirm: _hasPin);
    if (pin == null || !mounted) return;
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await AppLockService.savePin(pin);
      await _load();
      await _refreshOverlay();
      if (mounted) {
        Toast.success(context, 'تم حفظ رمز PIN وتفعيل قفل التطبيق.');
      }
    } catch (_) {
      if (mounted) {
        setState(() => _error = 'تعذر حفظ رمز PIN في التخزين الآمن.');
      }
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _toggleBiometric(bool value) async {
    if (_busy) return;
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await AppLockService.setBiometricEnabled(value);
      if (mounted) setState(() => _biometric = value);
    } catch (exception) {
      if (mounted) {
        setState(
          () => _error = exception.toString().replaceFirst('Bad state: ', ''),
        );
      }
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _refreshOverlay() async {
    AppLockRuntime.notifySettingsChanged();
  }

  @override
  Widget build(BuildContext context) => Card(
    child: Padding(
      padding: const EdgeInsets.all(16),
      child: _loading
          ? const Center(child: CircularProgressIndicator())
          : Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    Icon(
                      Icons.phonelink_lock_outlined,
                      color: Theme.of(context).colorScheme.primary,
                    ),
                    SizedBox(width: 8),
                    Text(
                      'قفل التطبيق',
                      style: TextStyle(
                        fontWeight: FontWeight.w800,
                        fontSize: 16,
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 6),
                const Text(
                  'قفل PIN إلزامي دائمًا. يمكنك تفعيل البصمة اختياريًا كوسيلة فتح إضافية.',
                ),
                const Divider(height: 24),
                ListTile(
                  contentPadding: EdgeInsets.zero,
                  leading: const Icon(Icons.password),
                  title: Text(_hasPin ? 'تغيير رمز PIN' : 'إعداد رمز PIN'),
                  subtitle: const Text('4 أرقام بالضبط'),
                  trailing: const Icon(Icons.chevron_left),
                  onTap: _busy ? null : _setPin,
                ),
                SwitchListTile(
                  contentPadding: EdgeInsets.zero,
                  value: _biometric,
                  onChanged: _busy || !_hasPin ? null : _toggleBiometric,
                  title: const Text('فتح التطبيق بالبصمة'),
                  subtitle: const Text(
                    'اختياري؛ يتطلب PIN مُعدًّا ومصادقة مدعومة على الجهاز.',
                  ),
                ),
                if (_error != null) ...[
                  const SizedBox(height: 8),
                  Text(
                    _error!,
                    style: TextStyle(
                      color: Theme.of(context).colorScheme.error,
                    ),
                  ),
                ],
                if (_busy) const LinearProgressIndicator(),
              ],
            ),
    ),
  );
}
