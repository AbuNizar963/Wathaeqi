# خطة المراحل 6–10 — Wathaeqi

هذا الملف هو نقطة الارتكاز الوثائقية للفرع التجميعي `feat/phases6-10-aggregate`.
يُحدَّث مع إنجاز كل مرحلة، وهو مرجع إعادة الفحص الحرفي في المرحلة العاشرة.

## المراحل 1–5 (منجزة ومدمجة في main حتى c35271e)
- المرحلة 1: تدقيق شامل F-01..F-15 (تقرير منفصل).
- المرحلة 2 (PR #346): سلامة حفظ/تدقيق/اتصال/Idempotency.
- المرحلة 3 (PR #347): نظام تصميم موحد (رموز دلالية + حالات فارغة).
- المرحلة 4 (PR #348): إعادة تصميم إنشاء الوثيقة Mobile First.
- المرحلة 5 (PR #349): محرر بمستوى Word (خطوط مضمّنة حتى 72، Noto Naskh Arabic، جداول/صور).

## المرحلة 6 — الطباعة وإخراج الوثائق
- تدقيق مسار الطباعة/PDF الحالي (printOriginal/renderPages/DocumentEditor).
- إصلاح تقطيع الفقرات والجداول عبر الصفحات، ضبط الهوامش وتوزيع المحتوى.
- دعم أحجام ورق مختلفة ومعاينة قبل الطباعة.
- PDF متطابق مع المعاينة مع خطوط مضمّنة والحفاظ على RTL والجداول والصور.
- إصلاح وضوح العلامة الأمنية النصية عند الطباعة مع فصل حجم نص العلامة عن مقياس الشعار والحفاظ على خيار التحكم بالحجم.
- اختبارات: A4 وأحجام أخرى، وثائق طويلة، جداول، ترويسة/توقيع، علامة بأحجام مختلفة، خطوط عربية. عينات قبل/بعد.

## المرحلة 7 — التدقيق الأمني وسلامة البيانات
- مصادقة وجلسات (localStorage/XSS) بخطة آمنة دون كسر الدخول الحالي.
- XSS/CSRF/SQLi/API/صلاحيات/رفع ملفات/CORS/CSP/أسرار/تبعيات.
- صلاحيات وأدوار وعزل بيانات، قواعد بيانات وعلاقات وفهارس وقيود وmigrations.
- تخزين ونسخ احتياطي واستعادة وروابط خاصة. سجل تدقيق مقاوم للعبث.
- نتائج ضبط Appwrite الحي موثقة هنا: 10 متغيرات دالة (أُضيف APPWRITE_ENDPOINT وAPPWRITE_PROJECT_ID)، حاوية آمنة، 19 جدولًا، مفتاح Netlify قديم مرشح للحذف بعد التأكد، لا تقارير Advisor بعد.

## المرحلة 8 — الأداء وجودة الكود وإدارة الوثائق
- قياسات قبل/بعد (تحميل، محرر، وثائق كبيرة، ذاكرة، استعلامات، حزم، خادم، هاتف ضعيف).
- جودة كود: تقسيم الملفات الكبيرة، إزالة تكرار وكود ميت، توحيد أخطاء.
- إدارة وثائق وميزات مؤسسية بمعايير فائدة/تكلفة/تعقيد/بنية/مخاطر/أثر أداء/اختبار.

## المرحلة 9 — ضمان الجودة والاختبارات الشاملة
- Unit/Integration/TypeScript/ESLint/Build.
- Playwright: صفحات وقوائم وأزرار ونماذج وإنشاء وتعديل وحفظ واستعادة وصلاحيات وتنقل.
- مستندات (خطوط/Justify/ترويسة/توقيع/جداول/صور/علامة/PDF/طباعة/متعدد صفحات).
- هاتف بمقاسات مختلفة، استقرار (انقطاع/جلسة/حفظ متكرر/تعارض/مسودات).
- مراجعة سجلات كل GitHub Actions بما فيها التحذيرات والتخطيات.

## المرحلة 10 — المراجعة النهائية والتسليم
- إعادة فحص المراحل العشر حرفيًا مقابل نصوص المستخدم مع إثبات أو إقرار بالفجوات.
- سيناريو متكامل هاتف/كمبيوتر من الدخول إلى استعادة الاتصال.
- تقرير تسليم من 17 بندًا، خطة تراجع، لا نشر إلا بعد اكتمال الشروط.

## بوابات كل مرحلة
`pnpm check` + `pnpm lint` + `pnpm test` + `pnpm build` + `pnpm check:responsive-shell`
+ الاختباران الرسميان (document-studio-editor / responsive-a4-preview) عند المساس بالمحرر/المعاينة.

## Update — Phase 6 completion + image/table touch editing (2027-01-02)

- Phase 6 (print/output) committed as `fdebe1d`: independent watermark
  text size (`watermarkTextSizePercent` 40–200) separated from the logo
  scale across schema, repository, router, settings UI (two sliders),
  preview and print CSS, plus print contrast floor and page-break rules.
  The live Appwrite column was created (`available`).
- Image/table touch editing (user request, same aggregate branch):
  stored image attrs `widthPercent` (10–100), `align`, `caption` and cell
  `background` round-trip through validation, editor, preview and print;
  Word-style contextual object panel (size slider, alignment, alt,
  caption, replace/delete), table tools (rows/columns/merge/split/
  shading/delete), 44px coarse-pointer targets, a Pointer-Events resize
  grip bound to the image node position, and a real 412px touch browser
  acceptance test (`scripts/document-studio-image-table-touch.browser.test.mjs`).
  Gates: check, lint, 842 unit tests, build, responsive shell, official
  editor browser test, responsive A4 test and the new touch test all pass.
- Next: Phase 7 (security audit and data safety), then Phases 8–10.
