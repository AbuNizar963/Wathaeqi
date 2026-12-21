import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:police_telegrams/features/auth_session/app_lock.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  setUp(() {
    FlutterSecureStorage.setMockInitialValues({});
    AppLockService.pinHashIterationsForTesting = 10_000;
  });

  test('locks PIN verification after five consecutive failures', () async {
    await AppLockService.savePin('2468');

    for (var attempt = 0; attempt < 4; attempt++) {
      expect(await AppLockService.verifyPin('0000'), isFalse);
      expect(await AppLockService.pinLockRemaining(), Duration.zero);
    }

    expect(await AppLockService.verifyPin('0000'), isFalse);
    expect(await AppLockService.pinLockRemaining(), isNot(Duration.zero));

    // A correct PIN cannot bypass an active lockout.
    expect(await AppLockService.verifyPin('2468'), isFalse);
  });

  test('a successful PIN resets the accumulated failure count', () async {
    await AppLockService.savePin('2468');

    for (var attempt = 0; attempt < 4; attempt++) {
      expect(await AppLockService.verifyPin('0000'), isFalse);
    }

    expect(await AppLockService.verifyPin('2468'), isTrue);

    for (var attempt = 0; attempt < 4; attempt++) {
      expect(await AppLockService.verifyPin('0000'), isFalse);
      expect(await AppLockService.pinLockRemaining(), Duration.zero);
    }

    expect(await AppLockService.verifyPin('0000'), isFalse);
    expect(await AppLockService.pinLockRemaining(), isNot(Duration.zero));
  });

  test('rejects PIN values that are not exactly four digits', () async {
    await expectLater(
      AppLockService.savePin('123'),
      throwsA(isA<FormatException>()),
    );
    await expectLater(
      AppLockService.savePin('12a4'),
      throwsA(isA<FormatException>()),
    );
  });

  test('keeps the production PBKDF2 work factor deliberately high', () {
    expect(AppLockService.defaultPinHashIterations, 120_000);
  });

  test('stores a salted PBKDF2 PIN verifier instead of plaintext', () async {
    await AppLockService.savePin('2468');

    final stored = await const FlutterSecureStorage().read(
      key: 'mobile_app_lock_pin',
    );
    expect(stored, startsWith('pbkdf2-sha256-v1:10000:'));
    expect(stored, isNot('2468'));
    expect(await AppLockService.verifyPin('2468'), isTrue);
    expect(await AppLockService.verifyPin('0000'), isFalse);
  });

  test('migrates a legacy four-digit PIN to a salted verifier', () async {
    FlutterSecureStorage.setMockInitialValues({
      'mobile_app_lock_pin': '2468',
      'mobile_app_lock_enabled': 'true',
    });

    expect(await AppLockService.hasLegacyPin(), isFalse);
    final stored = await const FlutterSecureStorage().read(
      key: 'mobile_app_lock_pin',
    );
    expect(stored, startsWith('pbkdf2-sha256-v1:10000:'));
    expect(stored, isNot('2468'));
    expect(await AppLockService.verifyPin('2468'), isTrue);
  });

  test(
    'hashes legacy PINs while retaining their mandatory migration state',
    () async {
      FlutterSecureStorage.setMockInitialValues({
        'mobile_app_lock_pin': '12345678',
        'mobile_app_lock_enabled': 'true',
      });

      expect(await AppLockService.hasLegacyPin(), isTrue);
      final migrated = await const FlutterSecureStorage().read(
        key: 'mobile_app_lock_pin',
      );
      expect(migrated, startsWith('pbkdf2-sha256-v1:10000:'));
      expect(migrated, isNot('12345678'));
      expect(await AppLockService.verifyPin('12345678'), isTrue);
      expect(await AppLockService.hasLegacyPin(), isTrue);

      await AppLockService.savePin('2468');
      expect(await AppLockService.hasLegacyPin(), isFalse);
      expect(await AppLockService.verifyPin('2468'), isTrue);
    },
  );
}
