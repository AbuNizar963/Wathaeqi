import {
  HEX_COLOR_PATTERN,
  MAX_WATERMARK_OPACITY_PERCENT,
  MIN_WATERMARK_SCALE_PERCENT,
  MAX_WATERMARK_SCALE_PERCENT,
  MIN_WATERMARK_TEXT_SIZE_PERCENT,
  MAX_WATERMARK_TEXT_SIZE_PERCENT,
  MAX_HEADER_LOGO_SIZE,
  MIN_HEADER_LOGO_SIZE,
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
  DOCUMENT_FONT_FAMILIES,
  DOCUMENT_FONT_WEIGHTS,
  DOCUMENT_LINE_SPACING_OPTIONS,
  isDocumentFrameStyle,
  type PlatformDocumentSettings,
} from "@shared/features/platform-settings/platformDocumentSettings";
import { isDocumentDateFormat } from "@/features/document-studio/formatDocumentDate";

export const DOCUMENT_SETTINGS_LOAD_ERROR =
  "تعذر تحميل إعدادات وثائق النظام. أعد المحاولة قبل الطباعة أو التصدير.";

/**
 * Never fall back to a visible QR when the effective owner settings are unknown.
 */
export async function loadDocumentSettingsForExport(
  fetchSettings: () => Promise<PlatformDocumentSettings>
): Promise<PlatformDocumentSettings> {
  try {
    const settings = await fetchSettings();
    if (
      !settings ||
      typeof settings.showMinistryWatermarkText !== "boolean" ||
      typeof settings.showVerificationQr !== "boolean" ||
      !Number.isInteger(settings.watermarkOpacityPercent) ||
      settings.watermarkOpacityPercent < 0 ||
      settings.watermarkOpacityPercent > MAX_WATERMARK_OPACITY_PERCENT ||
      !Number.isInteger(settings.watermarkScalePercent) ||
      settings.watermarkScalePercent < MIN_WATERMARK_SCALE_PERCENT ||
      settings.watermarkScalePercent > MAX_WATERMARK_SCALE_PERCENT ||
      !Number.isInteger(settings.watermarkTextSizePercent) ||
      settings.watermarkTextSizePercent < MIN_WATERMARK_TEXT_SIZE_PERCENT ||
      settings.watermarkTextSizePercent > MAX_WATERMARK_TEXT_SIZE_PERCENT ||
      typeof settings.headerDividerColor !== "string" ||
      !HEX_COLOR_PATTERN.test(settings.headerDividerColor) ||
      !["solid", "double", "dashed", "dotted", "tricolor-stars"].includes(
        settings.headerDividerStyle
      ) ||
      settings.headerDividerWidthPt < MIN_DIVIDER_WIDTH_PT ||
      settings.headerDividerWidthPt > MAX_DIVIDER_WIDTH_PT ||
      !HEX_COLOR_PATTERN.test(settings.frameColor) ||
      !isDocumentFrameStyle(settings.frameStyle) ||
      !["edge", "text"].includes(settings.framePosition) ||
      !Number.isFinite(settings.frameOffsetMm) ||
      settings.frameOffsetMm < 0 ||
      settings.frameOffsetMm > 35 ||
      ![
        settings.frameOffsetTopMm,
        settings.frameOffsetRightMm,
        settings.frameOffsetBottomMm,
        settings.frameOffsetLeftMm,
      ].every(
        value =>
          Number.isFinite(value) && value >= 0 && value <= MAX_PAGE_MARGIN_MM
      ) ||
      settings.frameWidthPt < MIN_FRAME_WIDTH_PT ||
      settings.frameWidthPt > MAX_FRAME_WIDTH_PT ||
      !DOCUMENT_FONT_FAMILIES.includes(settings.documentFontFamily) ||
      !Number.isInteger(settings.documentFontSizePt) ||
      settings.documentFontSizePt < MIN_DOCUMENT_FONT_SIZE_PT ||
      settings.documentFontSizePt > MAX_DOCUMENT_FONT_SIZE_PT ||
      !DOCUMENT_FONT_WEIGHTS.includes(settings.documentFontWeight) ||
      !DOCUMENT_LINE_SPACING_OPTIONS.includes(settings.documentLineSpacing) ||
      !HEX_COLOR_PATTERN.test(settings.documentFontColor) ||
      !DOCUMENT_FONT_FAMILIES.includes(settings.recipientFontFamily) ||
      !Number.isInteger(settings.recipientFontSizePt) ||
      settings.recipientFontSizePt < MIN_RECIPIENT_FONT_SIZE_PT ||
      settings.recipientFontSizePt > MAX_RECIPIENT_FONT_SIZE_PT ||
      !DOCUMENT_FONT_WEIGHTS.includes(settings.recipientFontWeight) ||
      !HEX_COLOR_PATTERN.test(settings.recipientFontColor) ||
      ![
        settings.pageMarginTopMm,
        settings.pageMarginRightMm,
        settings.pageMarginBottomMm,
        settings.pageMarginLeftMm,
      ].every(
        value =>
          Number.isFinite(value) && value >= 0 && value <= MAX_PAGE_MARGIN_MM
      ) ||
      typeof settings.watermarkText !== "string" ||
      settings.watermarkText.trim().length === 0 ||
      typeof settings.headerTitle !== "string" ||
      typeof settings.headerSubtitle !== "string" ||
      typeof settings.headerChiefRank !== "string" ||
      typeof settings.headerChiefName !== "string" ||
      typeof settings.headerShowLogo !== "boolean" ||
      !Number.isInteger(settings.headerLogoSize) ||
      settings.headerLogoSize < MIN_HEADER_LOGO_SIZE ||
      settings.headerLogoSize > MAX_HEADER_LOGO_SIZE ||
      !isDocumentDateFormat(settings.documentDateFormat) ||
      !Number.isInteger(settings.headerTopPaddingMm) ||
      settings.headerTopPaddingMm < 0 ||
      settings.headerTopPaddingMm > MAX_HEADER_PADDING_MM ||
      !Number.isInteger(settings.headerHorizontalPaddingMm) ||
      settings.headerHorizontalPaddingMm < 0 ||
      settings.headerHorizontalPaddingMm > MAX_HEADER_PADDING_MM ||
      !Number.isInteger(settings.headerBottomPaddingMm) ||
      settings.headerBottomPaddingMm < 0 ||
      settings.headerBottomPaddingMm > MAX_HEADER_PADDING_MM ||
      !["spread", "center", "right"].includes(settings.headerAlignment)
    ) {
      throw new Error(DOCUMENT_SETTINGS_LOAD_ERROR);
    }
    return settings;
  } catch {
    throw new Error(DOCUMENT_SETTINGS_LOAD_ERROR);
  }
}
