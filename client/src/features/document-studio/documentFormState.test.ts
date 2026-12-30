import { describe, expect, it } from "vitest";
import {
  documentDatePickerValue,
  isDocumentFormDirty,
  makeDocumentNumber,
  missingRequiredTemplateFields,
  normalizeTemplateFieldValues,
  parseDocumentDate,
  restoreDocumentDateInputValue,
  restoreDocumentNumberInputValue,
  resolveDisplayedDocumentNumber,
} from "./documentFormState";

const saved = {
  title: "عنوان",
  category: "general",
  subject: "موضوع",
  documentDate: "2026-11-23T12:00:00.000Z",
  content: { type: "doc", content: [{ type: "paragraph" }] },
  fieldValues: { employee: "اسم" },
  templateId: "template-1",
  templateRevision: 2,
};
const form = {
  ...saved,
  documentDate: "2026-11-23",
};

describe("document number handwritten placeholder", () => {
  it("shows the handwritten marker only when the number contains whitespace and no other characters", () => {
    expect(makeDocumentNumber(" ")).toBe(" ");
    expect(makeDocumentNumber("   ")).toBe(" ");
    expect(makeDocumentNumber("")).toBe("");
    expect(makeDocumentNumber("123")).toBe("123");
    expect(makeDocumentNumber("12 34")).toBe("12 34");
    expect(makeDocumentNumber(" 123 ")).toBe("123");
  });

  it("keeps a saved one-space placeholder visible until a serial code is assigned", () => {
    expect(resolveDisplayedDocumentNumber(" ", "")).toBe(" ");
    expect(resolveDisplayedDocumentNumber("   ", "")).toBe(" ");
    expect(resolveDisplayedDocumentNumber("", "")).toBe("");
    expect(resolveDisplayedDocumentNumber(" ", "DOC-123")).toBe("DOC-123");
  });
});

describe("document metadata whitespace persistence", () => {
  it("restores whitespace-only number placeholders after loading a saved document", () => {
    expect(restoreDocumentNumberInputValue(" ")).toBe(" ");
    expect(restoreDocumentNumberInputValue("   ")).toBe(" ");
    expect(restoreDocumentNumberInputValue("")).toBe("");
    expect(restoreDocumentNumberInputValue("123 45")).toBe("123 45");
  });

  it("restores whitespace-only date placeholders after loading a saved document", () => {
    expect(restoreDocumentDateInputValue(" ")).toBe(" ");
    expect(restoreDocumentDateInputValue("   ")).toBe(" ");
    expect(restoreDocumentDateInputValue("")).toBe("");
    expect(restoreDocumentDateInputValue("  /         /2026")).toBe(
      "  /         /2026"
    );
    expect(restoreDocumentDateInputValue("  /  /2026")).toBe("  /  /2026");
    expect(restoreDocumentDateInputValue("  /  /٢٠٢٦")).toBe("  /  /٢٠٢٦");
    expect(restoreDocumentDateInputValue("  /  /۲۰۲۶")).toBe("  /  /۲۰۲۶");
    expect(restoreDocumentDateInputValue("٢٠٢٦/  /")).toBe("٢٠٢٦/  /");
    expect(restoreDocumentDateInputValue("2026-11-23T12:00:00.000Z")).toBe(
      "2026-11-23"
    );
  });

  it("does not mark a saved whitespace-only date as an unsaved change", () => {
    const savedWithPlaceholder = { ...saved, documentDate: " " };
    const formWithPlaceholder = { ...form, documentDate: " " };
    expect(isDocumentFormDirty(savedWithPlaceholder, formWithPlaceholder)).toBe(
      false
    );
  });

  it("does not mark a saved handwritten partial date as an unsaved change", () => {
    const savedWithPlaceholder = { ...saved, documentDate: "  /  /2026" };
    const formWithPlaceholder = { ...form, documentDate: "  /  /2026" };
    expect(isDocumentFormDirty(savedWithPlaceholder, formWithPlaceholder)).toBe(
      false
    );
  });
});

describe("document editor safety", () => {
  it("recognizes an unmodified saved draft", () => {
    expect(isDocumentFormDirty(saved, form)).toBe(false);
  });

  it.each([
    { title: "عنوان جديد" },
    { category: "personnel" },
    { subject: "موضوع آخر" },
    { documentDate: "2026-11-24" },
    {
      content: {
        type: "doc",
        content: [
          { type: "paragraph", content: [{ type: "text", text: "تعديل" }] },
        ],
      },
    },
    { fieldValues: { employee: "اسم آخر" } },
    { templateId: null },
    { templateRevision: 3 },
  ])("detects unsaved changes: %j", patch => {
    expect(isDocumentFormDirty(saved, { ...form, ...patch })).toBe(true);
  });

  it("keeps the native date picker empty for an intentionally partial date", () => {
    expect(documentDatePickerValue("/ /2026")).toBe("");
    expect(documentDatePickerValue("  /  /2026")).toBe("");
    expect(documentDatePickerValue("  /  /٢٠٢٦")).toBe("");
    expect(documentDatePickerValue("  /  /۲۰۲۶")).toBe("");
    expect(documentDatePickerValue("2026-11-23")).toBe("2026-11-23");
    expect(documentDatePickerValue("23/11/2026")).toBe("2026-11-23");
    expect(documentDatePickerValue("invalid")).toBe("");
  });

  it("accepts typed date formats and safely rejects invalid dates", () => {
    expect(parseDocumentDate("2026-11-23")).toBe("2026-11-23T12:00:00.000Z");
    expect(parseDocumentDate("2026/11/23")).toBe("2026-11-23T12:00:00.000Z");
    expect(parseDocumentDate("23/11/2026")).toBe("2026-11-23T12:00:00.000Z");
    expect(parseDocumentDate("٢٣/١١/٢٠٢٦")).toBe("2026-11-23T12:00:00.000Z");
    expect(parseDocumentDate("۲۳/۱۱/۲۰۲۶")).toBe("2026-11-23T12:00:00.000Z");
    expect(parseDocumentDate("/ /2026")).toBe("/ /2026");
    expect(parseDocumentDate("  /         /2026 ")).toBe("  /         /2026 ");
    expect(parseDocumentDate("  /         /٢٠٢٦ ")).toBe("  /         /٢٠٢٦ ");
    expect(parseDocumentDate("  /         /۲۰۲۶ ")).toBe("  /         /۲۰۲۶ ");
    expect(parseDocumentDate("  /  /2026 ")).toBe("  /  /2026 ");
    expect(parseDocumentDate("")).toBeNull();
    expect(parseDocumentDate("2026-02-30")).toBeNull();
    expect(parseDocumentDate("invalid")).toBeNull();
  });
});

describe("guided template field validation", () => {
  const fields = [
    {
      key: "employee",
      label: "اسم الموظف",
      type: "text" as const,
      required: true,
    },
    {
      key: "notes",
      label: "ملاحظات",
      type: "multiline" as const,
      required: false,
    },
    {
      key: "date",
      label: "التاريخ",
      type: "date" as const,
      required: true,
    },
  ];

  it("returns only required fields that are empty or whitespace", () => {
    expect(
      missingRequiredTemplateFields(fields, {
        employee: "  ",
        date: "2026-11-25",
      }).map(field => field.key)
    ).toEqual(["employee"]);
  });

  it("accepts completed required fields and ignores optional fields", () => {
    expect(
      missingRequiredTemplateFields(fields, {
        employee: "أحمد",
        date: "2026-11-25",
      })
    ).toEqual([]);
  });

  it("keeps spaces in entered values and resolves select IDs to readable labels", () => {
    const fields = [
      {
        key: "employee",
        label: "اسم الموظف",
        type: "text" as const,
        required: true,
      },
      {
        key: "department",
        label: "الجهة",
        type: "select" as const,
        required: false,
        options: [{ value: "option_1", label: "الإدارة العامة" }],
      },
    ];

    expect(
      normalizeTemplateFieldValues(fields, {
        employee: "أحمد محمد",
        department: "option_1",
      })
    ).toEqual({
      employee: "أحمد محمد",
      department: "الإدارة العامة",
    });
  });
});
