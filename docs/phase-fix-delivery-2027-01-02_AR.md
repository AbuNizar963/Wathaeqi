# تقرير إصلاح وتسليم: فشل Playwright في PR #350 ودمجه الآمن

- **التاريخ:** 2027-01-02
- **المستودع:** `AbuNizar963/Wathaeqi`
- **طلب السحب:** #350 — `feat/phases6-10-aggregate` → `main` (دُمج بـ squash)
- **التزام الدمج على main:** `a87a75b6662366a2146c971bb95e5c62d23918eb`
- **التزام الإصلاح:** `ee05f15db8a110217eabdffeabf7805b1c73ab76`

## المشكلة

فشل فحص «Playwright Browser Smoke Test» على PR #350 في خطوة
`document-studio-real-raster-fidelity-smoke.mjs`:

> Editor initialization must not drop the opening structural paragraph from document state. — الفعلي 52، المتوقع 53.

بقية الفحوص (CI، CodeQL، Secret Scanning، Security & Workflow Quality، Supply Chain) كانت ناجحة، فلم يكن الدمج مسموحاً قبل إصلاح هذه الخطوة من جذره.

## السبب الجذري المثبت

أعيد إنتاج الفشل محلياً على فرع PR (52 فقرة) مقابل `main` النظيف (53 فقرة)، فثبت أنه انحدار من PR #350 نفسه:

1. الـHarness (ومسار الإنتاج عند وجود سطر مستلم منفصل) يمرر `hasSeparateRecipientLine`، فيُبنى المحرر من محتوى مختصر بحذف الفقرة الفارغة البنيوية الأولى — وهذا سلوك مقصود ومغطى باختبار وحدة.
2. عدّل PR #350 حارس `onUpdate` في `PaginatedPlainTextEditor`: صار يقارن JSON الخام المخزن مع JSON المحرر المُطبَّع. عند أول تحديث تحديد، أعاد ProseMirror ترتيب مفاتيح `attrs` للفقرة الأولى (الطولان متطابقان 10661 حرفاً، والفرق الوحيد ترتيب `blockType`/`textAlign` عند الموضع 55).
3. اعتُبر ذلك «تعديلاً حقيقياً» فكُتب المحتوى المختصر (52) فوق الحالة الأصلية (53) في الأب، فاختفت الفقرة البنيوية الافتتاحية من حالة الوثيقة.

## الإصلاح

في `client/src/features/document-studio/PaginatedPlainTextEditor.tsx`:

- تطبيع طرفي المقارنة (`normalizeNullParagraphAttrs`) قبل أي قرار حفظ.
- مساعد جديد `editorContentEquals`: مساواة دلالية تتجاهل ترتيب مفاتيح الكائنات وتبقي حساسية ترتيب المصفوفات.
- استخدام المساعد في حارسي `onUpdate`، مع بقاء مسار تعديلات السمات فقط (صور/جداول) يعمل كما هو.

لم يُضعف أي اختبار ولم يُخفَّض أي توقع.

## التحقق المنفذ فعلياً

| البوابة                              | النتيجة                                                                         |
| ------------------------------------ | ------------------------------------------------------------------------------- |
| اختبار raster fidelity الأصلي محلياً | ✅ نجاح كامل (SCRIPT_EXIT 0)                                                    |
| `pnpm check` (tsc)                   | ✅                                                                              |
| `pnpm lint` (Prettier)               | ✅                                                                              |
| `pnpm test` (Vitest)                 | ✅ 95 ملفاً، 842 اختباراً                                                       |
| `pnpm check:responsive-shell`        | ✅                                                                              |
| `pnpm build:appwrite-api`            | ✅ (تحقق عدم تضمين Supabase SDK)                                                |
| `pnpm build`                         | ✅                                                                              |
| Actions على PR #350 بعد الدفع        | ✅ كل الفحوص خضراء، بما فيها Playwright (2m35s)                                 |
| Actions على `main` بعد الدمج         | ✅ CI + CodeQL + Playwright + Supply Chain + Security Quality + Secret Scanning |
| الفحص الحي على الإنتاج               | ✅ 200، بلا أخطاء Console، بلا 4xx/5xx، بلا تمرير أفقي (390×844 و1440×900)      |

## النشر

تغيّر `x-appwrite-deployment-id` على `https://wathaeqi.appwrite.network/` بعد الدمج وظهرت خطوط IBM Plex WOFF2 الجديدة في HTML الحي، ما يثبت أن نشر Appwrite التقط التزام الدمج `a87a75b`.

## القيود والمتبقي بصدق

- لم يُنفذ دخول حي بحساب حقيقي ولا سيناريو مستخدم كامل داخل الإنتاج (لا حساب اختبار مخصصاً متاحاً)؛ التحقق الحي اقتصر على تحميل الصفحة العامة والكونسول والشبكة.
- لم تُختبر المقاسات السبعة كاملة على الإنتاج؛ اختُبر 390×844 و1440×900 حياً، وبقية المقاسات مغطاة باختبارات المستودع (`check:responsive-shell` وPlaywright).
- فرع `main` ما زال دون Branch Protection — يُوصى بتفعيله.
- توجد workflows صيانة/تنسيق مؤقتة كثيرة في المستودع؛ مراجعتها وحذف المنتهي منها عمل لاحق منفصل.

## خطة التراجع

الرجوع إلى الالتزام السابق `c35271e` على `main` (أو إعادة نشر إصدار Appwrite السابق) يعيد الحالة قبل PR #350 دون أي أثر على البيانات، إذ لم يتضمن PR تغييرات مخطط قاعدة بيانات مدمرة.
