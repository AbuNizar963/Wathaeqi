# فحص فرع flutter-mobile-app وإصلاح فشل بناء Android — 2027-01-02

## نطاق الفحص

- الفرع: `flutter-mobile-app` عند `f4f4768` ‏(feat(branding): unify Flutter app icon assets).
- العلاقة مع `main`: الفرع متقدم 484 التزاماً ومتأخر 1674 عن `main`؛ لا يُدمج في `main` ضمن هذا الإصلاح. يُفتح فرع إصلاح مشتق منه وطلب سحب هدفه `flutter-mobile-app` نفسه، وفق قاعدة فصل الفرعين في `AGENTS.md`.

## آخر تشغيلات CI ذات الصلة

- ‏`Wathaeqi Flutter Mobile` على `flutter-mobile-app` (2026-12-28): نجحت خطوات Checkout وFlutter وInstall وDart format وAnalyze وFlutter tests وiOS build؛ فشل فقط خطوة `Build Android debug APK without signing secrets`، وتبعه تخطي خطوتي Signed APK وPublish.
- سبب Gradle المباشر:

  ```text
  Execution failed for task ':app:processDebugResources'
  .../drawable-v21/launch_background.xml:4: error:
  '#0B1428' is incompatible with attribute drawable (attr) reference
  failed linking file resources
  ```

- آخر تشغيل Flutter ناجح كلياً على الفرع قبل ذلك: 2026-11-30.
- تشغيل Excel السابق الفاشل (2027-01-01) كان على فرع `fix/audit-word-editor-mcp-appwrite` وليس على فرع الجوال، فلا يندرج في هذا الإصلاح.

## السبب الجذري

ملفا `launch_background.xml` (في `drawable/` و`drawable-v21/`) وضعا لوناً خاماً في السمة `android:drawable` داخل `<layer-list>`:

```xml
<item android:drawable="#0B1428" />
```

السمة `android:drawable` تتطلب مرجع مورد (drawable/color) لا قيمة لون خام؛ لذلك يفشل ربط الموارد (`processDebugResources`) عند بناء APK رغم أن التحليل والاختبارات وبناء iOS ناجحة.

## الإصلاح

- إحالة السمة إلى مورد اللون الموجود أصلاً بنفس القيمة `#0B1428`:

  ```xml
  <item android:drawable="@color/ic_launcher_background" />
  ```

  في الملفين معاً. المورد معرف في `values/ic_launcher_background.xml` ويُستخدم أيضاً لأيقونة المشغّل، فلا يتغير المظهر إطلاقاً.
- فُحصت بقية موارد Android ‏(`values/styles.xml`، ‏`values-night/styles.xml`، ‏`drawable/ic_stat_police_telegram.xml`، ‏`xml/update_file_paths.xml`) بحثاً عن نمط `android:drawable="#..."` فلم توجد مواضع أخرى.
- أُضيف اختبار انحدار `mobile/test/android_launch_background_test.dart` يقرأ ملفي الموارد مباشرة ويفشل عند عودة أي لون خام في `android:drawable`، ويتحقق من إحالة الملفين إلى `@color/ic_launcher_background` ومن بقاء قيمة المورد `#0B1428`. يعمل الاختبار من مجلد `mobile/` حيث يشغّل الـworkflow ‏`flutter test`.

## التحقق المطلوب قبل الدمج

- نجاح خطوة `Build Android debug APK without signing secrets` تحديداً في workflow ‏`Wathaeqi Flutter Mobile` على طلب السحب، إضافة إلى Analyze وFlutter tests وiOS build.
- لا تُلمس `main` ولا حمايتها ولا workflows الويب ضمن هذا الإصلاح.
- أي دمج مستقبلي لفرع الجوال في `main` يحتاج قراراً منفصلاً وخطة توافق نظراً للتباعد الكبير (484/1674).
