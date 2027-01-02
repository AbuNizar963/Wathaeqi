import type { DocumentFrameStyle } from "./documentFrameCatalog";

export {
  DOCUMENT_FRAME_STYLES,
  LEGACY_DOCUMENT_FRAME_STYLES,
  WORD_DOCUMENT_FRAME_STYLES,
  getWordDocumentFrameStyle,
  isDocumentFrameStyle,
} from "./documentFrameCatalog";
export type {
  DocumentFrameStyle,
  LegacyDocumentFramePresetId,
  LegacyDocumentFrameStyle,
  WordDocumentFrameStyle,
} from "./documentFrameCatalog";

export type DocumentTextRow = { right: string; left: string };

export const DOCUMENT_FONT_FAMILIES = [
  "Amiri",
  "Aref Ruqaa",
  "IBM Plex Sans Arabic",
  "Noto Naskh Arabic",
  "Cairo",
  "Arial",
  "Tahoma",
  "Traditional Arabic",
  "Times New Roman",
] as const;

export type DocumentFontFamily = (typeof DOCUMENT_FONT_FAMILIES)[number];

export const DOCUMENT_FONT_WEIGHTS = [400, 500, 600, 700, 800] as const;

export type DocumentFontWeight = (typeof DOCUMENT_FONT_WEIGHTS)[number];

export const DOCUMENT_LINE_SPACING_OPTIONS = [1, 1.15, 1.5, 2, 2.5, 3] as const;
export type DocumentLineSpacing =
  (typeof DOCUMENT_LINE_SPACING_OPTIONS)[number];

export type DocumentTypographySettings = {
  documentFontFamily: DocumentFontFamily;
  documentFontSizePt: number;
  documentFontWeight: DocumentFontWeight;
  /** Optional per-document line-spacing override. */
  documentLineSpacing?: DocumentLineSpacing;
  documentFontColor: string;
  recipientFontFamily: DocumentFontFamily;
  recipientFontSizePt: number;
  recipientFontWeight: number;
  recipientFontColor: string;
  signatureFontFamily: DocumentFontFamily;
  signatureFontSizePt: number;
  signatureFontWeight: number;
  signatureFontColor: string;
  headerFontFamily: DocumentFontFamily;
  headerFontSizePt: number;
  headerFontWeight: number;
  headerFontColor: string;
  /**
   * Optional Word-style page setup. Absent on legacy documents, which keep
   * the platform defaults (A4 portrait, platform margins/frames).
   */
  pageSetup?: DocumentPageSetupSettings;
  /**
   * Optional per-document page margins (mm). Absent on legacy documents,
   * which keep the platform margins. Mirrored from the Word Page Setup
   * panel so a document's margins travel with its typography payload.
   */
  pageMarginTopMm?: number;
  pageMarginRightMm?: number;
  pageMarginBottomMm?: number;
  pageMarginLeftMm?: number;
  /**
   * Optional per-document page-border (frame) overrides mirroring the
   * platform frame settings, so the studio Page Setup panel can adjust the
   * frame-to-text / frame-to-page distances per document. Absent fields
   * keep the platform frame values.
   */
  frameStyle?: DocumentFrameStyle;
  framePosition?: "edge" | "text";
  frameOffsetTopMm?: number;
  frameOffsetRightMm?: number;
  frameOffsetBottomMm?: number;
  frameOffsetLeftMm?: number;
  frameColor?: string;
  frameWidthPt?: number;
};

export const DOCUMENT_PAGE_SIZES = [
  "A4",
  "A5",
  "A3",
  "Letter",
  "Legal",
] as const;
export type DocumentPageSize = (typeof DOCUMENT_PAGE_SIZES)[number];

export const DOCUMENT_PAGE_ORIENTATIONS = ["portrait", "landscape"] as const;
export type DocumentPageOrientation =
  (typeof DOCUMENT_PAGE_ORIENTATIONS)[number];

export const DOCUMENT_PAGE_NUMBER_FORMATS = [
  "arabic",
  "roman-lower",
  "roman-upper",
  "none",
] as const;
export type DocumentPageNumberFormat =
  (typeof DOCUMENT_PAGE_NUMBER_FORMATS)[number];

/** Physical page dimensions in millimetres (width × height, portrait). */
export const DOCUMENT_PAGE_DIMENSIONS_MM: Record<
  DocumentPageSize,
  { widthMm: number; heightMm: number }
> = {
  A4: { widthMm: 210, heightMm: 297 },
  A5: { widthMm: 148, heightMm: 210 },
  A3: { widthMm: 297, heightMm: 420 },
  Letter: { widthMm: 215.9, heightMm: 279.4 },
  Legal: { widthMm: 215.9, heightMm: 355.6 },
};

export type DocumentPageSetupSettings = {
  pageSize: DocumentPageSize;
  orientation: DocumentPageOrientation;
  /** Mirrors every margin (Word "mirror margins"). */
  mirrorMargins: boolean;
  /** Different first page: header/footer rows do not render on page 1. */
  differentFirstPage: boolean;
  showPageNumbers: boolean;
  pageNumberFormat: DocumentPageNumberFormat;
  pageNumberStart: number;
  headerDistanceMm: number;
  footerDistanceMm: number;
  /**
   * Word binding gutter (mm): extra space added to the binding edge of
   * every page so bound copies keep their text clear of the binding.
   */
  gutterMm: number;
  showRuler: boolean;
  showGrid: boolean;
};

export const DEFAULT_DOCUMENT_PAGE_SETUP: DocumentPageSetupSettings = {
  pageSize: "A4",
  orientation: "portrait",
  mirrorMargins: false,
  differentFirstPage: false,
  showPageNumbers: true,
  pageNumberFormat: "arabic",
  pageNumberStart: 1,
  // Word default header/footer distance: 0.5 inch = 12.7mm.
  headerDistanceMm: 12.7,
  footerDistanceMm: 12.7,
  gutterMm: 0,
  showRuler: true,
  showGrid: false,
};

export const MAX_HEADER_FOOTER_DISTANCE_MM = 35;
/**
 * Per-document margins (stored inside the document typography JSON, not in
 * Appwrite columns) may go up to 60mm so the Word presets fit — notably
 * "Wide" at 2 inch = 50.8mm side margins. Platform settings keep the
 * stricter MAX_PAGE_MARGIN_MM = 35 column bounds.
 */
export const MAX_DOCUMENT_MARGIN_MM = 60;
export const MAX_GUTTER_MM = 25;
export const MAX_PAGE_NUMBER_START = 999;

export const REFERENCE_DOCUMENT_LOGO_SIZE = 120;
export const DEFAULT_PAGE_MARGIN_MM = 5;
export const DOCUMENT_DATE_FORMATS = [
  "yyyy/MM/dd",
  "dd/MM/yyyy",
  "MM/dd/yyyy",
  "yyyy-MM-dd",
  "dd-MM-yyyy",
  "MM-dd-yyyy",
  "yyyy.MM.dd",
  "dd.MM.yyyy",
  "d MMMM yyyy",
  "MMMM d, yyyy",
  "both:yyyy/MM/dd",
  "both:dd/MM/yyyy",
  "both:d MMMM yyyy",
] as const;

export type DocumentDateFormat = (typeof DOCUMENT_DATE_FORMATS)[number];

export const DOCUMENT_DATE_FORMAT_LABELS: Record<DocumentDateFormat, string> = {
  "yyyy/MM/dd": "2026/11/25 — سنة/شهر/يوم",
  "dd/MM/yyyy": "25/11/2026 — يوم/شهر/سنة",
  "MM/dd/yyyy": "11/25/2026 — شهر/يوم/سنة",
  "yyyy-MM-dd": "2026-11-25 — سنة-شهر-يوم",
  "dd-MM-yyyy": "25-11-2026 — يوم-شهر-سنة",
  "MM-dd-yyyy": "11-25-2026 — شهر-يوم-سنة",
  "yyyy.MM.dd": "2026.11.25 — سنة.شهر.يوم",
  "dd.MM.yyyy": "25.11.2026 — يوم.شهر.سنة",
  "d MMMM yyyy": "25 نوفمبر 2026 — شهر مكتوب",
  "MMMM d, yyyy": "نوفمبر 25, 2026 — شهر مكتوب أولاً",
  "both:yyyy/MM/dd": "2026/11/25 م — 1448/06/15 هـ (ميلادي + هجري)",
  "both:dd/MM/yyyy": "25/11/2026 م — 15/06/1448 هـ (يوم/شهر/سنة)",
  "both:d MMMM yyyy": "25 نوفمبر 2026 م — 15 جمادى الآخرة 1448 هـ",
};

export const DEFAULT_PLATFORM_DOCUMENT_SETTINGS = {
  showMinistryWatermarkText: true,
  watermarkText: "وزارة الداخلية",
  watermarkOpacityPercent: 20,
  watermarkScalePercent: 100,
  /**
   * Independent size of the repeated watermark text pattern (Phase 6).
   * Historically the single watermarkScalePercent scaled both the text
   * pattern and the centred logo; the text now has its own control while
   * watermarkScalePercent keeps scaling the logo only.
   */
  watermarkTextSizePercent: 100,
  headerDividerColor: "#b49a55",
  headerDividerStyle: "double" as const,
  headerDividerWidthPt: 2.25,
  headerTitle: "المقدم",
  headerSubtitle: "غسان صالح كنو",
  headerChiefRank: "رئيس قسم شرطة",
  headerChiefName: "الشهباء",
  headerShowLogo: true,
  headerLogoSize: REFERENCE_DOCUMENT_LOGO_SIZE,
  documentDateFormat: "yyyy/MM/dd" as const,
  headerTopPaddingMm: 0,
  headerHorizontalPaddingMm: 0,
  headerBottomPaddingMm: 6,
  headerAlignment: "spread" as const,
  pageHeaderRows: [] as DocumentTextRow[],
  pageFooterRows: [] as DocumentTextRow[],
  pageMarginTopMm: DEFAULT_PAGE_MARGIN_MM,
  pageMarginRightMm: DEFAULT_PAGE_MARGIN_MM,
  pageMarginBottomMm: DEFAULT_PAGE_MARGIN_MM,
  pageMarginLeftMm: DEFAULT_PAGE_MARGIN_MM,
  frameStyle: "none" as const,
  /** Word-style page-border measurement reference. */
  framePosition: "text" as const,
  /** Distance in millimeters from the selected reference. */
  frameOffsetMm: 2,
  frameOffsetTopMm: 2,
  frameOffsetRightMm: 2,
  frameOffsetBottomMm: 2,
  frameOffsetLeftMm: 2,
  frameColor: "#000000",
  frameWidthPt: 1,
  documentFontFamily: "Cairo" as const,
  documentFontSizePt: 12,
  documentFontWeight: 400 as const,
  documentLineSpacing: 1.15 as const,
  documentFontColor: "#0f172a",
  recipientFontFamily: "Cairo" as const,
  recipientFontSizePt: 12,
  recipientFontWeight: 600 as const,
  recipientFontColor: "#0f172a",
  signatureFontFamily: "Cairo" as const,
  signatureFontSizePt: 12,
  signatureFontWeight: 600 as const,
  signatureFontColor: "#0f172a",
  headerFontFamily: "Cairo" as const,
  headerFontSizePt: 12,
  headerFontWeight: 600 as const,
  headerFontColor: "#0f172a",
  showVerificationQr: true,
  pageSetup: { ...DEFAULT_DOCUMENT_PAGE_SETUP },
} as const;

export type DocumentHeaderAlignment = "spread" | "center" | "right";
export type DocumentDividerStyle =
  "solid" | "double" | "dashed" | "dotted" | "tricolor-stars";
export type PlatformDocumentSettings = {
  showMinistryWatermarkText: boolean;
  watermarkText: string;
  /** Opacity percentage for the watermark text and organization-logo layers. */
  watermarkOpacityPercent: number;
  /** Logo watermark scale percentage (centred emblem layer only). */
  watermarkScalePercent: number;
  /**
   * Repeated watermark text size percentage, independent of the logo scale.
   * Legacy stored rows without this value fall back to watermarkScalePercent
   * in the repository/normalizer so existing configurations keep rendering.
   */
  watermarkTextSizePercent: number;
  headerDividerColor: string;
  headerDividerStyle: DocumentDividerStyle;
  headerDividerWidthPt: number;
  headerTitle: string;
  headerSubtitle: string;
  headerChiefRank: string;
  headerChiefName: string;
  headerShowLogo: boolean;
  headerLogoSize: number;
  documentDateFormat: DocumentDateFormat;
  headerTopPaddingMm: number;
  headerHorizontalPaddingMm: number;
  headerBottomPaddingMm: number;
  headerAlignment: DocumentHeaderAlignment;
  pageHeaderRows: DocumentTextRow[];
  pageFooterRows: DocumentTextRow[];
  pageMarginTopMm: number;
  pageMarginRightMm: number;
  pageMarginBottomMm: number;
  pageMarginLeftMm: number;
  frameStyle: DocumentFrameStyle;
  framePosition: "edge" | "text";
  frameOffsetMm: number;
  frameOffsetTopMm: number;
  frameOffsetRightMm: number;
  frameOffsetBottomMm: number;
  frameOffsetLeftMm: number;
  frameColor: string;
  frameWidthPt: number;
  documentFontFamily: DocumentFontFamily;
  documentFontSizePt: number;
  documentFontWeight: DocumentFontWeight;
  documentLineSpacing: DocumentLineSpacing;
  documentFontColor: string;
  recipientFontFamily: DocumentFontFamily;
  recipientFontSizePt: number;
  recipientFontWeight: DocumentFontWeight;
  recipientFontColor: string;
  signatureFontFamily: DocumentFontFamily;
  signatureFontSizePt: number;
  signatureFontWeight: DocumentFontWeight;
  signatureFontColor: string;
  headerFontFamily: DocumentFontFamily;
  headerFontSizePt: number;
  headerFontWeight: DocumentFontWeight;
  headerFontColor: string;
  showVerificationQr: boolean;
  pageSetup: DocumentPageSetupSettings;
  updatedAt?: string | Date | null;
};

export const MAX_WATERMARK_OPACITY_PERCENT = 60;
export const MIN_WATERMARK_SCALE_PERCENT = 40;
export const MAX_WATERMARK_SCALE_PERCENT = 180;
export const MIN_WATERMARK_TEXT_SIZE_PERCENT = 40;
export const MAX_WATERMARK_TEXT_SIZE_PERCENT = 200;
export const MIN_HEADER_LOGO_SIZE = 60;
export const MAX_HEADER_LOGO_SIZE = 240;
export const MAX_HEADER_PADDING_MM = 30;
export const MAX_PAGE_MARGIN_MM = 35;
export const MIN_DIVIDER_WIDTH_PT = 0.5;
export const MAX_DIVIDER_WIDTH_PT = 6;
export const MIN_FRAME_WIDTH_PT = 0.5;
export const MAX_FRAME_WIDTH_PT = 4;
export const MIN_DOCUMENT_FONT_SIZE_PT = 9;
export const MAX_DOCUMENT_FONT_SIZE_PT = 72;
export const MIN_RECIPIENT_FONT_SIZE_PT = 9;
export const MAX_RECIPIENT_FONT_SIZE_PT = 72;
export const MIN_SIGNATURE_FONT_SIZE_PT = 9;
export const MAX_SIGNATURE_FONT_SIZE_PT = 72;
export const MIN_HEADER_FONT_SIZE_PT = 8;
export const MAX_HEADER_FONT_SIZE_PT = 72;
export const HEX_COLOR_PATTERN = /^#[0-9A-Fa-f]{6}$/;
