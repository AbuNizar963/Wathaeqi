import { timingSafeEqual } from "node:crypto";
import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { publicUser } from "./_core/auth";
import {
  AppwriteInvalidCurrentPasswordError,
  AppwritePasswordResetRequiredError,
  authenticateAppwriteUser,
  changeAppwritePassword,
  createAppwriteSessionToken,
  deleteCurrentAppwriteSession,
  dismissAppwritePasswordChange,
  updateAppwriteUserProfile,
} from "./_core/appwriteAuth";
import {
  clearSuccessfulLoginRateLimit,
  enforceLoginRateLimit,
} from "./_core/loginRateLimit";
import { ENV } from "./_core/env";
import {
  createInitialOwnerProfile,
  isInitialOwnerSetupAvailable,
} from "./features/auth/ownerBootstrap";
import {
  authenticatedProcedure,
  platformOwnerProcedure,
  publicProcedure,
  router,
} from "./_core/ownerTrpc";
import { getRequestAuditContext } from "./auditContext";
import { writeAuditLog } from "./features/audit/appwriteAuditRepository";
import {
  getPlatformDocumentSettings,
  updatePlatformDocumentSettings,
} from "./features/platform-settings/platformDocumentSettingsRepository";
import { isPlatformOwner } from "./ownerAccess";
import { documentStudioRouter } from "./features/document-studio/documentStudioRouter";
import { workspaceRouter } from "./features/workspace/workspaceRouter";
import {
  getOrganizationById,
  getUserOrganizationMembership,
} from "./features/organizations/appwriteOwnerOrganizationRepository";
import {
  DOCUMENT_DATE_FORMATS,
  HEX_COLOR_PATTERN,
  MAX_HEADER_LOGO_SIZE,
  MAX_HEADER_PADDING_MM,
  MAX_PAGE_MARGIN_MM,
  MIN_DIVIDER_WIDTH_PT,
  MAX_DIVIDER_WIDTH_PT,
  MIN_FRAME_WIDTH_PT,
  MAX_FRAME_WIDTH_PT,
  MIN_DOCUMENT_FONT_SIZE_PT,
  MAX_DOCUMENT_FONT_SIZE_PT,
  MIN_RECIPIENT_FONT_SIZE_PT,
  MAX_RECIPIENT_FONT_SIZE_PT,
  MIN_SIGNATURE_FONT_SIZE_PT,
  MAX_SIGNATURE_FONT_SIZE_PT,
  MIN_HEADER_FONT_SIZE_PT,
  MAX_HEADER_FONT_SIZE_PT,
  MAX_WATERMARK_OPACITY_PERCENT,
  MIN_WATERMARK_SCALE_PERCENT,
  MAX_WATERMARK_SCALE_PERCENT,
  MIN_WATERMARK_TEXT_SIZE_PERCENT,
  MAX_WATERMARK_TEXT_SIZE_PERCENT,
  MIN_HEADER_LOGO_SIZE,
  isDocumentFrameStyle,
  type DocumentFrameStyle,
} from "../shared/features/platform-settings/platformDocumentSettings";

async function authenticatePlatformUserForLogin(
  username: string,
  password: string
) {
  try {
    const authenticated = await authenticateAppwriteUser(username, password);
    return authenticated;
  } catch (error) {
    if (error instanceof AppwritePasswordResetRequiredError) {
      throw new TRPCError({
        code: "PRECONDITION_FAILED",
        message: "يجب إعادة تعيين كلمة المرور قبل تسجيل الدخول",
      });
    }
    throw error;
  }
}

const ownerAuthRouter = router({
  me: publicProcedure.query(({ ctx }) => ctx.user ?? null),

  ownerSetupStatus: publicProcedure.query(async () => ({
    available: await isInitialOwnerSetupAvailable(),
  })),

  createInitialOwner: publicProcedure
    .input(
      z.object({
        setupSecret: z.string().min(32).max(256),
        username: z
          .string()
          .trim()
          .min(3)
          .max(120)
          .regex(/^[a-zA-Z0-9._-]+$/),
        password: z.string().min(12).max(256),
      })
    )
    .mutation(async ({ ctx, input }) => {
      await enforceLoginRateLimit(
        ctx.req,
        ctx.res,
        `owner-setup:${input.username}`
      );

      const configuredSecret = ENV.ownerSetupSecret;
      const suppliedSecret = Buffer.from(input.setupSecret, "utf8");
      const expectedSecret = Buffer.from(configuredSecret, "utf8");
      if (
        expectedSecret.length < 32 ||
        suppliedSecret.length !== expectedSecret.length ||
        !timingSafeEqual(suppliedSecret, expectedSecret)
      ) {
        throw new TRPCError({
          code: "UNAUTHORIZED",
          message: "رمز الإعداد غير صحيح",
        });
      }

      if (!(await isInitialOwnerSetupAvailable())) {
        throw new TRPCError({
          code: "PRECONDITION_FAILED",
          message: "إعادة تعيين كلمة مرور المالك غير متاحة",
        });
      }

      const recovered = await createInitialOwnerProfile(input);
      const sessionToken = await createAppwriteSessionToken(
        recovered.session,
        recovered.user
      );
      return { user: publicUser(recovered.user), sessionToken };
    }),

  login: publicProcedure
    .input(
      z.object({
        username: z.string().trim().min(3).max(120),
        password: z.string().min(1).max(256),
      })
    )
    .mutation(async ({ ctx, input }) => {
      const rateLimitKey = await enforceLoginRateLimit(
        ctx.req,
        ctx.res,
        input.username
      );
      const authenticated = await authenticatePlatformUserForLogin(
        input.username.trim(),
        input.password
      );

      if (!authenticated) {
        throw new TRPCError({
          code: "UNAUTHORIZED",
          message: "اسم المستخدم أو كلمة المرور غير صحيحة",
        });
      }

      const sessionToken = await createAppwriteSessionToken(
        authenticated.session,
        authenticated.user
      );
      await clearSuccessfulLoginRateLimit(rateLimitKey);
      return { user: publicUser(authenticated.user), sessionToken };
    }),

  logout: publicProcedure.mutation(async ({ ctx }) => {
    try {
      await deleteCurrentAppwriteSession(ctx.req);
    } catch {
      // An expired or revoked server session must not block local logout.
    }
    return { success: true } as const;
  }),
});

const ownerProfileRouter = router({
  get: authenticatedProcedure.query(({ ctx }) => ctx.user),

  update: authenticatedProcedure
    .input(
      z.object({
        name: z
          .string()
          .trim()
          .min(2, "الاسم يجب أن يتكون من حرفين على الأقل")
          .max(255),
        badgeNumber: z.string().trim().max(80).nullable(),
        phone: z.string().trim().max(32).nullable(),
        rank: z.string().trim().max(120).nullable(),
        unit: z.string().trim().max(255).nullable(),
        bio: z.string().trim().max(1000).nullable(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      const updated = await updateAppwriteUserProfile(ctx.user.id, {
        name: input.name,
        badgeNumber: input.badgeNumber || null,
        phone: input.phone || null,
        rank: input.rank || null,
        unit: input.unit || null,
        bio: input.bio || null,
      });
      return publicUser(updated);
    }),

  changePassword: authenticatedProcedure
    .input(
      z.object({
        currentPassword: z.string().min(1).max(256),
        newPassword: z
          .string()
          .min(12, "كلمة المرور الجديدة يجب ألا تقل عن 12 محرفًا")
          .max(256),
      })
    )
    .mutation(async ({ ctx, input }) => {
      if (input.currentPassword === input.newPassword) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "اختر كلمة مرور مختلفة عن الحالية",
        });
      }

      try {
        const changed = await changeAppwritePassword(
          ctx.req,
          input.currentPassword,
          input.newPassword
        );
        return { success: true, sessionToken: changed.sessionToken };
      } catch (error) {
        if (error instanceof AppwriteInvalidCurrentPasswordError) {
          throw new TRPCError({
            code: "UNAUTHORIZED",
            message: "كلمة المرور الحالية غير صحيحة",
          });
        }
        throw error;
      }
    }),

  dismissTemporaryPasswordChange: authenticatedProcedure.mutation(
    async ({ ctx }) => {
      await dismissAppwritePasswordChange(ctx.user.id);
      return { success: true };
    }
  ),
});

const ownerPlatformDocumentSettingsRouter = router({
  get: authenticatedProcedure.query(() => getPlatformDocumentSettings()),

  update: platformOwnerProcedure
    .input(
      z.object({
        showMinistryWatermarkText: z.boolean(),
        watermarkOpacityPercent: z
          .number()
          .int()
          .min(0)
          .max(MAX_WATERMARK_OPACITY_PERCENT),
        watermarkScalePercent: z
          .number()
          .int()
          .min(MIN_WATERMARK_SCALE_PERCENT)
          .max(MAX_WATERMARK_SCALE_PERCENT)
          .default(100),
        watermarkTextSizePercent: z
          .number()
          .int()
          .min(MIN_WATERMARK_TEXT_SIZE_PERCENT)
          .max(MAX_WATERMARK_TEXT_SIZE_PERCENT)
          .default(100),
        headerDividerColor: z.string().regex(HEX_COLOR_PATTERN),
        headerDividerStyle: z.enum([
          "solid",
          "double",
          "dashed",
          "dotted",
          "tricolor-stars",
        ]),
        headerDividerWidthPt: z
          .number()
          .min(MIN_DIVIDER_WIDTH_PT)
          .max(MAX_DIVIDER_WIDTH_PT),
        watermarkText: z.string().trim().min(1).max(255),
        headerTitle: z.string().trim().max(255),
        headerSubtitle: z.string().trim().max(255),
        headerChiefRank: z.string().trim().max(120),
        headerChiefName: z.string().trim().max(255),
        headerShowLogo: z.boolean(),
        headerLogoSize: z
          .number()
          .int()
          .min(MIN_HEADER_LOGO_SIZE)
          .max(MAX_HEADER_LOGO_SIZE),
        documentDateFormat: z.enum(DOCUMENT_DATE_FORMATS),
        headerTopPaddingMm: z.number().int().min(0).max(MAX_HEADER_PADDING_MM),
        headerHorizontalPaddingMm: z
          .number()
          .int()
          .min(0)
          .max(MAX_HEADER_PADDING_MM),
        headerBottomPaddingMm: z
          .number()
          .int()
          .min(0)
          .max(MAX_HEADER_PADDING_MM),
        headerAlignment: z.enum(["spread", "center", "right"]),
        pageHeaderRows: z
          .array(
            z.object({
              right: z.string().trim().max(255),
              left: z.string().trim().max(255),
            })
          )
          .max(12),
        pageFooterRows: z
          .array(
            z.object({
              right: z.string().trim().max(255),
              left: z.string().trim().max(255),
            })
          )
          .max(12),
        pageMarginTopMm: z.number().min(0).max(MAX_PAGE_MARGIN_MM),
        pageMarginRightMm: z.number().min(0).max(MAX_PAGE_MARGIN_MM),
        pageMarginBottomMm: z.number().min(0).max(MAX_PAGE_MARGIN_MM),
        pageMarginLeftMm: z.number().min(0).max(MAX_PAGE_MARGIN_MM),
        frameStyle: z.custom<DocumentFrameStyle>(isDocumentFrameStyle, {
          message: "صيغة إطار الوثيقة غير صالحة",
        }),
        framePosition: z.enum(["edge", "text"]),
        frameOffsetMm: z.number().min(0).max(MAX_PAGE_MARGIN_MM),
        frameOffsetTopMm: z.number().min(0).max(MAX_PAGE_MARGIN_MM),
        frameOffsetRightMm: z.number().min(0).max(MAX_PAGE_MARGIN_MM),
        frameOffsetBottomMm: z.number().min(0).max(MAX_PAGE_MARGIN_MM),
        frameOffsetLeftMm: z.number().min(0).max(MAX_PAGE_MARGIN_MM),
        frameColor: z.string().regex(HEX_COLOR_PATTERN),
        frameWidthPt: z
          .number()
          .min(MIN_FRAME_WIDTH_PT)
          .max(MAX_FRAME_WIDTH_PT),
        documentFontFamily: z
          .enum([
            "Amiri",
            "Aref Ruqaa",
            "IBM Plex Sans Arabic",
            "Noto Naskh Arabic",
            "Cairo",
            "Arial",
            "Tahoma",
            "Traditional Arabic",
            "Times New Roman",
          ])
          .default("Cairo"),
        documentFontSizePt: z
          .number()
          .int()
          .min(MIN_DOCUMENT_FONT_SIZE_PT)
          .max(MAX_DOCUMENT_FONT_SIZE_PT)
          .default(12),
        documentLineSpacing: z
          .union([
            z.literal(1),
            z.literal(1.15),
            z.literal(1.5),
            z.literal(2),
            z.literal(2.5),
            z.literal(3),
          ])
          .default(1.15),
        documentFontWeight: z
          .union([
            z.literal(400),
            z.literal(500),
            z.literal(600),
            z.literal(700),
            z.literal(800),
          ])
          .default(400),
        documentFontColor: z
          .string()
          .regex(HEX_COLOR_PATTERN)
          .default("#0f172a"),
        recipientFontFamily: z
          .enum([
            "Amiri",
            "Aref Ruqaa",
            "IBM Plex Sans Arabic",
            "Noto Naskh Arabic",
            "Cairo",
            "Arial",
            "Tahoma",
            "Traditional Arabic",
            "Times New Roman",
          ])
          .default("Cairo"),
        recipientFontSizePt: z
          .number()
          .int()
          .min(MIN_RECIPIENT_FONT_SIZE_PT)
          .max(MAX_RECIPIENT_FONT_SIZE_PT)
          .default(12),
        recipientFontWeight: z
          .union([
            z.literal(400),
            z.literal(500),
            z.literal(600),
            z.literal(700),
            z.literal(800),
          ])
          .default(600),
        recipientFontColor: z
          .string()
          .regex(HEX_COLOR_PATTERN)
          .default("#0f172a"),
        signatureFontFamily: z
          .enum([
            "Amiri",
            "Aref Ruqaa",
            "IBM Plex Sans Arabic",
            "Noto Naskh Arabic",
            "Cairo",
            "Arial",
            "Tahoma",
            "Traditional Arabic",
            "Times New Roman",
          ])
          .default("Cairo"),
        signatureFontSizePt: z
          .number()
          .int()
          .min(MIN_SIGNATURE_FONT_SIZE_PT)
          .max(MAX_SIGNATURE_FONT_SIZE_PT)
          .default(12),
        signatureFontWeight: z
          .union([
            z.literal(400),
            z.literal(500),
            z.literal(600),
            z.literal(700),
            z.literal(800),
          ])
          .default(600),
        signatureFontColor: z
          .string()
          .regex(HEX_COLOR_PATTERN)
          .default("#0f172a"),
        headerFontFamily: z
          .enum([
            "Amiri",
            "Aref Ruqaa",
            "IBM Plex Sans Arabic",
            "Noto Naskh Arabic",
            "Cairo",
            "Arial",
            "Tahoma",
            "Traditional Arabic",
            "Times New Roman",
          ])
          .default("Cairo"),
        headerFontSizePt: z
          .number()
          .int()
          .min(MIN_HEADER_FONT_SIZE_PT)
          .max(MAX_HEADER_FONT_SIZE_PT)
          .default(12),
        headerFontWeight: z
          .union([
            z.literal(400),
            z.literal(500),
            z.literal(600),
            z.literal(700),
            z.literal(800),
          ])
          .default(600),
        headerFontColor: z.string().regex(HEX_COLOR_PATTERN).default("#0f172a"),
        showVerificationQr: z.boolean(),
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
            // Word binding gutter; optional for settings saved before it.
            gutterMm: z.number().min(0).max(25).default(0),
            showRuler: z.boolean(),
            showGrid: z.boolean(),
          })
          .optional(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      const saved = await updatePlatformDocumentSettings(
        {
          ...input,
          pageSetup: input.pageSetup ?? {
            pageSize: "A4" as const,
            orientation: "portrait" as const,
            mirrorMargins: false,
            differentFirstPage: false,
            showPageNumbers: true,
            pageNumberFormat: "arabic" as const,
            pageNumberStart: 1,
            // Word default header/footer distance: 0.5 inch = 12.7mm.
            headerDistanceMm: 12.7,
            footerDistanceMm: 12.7,
            gutterMm: 0,
            showRuler: true,
            showGrid: false,
          },
        },
        ctx.user.id
      );
      await writeAuditLog({
        ...getRequestAuditContext(ctx.req),
        actorUserId: ctx.user.id,
        actorName: ctx.user.name ?? ctx.user.email ?? "Platform owner",
        action: "platform.document_settings.update",
        entityType: "platform_document_settings",
        entityId: "1",
        metadata: JSON.stringify(input),
      });
      return saved;
    }),
});

import { departmentSettingsRouter } from "./features/settings/departmentSettingsRouter";
import { organizationRouter } from "./features/organizations/organizationRouter";
import { userManagementRouter } from "./features/users/userManagementRouter";

export const ownerApiRouter = router({
  auth: ownerAuthRouter,
  profile: ownerProfileRouter,
  organizations: organizationRouter,
  platformDocumentSettings: ownerPlatformDocumentSettingsRouter,
  documentStudio: documentStudioRouter,
  workspace: workspaceRouter,
  departmentSettings: departmentSettingsRouter,
  userManagement: userManagementRouter,
});

export type OwnerApiRouter = typeof ownerApiRouter;
