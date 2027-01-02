# موصل MCP لـ Appwrite — Wathaeqi Appwrite MCP

خادم MCP مستقل (stdio) يعرّض عمليات Appwrite الأساسية لأدوات الذكاء الاصطناعي المتوافقة مع MCP: **Databases** و**Users** و**Storage** و**Functions**، مع قراءة وكتابة. لا يحتوي الكود على أي أسرار؛ كل الإعدادات تأتي من متغيرات البيئة فقط.

## المتطلبات

- Node.js ‏20 أو أحدث
- مشروع Appwrite ومفتاح خادم (Server API Key) بصلاحيات الحقول التي ستستخدمها

## التثبيت والتشغيل

```bash
cd mcp/appwrite-mcp-server
pnpm install
cp .env.example .env   # للمرجعية فقط؛ الخادم يقرأ من بيئة العملية مباشرة
```

شغّل الخادم (يتواصل عبر stdin/stdout، لذا عادةً يُشغّله عميل MCP تلقائياً):

```bash
APPWRITE_ENDPOINT=https://cloud.appwrite.io/v1 \
APPWRITE_PROJECT_ID=your-project-id \
APPWRITE_API_KEY=your-server-api-key \
pnpm start
```

أو بمثال جاهز لعميل MCP — انسخ `mcp.json.example` إلى إعدادات عميلك وعدّل المسار والقيم:

```json
{
  "mcpServers": {
    "wathaeqi-appwrite": {
      "command": "node",
      "args": [
        "--import",
        "tsx",
        "/absolute/path/to/Wathaeqi/mcp/appwrite-mcp-server/src/index.ts"
      ],
      "env": {
        "APPWRITE_ENDPOINT": "https://cloud.appwrite.io/v1",
        "APPWRITE_PROJECT_ID": "your-project-id",
        "APPWRITE_API_KEY": "your-server-api-key",
        "APPWRITE_READ_ONLY": "false"
      }
    }
  }
}
```

## متغيرات البيئة

| المتغير                | مطلوب | الوصف                                                   |
| ---------------------- | ----- | ------------------------------------------------------- |
| `APPWRITE_ENDPOINT`    | نعم   | نقطة نهاية Appwrite، مثل `https://cloud.appwrite.io/v1` |
| `APPWRITE_PROJECT_ID`  | نعم   | معرّف المشروع                                           |
| `APPWRITE_API_KEY`     | نعم   | مفتاح الخادم (Server API Key) — لا يُكتب في الكود أبداً |
| `APPWRITE_READ_ONLY`   | لا    | `1`/`true` لتعطيل كل أدوات الكتابة والحذف               |
| `APPWRITE_DATABASE_ID` | لا    | قاعدة بيانات افتراضية يمكن تمريرها ضمناً                |
| `APPWRITE_BUCKET_ID`   | لا    | حاوية تخزين افتراضية يمكن تمريرها ضمناً                 |

إذا غابت أي من المتغيرات الثلاثة الأولى يتوقف الخادم برسالة واضحة دون طباعة أي سر.

## الأدوات المتاحة

### Databases

- `appwrite_list_databases` — قائمة قواعد البيانات
- `appwrite_list_collections` — مجموعات قاعدة بيانات
- `appwrite_list_attributes` — سمات مجموعة
- `appwrite_list_documents` — وثائق مع فلاتر (`equalField`/`equalValues`، `search`، ترتيب، ترقيم)
- `appwrite_get_document` — وثيقة واحدة
- `appwrite_create_document` — إنشاء وثيقة (`documentId` اختياري أو `unique`)
- `appwrite_update_document` — تحديث وثيقة
- `appwrite_delete_document` — حذف وثيقة

### Users

- `appwrite_list_users` — قائمة المستخدمين
- `appwrite_get_user` — مستخدم واحد
- `appwrite_create_user` — إنشاء مستخدم (كلمة المرور تُرسل إلى Appwrite فقط ولا تُعاد أبداً)
- `appwrite_delete_user` — حذف مستخدم
- `appwrite_list_user_sessions` — جلسات مستخدم
- `appwrite_delete_user_sessions` — إلغاء كل جلسات مستخدم

### Storage

- `appwrite_list_buckets` / `appwrite_get_bucket`
- `appwrite_list_files` / `appwrite_get_file`
- `appwrite_get_file_download_url` — رابط تنزيل موقّع من الخادم (تعامل معه كسرّ)
- `appwrite_delete_file` — حذف ملف

### Functions

- `appwrite_list_functions` / `appwrite_get_function`
- `appwrite_list_executions` / `appwrite_get_execution`
- `appwrite_create_execution` — تشغيل دالة (`body`، `async`، `method`، `headers`)

## وضع القراءة فقط

عيّن `APPWRITE_READ_ONLY=true` في بيئة العميل لرفض أي أداة كتابة/حذف برسالة خطأ واضحة، مع بقاء أدوات القراءة عاملة. يُنصح بهذا الوضع عند منح الوصول لوكلاء غير موثوقين بالكامل.

## الأمان

- لا أسرار في الكود أو في المستودع؛ المفاتيح من البيئة فقط، و`.env.example` قيم وهمية.
- أخطاء Appwrite تُعاد بعد إخفاء أي ظهور لمفتاح API في الرسالة.
- المدخلات موثّقة بـ Zod (معرّفات مقيدة، حدود لعدد النتائج والترقيم).
- رابط التنزيل في `appwrite_get_file_download_url` يصلح كبيانات اعتماد؛ لا تنشره في سجلات عامة.

## الاختبار

```bash
pnpm test            # اختبار stdio فعلي: initialize + tools/list + استدعاء أداة (دون أسرار حقيقية)
APPWRITE_LIVE_TEST=1 APPWRITE_ENDPOINT=... APPWRITE_PROJECT_ID=... APPWRITE_API_KEY=... pnpm test
                     # نفس الاختبار لكن باستدعاء قراءة حقيقي على مشروعك
pnpm check           # فحص أنواع TypeScript
```

## ملاحظات التوافق

- حزمة `@modelcontextprotocol/sdk` بإصدار 1.32.3 وحزمة `node-appwrite` بإصدار 31.2.0 (نفس إصدار المشروع الرئيسي).
- الخادم مستقل تماماً: لا يشارك قاعدة بيانات التطبيق ولا يعدّل أي عقد API قائم، ويمكن حذفه دون أثر على Wathaeqi.
