import { describe, expect, it } from "vitest";
import {
  decodeOfficialDocumentStorageContent,
  decodeTemplateStorageContent,
  encodeOfficialDocumentStorageContent,
  encodeTemplateStorageContent,
  isLegacyStarterDraft,
  validateTemplateFieldValues,
} from "./documentStudio";
import type { DocumentTemplateField } from "./documentStudio";
import {
  DEFAULT_PLATFORM_DOCUMENT_SETTINGS,
  DOCUMENT_FONT_FAMILIES,
} from "./features/platform-settings/platformDocumentSettings";

const fields: DocumentTemplateField[] = [
  {
    key: "employee_name",
    label: "اسم الموظف",
    type: "text",
    required: true,
    maxLength: 80,
  },
  {
    key: "leave_type",
    label: "نوع الإجازة",
    type: "select",
    required: true,
    options: [
      { value: "annual", label: "سنوية" },
      { value: "sick", label: "مرضية" },
    ],
  },
];

describe("validateTemplateFieldValues", () => {
  it("accepts complete values matching the template fields", () => {
    expect(
      validateTemplateFieldValues(fields, {
        employee_name: "أحمد",
        leave_type: "annual",
      })
    ).toEqual([]);
  });

  it("reports missing required fields", () => {
    expect(validateTemplateFieldValues(fields, {})).toHaveLength(2);
  });

  it("rejects values longer than the configured maximum", () => {
    const issues = validateTemplateFieldValues(fields, {
      employee_name: "أ".repeat(81),
      leave_type: "annual",
    });
    expect(issues).toHaveLength(1);
    expect(issues[0]?.fieldKey).toBe("employee_name");
  });

  it("rejects a select value not present in the template options", () => {
    const issues = validateTemplateFieldValues(fields, {
      employee_name: "أحمد",
      leave_type: "unlisted",
    });
    expect(issues).toHaveLength(1);
    expect(issues[0]?.fieldKey).toBe("leave_type");
  });
});

describe("legacy starter document visibility", () => {
  const starterHtml =
    "<h2>بسم الله الرحمن الرحيم</h2><p>العدد: ....................</p><p>التاريخ: .... / .... / ........</p><p><strong>إلى /</strong> ................................................</p><p><strong>الموضوع /</strong> ............................................</p><p>تحية طيبة...</p><p>يرجى التفضل بالاطلاع واتخاذ ما يلزم بشأن الموضوع أعلاه، مع التقدير.</p><p>وتفضلوا بقبول فائق الاحترام.</p><p><strong>التوقيع:</strong> ............................</p>";
  const starterDocument = {
    id: "legacy-starter-1",
    ownerId: "owner-1",
    organizationId: null,
    templateId: null,
    templateRevision: null,
    templateFieldsSnapshot: [],
    title: "كتاب رسمي جديد",
    category: "مسودة",
    subject: "",
    content: { type: "legacy-html", html: starterHtml },
    fieldValues: {},
    serialNumber: 0,
    serialCode: "",
    documentDate: "2026-11-16T21:41:41.000Z",
    status: "draft" as const,
    file: null,
    createdAt: "2026-11-16T21:41:41.000Z",
    updatedAt: "2026-11-16T21:41:41.000Z",
    issuedAt: null,
    archivedAt: null,
  };

  it("recognizes the exact legacy starter draft without deleting it", () => {
    expect(isLegacyStarterDraft(starterDocument)).toBe(true);
  });

  it("keeps user-authored documents with a similar title visible", () => {
    expect(
      isLegacyStarterDraft({
        ...starterDocument,
        content: {
          type: "legacy-html",
          html: `${starterHtml}<p>محتوى أضافه المستخدم</p>`,
        },
      })
    ).toBe(false);
    expect(
      isLegacyStarterDraft({ ...starterDocument, category: "general" })
    ).toBe(false);
  });
});

describe("Document Studio Arabic font defaults", () => {
  it("uses Cairo by default and exposes bundled Arabic script families", () => {
    expect(DEFAULT_PLATFORM_DOCUMENT_SETTINGS.documentFontFamily).toBe("Cairo");
    expect(DEFAULT_PLATFORM_DOCUMENT_SETTINGS.recipientFontFamily).toBe("Cairo");
    expect(DEFAULT_PLATFORM_DOCUMENT_SETTINGS.signatureFontFamily).toBe("Cairo");
    expect(DEFAULT_PLATFORM_DOCUMENT_SETTINGS.headerFontFamily).toBe("Cairo");
    expect(DOCUMENT_FONT_FAMILIES).toContain("Aref Ruqaa");
    expect(DOCUMENT_FONT_FAMILIES).toContain("Amiri");
    expect(DOCUMENT_FONT_FAMILIES).toContain("IBM Plex Sans Arabic");
    expect(DOCUMENT_FONT_FAMILIES).toContain("Cairo");
  });
});

describe("Document Studio Appwrite content codecs", () => {
  it("round-trips template metadata inside the existing content column", () => {
    const template = {
      content: {
        type: "doc",
        content: [{ type: "paragraph" }],
      },
      description: "نموذج داخلي",
      fields,
      revision: 2,
      isActive: true,
    };
    const restored = decodeTemplateStorageContent(
      encodeTemplateStorageContent(template)
    );

    expect(restored).toEqual(template);
  });

  it("preserves a whitespace-only document number through the Appwrite content codec", () => {
    const document = {
      content: { type: "doc", content: [{ type: "paragraph" }] },
      organizationId: "org-1",
      templateFieldsSnapshot: [],
      subject: " ",
      fieldValues: {},
      serialNumber: 0,
      serialCode: "",
      documentDate: "2026-12-06T00:00:00.000Z",
      status: "draft" as const,
      file: null,
      templateId: null,
      templateRevision: null,
      issuedAt: null,
      archivedAt: null,
    };

    const encoded = encodeOfficialDocumentStorageContent(document);
    const restored = decodeOfficialDocumentStorageContent(
      encoded,
      "2026-12-06T00:00:00.000Z"
    );

    expect(restored.subject).toBe(" ");
  });

  it("round-trips per-document typography through Appwrite storage", () => {
    const typography = {
      documentFontFamily: "Cairo",
      documentFontSizePt: 12,
      documentFontWeight: 400,
      documentFontColor: "#0f172a",
      recipientFontFamily: "IBM Plex Sans Arabic",
      recipientFontSizePt: 13,
      recipientFontWeight: 600,
      recipientFontColor: "#123456",
      signatureFontFamily: "Aref Ruqaa",
      signatureFontSizePt: 18,
      signatureFontWeight: 700,
      signatureFontColor: "#234567",
      headerFontFamily: "Amiri",
      headerFontSizePt: 14,
      headerFontWeight: 600,
      headerFontColor: "#345678",
    } as const;
    const document = {
      content: { type: "doc", content: [{ type: "paragraph" }] },
      organizationId: "org-1",
      templateFieldsSnapshot: [],
      subject: "موضوع",
      fieldValues: {},
      serialNumber: 0,
      serialCode: "",
      documentDate: "2026-12-22T00:00:00.000Z",
      status: "draft" as const,
      file: null,
      templateId: null,
      templateRevision: null,
      documentTypography: typography,
      issuedAt: null,
      archivedAt: null,
    };

    const restored = decodeOfficialDocumentStorageContent(
      encodeOfficialDocumentStorageContent(document),
      "2026-12-22T00:00:00.000Z"
    );

    expect(restored.documentTypography).toEqual(typography);
  });
      documentFontFamily: "Cairo",
      documentFontSizePt: 12,
      documentFontWeight: 400,
      documentFontColor: "#0f172a",
      recipientFontFamily: "IBM Plex Sans Arabic",
      recipientFontSizePt: 13,
      recipientFontWeight: 600,
      recipientFontColor: "#123456",
      signatureFontFamily: "Aref Ruqaa",
      signatureFontSizePt: 18,
      signatureFontWeight: 700,
      signatureFontColor: "#234567",
      headerFontFamily: "Amiri",
      headerFontSizePt: 14,
      headerFontWeight: 600,
      headerFontColor: "#345678",
    } as const;
    const document = {
      content: { type: "doc", content: [{ type: "paragraph" }] },
      organizationId: "org-1",
      templateFieldsSnapshot: [],
      subject: "موضوع",
      fieldValues: {},
      serialNumber: 0,
      serialCode: "",
      documentDate: "2026-12-22T00:00:00.000Z",
      status: "draft" as const,
      file: null,
      templateId: null,
      templateRevision: null,
      documentTypography: typography,
      issuedAt: null,
      archivedAt: null,
    };

    const restored = decodeOfficialDocumentStorageContent(
      encodeOfficialDocumentStorageContent(document),
      "2026-12-22T00:00:00.000Z"
    );



  it("preserves existing HTML documents without rewriting them", () => {
    const legacyHtml = '<p dir="rtl">وثيقة محفوظة</p>';
    const restored = decodeOfficialDocumentStorageContent(
      legacyHtml,
      "2026-11-18T10:00:00.000Z"
    );

    expect(restored.content).toEqual({
      type: "legacy-html",
      html: legacyHtml,
    });
    expect(restored.status).toBe("draft");
    expect(restored.documentDate).toBe("2026-11-18T10:00:00.000Z");
  });

  it("round-trips document version snapshots and ignores malformed history", () => {
    const document = {
      content: {
        type: "doc",
        content: [
          {
            type: "paragraph",
            content: [{ type: "text", text: "نسخة حالية" }],
          },
        ],
      },
      organizationId: "org-1",
      templateFieldsSnapshot: fields,
      subject: "موضوع",
      fieldValues: { employee_name: "أحمد" },
      serialNumber: 0,
      serialCode: "",
      documentDate: "2026-11-24T00:00:00.000Z",
      status: "draft" as const,
      file: null,
      templateId: "template-1",
      templateRevision: 2,
      issuedAt: null,
      archivedAt: null,
    };
    const versions = [
      {
        version: 1,
        savedAt: "2026-11-23T10:00:00.000Z",
        savedByUserId: "user-1",
        title: "عنوان سابق",
        category: "general",
        subject: "موضوع سابق",
        content: { type: "doc", content: [{ type: "paragraph" }] },
        fieldValues: { employee_name: "محمد" },
        documentDate: "2026-11-23T00:00:00.000Z",
        templateId: "template-1",
        templateRevision: 1,
        templateFieldsSnapshot: fields,
      },
    ];
    const encoded = encodeOfficialDocumentStorageContent(document, versions);
    const restored = decodeOfficialDocumentStorageContent(
      encoded,
      "2026-11-24T00:00:00.000Z"
    );

    expect(restored.versions).toEqual(versions);
    expect(
      decodeOfficialDocumentStorageContent(
        JSON.stringify({
          format: "wathaeqi-document-v1",
          editor: { type: "doc" },
          versions: [{ version: "invalid" }, ...versions],
        }),
        "2026-11-24T00:00:00.000Z"
      ).versions
    ).toEqual(versions);
  });

  it("preserves legacy template HTML without rewriting it", () => {
    const legacyHtml = "<p>نموذج قديم</p>";
    expect(decodeTemplateStorageContent(legacyHtml).content).toEqual({
      type: "legacy-html",
      html: legacyHtml,
    });
  });

  it("round-trips official document issue metadata in its content envelope", () => {
    const document = {
      content: {
        type: "doc",
        content: [{ type: "paragraph" }],
      },
      organizationId: "org-1",
      templateFieldsSnapshot: fields,
      subject: "تكليف موظف",
      fieldValues: { employee_name: "أحمد" },
      serialNumber: 12,
      serialCode: "DOC-0012",
      documentDate: "2026-11-18T00:00:00.000Z",
      status: "issued" as const,
      file: null,
      templateId: "template-1",
      templateRevision: 3,
      issuedAt: "2026-11-18T11:00:00.000Z",
      archivedAt: null,
    };
    const restored = decodeOfficialDocumentStorageContent(
      encodeOfficialDocumentStorageContent(document),
      "2026-11-18T10:00:00.000Z"
    );

    expect(restored).toEqual({ ...document, versions: [] });
  });
});
