import express, { type Express, type RequestHandler } from "express";
import { randomUUID } from "node:crypto";
import { createExpressMiddleware } from "@trpc/server/adapters/express";
import { MAX_ORGANIZATION_LOGO_BYTES } from "@shared/organizationLogoLimits";
import { getOrganizationLogoValidationError } from "./features/organizations/organizationLogoValidation";
import { ownerApiRouter } from "./ownerApiRouter";
import { createContext } from "./_core/context";
import { serveStatic } from "./_core/static";
import { assertProductionEnvironment, ENV } from "./_core/env";
import { getContentSecurityPolicy } from "./_core/csp";
import { createRateLimit } from "./_core/rateLimit";
import { getAppwriteAuthenticatedUserFromRequest } from "./_core/appwriteAuth";
import { getStorageProvider } from "./_core/storageProvider";
import { parseRawDocumentUploadBody } from "./documentUploadBody";
import {
  addOfficialDocumentAttachment,
  createOfficialDocument,
  DocumentStudioConflictError,
  getOfficialDocument,
} from "./features/document-studio/documentStudioRepository";
import { writeAuditLog } from "./features/audit/appwriteAuditRepository";
import {
  getOrganizationLogoUrl,
  saveOrganizationLogo,
} from "./features/organizations/organizationService";
import { resolveOrganizationScope } from "./features/organizations/organizationAccess";
import { z } from "zod";
import {
  getAllowedDocumentMimeType,
  isValidDocumentFile,
  isSafeDocumentStorageKey,
  MAX_DOCUMENT_UPLOAD_BYTES,
} from "./features/document-studio/documentUploadValidation";
import {
  DocxConversionError,
  renderDocxToPdf,
} from "./features/document-studio/docxPdfRenderer";

function safeUploadName(value: string): string {
  const base = value.split(/[\\/]/).pop() ?? "document";
  const cleaned = base
    .normalize("NFKC")
    .replace(/[^\p{L}\p{N}._ -]+/gu, "_")
    .replace(/\s+/g, " ")
    .trim()
    .slice(-120);
  return cleaned || "document";
}

function getSafeLogoErrorDetails(error: unknown): {
  errorName: string;
  errorCode?: number | string;
  errorType?: string;
} {
  if (!error || typeof error !== "object") {
    return { errorName: "UnknownError" };
  }
  const details: {
    errorName: string;
    errorCode?: number | string;
    errorType?: string;
  } = {
    errorName: error instanceof Error ? error.name : "UnknownError",
  };
  const value = error as { code?: unknown; type?: unknown };
  if (
    (typeof value.code === "number" && Number.isFinite(value.code)) ||
    (typeof value.code === "string" &&
      /^[A-Za-z0-9_.-]{1,64}$/.test(value.code))
  ) {
    details.errorCode = value.code;
  }
  if (
    typeof value.type === "string" &&
    /^[A-Za-z0-9_.-]{1,64}$/.test(value.type)
  ) {
    details.errorType = value.type;
  }
  return details;
}

const uploadMetadataSchema = z.object({
  title: z.string().trim().min(1).max(256),
  category: z.string().trim().min(1).max(100),
  subject: z.string().trim().max(256).default(""),
  documentDate: z.string().datetime(),
  pageCount: z.number().int().min(0).max(5000).default(0),
});

function parseUploadMetadata(value: string | undefined) {
  if (!value || value.length > 8192 || !/^[A-Za-z0-9_-]+$/.test(value)) {
    return null;
  }
  try {
    const decoded = Buffer.from(value, "base64url").toString("utf8");
    if (Buffer.byteLength(decoded, "utf8") > 6144) return null;
    const parsed = uploadMetadataSchema.safeParse(JSON.parse(decoded));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

function isDefinitiveDocumentCreateRejection(error: unknown): boolean {
  if (!error || typeof error !== "object" || !("code" in error)) {
    return false;
  }
  const status = Number((error as { code?: unknown }).code);
  return (
    Number.isInteger(status) && status >= 400 && status < 500 && status !== 408
  );
}

function getConfiguredWebOrigins(): Set<string> {
  return new Set(
    (process.env.APPWRITE_WEB_ORIGINS ?? "")
      .split(",")
      .map(value => value.trim())
      .filter(Boolean)
      .flatMap(value => {
        try {
          const url = new URL(value);
          if (
            !["http:", "https:"].includes(url.protocol) ||
            url.username ||
            url.password ||
            url.pathname !== "/" ||
            url.search ||
            url.hash
          ) {
            return [];
          }
          return [url.origin];
        } catch {
          return [];
        }
      })
  );
}

function isAllowedRequestOrigin(
  candidate: string,
  requestOrigin: string,
  configuredOrigins: ReadonlySet<string>,
  isOriginHeader = false
): boolean {
  try {
    const parsed = new URL(candidate);
    if (
      isOriginHeader &&
      (parsed.pathname !== "/" ||
        parsed.search ||
        parsed.hash ||
        parsed.username ||
        parsed.password)
    ) {
      return false;
    }
    const candidateOrigin = parsed.origin;
    return (
      candidateOrigin === requestOrigin ||
      configuredOrigins.has(candidateOrigin)
    );
  } catch {
    return false;
  }
}

function isSameOriginOrConfiguredRequest(req: express.Request): boolean {
  let requestOrigin: string;
  try {
    requestOrigin = new URL(`${req.protocol}://${req.get("host")}`).origin;
  } catch {
    return false;
  }
  const allowedOrigins = getConfiguredWebOrigins();
  const origin = req.get("origin");
  if (origin) {
    return isAllowedRequestOrigin(origin, requestOrigin, allowedOrigins, true);
  }
  const referer = req.get("referer");
  if (referer) {
    return isAllowedRequestOrigin(referer, requestOrigin, allowedOrigins);
  }
  // Non-browser clients may omit both headers; sensitive operations still
  // require the existing authenticated session and organization authorization.
  return true;
}

const requireActiveAppwriteUser: RequestHandler = async (req, res, next) => {
  try {
    const user = await getAppwriteAuthenticatedUserFromRequest(req);
    if (!user || !user.isActive) {
      res.status(401).json({ error: "انتهت الجلسة؛ سجّل الدخول مجددًا" });
      return;
    }
    res.locals.appwriteUser = user;
    next();
  } catch {
    console.warn("[documents/auth] session validation failed");
    res
      .status(401)
      .json({ error: "تعذر التحقق من الجلسة؛ سجّل الدخول مجددًا" });
  }
};

/**
 * Creates the Appwrite-backed Wathaeqi owner application.
 *
 * The retired organization-administration, notification and legacy data
 * routes are intentionally not mounted here. The active product surface is
 * the owner's document workspace and account settings.
 */
export function createApp(
  options: { productionStatic?: boolean } = {}
): Express {
  assertProductionEnvironment();

  const app = express();
  app.set("trust proxy", ENV.isProduction ? 1 : false);
  app.disable("x-powered-by");

  app.use((req, res, next) => {
    const csp = getContentSecurityPolicy(ENV.isProduction);
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("X-Frame-Options", "DENY");
    res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
    if (ENV.isProduction) {
      res.setHeader(
        "Strict-Transport-Security",
        "max-age=31536000; includeSubDomains"
      );
    }
    res.setHeader(csp.header, csp.value);

    if (
      ["POST", "PUT", "PATCH", "DELETE"].includes(req.method) &&
      req.path.startsWith("/api/") &&
      !isSameOriginOrConfiguredRequest(req)
    ) {
      res.status(403).json({ error: "الطلب غير صالح لمصدر خارجي" });
      return;
    }

    next();
  });

  // Set this before the API rate limiter and authentication so denials are
  // private as well as successful responses.
  app.use("/api/documents/:documentId/file", (_req, res, next) => {
    res.setHeader("Cache-Control", "private, no-store");
    next();
  });

  app.use(
    "/api",
    createRateLimit({
      windowMs: 60_000,
      maxRequests: 180,
      message: "طلبات كثيرة إلى واجهة النظام؛ أعد المحاولة لاحقًا",
    })
  );

  app.use(express.json({ limit: "1mb" }));
  app.use(express.urlencoded({ limit: "64kb", extended: false }));

  app.get("/api/health", (_req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.status(200).json({
      ok: true,
      service: "wathaeqi-owner-api",
      auth: "appwrite-auth",
      database: "appwrite",
      timestamp: new Date().toISOString(),
    });
  });

  // prettier-ignore
  app.put(
    "/api/storage/department-logo",
    createRateLimit({
      windowMs: 60_000,
      maxRequests: 10,
      message: "محاولات رفع كثيرة؛ أعد المحاولة بعد قليل",
    }),
    requireActiveAppwriteUser,
    express.raw({ type: () => true, limit: MAX_ORGANIZATION_LOGO_BYTES }),
    async (req, res) => {
      res.setHeader("Cache-Control", "private, no-store");
      const rawOrganizationId: unknown = req.headers["x-organization-id"];
      const organizationId =
        typeof rawOrganizationId === "string"
          ? rawOrganizationId.trim()
          : "";
      if (!organizationId || organizationId.length > 36) {
        res.status(400).json({ error: "معرّف الجهة غير صالح" });
        return;
      }

      const rawContentType: unknown = req.headers["content-type"];
      const contentType =
        typeof rawContentType === "string"
          ? rawContentType.split(";")[0]?.trim()
          : undefined;
      if (
        contentType !== "image/png" &&
        contentType !== "image/jpeg" &&
        contentType !== "image/svg+xml"
      ) {
        res.status(415).json({ error: "صيغة الشعار يجب أن تكون SVG أو PNG أو JPG" });
        return;
      }

      const rawBody: unknown = req.body;
      if (!Buffer.isBuffer(rawBody)) {
        res.status(400).json({ error: "لم يصل ملف الشعار" });
        return;
      }
      const body = Buffer.from(rawBody);
      if (body.byteLength < 1) {
        res.status(400).json({ error: "لم يصل ملف الشعار" });
        return;
      }
      if (body.byteLength > MAX_ORGANIZATION_LOGO_BYTES) {
        res.status(413).json({
          error: "حجم الشعار بعد التجهيز يجب ألا يتجاوز 2.5 ميغابايت",
        });
        return;
      }

      const validationError = getOrganizationLogoValidationError(
        contentType,
        body
      );
      if (validationError) {
        res.status(415).json({ error: validationError });
        return;
      }

      const user = res.locals.appwriteUser as NonNullable<
        Awaited<ReturnType<typeof getAppwriteAuthenticatedUserFromRequest>>
      >;
      const requestId = randomUUID();
      res.setHeader("X-Request-Id", requestId);
      let stage:
        | "authorization"
        | "organization_lookup"
        | "storage_upload"
        | "organization_update"
        | "preview_url" = "authorization";
      try {
        const scope = await resolveOrganizationScope(user);
        if (
          !scope.canAdministrate ||
          scope.organizationId !== organizationId
        ) {
          res.status(403).json({
            error:
              "رفع شعار الجهة متاح لمدير الجهة الثابتة أو مالك المنصة فقط",
          });
          return;
        }

        const key = await saveOrganizationLogo(
          organizationId,
          body,
          contentType,
          currentStage => {
            stage = currentStage;
          }
        );
        stage = "preview_url";
        let url: string | null = null;
        try {
          url = await getOrganizationLogoUrl(organizationId);
        } catch (error) {
          console.warn(
            "[organizations/logo] preview URL unavailable",
            JSON.stringify({ requestId, stage, ...getSafeLogoErrorDetails(error) })
          );
        }
        if (!url) {
          res.status(200).json({ key, url: null, requestId });
          return;
        }
        res.status(200).json({ key, url, requestId });
      } catch (error) {
        console.error(
          "[organizations/logo] upload failed",
          JSON.stringify({
            requestId,
            stage,
            bytes: body.byteLength,
            contentType,
            ...getSafeLogoErrorDetails(error),
          })
        );
        const code =
          error && typeof error === "object" && "code" in error
            ? String((error as { code?: unknown }).code)
            : "";
        const message =
          code === "FORBIDDEN"
            ? "لا تملك صلاحية الوصول إلى الجهة الثابتة أو تعديل شعارها"
            : "تعذر حفظ شعار الجهة";
        res.status(code === "FORBIDDEN" ? 403 : 502).json({
          error: message,
          requestId,
        });
      }
    }
  );

  app.post(
    "/api/documents/upload",
    createRateLimit({
      windowMs: 60_000,
      maxRequests: 10,
      message: "محاولات رفع كثيرة؛ أعد المحاولة بعد قليل",
    }),
    requireActiveAppwriteUser,
    express.raw({ type: () => true, limit: "26mb" }),
    async (req, res) => {
      res.setHeader("Cache-Control", "no-store");
      if (!req.is("application/octet-stream")) {
        res.status(415).json({ error: "يجب إرسال الملف كبيانات ثنائية" });
        return;
      }
      const user = res.locals.appwriteUser as NonNullable<
        Awaited<ReturnType<typeof getAppwriteAuthenticatedUserFromRequest>>
      >;
      const rawBody: unknown = req.body;
      const parsedBody = parseRawDocumentUploadBody(rawBody);
      if (!parsedBody || parsedBody.sizeBytes < 1) {
        res.status(400).json({ error: "لم يصل أي ملف صالح" });
        return;
      }
      const body = parsedBody.buffer;
      const bodySizeBytes = parsedBody.sizeBytes;
      if (bodySizeBytes > MAX_DOCUMENT_UPLOAD_BYTES) {
        res.status(413).json({ error: "الحد الأقصى لحجم الملف 25 ميغابايت" });
        return;
      }
      const rawName = req.get("x-file-name") ?? "";
      let fileName = "";
      try {
        fileName = safeUploadName(decodeURIComponent(rawName));
      } catch {
        fileName = safeUploadName(rawName);
      }
      const mimeType = getAllowedDocumentMimeType(fileName);
      if (!mimeType) {
        res.status(415).json({
          error: "الصيغ المدعومة: Word (docx)، PDF، وصور PNG/JPG/WEBP",
        });
        return;
      }
      if (!(await isValidDocumentFile(body, fileName))) {
        res.status(415).json({
          error: "محتوى الملف لا يطابق امتداده أو أنه تالف",
        });
        return;
      }
      const metadata = parseUploadMetadata(req.get("x-document-metadata"));
      if (!metadata) {
        res.status(400).json({ error: "بيانات الوثيقة غير صالحة" });
        return;
      }
      let organizationId: string;
      try {
        organizationId = (await resolveOrganizationScope(user)).organizationId;
      } catch (error) {
        const code =
          error && typeof error === "object" && "code" in error
            ? String((error as { code?: unknown }).code)
            : "";
        res.status(code === "FORBIDDEN" ? 403 : 503).json({
          error:
            code === "FORBIDDEN"
              ? "حسابك غير مرتبط بالجهة الثابتة"
              : "تعذر تحديد الجهة الثابتة لحفظ الوثيقة",
        });
        return;
      }
      const storageKey = `documents/${user.authUserId}/${randomUUID()}-${fileName}`;
      const documentId = randomUUID();
      const storage = getStorageProvider();
      let uploadAttempted = false;
      let uploaded = false;
      let recordCreationAttempted = false;
      try {
        uploadAttempted = true;
        await storage.upload(storageKey, body, {
          contentType: mimeType,
          cacheControl: "private, max-age=0, no-store",
        });
        uploaded = true;
        recordCreationAttempted = true;
        const created = await createOfficialDocument(
          user.authUserId,
          {
            title: metadata.title,
            category: metadata.category,
            subject: metadata.subject,
            content: { type: "doc", content: [{ type: "paragraph" }] },
            fieldValues: {},
            documentDate: metadata.documentDate,
            organizationId,
            templateId: null,
            templateRevision: null,
            templateFieldsSnapshot: [],
            file: {
              storageKey,
              fileName,
              mimeType,
              sizeBytes: bodySizeBytes,
              pageCount: metadata.pageCount,
            },
          },
          documentId
        );
        const publicFile: Partial<NonNullable<typeof created.file>> = {
          ...(created.file ?? {
            storageKey,
            fileName,
            mimeType,
            sizeBytes: bodySizeBytes,
            pageCount: metadata.pageCount,
          }),
        };
        delete publicFile.storageKey;
        res.status(201).json({
          ...created,
          file: publicFile,
        });
      } catch (error) {
        let shouldDeleteUploadedFile =
          uploadAttempted && !recordCreationAttempted;
        if (uploaded && recordCreationAttempted) {
          let recoveredRecordFound = false;
          try {
            const recovered = await getOfficialDocument(
              user.authUserId,
              documentId
            );
            if (recovered?.file?.storageKey === storageKey) {
              recoveredRecordFound = true;
              const recoveredFile: Partial<NonNullable<typeof recovered.file>> =
                {
                  ...recovered.file,
                };
              delete recoveredFile.storageKey;
              res.status(201).json({ ...recovered, file: recoveredFile });
              return;
            }
          } catch {
            console.error(
              "[documents/upload] record reconciliation failed; storage object retained"
            );
          }
          if (!recoveredRecordFound) {
            shouldDeleteUploadedFile =
              isDefinitiveDocumentCreateRejection(error);
          }
        }
        if (shouldDeleteUploadedFile) {
          try {
            await storage.remove?.(storageKey);
          } catch {
            console.error("[documents/upload] unlinked file cleanup failed");
          }
        } else if (uploaded && recordCreationAttempted) {
          console.error(
            "[documents/upload] record creation result uncertain; storage object retained"
          );
        }
        console.error("[documents/upload] save operation failed");
        res.status(502).json({ error: "تعذر حفظ الوثيقة في المكتبة" });
      }
    }
  );

  app.use(
    "/api/documents/upload",
    (
      error: unknown,
      _req: express.Request,
      res: express.Response,
      next: express.NextFunction
    ) => {
      if (res.headersSent) {
        next(error);
        return;
      }
      const status =
        error && typeof error === "object" && "status" in error
          ? Number((error as { status?: unknown }).status)
          : 0;
      if (status === 413) {
        res.status(413).json({ error: "الحد الأقصى لحجم الملف 25 ميغابايت" });
        return;
      }
      res.status(400).json({ error: "تعذر قراءة بيانات الملف" });
    }
  );

  app.post(
    "/api/documents/:documentId/attachments/upload",
    createRateLimit({
      windowMs: 60_000,
      maxRequests: 10,
      message: "محاولات إرفاق كثيرة؛ أعد المحاولة بعد قليل",
    }),
    requireActiveAppwriteUser,
    express.raw({ type: () => true, limit: "26mb" }),
    async (req, res) => {
      res.setHeader("Cache-Control", "private, no-store");
      res.setHeader("X-Content-Type-Options", "nosniff");
      const user = res.locals.appwriteUser as NonNullable<
        Awaited<ReturnType<typeof getAppwriteAuthenticatedUserFromRequest>>
      >;
      const rawDocumentId = req.params.documentId;
      const documentId = typeof rawDocumentId === "string" ? rawDocumentId : "";
      if (!/^[A-Za-z0-9._-]{1,36}$/.test(documentId)) {
        res.status(400).json({ error: "معرّف الوثيقة غير صالح" });
        return;
      }

      if (!req.is("application/octet-stream")) {
        res.status(415).json({ error: "يجب إرسال الملف كبيانات ثنائية" });
        return;
      }
      const rawBody: unknown = req.body;
      const parsedBody = parseRawDocumentUploadBody(rawBody);
      if (!parsedBody || parsedBody.sizeBytes < 1) {
        res.status(400).json({ error: "لم يصل أي ملف صالح" });
        return;
      }
      const body = parsedBody.buffer;
      const bodySizeBytes = parsedBody.sizeBytes;
      if (bodySizeBytes > MAX_DOCUMENT_UPLOAD_BYTES) {
        res.status(413).json({ error: "الحد الأقصى لحجم الملف 25 ميغابايت" });
        return;
      }

      const rawName = req.get("x-file-name") ?? "";
      let fileName = "";
      try {
        fileName = safeUploadName(decodeURIComponent(rawName));
      } catch {
        fileName = safeUploadName(rawName);
      }
      const mimeType = getAllowedDocumentMimeType(fileName);
      if (!mimeType) {
        res.status(415).json({
          error: "الصيغ المدعومة: Word (docx)، PDF، وصور PNG/JPG/WEBP",
        });
        return;
      }
      if (!(await isValidDocumentFile(body, fileName))) {
        res.status(415).json({
          error: "محتوى الملف لا يطابق امتداده أو أنه تالف",
        });
        return;
      }

      const expectedUpdatedAt = req.get("x-document-updated-at") ?? "";
      if (
        !expectedUpdatedAt ||
        !Number.isFinite(Date.parse(expectedUpdatedAt)) ||
        new Date(expectedUpdatedAt).toISOString() !== expectedUpdatedAt
      ) {
        res.status(400).json({ error: "إصدار الوثيقة المرسل غير صالح" });
        return;
      }
      const rawPageCount = Number(req.get("x-file-page-count") ?? 0);
      const pageCount =
        Number.isSafeInteger(rawPageCount) &&
        rawPageCount >= 0 &&
        rawPageCount <= 5000
          ? rawPageCount
          : 0;

      let existing: Awaited<ReturnType<typeof getOfficialDocument>>;
      let organizationId: string;
      try {
        const scope = await resolveOrganizationScope(user);
        if (!scope.canManage) {
          res.status(403).json({
            error: "لا تملك صلاحية إرفاق ملفات في مساحة مستندات الجهة.",
          });
          return;
        }
        organizationId = scope.organizationId;
        existing = await getOfficialDocument(user.authUserId, documentId);
        if (!existing || existing.organizationId !== organizationId) {
          res.status(404).json({ error: "الوثيقة غير موجودة" });
          return;
        }
      } catch (error) {
        const code =
          error && typeof error === "object" && "code" in error
            ? String((error as { code?: unknown }).code)
            : "";
        res
          .status(code === "FORBIDDEN" ? 404 : 503)
          .json({ error: "تعذر التحقق من صلاحية الوثيقة" });
        return;
      }

      if (existing.status !== "draft") {
        res.status(409).json({
          error: "يمكن إرفاق الملفات بالمسودات فقط؛ الوثائق الصادرة محمية.",
        });
        return;
      }
      const attachments = existing.attachments ?? [];
      const totalBytes = attachments.reduce(
        (total, item) => total + item.sizeBytes,
        0
      );
      if (
        attachments.length >= 20 ||
        totalBytes + bodySizeBytes > 100 * 1024 * 1024
      ) {
        res.status(409).json({
          error:
            "تجاوزت الوثيقة الحد المسموح للمرفقات (20 ملفًا أو 100 ميغابايت).",
        });
        return;
      }
      if (existing.updatedAt !== expectedUpdatedAt) {
        res.status(409).json({
          error: "تم تحديث الوثيقة. حدّث التفاصيل ثم أعد رفع المرفق.",
        });
        return;
      }

      const attachmentId = randomUUID();
      const storageKey = `documents/${user.authUserId}/${randomUUID()}-${fileName}`;
      const attachment = {
        id: attachmentId,
        storageKey,
        fileName,
        mimeType,
        sizeBytes: bodySizeBytes,
        pageCount,
        uploadedAt: new Date().toISOString(),
      };
      const storage = getStorageProvider();
      let uploaded = false;
      try {
        await storage.upload(storageKey, body, {
          contentType: mimeType,
          cacheControl: "private, max-age=0, no-store",
        });
        uploaded = true;

        const latestScope = await resolveOrganizationScope(user);
        if (
          !latestScope.canManage ||
          latestScope.organizationId !== organizationId
        ) {
          throw Object.assign(
            new Error("تغيرت صلاحيات الجهة أثناء رفع المرفق."),
            { code: 403 }
          );
        }

        const updated = await addOfficialDocumentAttachment(
          user.authUserId,
          documentId,
          expectedUpdatedAt,
          attachment
        );
        if (!updated) {
          throw new DocumentStudioConflictError(
            "تعذر ربط الملف بالوثيقة؛ حدّث الصفحة ثم أعد المحاولة."
          );
        }

        let auditLogRecorded = true;
        try {
          await writeAuditLog({
            actorUserId: user.id,
            actorName: user.name ?? user.email ?? "مستخدم",
            actorRole: user.role ?? null,
            organizationId,
            action: "document.attachment_added",
            entityType: "document",
            entityId: documentId,
            metadata: {
              attachmentId,
              fileName,
              mimeType,
              sizeBytes: bodySizeBytes,
            },
            ipAddress: req.ip,
            userAgent: req.get("user-agent") ?? null,
          });
        } catch {
          auditLogRecorded = false;
          console.error("[documents/attachments] audit log failed");
        }

        const { storageKey: _storageKey, ...publicAttachment } = attachment;
        res.status(201).json({
          id: attachmentId,
          attachment: publicAttachment,
          updatedAt: updated.updatedAt,
          auditLogRecorded,
        });
      } catch (error) {
        let recovered: Awaited<ReturnType<typeof getOfficialDocument>> = null;
        if (uploaded) {
          try {
            recovered = await getOfficialDocument(user.authUserId, documentId);
          } catch {
            console.error(
              "[documents/attachments] record reconciliation failed"
            );
          }
        }
        const recoveredAttachment = (recovered?.attachments ?? []).find(
          item => item.id === attachmentId && item.storageKey === storageKey
        );
        if (recoveredAttachment) {
          const { storageKey: _storageKey, ...publicAttachment } =
            recoveredAttachment;
          res.status(201).json({
            id: attachmentId,
            attachment: publicAttachment,
            updatedAt: recovered?.updatedAt,
            auditLogRecorded: false,
          });
          return;
        }

        const definitiveRejection =
          error instanceof DocumentStudioConflictError ||
          (error &&
            typeof error === "object" &&
            "code" in error &&
            (String((error as { code?: unknown }).code) === "FORBIDDEN" ||
              (Number((error as { code?: unknown }).code) >= 400 &&
                Number((error as { code?: unknown }).code) < 500)));
        if (uploaded && definitiveRejection) {
          try {
            await storage.remove?.(storageKey);
          } catch {
            console.error("[documents/attachments] orphan cleanup failed");
          }
        } else if (uploaded) {
          console.error(
            "[documents/attachments] link result uncertain; object retained"
          );
        } else {
          try {
            await storage.remove?.(storageKey);
          } catch {
            console.error("[documents/attachments] upload cleanup failed");
          }
        }

        if (error instanceof DocumentStudioConflictError) {
          res.status(409).json({ error: error.message });
          return;
        }
        if (
          error &&
          typeof error === "object" &&
          "code" in error &&
          (String((error as { code?: unknown }).code) === "FORBIDDEN" ||
            Number((error as { code?: unknown }).code) === 403)
        ) {
          res.status(403).json({
            error: "لم تعد تملك صلاحية إرفاق ملف بهذه الوثيقة.",
          });
          return;
        }
        console.error("[documents/attachments] upload failed");
        res.status(502).json({ error: "تعذر إرفاق الملف بالوثيقة" });
      }
    }
  );

  app.use(
    "/api/documents/:documentId/attachments/upload",
    (
      error: unknown,
      _req: express.Request,
      res: express.Response,
      next: express.NextFunction
    ) => {
      if (res.headersSent) {
        next(error);
        return;
      }
      const status =
        error && typeof error === "object" && "status" in error
          ? Number((error as { status?: unknown }).status)
          : 0;
      if (status === 413) {
        res.status(413).json({ error: "الحد الأقصى لحجم الملف 25 ميغابايت" });
        return;
      }
      res.status(400).json({ error: "تعذر قراءة بيانات الملف" });
    }
  );

  app.get(
    "/api/documents/:documentId/file",
    createRateLimit({
      windowMs: 60_000,
      maxRequests: 30,
      message: "طلبات تنزيل كثيرة؛ أعد المحاولة بعد قليل",
    }),
    requireActiveAppwriteUser,
    async (req, res) => {
      const user = res.locals.appwriteUser as NonNullable<
        Awaited<ReturnType<typeof getAppwriteAuthenticatedUserFromRequest>>
      >;
      const documentId = req.params.documentId;
      if (
        typeof documentId !== "string" ||
        !/^[A-Za-z0-9._-]{1,36}$/.test(documentId)
      ) {
        res.status(400).json({ error: "معرّف الوثيقة غير صالح" });
        return;
      }

      let document: Awaited<ReturnType<typeof getOfficialDocument>>;
      try {
        document = await getOfficialDocument(user.authUserId, documentId);
        if (document?.organizationId != null) {
          const scope = await resolveOrganizationScope(user);
          if (document.organizationId !== scope.organizationId) {
            res.status(404).json({ error: "الوثيقة غير موجودة" });
            return;
          }
        }
      } catch (error) {
        const code =
          error && typeof error === "object" && "code" in error
            ? String((error as { code?: unknown }).code)
            : "";
        res
          .status(code === "FORBIDDEN" ? 404 : 502)
          .json({ error: "تعذر التحقق من صلاحية الوثيقة" });
        return;
      }
      if (!document || !document.file) {
        res.status(404).json({ error: "الملف غير موجود" });
        return;
      }

      const file = document.file;
      const mimeType = getAllowedDocumentMimeType(file.fileName);
      if (
        !mimeType ||
        file.mimeType !== mimeType ||
        !Number.isSafeInteger(file.sizeBytes) ||
        file.sizeBytes < 1 ||
        file.sizeBytes > MAX_DOCUMENT_UPLOAD_BYTES ||
        !isSafeDocumentStorageKey(
          file.storageKey,
          user.authUserId,
          file.fileName
        )
      ) {
        res.status(415).json({ error: "بيانات الملف غير صالحة" });
        return;
      }

      let body: Buffer;
      try {
        const storage = getStorageProvider();
        const info = await storage.getObjectInfo(file.storageKey);
        if (!Number.isSafeInteger(info.size) || info.size !== file.sizeBytes) {
          res.status(409).json({ error: "بيانات الملف المخزن غير متطابقة" });
          return;
        }
        body = (await storage.download(file.storageKey)).body;
      } catch {
        res.status(502).json({ error: "تعذر قراءة الملف من مساحة التخزين" });
        return;
      }
      if (
        !Buffer.isBuffer(body) ||
        body.length !== file.sizeBytes ||
        !(await isValidDocumentFile(body, file.fileName))
      ) {
        res.status(415).json({ error: "الملف تالف أو غير صالح" });
        return;
      }

      res.status(200);
      res.setHeader("Content-Type", mimeType);
      res.setHeader("Content-Disposition", "attachment");
      res.setHeader("Content-Length", String(body.length));
      res.end(body);
    }
  );

  app.post(
    "/api/documents/:documentId/print-pdf",
    createRateLimit({
      windowMs: 60_000,
      maxRequests: 6,
      message: "محاولات تحويل كثيرة؛ أعد المحاولة بعد قليل",
    }),
    requireActiveAppwriteUser,
    async (req, res) => {
      res.setHeader("Cache-Control", "private, no-store");
      res.setHeader("X-Content-Type-Options", "nosniff");
      const user = res.locals.appwriteUser as NonNullable<
        Awaited<ReturnType<typeof getAppwriteAuthenticatedUserFromRequest>>
      >;
      const rawDocumentId = req.params.documentId;
      const documentId = typeof rawDocumentId === "string" ? rawDocumentId : "";
      if (!/^[A-Za-z0-9._-]{1,36}$/.test(documentId)) {
        res.status(400).json({ error: "معرّف الوثيقة غير صالح" });
        return;
      }

      let document: Awaited<ReturnType<typeof getOfficialDocument>>;
      try {
        const scope = await resolveOrganizationScope(user);
        document = await getOfficialDocument(user.authUserId, documentId);
        if (
          document &&
          document.organizationId !== null &&
          document.organizationId !== scope.organizationId
        ) {
          res.status(404).json({ error: "الوثيقة غير موجودة" });
          return;
        }
      } catch (error) {
        const code =
          error && typeof error === "object" && "code" in error
            ? String((error as { code?: unknown }).code)
            : "";
        res
          .status(code === "FORBIDDEN" ? 404 : 502)
          .json({ error: "تعذر التحقق من صلاحية الوثيقة" });
        return;
      }
      if (!document) {
        res.status(404).json({ error: "الوثيقة غير موجودة" });
        return;
      }
      const file = document.file;
      const expectedMimeType = file
        ? getAllowedDocumentMimeType(file.fileName)
        : null;
      const isPdf = expectedMimeType === "application/pdf";
      const isDocx =
        expectedMimeType ===
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
      if (
        !file ||
        (!isPdf && !isDocx) ||
        file.mimeType !== expectedMimeType ||
        !isSafeDocumentStorageKey(
          file.storageKey,
          user.authUserId,
          file.fileName
        )
      ) {
        res.status(415).json({
          error: "صيغة الملف غير مدعومة للطباعة",
        });
        return;
      }

      let stored: { body: Buffer; contentType: string };
      try {
        const storage = getStorageProvider();
        const info = await storage.getObjectInfo(file.storageKey);
        if (
          !Number.isSafeInteger(info.size) ||
          info.size < 1 ||
          info.size > MAX_DOCUMENT_UPLOAD_BYTES ||
          info.size !== file.sizeBytes ||
          (info.contentType !== file.mimeType &&
            info.contentType !== "application/octet-stream")
        ) {
          res.status(409).json({ error: "بيانات الملف المخزن غير متطابقة" });
          return;
        }
        stored = await storage.download(file.storageKey);
      } catch {
        res.status(502).json({ error: "تعذر قراءة الملف من مساحة التخزين" });
        return;
      }
      if (
        !Buffer.isBuffer(stored.body) ||
        stored.body.length !== file.sizeBytes ||
        !(await isValidDocumentFile(stored.body, file.fileName))
      ) {
        res.status(415).json({ error: "الملف تالف أو غير صالح للطباعة" });
        return;
      }

      let printablePdf = stored.body;
      if (isDocx) {
        try {
          printablePdf = await renderDocxToPdf(stored.body);
        } catch (error) {
          const code = error instanceof DocxConversionError ? error.code : "";
          const statusCode =
            code === "conversion_timeout"
              ? 504
              : code === "input_too_large"
                ? 413
                : code === "invalid_docx" || code === "invalid_input"
                  ? 415
                  : 502;
          res.status(statusCode).json({
            error:
              statusCode === 504
                ? "انتهت مهلة تحويل ملف Word للطباعة"
                : "تعذر تحويل ملف Word إلى PDF للطباعة",
          });
          return;
        }
      }

      res.status(200);
      res.setHeader("Content-Type", "application/pdf");
      res.setHeader(
        "Content-Disposition",
        `inline; filename="${safeUploadName(
          isDocx ? file.fileName.replace(/\.docx$/i, ".pdf") : file.fileName
        )}"`
      );
      res.setHeader("Content-Length", String(printablePdf.length));
      res.end(printablePdf);
    }
  );

  app.use(
    "/api/trpc",
    createExpressMiddleware({
      router: ownerApiRouter,
      createContext,
    })
  );

  if (options.productionStatic) {
    serveStatic(app);
  }

  return app;
}
