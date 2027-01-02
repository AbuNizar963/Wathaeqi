/**
 * Document Studio domain contract.
 *
 * Templates are reusable definitions; issued documents are immutable snapshots
 * of a template revision plus the values supplied when the document was made.
 * Ownership is resolved from the authenticated Appwrite session and enforced
 * by the server; clients never choose another owner's identity.
 */

import type { DocumentTypographySettings } from "./features/platform-settings/platformDocumentSettings";

export type DocumentTemplateFieldType =
  "text" | "multiline" | "date" | "number" | "select";

export interface DocumentTemplateFieldOption {
  value: string;
  label: string;
}

export interface DocumentTemplateField {
  /** Stable key used by template content placeholders, e.g. employee_name. */
  key: string;
  label: string;
  type: DocumentTemplateFieldType;
  required: boolean;
  maxLength?: number;
  options?: DocumentTemplateFieldOption[];
  defaultValue?: string;
}

export interface DocumentTemplate {
  id: string;
  ownerId: string;
  title: string;
  description: string | null;
  category: string;
  /** TipTap JSON document, not HTML supplied by an untrusted client. */
  content: Record<string, unknown>;
  fields: DocumentTemplateField[];
  revision: number;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface DocumentVersionSnapshot {
  version: number;
  savedAt: string;
  savedByUserId: string;
  title: string;
  category: string;
  subject: string;
  content: Record<string, unknown>;
  fieldValues: Record<string, string>;
  documentDate: string;
  templateId: string | null;
  templateRevision: number | null;
  templateFieldsSnapshot: DocumentTemplateField[];
  documentTypography?: DocumentTypographySettings | null;
}

export interface DocumentVersionSummary {
  version: number;
  savedAt: string;
  savedByUserId: string;
  title: string;
}

export interface OfficialDocument {
  id: string;
  ownerId: string;
  organizationId: string | null;
  templateId: string | null;
  templateRevision: number | null;
  templateFieldsSnapshot: DocumentTemplateField[];
  /** Per-document typography; null means use platform settings. */
  documentTypography?: DocumentTypographySettings | null;
  title: string;
  category: string;
  subject: string;
  /** Canonical editor document snapshot. */
  content: Record<string, unknown>;
  fieldValues: Record<string, string>;
  serialNumber: number;
  serialCode: string;
  documentDate: string;
  status: "draft" | "issued" | "archived";
  /** Present when the document was uploaded as a binary file. */
  file: UploadedDocumentFile | null;
  createdAt: string;
  updatedAt: string;
  issuedAt: string | null;
  archivedAt: string | null;
  /**
   * Server-only creation idempotency key (never sent to clients). Present
   * only on documents created through the idempotent create path.
   */
  creationIdempotencyKey?: string;
}

const LEGACY_STARTER_DRAFT_HTML =
  "<h2>بسم الله الرحمن الرحيم</h2><p>العدد: ....................</p><p>التاريخ: .... / .... / ........</p><p><strong>إلى /</strong> ................................................</p><p><strong>الموضوع /</strong> ............................................</p><p>تحية طيبة...</p><p>يرجى التفضل بالاطلاع واتخاذ ما يلزم بشأن الموضوع أعلاه، مع التقدير.</p><p>وتفضلوا بقبول فائق الاحترام.</p><p><strong>التوقيع:</strong> ............................</p>";

/**
 * Identifies the legacy starter drafts that were provisioned as examples.
 * These records remain stored for audit/data preservation, but are not user
 * documents and must not appear in the document workspace.
 */
type LegacyStarterDraftCandidate = Pick<
  OfficialDocument,
  | "title"
  | "category"
  | "status"
  | "serialNumber"
  | "serialCode"
  | "templateId"
  | "templateRevision"
  | "content"
> & {
  file: unknown;
};

export function isLegacyStarterDraft(
  document: LegacyStarterDraftCandidate
): boolean {
  return (
    document.title === "كتاب رسمي جديد" &&
    document.category === "مسودة" &&
    document.status === "draft" &&
    document.serialNumber === 0 &&
    document.serialCode === "" &&
    document.file === null &&
    document.templateId === null &&
    document.templateRevision === null &&
    document.content.type === "legacy-html" &&
    document.content.html === LEGACY_STARTER_DRAFT_HTML
  );
}

/** A binary source file attached to an official document (Word, PDF, image). */
export interface UploadedDocumentFile {
  storageKey: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  pageCount: number;
}

const TEMPLATE_CONTENT_FORMAT = "wathaeqi-template-v1";
const DOCUMENT_CONTENT_FORMAT = "wathaeqi-document-v1";

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}
function decodeUploadedFile(value: unknown): UploadedDocumentFile | null {
  if (!isRecord(value)) return null;
  const storageKey =
    typeof value.storageKey === "string" ? value.storageKey.trim() : "";
  const fileName =
    typeof value.fileName === "string" ? value.fileName.trim() : "";
  const mimeType =
    typeof value.mimeType === "string" ? value.mimeType.trim() : "";
  const sizeBytes =
    typeof value.sizeBytes === "number" && Number.isSafeInteger(value.sizeBytes)
      ? value.sizeBytes
      : 0;
  const pageCount =
    typeof value.pageCount === "number" && Number.isSafeInteger(value.pageCount)
      ? value.pageCount
      : 0;
  if (!storageKey || !fileName || sizeBytes < 1) return null;
  return {
    storageKey,
    fileName,
    mimeType: mimeType || "application/octet-stream",
    sizeBytes,
    pageCount: Math.max(0, pageCount),
  };
}

function parseStoredContent(raw: unknown): unknown {
  if (typeof raw !== "string") return raw;
  try {
    return JSON.parse(raw) as unknown;
  } catch {
    return raw;
  }
}

function emptyEditorDocument(): Record<string, unknown> {
  return {
    type: "doc",
    content: [{ type: "paragraph" }],
  };
}

function preserveLegacyContent(raw: string): Record<string, unknown> {
  return raw.trimStart().startsWith("<")
    ? { type: "legacy-html", html: raw }
    : { type: "legacy-text", text: raw };
}

export interface DecodedTemplateContent {
  content: Record<string, unknown>;
  description: string | null;
  fields: DocumentTemplateField[];
  revision: number;
  isActive: boolean;
}

/**
 * The Appwrite templates table has a single longtext content column. Keep the
 * editor JSON and template metadata together there rather than mutating the
 * live table schema. Legacy HTML is returned losslessly for client conversion.
 */
export function encodeTemplateStorageContent(
  template: Pick<
    DocumentTemplate,
    "content" | "description" | "fields" | "revision" | "isActive"
  >
): string {
  return JSON.stringify({
    format: TEMPLATE_CONTENT_FORMAT,
    editor: template.content,
    description: template.description,
    fields: template.fields,
    revision: template.revision,
    isActive: template.isActive,
  });
}

export function decodeTemplateStorageContent(
  raw: unknown
): DecodedTemplateContent {
  const parsed = parseStoredContent(raw);
  if (
    isRecord(parsed) &&
    parsed.format === TEMPLATE_CONTENT_FORMAT &&
    isRecord(parsed.editor)
  ) {
    return {
      content: parsed.editor,
      description:
        typeof parsed.description === "string" ? parsed.description : null,
      fields: Array.isArray(parsed.fields)
        ? (parsed.fields as DocumentTemplateField[])
        : [],
      revision:
        typeof parsed.revision === "number" &&
        Number.isSafeInteger(parsed.revision)
          ? parsed.revision
          : 1,
      isActive: parsed.isActive !== false,
    };
  }

  if (isRecord(parsed)) {
    return {
      content: parsed,
      description: null,
      fields: [],
      revision: 1,
      isActive: true,
    };
  }

  if (typeof parsed === "string" && parsed.length > 0) {
    return {
      content: preserveLegacyContent(parsed),
      description: null,
      fields: [],
      revision: 1,
      isActive: true,
    };
  }

  return {
    content: emptyEditorDocument(),
    description: null,
    fields: [],
    revision: 1,
    isActive: true,
  };
}

export interface DecodedOfficialDocumentContent {
  versions: DocumentVersionSnapshot[];
  content: Record<string, unknown>;
  organizationId: string | null;
  templateFieldsSnapshot: DocumentTemplateField[];
  subject: string;
  fieldValues: Record<string, string>;
  serialNumber: number;
  serialCode: string;
  documentDate: string;
  status: OfficialDocument["status"];
  file: UploadedDocumentFile | null;
  templateId: string | null;
  templateRevision: number | null;
  documentTypography?: DocumentTypographySettings | null;
  issuedAt: string | null;
  archivedAt: string | null;
  /**
   * Client-generated key stored only at creation time so a retried create
   * after a lost response returns the same document instead of a duplicate.
   * Absent on documents created before idempotent creation existed.
   */
  creationIdempotencyKey?: string;
}

/**
 * The existing Appwrite documents table stores legacy HTML in its content
 * column. New records use a versioned envelope in that same column; reads
 * preserve legacy HTML without rewriting or migrating existing rows.
 */
export function encodeOfficialDocumentStorageContent(
  document: Pick<
    OfficialDocument,
    | "content"
    | "organizationId"
    | "templateFieldsSnapshot"
    | "subject"
    | "fieldValues"
    | "serialNumber"
    | "serialCode"
    | "documentDate"
    | "status"
    | "file"
    | "templateId"
    | "templateRevision"
    | "documentTypography"
    | "issuedAt"
    | "archivedAt"
    | "creationIdempotencyKey"
  >,
  versions: readonly DocumentVersionSnapshot[] = []
): string {
  return JSON.stringify({
    format: DOCUMENT_CONTENT_FORMAT,
    editor: document.content,
    organizationId: document.organizationId,
    templateFieldsSnapshot: document.templateFieldsSnapshot,
    subject: document.subject,
    fieldValues: document.fieldValues,
    serialNumber: document.serialNumber,
    serialCode: document.serialCode,
    documentDate: document.documentDate,
    status: document.status,
    file: document.file,
    templateId: document.templateId,
    templateRevision: document.templateRevision,
    documentTypography: document.documentTypography,
    issuedAt: document.issuedAt,
    archivedAt: document.archivedAt,
    ...(typeof document.creationIdempotencyKey === "string" &&
    document.creationIdempotencyKey.trim().length > 0
      ? { creationIdempotencyKey: document.creationIdempotencyKey }
      : {}),
    versions: versions.slice(-20),
  });
}

function isDocumentVersionSnapshot(
  value: unknown
): value is DocumentVersionSnapshot {
  if (!isRecord(value)) return false;
  return (
    typeof value.version === "number" &&
    Number.isSafeInteger(value.version) &&
    value.version > 0 &&
    typeof value.savedAt === "string" &&
    typeof value.savedByUserId === "string" &&
    typeof value.title === "string" &&
    typeof value.category === "string" &&
    typeof value.subject === "string" &&
    isRecord(value.content) &&
    isRecord(value.fieldValues) &&
    typeof value.documentDate === "string" &&
    (typeof value.templateId === "string" || value.templateId === null) &&
    (typeof value.templateRevision === "number" ||
      value.templateRevision === null) &&
    Array.isArray(value.templateFieldsSnapshot)
  );
}

export function decodeOfficialDocumentStorageContent(
  raw: unknown,
  fallbackDocumentDate: string
): DecodedOfficialDocumentContent {
  const parsed = parseStoredContent(raw);
  if (
    isRecord(parsed) &&
    parsed.format === DOCUMENT_CONTENT_FORMAT &&
    isRecord(parsed.editor)
  ) {
    const status =
      parsed.status === "issued" || parsed.status === "archived"
        ? parsed.status
        : "draft";
    const versions = Array.isArray(parsed.versions)
      ? parsed.versions.filter(isDocumentVersionSnapshot).slice(-20)
      : [];
    return {
      versions,
      content: parsed.editor,
      organizationId:
        typeof parsed.organizationId === "string"
          ? parsed.organizationId
          : null,
      templateFieldsSnapshot: Array.isArray(parsed.templateFieldsSnapshot)
        ? (parsed.templateFieldsSnapshot as DocumentTemplateField[])
        : [],
      subject: typeof parsed.subject === "string" ? parsed.subject : "",
      fieldValues: isRecord(parsed.fieldValues)
        ? Object.fromEntries(
            Object.entries(parsed.fieldValues).map(([key, value]) => [
              key,
              typeof value === "string" ? value : String(value ?? ""),
            ])
          )
        : {},
      serialNumber:
        typeof parsed.serialNumber === "number" &&
        Number.isSafeInteger(parsed.serialNumber)
          ? parsed.serialNumber
          : 0,
      serialCode:
        typeof parsed.serialCode === "string" ? parsed.serialCode : "",
      documentDate:
        typeof parsed.documentDate === "string"
          ? parsed.documentDate
          : fallbackDocumentDate,
      status,
      file: decodeUploadedFile(parsed.file),
      templateId:
        typeof parsed.templateId === "string" ? parsed.templateId : null,
      templateRevision:
        typeof parsed.templateRevision === "number" &&
        Number.isSafeInteger(parsed.templateRevision)
          ? parsed.templateRevision
          : null,
      ...(isRecord(parsed.documentTypography) ||
      parsed.documentTypography === null
        ? {
            documentTypography: isRecord(parsed.documentTypography)
              ? (parsed.documentTypography as DocumentTypographySettings)
              : null,
          }
        : {}),
      issuedAt: typeof parsed.issuedAt === "string" ? parsed.issuedAt : null,
      archivedAt:
        typeof parsed.archivedAt === "string" ? parsed.archivedAt : null,
      ...(typeof parsed.creationIdempotencyKey === "string" &&
      parsed.creationIdempotencyKey.trim().length > 0
        ? { creationIdempotencyKey: parsed.creationIdempotencyKey }
        : {}),
    };
  }

  return {
    versions: [],
    content: isRecord(parsed)
      ? parsed
      : typeof parsed === "string" && parsed.length > 0
        ? preserveLegacyContent(parsed)
        : emptyEditorDocument(),
    organizationId: null,
    templateFieldsSnapshot: [],
    subject: "",
    fieldValues: {},
    serialNumber: 0,
    serialCode: "",
    documentDate: fallbackDocumentDate,
    status: "draft",
    file: null,
    templateId: null,
    templateRevision: null,
    issuedAt: null,
    archivedAt: null,
  };
}

export interface DocumentTemplateValidationIssue {
  fieldKey: string;
  message: string;
}

/**
 * Client-side convenience validation only. The server must repeat all checks
 * and enforce owner access before persisting template/document data.
 */
export function validateTemplateFieldValues(
  fields: readonly DocumentTemplateField[],
  values: Readonly<Record<string, string>>
): DocumentTemplateValidationIssue[] {
  const issues: DocumentTemplateValidationIssue[] = [];

  for (const field of fields) {
    const value = values[field.key] ?? "";
    if (field.required && value.trim().length === 0) {
      issues.push({
        fieldKey: field.key,
        message: `الحقل «${field.label}» مطلوب.`,
      });
    }
    if (field.maxLength !== undefined && value.length > field.maxLength) {
      issues.push({
        fieldKey: field.key,
        message: `يجب ألا يتجاوز «${field.label}» ${field.maxLength} حرفاً.`,
      });
    }
    if (field.type === "select" && value.length > 0) {
      const options = field.options ?? [];
      const isAllowed = options.some(option => option.value === value);
      if (!isAllowed) {
        issues.push({
          fieldKey: field.key,
          message: `القيمة المحددة للحقل «${field.label}» غير صالحة.`,
        });
      }
    }
  }

  return issues;
}
