import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { authenticatedProcedure, router } from "../../_core/ownerTrpc";
import { getRequestAuditContext } from "../../auditContext";
import { resolveOrganizationScope } from "../organizations/organizationAccess";
import { writeAuditLog } from "../audit/appwriteAuditRepository";
import {
  allocateDocumentOrganizationSerialNumber,
  getDocumentOrganizationSettings,
} from "./documentOrganizationRepository";
import { localizeDigits, normalizeNumberSystem } from "@shared/numberSystem";
import { validateTemplateFieldValues } from "../../../shared/documentStudio";
import {
  MAX_DOCUMENT_FONT_SIZE_PT,
  MAX_RECIPIENT_FONT_SIZE_PT,
  MAX_SIGNATURE_FONT_SIZE_PT,
  MAX_HEADER_FONT_SIZE_PT,
  MAX_DOCUMENT_MARGIN_MM,
  MAX_GUTTER_MM,
  MAX_PAGE_MARGIN_MM,
  MIN_FRAME_WIDTH_PT,
  MAX_FRAME_WIDTH_PT,
  isDocumentFrameStyle,
} from "../../../shared/features/platform-settings/platformDocumentSettings";
import type {
  DocumentTemplateField,
  OfficialDocument,
  UploadedDocumentFile,
} from "../../../shared/documentStudio";
import {
  DocumentStudioConflictError,
  archiveOfficialDocument,
  createDocumentTemplate,
  createOfficialDocument,
  deactivateDocumentTemplate,
  deleteOfficialDocument,
  findOfficialDocumentByCreationKey,
  getDocumentTemplate,
  getOfficialDocument,
  issueOfficialDocument,
  listDocumentTemplates,
  listOfficialDocumentVersions,
  restoreOfficialDocumentVersion,
  listOfficialDocuments,
  updateDocumentTemplate,
  updateOfficialDocument,
} from "./documentStudioRepository";
import { getStorageProvider } from "../../_core/storageProvider";
import {
  getAllowedDocumentMimeType,
  isValidDocumentFile,
  isSafeDocumentStorageKey,
  MAX_DOCUMENT_UPLOAD_BYTES,
} from "./documentUploadValidation";

async function recordAuditEvent(
  entry: Parameters<typeof writeAuditLog>[0],
  operation: string
): Promise<boolean> {
  try {
    await writeAuditLog(entry);
    return true;
  } catch (error) {
    console.error("Document Studio audit log failed", { operation, error });
    return false;
  }
}

function isEditorNode(value: unknown, depth = 0): boolean {
  if (
    depth > 100 ||
    !value ||
    typeof value !== "object" ||
    Array.isArray(value)
  ) {
    return false;
  }
  const node = value as Record<string, unknown>;
  if (typeof node.type !== "string" || node.type.length === 0) return false;
  if (node.type === "text" && typeof node.text !== "string") return false;
  if (node.content === undefined) return true;
  return (
    Array.isArray(node.content) &&
    node.content.every(child => isEditorNode(child, depth + 1))
  );
}

const editorDocumentSchema = z
  .record(z.string(), z.unknown())
  .refine(
    value =>
      (value.type === "doc" &&
        Array.isArray(value.content) &&
        value.content.every(child => isEditorNode(child))) ||
      (value.type === "legacy-text" && typeof value.text === "string") ||
      (value.type === "legacy-html" && typeof value.html === "string"),
    "محتوى المحرر غير صالح"
  );

const templateFieldOptionSchema = z.object({
  value: z.string().trim().min(1).max(120),
  label: z.string().trim().min(1).max(160),
});

const templateFieldSchema = z.object({
  key: z.string().regex(/^[a-z][a-z0-9_]{0,63}$/),
  label: z.string().trim().min(1).max(160),
  type: z.enum(["text", "multiline", "date", "number", "select"]),
  required: z.boolean(),
  maxLength: z.number().int().min(1).max(10000).optional(),
  options: z.array(templateFieldOptionSchema).max(100).optional(),
  defaultValue: z.string().max(10000).optional(),
});

const templateFieldsSchema = z
  .array(templateFieldSchema)
  .max(50)
  .superRefine((fields, context) => {
    const keys = new Set<string>();
    fields.forEach((field, index) => {
      if (keys.has(field.key)) {
        context.addIssue({
          code: z.ZodIssueCode.custom,
          path: [index, "key"],
          message: "مفتاح الحقل مكرر",
        });
      }
      keys.add(field.key);
      if (field.type === "select" && !field.options?.length) {
        context.addIssue({
          code: z.ZodIssueCode.custom,
          path: [index, "options"],
          message: "يجب تحديد خيارات الحقل",
        });
      }
    });
  });

const templateWriteSchema = z.object({
  title: z.string().trim().min(1).max(256),
  category: z.string().trim().min(1).max(100),
  description: z.string().trim().max(2000).nullable().optional(),
  content: editorDocumentSchema,
  fields: templateFieldsSchema,
});

const fieldValuesSchema = z.record(
  z.string().regex(/^[a-z][a-z0-9_]{0,63}$/),
  z.string().max(10000)
);

const documentTypographySchema = z
  .object({
    documentFontFamily: z.enum([
      "Amiri",
      "Aref Ruqaa",
      "IBM Plex Sans Arabic",
      "Noto Naskh Arabic",
      "Cairo",
      "Arial",
      "Tahoma",
      "Traditional Arabic",
      "Times New Roman",
    ]),
    documentFontSizePt: z.number().min(9).max(MAX_DOCUMENT_FONT_SIZE_PT),
    documentFontWeight: z.union([
      z.literal(400),
      z.literal(500),
      z.literal(600),
      z.literal(700),
      z.literal(800),
    ]),
    documentLineSpacing: z
      .union([
        z.literal(1),
        z.literal(1.15),
        z.literal(1.5),
        z.literal(2),
        z.literal(2.5),
        z.literal(3),
      ])
      .optional(),
    documentFontColor: z.string().regex(/^#[0-9A-Fa-f]{6}$/),
    recipientFontFamily: z.enum([
      "Amiri",
      "Aref Ruqaa",
      "IBM Plex Sans Arabic",
      "Noto Naskh Arabic",
      "Cairo",
      "Arial",
      "Tahoma",
      "Traditional Arabic",
      "Times New Roman",
    ]),
    recipientFontSizePt: z.number().min(9).max(MAX_RECIPIENT_FONT_SIZE_PT),
    recipientFontWeight: z.number().int().min(400).max(800),
    recipientFontColor: z.string().regex(/^#[0-9A-Fa-f]{6}$/),
    signatureFontFamily: z.enum([
      "Amiri",
      "Aref Ruqaa",
      "IBM Plex Sans Arabic",
      "Noto Naskh Arabic",
      "Cairo",
      "Arial",
      "Tahoma",
      "Traditional Arabic",
      "Times New Roman",
    ]),
    signatureFontSizePt: z.number().min(9).max(MAX_SIGNATURE_FONT_SIZE_PT),
    signatureFontWeight: z.number().int().min(400).max(800),
    signatureFontColor: z.string().regex(/^#[0-9A-Fa-f]{6}$/),
    headerFontFamily: z.enum([
      "Amiri",
      "Aref Ruqaa",
      "IBM Plex Sans Arabic",
      "Noto Naskh Arabic",
      "Cairo",
      "Arial",
      "Tahoma",
      "Traditional Arabic",
      "Times New Roman",
    ]),
    headerFontSizePt: z.number().min(8).max(MAX_HEADER_FONT_SIZE_PT),
    headerFontWeight: z.number().int().min(400).max(800),
    headerFontColor: z.string().regex(/^#[0-9A-Fa-f]{6}$/),
    pageSetup: z
      .object({
        pageSize: z.enum(["A4", "A5", "A3", "Letter", "Legal"]),
        orientation: z.enum(["portrait", "landscape"]),
        mirrorMargins: z.boolean(),
        differentFirstPage: z.boolean(),
        showPageNumbers: z.boolean(),
        pageNumberFormat: z.enum([
          "arabic",
          "roman-lower",
          "roman-upper",
          "none",
        ]),
        pageNumberStart: z.number().int().min(0).max(999),
        headerDistanceMm: z.number().min(0).max(35),
        footerDistanceMm: z.number().min(0).max(35),
        // Word binding gutter; optional for documents saved before it existed.
        gutterMm: z.number().min(0).max(MAX_GUTTER_MM).default(0),
        showRuler: z.boolean(),
        showGrid: z.boolean(),
      })
      .optional(),
    // Optional per-document margins from the Word Page Setup panel.
    // Absent on legacy documents, which keep the platform margins.
    // Per-document values live in JSON (no Appwrite column bound), so they
    // allow up to 60mm to cover the Word "Wide" preset (50.8mm).
    pageMarginTopMm: z.number().min(0).max(MAX_DOCUMENT_MARGIN_MM).optional(),
    pageMarginRightMm: z.number().min(0).max(MAX_DOCUMENT_MARGIN_MM).optional(),
    pageMarginBottomMm: z
      .number()
      .min(0)
      .max(MAX_DOCUMENT_MARGIN_MM)
      .optional(),
    pageMarginLeftMm: z.number().min(0).max(MAX_DOCUMENT_MARGIN_MM).optional(),
    // Optional per-document page-border overrides (frame-to-text and
    // frame-to-page distances). Absent fields keep the platform values.
    frameStyle: z
      .string()
      .refine(isDocumentFrameStyle, "قيمة نمط إطار غير صالحة")
      .optional(),
    framePosition: z.enum(["edge", "text"]).optional(),
    frameOffsetTopMm: z.number().min(0).max(MAX_PAGE_MARGIN_MM).optional(),
    frameOffsetRightMm: z.number().min(0).max(MAX_PAGE_MARGIN_MM).optional(),
    frameOffsetBottomMm: z.number().min(0).max(MAX_PAGE_MARGIN_MM).optional(),
    frameOffsetLeftMm: z.number().min(0).max(MAX_PAGE_MARGIN_MM).optional(),
    frameColor: z
      .string()
      .regex(/^#[0-9A-Fa-f]{6}$/)
      .optional(),
    frameWidthPt: z
      .number()
      .min(MIN_FRAME_WIDTH_PT)
      .max(MAX_FRAME_WIDTH_PT)
      .optional(),
  })
  .nullable()
  .optional();

const PARTIAL_DOCUMENT_DATE_PATTERN =
  /^(?:\s*\/\s*\/\s*[0-9٠-٩۰-۹]{4}\s*|\s*[0-9٠-٩۰-۹]{4}\s*\/\s*\/\s*)$/u;

const documentWriteSchema = z.object({
  title: z.string().trim().min(1).max(256),
  category: z.string().trim().min(1).max(100),
  subject: z
    .string()
    .max(256)
    .transform(value =>
      value.length > 0 && !value.trim() ? " " : value.trim()
    )
    .default(""),
  content: editorDocumentSchema,
  fieldValues: fieldValuesSchema.default({}),
  documentDate: z
    .union([
      z.string().datetime(),
      z.string().regex(PARTIAL_DOCUMENT_DATE_PATTERN),
      z.literal(" "),
    ])
    .optional(),
  templateId: z.string().min(1).max(36).nullable().optional(),
  templateRevision: z.number().int().positive().nullable().optional(),
  documentTypography: documentTypographySchema,
  /**
   * Optional client-generated key for idempotent creation. The client keeps
   * one key per unsaved draft and reuses it on retries so a lost response
   * cannot create a duplicate document.
   */
  creationIdempotencyKey: z.string().trim().min(8).max(120).optional(),
});

function throwIfNotFound(message: string): never {
  throw new TRPCError({ code: "NOT_FOUND", message });
}

async function assertDocumentOrganizationAccess(
  user: Parameters<typeof resolveOrganizationScope>[0],
  document: Pick<OfficialDocument, "organizationId">
): Promise<void> {
  const scope = await resolveOrganizationScope(user);
  if (
    document.organizationId &&
    document.organizationId !== scope.organizationId
  ) {
    throwIfNotFound("الوثيقة غير موجودة");
  }
}

type ClientDocument = Omit<OfficialDocument, "file"> & {
  file: Omit<UploadedDocumentFile, "storageKey"> | null;
};

function toClientDocument(document: OfficialDocument): ClientDocument {
  const { file, creationIdempotencyKey: _creationKey, ...rest } = document;
  if (!file) return { ...rest, file: null };
  const { storageKey: _storageKey, ...publicFile } = file;
  return { ...rest, file: publicFile };
}

function throwConflict(error: unknown): never {
  if (error instanceof DocumentStudioConflictError) {
    throw new TRPCError({ code: "CONFLICT", message: error.message });
  }
  throw error;
}

function assertTemplateFieldValues(
  fields: Parameters<typeof validateTemplateFieldValues>[0],
  values: Record<string, string>
): void {
  const issues = validateTemplateFieldValues(fields, values);
  if (issues.length > 0) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: issues.map(issue => issue.message).join(" "),
    });
  }
}

async function resolveTemplateSnapshot(
  ownerId: string,
  templateId: string | null | undefined,
  requestedRevision: number | null | undefined,
  fieldValues: Record<string, string>
): Promise<{
  templateId: string | null;
  templateRevision: number | null;
  templateFieldsSnapshot: DocumentTemplateField[];
}> {
  if (!templateId) {
    return {
      templateId: null,
      templateRevision: null,
      templateFieldsSnapshot: [],
    };
  }

  const template = await getDocumentTemplate(ownerId, templateId);
  if (!template || !template.isActive) {
    throw new TRPCError({
      code: "NOT_FOUND",
      message: "النموذج غير موجود أو غير متاح",
    });
  }
  if (
    requestedRevision !== undefined &&
    requestedRevision !== null &&
    requestedRevision !== template.revision
  ) {
    throw new TRPCError({
      code: "CONFLICT",
      message: "تم تحديث النموذج. اختر النسخة الحالية قبل إنشاء الوثيقة.",
    });
  }
  assertTemplateFieldValues(template.fields, fieldValues);
  return {
    templateId: template.id,
    templateRevision: template.revision,
    templateFieldsSnapshot: template.fields,
  };
}

export const documentStudioRouter = router({
  getLetterheadSettings: authenticatedProcedure
    .input(
      z.object({
        organizationId: z.string().min(1).max(36).optional(),
      })
    )
    .query(async ({ ctx, input }) => {
      const scope = await resolveOrganizationScope(ctx.user);
      const organizationId = input.organizationId ?? scope.organizationId;
      if (organizationId !== scope.organizationId) {
        throw new TRPCError({
          code: "FORBIDDEN",
          message: "لا تملك صلاحية عرض ترويسة هذه الجهة.",
        });
      }

      const settings = await getDocumentOrganizationSettings(organizationId);
      if (!settings) return null;
      return {
        organizationId,
        departmentName: settings.departmentName,
        unitName: settings.unitName,
        unitChiefRank: settings.unitChiefRank,
        unitChiefName: settings.unitChiefName,
        logoUrl: settings.logoUrl,
        serialPrefix: settings.serialPrefix,
        numberSystem: settings.numberSystem,
        dateFormat: settings.dateFormat,
        timezone: settings.timezone,
      };
    }),
  listTemplates: authenticatedProcedure.query(async ({ ctx }) => {
    await resolveOrganizationScope(ctx.user);
    return listDocumentTemplates(ctx.user.authUserId);
  }),

  getTemplate: authenticatedProcedure
    .input(z.object({ id: z.string().min(1).max(36) }))
    .query(async ({ ctx, input }) => {
      await resolveOrganizationScope(ctx.user);
      const template = await getDocumentTemplate(ctx.user.authUserId, input.id);
      if (!template) throwIfNotFound("النموذج غير موجود");
      return template;
    }),

  createTemplate: authenticatedProcedure
    .input(templateWriteSchema)
    .mutation(async ({ ctx, input }) => {
      await resolveOrganizationScope(ctx.user);
      const saved = await createDocumentTemplate(ctx.user.authUserId, {
        ...input,
        description: input.description ?? null,
      });
      const auditLogRecorded = await recordAuditEvent(
        {
          ...getRequestAuditContext(ctx.req),
          actorUserId: ctx.user.id,
          actorName: ctx.user.name ?? ctx.user.email ?? "مستخدم",
          actorRole: ctx.user.role,
          action: "document.template.created",
          entityType: "document_template",
          entityId: saved.id,
          metadata: {
            title: saved.title,
            category: saved.category,
            revision: saved.revision,
          },
          afterState: {
            title: saved.title,
            category: saved.category,
            isActive: saved.isActive,
            revision: saved.revision,
          },
        },
        "Document template creation"
      );
      return { template: saved, auditLogRecorded };
    }),

  updateTemplate: authenticatedProcedure
    .input(
      templateWriteSchema.extend({
        id: z.string().min(1).max(36),
        expectedRevision: z.number().int().positive(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      await resolveOrganizationScope(ctx.user);
      const existing = await getDocumentTemplate(ctx.user.authUserId, input.id);
      if (!existing) throwIfNotFound("النموذج غير موجود");
      try {
        const saved = await updateDocumentTemplate(
          ctx.user.authUserId,
          input.id,
          input.expectedRevision,
          {
            title: input.title,
            category: input.category,
            description: input.description ?? null,
            content: input.content,
            fields: input.fields,
          }
        );
        if (!saved) throwIfNotFound("النموذج غير موجود");
        const auditLogRecorded = await recordAuditEvent(
          {
            ...getRequestAuditContext(ctx.req),
            actorUserId: ctx.user.id,
            actorName: ctx.user.name ?? ctx.user.email ?? "مستخدم",
            actorRole: ctx.user.role,
            action: "document.template.updated",
            entityType: "document_template",
            entityId: saved.id,
            metadata: {
              title: saved.title,
              category: saved.category,
              revision: saved.revision,
            },
            beforeState: {
              title: existing.title,
              category: existing.category,
              isActive: existing.isActive,
              revision: existing.revision,
            },
            afterState: {
              title: saved.title,
              category: saved.category,
              isActive: saved.isActive,
              revision: saved.revision,
            },
          },
          "Document template update"
        );
        return { template: saved, auditLogRecorded };
      } catch (error) {
        throwConflict(error);
      }
    }),

  deactivateTemplate: authenticatedProcedure
    .input(
      z.object({
        id: z.string().min(1).max(36),
        expectedRevision: z.number().int().positive(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      await resolveOrganizationScope(ctx.user);
      const existing = await getDocumentTemplate(ctx.user.authUserId, input.id);
      if (!existing) throwIfNotFound("النموذج غير موجود");
      try {
        const saved = await deactivateDocumentTemplate(
          ctx.user.authUserId,
          input.id,
          input.expectedRevision
        );
        if (!saved) throwIfNotFound("النموذج غير موجود");
        const auditLogRecorded = await recordAuditEvent(
          {
            ...getRequestAuditContext(ctx.req),
            actorUserId: ctx.user.id,
            actorName: ctx.user.name ?? ctx.user.email ?? "مستخدم",
            actorRole: ctx.user.role,
            action: "document.template.deactivated",
            entityType: "document_template",
            entityId: saved.id,
            metadata: {
              title: saved.title,
              revision: saved.revision,
            },
            beforeState: {
              title: existing.title,
              isActive: existing.isActive,
              revision: existing.revision,
            },
            afterState: {
              title: saved.title,
              isActive: saved.isActive,
              revision: saved.revision,
            },
          },
          "Document template deactivation"
        );
        return { template: saved, auditLogRecorded };
      } catch (error) {
        throwConflict(error);
      }
    }),

  listDocuments: authenticatedProcedure.query(async ({ ctx }) => {
    const scope = await resolveOrganizationScope(ctx.user);
    const documents = await listOfficialDocuments(ctx.user.authUserId);
    return documents
      .filter(
        document =>
          !document.organizationId ||
          document.organizationId === scope.organizationId
      )
      .map(toClientDocument);
  }),

  getDocument: authenticatedProcedure
    .input(z.object({ id: z.string().min(1).max(36) }))
    .query(async ({ ctx, input }) => {
      const document = await getOfficialDocument(ctx.user.authUserId, input.id);
      if (!document) throwIfNotFound("الوثيقة غير موجودة");
      await assertDocumentOrganizationAccess(ctx.user, document);
      return toClientDocument(document);
    }),

  listDocumentVersions: authenticatedProcedure
    .input(z.object({ id: z.string().min(1).max(36) }))
    .query(async ({ ctx, input }) => {
      const document = await getOfficialDocument(ctx.user.authUserId, input.id);
      if (!document) throwIfNotFound("الوثيقة غير موجودة");
      await assertDocumentOrganizationAccess(ctx.user, document);
      const versions = await listOfficialDocumentVersions(
        ctx.user.authUserId,
        input.id
      );
      if (!versions) throwIfNotFound("الوثيقة غير موجودة");
      return versions;
    }),

  restoreDocumentVersion: authenticatedProcedure
    .input(
      z.object({
        id: z.string().min(1).max(36),
        version: z.number().int().positive(),
        expectedUpdatedAt: z.string().datetime(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      const existing = await getOfficialDocument(ctx.user.authUserId, input.id);
      if (!existing) throwIfNotFound("الوثيقة غير موجودة");
      await assertDocumentOrganizationAccess(ctx.user, existing);

      let restored: OfficialDocument | null;
      try {
        restored = await restoreOfficialDocumentVersion(
          ctx.user.authUserId,
          input.id,
          input.version,
          input.expectedUpdatedAt
        );
        if (!restored) throwIfNotFound("الوثيقة غير موجودة");
      } catch (error) {
        throwConflict(error);
      }

      const auditLogRecorded = await recordAuditEvent(
        {
          ...getRequestAuditContext(ctx.req),
          actorUserId: ctx.user.id,
          actorName: ctx.user.name ?? ctx.user.email ?? "مستخدم",
          actorRole: ctx.user.role,
          organizationId: restored.organizationId ?? undefined,
          action: "document.version.restored",
          entityType: "document",
          entityId: restored.id,
          metadata: { restoredVersion: input.version },
          beforeState: {
            title: existing.title,
            category: existing.category,
            updatedAt: existing.updatedAt,
          },
          afterState: {
            title: restored.title,
            category: restored.category,
            updatedAt: restored.updatedAt,
            restoredVersion: input.version,
          },
        },
        "Document version restore"
      );

      return { ...toClientDocument(restored), auditLogRecorded };
    }),

  createUploadedDocument: authenticatedProcedure
    .input(
      z.object({
        title: z.string().trim().min(1).max(256),
        category: z.string().trim().min(1).max(100).default("general"),
        subject: z
          .string()
          .max(256)
          .transform(value =>
            value.length > 0 && !value.trim() ? " " : value.trim()
          )
          .default(""),
        documentDate: z
          .union([
            z.string().datetime(),
            z.string().regex(PARTIAL_DOCUMENT_DATE_PATTERN),
            z.literal(" "),
          ])
          .optional(),
        storageKey: z.string().trim().min(1).max(512),
        fileName: z.string().trim().min(1).max(256),
        mimeType: z.string().trim().min(1).max(160),
        sizeBytes: z.number().int().positive().max(MAX_DOCUMENT_UPLOAD_BYTES),
        pageCount: z.number().int().min(0).max(5000),
      })
    )
    .mutation(async ({ ctx, input }) => {
      const scope = await resolveOrganizationScope(ctx.user);
      if (
        !isSafeDocumentStorageKey(
          input.storageKey,
          ctx.user.authUserId,
          input.fileName
        ) ||
        getAllowedDocumentMimeType(input.fileName) !== input.mimeType
      ) {
        throw new TRPCError({
          code: "FORBIDDEN",
          message: "بيانات الملف أو ملكيته غير صالحة",
        });
      }
      const storage = getStorageProvider();
      const info = await storage.getObjectInfo(input.storageKey);
      if (
        !Number.isSafeInteger(info.size) ||
        info.size !== input.sizeBytes ||
        info.size > MAX_DOCUMENT_UPLOAD_BYTES ||
        info.contentType !== input.mimeType
      ) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "حجم الملف المسجل لا يطابق الملف المرفوع",
        });
      }
      const stored = await storage.download(input.storageKey);
      if (
        stored.body.length !== input.sizeBytes ||
        !(await isValidDocumentFile(stored.body, input.fileName))
      ) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "محتوى الملف لا يطابق بياناته أو أنه تالف",
        });
      }
      const created = await createOfficialDocument(ctx.user.authUserId, {
        title: input.title,
        category: input.category,
        subject: input.subject,
        content: { type: "doc", content: [{ type: "paragraph" }] },
        fieldValues: {},
        documentDate: input.documentDate ?? "",
        organizationId: scope.organizationId,
        templateId: null,
        templateRevision: null,
        templateFieldsSnapshot: [],
        file: {
          storageKey: input.storageKey,
          fileName: input.fileName,
          mimeType: input.mimeType,
          sizeBytes: input.sizeBytes,
          pageCount: input.pageCount,
        },
      });
      const auditLogRecorded = await recordAuditEvent(
        {
          ...getRequestAuditContext(ctx.req),
          actorUserId: ctx.user.id,
          actorName: ctx.user.name ?? ctx.user.email ?? "مستخدم",
          actorRole: ctx.user.role,
          organizationId: scope.organizationId,
          action: "document.created",
          entityType: "document",
          entityId: created.id,
          metadata: {
            title: created.title,
            category: created.category,
            fileName: input.fileName,
            uploaded: true,
          },
          afterState: { status: created.status, title: created.title },
        },
        "Uploaded document creation"
      );
      return {
        document: toClientDocument(created),
        auditLogRecorded,
      };
    }),

  getFileUrl: authenticatedProcedure

    .input(z.object({ id: z.string().min(1).max(36) }))
    .query(async ({ ctx, input }) => {
      const document = await getOfficialDocument(ctx.user.authUserId, input.id);
      if (!document) throwIfNotFound("الوثيقة غير موجودة");
      await assertDocumentOrganizationAccess(ctx.user, document);
      if (!document.file) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "هذه الوثيقة لا تحتوي على ملف مرفوع",
        });
      }
      const url = await getStorageProvider().createSignedUrl(
        document.file.storageKey,
        300
      );
      return { url, expiresInSeconds: 300 as const };
    }),

  deleteDocument: authenticatedProcedure
    .input(z.object({ id: z.string().min(1).max(36) }))
    .mutation(async ({ ctx, input }) => {
      const existing = await getOfficialDocument(ctx.user.authUserId, input.id);
      if (!existing) throwIfNotFound("الوثيقة غير موجودة");
      await assertDocumentOrganizationAccess(ctx.user, existing);

      let removed: OfficialDocument | null;
      try {
        removed = await deleteOfficialDocument(ctx.user.authUserId, input.id);
      } catch (error) {
        throwConflict(error);
      }
      if (!removed) throwIfNotFound("الوثيقة غير موجودة");

      let fileCleanupSucceeded = true;
      if (removed.file) {
        const storage = getStorageProvider();
        if (!storage.remove) {
          fileCleanupSucceeded = false;
        } else {
          try {
            await storage.remove(removed.file.storageKey);
          } catch (error) {
            fileCleanupSucceeded = false;
            console.error("Document attachment cleanup failed", error);
          }
        }
      }

      let auditLogRecorded = true;
      try {
        await writeAuditLog({
          ...getRequestAuditContext(ctx.req),
          actorUserId: ctx.user.id,
          actorName: ctx.user.name ?? ctx.user.email ?? "مستخدم",
          actorRole: ctx.user.role,
          organizationId: removed.organizationId ?? undefined,
          action: "document.deleted",
          entityType: "document",
          entityId: removed.id,
          metadata: {
            title: removed.title,
            category: removed.category,
            fileName: removed.file?.fileName ?? null,
            fileCleanupSucceeded,
          },
          beforeState: {
            title: removed.title,
            status: removed.status,
          },
          afterState: { deleted: true },
        });
      } catch (error) {
        auditLogRecorded = false;
        console.error("Document deletion audit log failed", error);
      }

      return {
        success: true as const,
        auditLogRecorded,
        fileCleanupSucceeded,
      };
    }),

  createDocument: authenticatedProcedure
    .input(documentWriteSchema)
    .mutation(async ({ ctx, input }) => {
      const creationKey = input.creationIdempotencyKey?.trim() ?? "";
      if (creationKey) {
        const existing = await findOfficialDocumentByCreationKey(
          ctx.user.authUserId,
          creationKey
        );
        if (existing) {
          return {
            document: toClientDocument(existing),
            deduplicated: true as const,
          };
        }
      }
      const snapshot = await resolveTemplateSnapshot(
        ctx.user.authUserId,
        input.templateId,
        input.templateRevision,
        input.fieldValues
      );
      const scope = await resolveOrganizationScope(ctx.user);
      const saved = await createOfficialDocument(ctx.user.authUserId, {
        title: input.title,
        category: input.category,
        subject: input.subject,
        content: input.content,
        fieldValues: input.fieldValues,
        documentDate: input.documentDate ?? "",
        organizationId: scope.organizationId,
        ...snapshot,
        ...(input.documentTypography
          ? { documentTypography: input.documentTypography }
          : {}),
        ...(creationKey ? { creationIdempotencyKey: creationKey } : {}),
      });
      const auditLogRecorded = await recordAuditEvent(
        {
          ...getRequestAuditContext(ctx.req),
          actorUserId: ctx.user.id,
          actorName: ctx.user.name ?? ctx.user.email ?? "مستخدم",
          actorRole: ctx.user.role,
          organizationId: scope.organizationId,
          action: "document.created",
          entityType: "document",
          entityId: saved.id,
          metadata: { title: saved.title, category: saved.category },
          afterState: { status: saved.status, title: saved.title },
        },
        "Document creation"
      );
      return {
        document: toClientDocument(saved),
        auditLogRecorded,
        deduplicated: false as const,
      };
    }),

  updateDocument: authenticatedProcedure
    .input(
      documentWriteSchema.extend({
        id: z.string().min(1).max(36),
        expectedUpdatedAt: z.string().datetime(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      const existing = await getOfficialDocument(ctx.user.authUserId, input.id);
      if (!existing) throwIfNotFound("الوثيقة غير موجودة");
      await assertDocumentOrganizationAccess(ctx.user, existing);

      let snapshot: {
        templateId: string | null;
        templateRevision: number | null;
        templateFieldsSnapshot: DocumentTemplateField[];
      };
      if (input.templateId === existing.templateId) {
        if (
          input.templateRevision !== undefined &&
          input.templateRevision !== existing.templateRevision
        ) {
          throw new TRPCError({
            code: "CONFLICT",
            message: "نسخة النموذج المرتبطة بهذه الوثيقة غير متطابقة.",
          });
        }
        snapshot = {
          templateId: existing.templateId,
          templateRevision: existing.templateRevision,
          templateFieldsSnapshot: existing.templateFieldsSnapshot,
        };
        assertTemplateFieldValues(
          snapshot.templateFieldsSnapshot,
          input.fieldValues
        );
      } else {
        snapshot = await resolveTemplateSnapshot(
          ctx.user.authUserId,
          input.templateId,
          input.templateRevision,
          input.fieldValues
        );
      }

      try {
        const saved = await updateOfficialDocument(
          ctx.user.authUserId,
          input.id,
          input.expectedUpdatedAt,
          {
            title: input.title,
            category: input.category,
            subject: input.subject,
            content: input.content,
            fieldValues: input.fieldValues,
            documentDate: input.documentDate ?? "",
            organizationId: existing.organizationId,
            ...snapshot,
            ...(input.documentTypography
              ? { documentTypography: input.documentTypography }
              : {}),
          }
        );
        if (!saved) throwIfNotFound("الوثيقة غير موجودة");
        const auditLogRecorded = await recordAuditEvent(
          {
            ...getRequestAuditContext(ctx.req),
            actorUserId: ctx.user.id,
            actorName: ctx.user.name ?? ctx.user.email ?? "مستخدم",
            actorRole: ctx.user.role,
            organizationId: saved.organizationId ?? undefined,
            action: "document.updated",
            entityType: "document",
            entityId: saved.id,
            metadata: { title: saved.title, category: saved.category },
            beforeState: {
              title: existing.title,
              category: existing.category,
            },
            afterState: { title: saved.title, category: saved.category },
          },
          "Document update"
        );
        return {
          document: toClientDocument(saved),
          auditLogRecorded,
        };
      } catch (error) {
        throwConflict(error);
      }
    }),

  recordPrint: authenticatedProcedure
    .input(z.object({ id: z.string().min(1).max(36) }))
    .mutation(async ({ ctx, input }) => {
      const document = await getOfficialDocument(ctx.user.authUserId, input.id);
      if (!document) throwIfNotFound("الوثيقة غير موجودة");
      await assertDocumentOrganizationAccess(ctx.user, document);
      const auditLogRecorded = await recordAuditEvent(
        {
          ...getRequestAuditContext(ctx.req),
          actorUserId: ctx.user.id,
          actorName: ctx.user.name ?? ctx.user.email ?? "مستخدم",
          actorRole: ctx.user.role,
          organizationId: document.organizationId ?? undefined,
          action: "document.print",
          entityType: "document",
          entityId: document.id,
          metadata: {
            title: document.title,
            status: document.status,
            serialCode: document.serialCode,
          },
        },
        "Document print"
      );
      return { success: true as const, auditLogRecorded };
    }),

  archiveDocument: authenticatedProcedure
    .input(
      z.object({
        id: z.string().min(1).max(36),
        expectedUpdatedAt: z.string().datetime(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      const existing = await getOfficialDocument(ctx.user.authUserId, input.id);
      if (!existing) throwIfNotFound("الوثيقة غير موجودة");
      await assertDocumentOrganizationAccess(ctx.user, existing);
      try {
        const saved = await archiveOfficialDocument(
          ctx.user.authUserId,
          input.id,
          input.expectedUpdatedAt
        );
        if (!saved) throwIfNotFound("الوثيقة غير موجودة");
        const auditLogRecorded =
          existing.status === "archived"
            ? true
            : await recordAuditEvent(
                {
                  ...getRequestAuditContext(ctx.req),
                  actorUserId: ctx.user.id,
                  actorName: ctx.user.name ?? ctx.user.email ?? "مستخدم",
                  actorRole: ctx.user.role,
                  action: "document.archive",
                  entityType: "document",
                  entityId: saved.id,
                  organizationId: saved.organizationId ?? undefined,
                  metadata: { status: saved.status, title: saved.title },
                  beforeState: {
                    status: existing.status,
                    title: existing.title,
                  },
                  afterState: { status: saved.status, title: saved.title },
                },
                "Document archive"
              );
        return { document: toClientDocument(saved), auditLogRecorded };
      } catch (error) {
        throwConflict(error);
      }
    }),

  issueDocument: authenticatedProcedure
    .input(
      z.object({
        id: z.string().min(1).max(36),
        expectedUpdatedAt: z.string().datetime(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      const existing = await getOfficialDocument(ctx.user.authUserId, input.id);
      if (!existing) throwIfNotFound("الوثيقة غير موجودة");
      await assertDocumentOrganizationAccess(ctx.user, existing);
      if (existing.status === "issued") {
        return {
          document: toClientDocument(existing),
          auditLogRecorded: true,
          alreadyIssued: true,
        };
      }
      if (existing.status !== "draft") {
        throw new TRPCError({
          code: "CONFLICT",
          message: "لا يمكن إصدار وثيقة مؤرشفة.",
        });
      }

      const scope = await resolveOrganizationScope(ctx.user);
      if (!scope.canAdministrate) {
        throw new TRPCError({
          code: "FORBIDDEN",
          message: "لا تملك صلاحية إصدار الوثائق الرسمية في هذه الجهة.",
        });
      }
      if (
        existing.organizationId &&
        existing.organizationId !== scope.organizationId
      ) {
        throw new TRPCError({
          code: "FORBIDDEN",
          message: "لا تملك صلاحية إصدار وثيقة تابعة لجهة أخرى.",
        });
      }

      const organizationId = existing.organizationId ?? scope.organizationId;
      const settings = await getDocumentOrganizationSettings(organizationId);
      if (!settings) {
        throw new TRPCError({
          code: "PRECONDITION_FAILED",
          message: "إعدادات الجهة غير مكتملة لإصدار الوثائق.",
        });
      }

      const serialNumber =
        await allocateDocumentOrganizationSerialNumber(organizationId);
      const serialCode = localizeDigits(
        `${settings.serialPrefix}-${String(serialNumber).padStart(5, "0")}`,
        normalizeNumberSystem(settings.numberSystem)
      );
      const issuedAt = new Date().toISOString();

      try {
        const saved = await issueOfficialDocument(
          ctx.user.authUserId,
          input.id,
          input.expectedUpdatedAt,
          {
            organizationId,
            serialNumber,
            serialCode,
            issuedAt,
          }
        );
        if (!saved) throwIfNotFound("الوثيقة غير موجودة");
        const auditLogRecorded =
          saved.serialNumber === serialNumber
            ? await recordAuditEvent(
                {
                  ...getRequestAuditContext(ctx.req),
                  actorUserId: ctx.user.id,
                  actorName: ctx.user.name ?? ctx.user.email ?? "مستخدم",
                  actorRole: ctx.user.role,
                  action: "document.issue",
                  entityType: "document",
                  entityId: saved.id,
                  organizationId,
                  metadata: {
                    serialNumber: saved.serialNumber,
                    serialCode: saved.serialCode,
                    issuedAt: saved.issuedAt,
                  },
                  beforeState: { status: "draft" },
                  afterState: {
                    status: "issued",
                    serialNumber: saved.serialNumber,
                    serialCode: saved.serialCode,
                  },
                },
                "Document issuance"
              )
            : true;
        return { document: toClientDocument(saved), auditLogRecorded };
      } catch (error) {
        throwConflict(error);
      }
    }),
});
