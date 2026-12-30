import type {
  DocumentTemplateField,
  OfficialDocument,
} from "../../../../shared/documentStudio";

type DocumentForm = Pick<
  OfficialDocument,
  | "title"
  | "category"
  | "subject"
  | "content"
  | "fieldValues"
  | "templateId"
  | "templateRevision"
  | "documentTypography"
> & { documentDate: string };

type SavedDocument = Pick<OfficialDocument, keyof DocumentForm>;

/**
 * A whitespace-only document number is an intentional handwritten placeholder.
 * Keep normal values trimmed as before, while preserving the explicit marker.
 */
export function makeDocumentNumber(value: string): string {
  if (value.length > 0 && !value.trim()) return " ";
  return value.trim();
}

/**
 * Prefer an assigned serial code, but retain the saved manual placeholder
 * whenever the document has no generated serial code yet.
 */
export function resolveDisplayedDocumentNumber(
  subject: string,
  serialCode: string
): string {
  return serialCode.trim() ? serialCode : makeDocumentNumber(subject);
}

/**
 * Restore the saved number field without collapsing its intentional
 * whitespace-only placeholder when a draft is reopened.
 */
export function restoreDocumentNumberInputValue(value: string): string {
  return value.length > 0 && !value.trim() ? " " : value;
}

/**
 * Restore a saved date into the editor without losing the intentional
 * whitespace-only placeholder used to keep the date row visible.
 */
export function restoreDocumentDateInputValue(value: string): string {
  if (value.length > 0 && !value.trim()) return " ";
  const handwrittenDate = value.match(/^\s*\/\s*\/\s*(\d{4})$/u);
  if (handwrittenDate) return `  /  /${handwrittenDate[1]}`;
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return "";
  return date.toISOString().slice(0, 10);
}

/** Return only a complete ISO date for the native date-picker control. */
export function documentDatePickerValue(value: string): string {
  const parsed = parseDocumentDate(value);
  return parsed && /^\\d{4}-\\d{2}-\\d{2}T/u.test(parsed)
    ? parsed.slice(0, 10)
    : "";
}

export function parseDocumentDate(value: string): string | null {
  const normalized = value
    .trim()
    .replace(/[٠-٩]/gu, digit => String("٠١٢٣٤٥٦٧٨٩".indexOf(digit)))
    .replace(/[۰-۹]/gu, digit => String("۰۱۲۳۴۵۶۷۸۹".indexOf(digit)));
  if (!normalized) return null;

  // An intentionally incomplete date keeps the year visible so the day and
  // month can be filled in by hand after the document is printed.
  const handwrittenDate = normalized.match(/^\/\s*\/\s*(\d{4})$/u);
  if (handwrittenDate) return `  /  /${handwrittenDate[1]}`;

  // Accept common date separators, including spaces typed on mobile keyboards.
  const parts = normalized.split(/[\/\s-]+/u);
  let isoValue = normalized;
  if (parts.length === 3 && parts.every(part => /^\d+$/.test(part))) {
    const [first, second, third] = parts;
    isoValue =
      first.length === 4
        ? `${first}-${second.padStart(2, "0")}-${third.padStart(2, "0")}`
        : `${third.padStart(4, "0")}-${second.padStart(2, "0")}-${first.padStart(2, "0")}`;
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(isoValue)) return null;
  const date = new Date(`${isoValue}T12:00:00.000Z`);
  if (!Number.isFinite(date.getTime())) return null;
  const iso = date.toISOString();
  return iso.slice(0, 10) === isoValue ? iso : null;
}

export function isDocumentFormDirty(
  saved: SavedDocument,
  form: DocumentForm
): boolean {
  const savedDate = restoreDocumentDateInputValue(saved.documentDate);
  return (
    saved.title !== form.title ||
    saved.category !== form.category ||
    saved.subject !== form.subject ||
    savedDate !== form.documentDate ||
    saved.templateId !== form.templateId ||
    saved.templateRevision !== form.templateRevision ||
    JSON.stringify(saved.content) !== JSON.stringify(form.content) ||
    JSON.stringify(saved.fieldValues) !== JSON.stringify(form.fieldValues) ||
    JSON.stringify(saved.documentTypography) !==
      JSON.stringify(form.documentTypography)
  );
}

export function missingRequiredTemplateFields(
  fields: readonly DocumentTemplateField[],
  values: Readonly<Record<string, string>>
): DocumentTemplateField[] {
  return fields.filter(
    field => field.required && !(values[field.key] ?? "").trim()
  );
}

export function normalizeTemplateFieldValues(
  fields: readonly DocumentTemplateField[],
  values: Readonly<Record<string, string>>
): Record<string, string> {
  const normalized = { ...values };
  for (const field of fields) {
    const value = normalized[field.key] ?? field.defaultValue ?? "";
    if (field.type !== "select") continue;
    normalized[field.key] =
      field.options?.find(option => option.value === value)?.label ?? value;
  }
  return normalized;
}
