import 'dart:io';

import 'package:flutter_test/flutter_test.dart';

/// Regression guard for the Android debug APK build failure:
///
///   Execution failed for task ':app:processDebugResources'
///   .../drawable-v21/launch_background.xml:4: error:
///   '#0B1428' is incompatible with attribute drawable (attr) reference
///
/// A raw hex color is not a valid value for `android:drawable` on a
/// `<layer-list>` item. The launch background must reference a color
/// resource (e.g. `@color/ic_launcher_background`) instead.
void main() {
  group('Android launch background resources', () {
    const launchBackgrounds = [
      'android/app/src/main/res/drawable/launch_background.xml',
      'android/app/src/main/res/drawable-v21/launch_background.xml',
    ];

    test('no android:drawable attribute carries a raw hex color', () {
      final rawColorDrawable = RegExp(
        r'android:drawable\s*=\s*"#[0-9A-Fa-f]+"',
      );

      for (final path in launchBackgrounds) {
        final file = File(path);
        expect(file.existsSync(), isTrue, reason: 'missing $path');
        expect(
          rawColorDrawable.hasMatch(file.readAsStringSync()),
          isFalse,
          reason: '$path must reference a color resource, not a raw hex color',
        );
      }
    });

    test('launch background references the ic_launcher_background color', () {
      for (final path in launchBackgrounds) {
        final contents = File(path).readAsStringSync();
        expect(
          contents,
          contains('android:drawable="@color/ic_launcher_background"'),
          reason: '$path should use the shared brand color resource',
        );
      }
    });

    test('ic_launcher_background color resource still defines #0B1428', () {
      final file = File(
        'android/app/src/main/res/values/ic_launcher_background.xml',
      );
      expect(file.existsSync(), isTrue);
      expect(
        file.readAsStringSync(),
        contains('<color name="ic_launcher_background">#0B1428</color>'),
      );
    });
  });
}
