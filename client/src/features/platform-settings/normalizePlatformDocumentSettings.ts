import {
  DEFAULT_PLATFORM_DOCUMENT_SETTINGS,
  DEFAULT_DOCUMENT_PAGE_SETUP,
  DOCUMENT_PAGE_NUMBER_FORMATS,
  DOCUMENT_PAGE_ORIENTATIONS,
  DOCUMENT_PAGE_SIZES,
  DOCUMENT_DATE_FORMATS,
  DOCUMENT_FONT_FAMILIES,
  DOCUMENT_FONT_WEIGHTS,
  DOCUMENT_LINE_SPACING_OPTIONS,
  HEX_COLOR_PATTERN,
  MIN_DOCUMENT_FONT_SIZE_PT,
  MAX_DOCUMENT_FONT_SIZE_PT,
  MIN_RECIPIENT_FONT_SIZE_PT,
  MAX_RECIPIENT_FONT_SIZE_PT,
  MIN_SIGNATURE_FONT_SIZE_PT,
  MAX_SIGNATURE_FONT_SIZE_PT,
  MIN_HEADER_FONT_SIZE_PT,
  MAX_HEADER_FONT_SIZE_PT,
  MAX_HEADER_LOGO_SIZE,
  MIN_HEADER_LOGO_SIZE,
  MAX_HEADER_FOOTER_DISTANCE_MM,
  MAX_GUTTER_MM,
  MAX_PAGE_NUMBER_START,
  isDocumentFrameStyle,
  type DocumentTextRow,
  type DocumentPageSetupSettings,
  type PlatformDocumentSettings,
} from "@shared/features/platform-settings/platformDocumentSettings";

type SettingsInput = Partial<PlatformDocumentSettings> | null | undefined;

function safeText(value: unknown, fallback: string, limit: number): string {
  if (typeof value !== "string") return fallback;
  return value.trim().slice(0, limit);
}

function safeNumber(value: unknown, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

function safeFrameOffset(value: unknown, fallback: number): number {
  return Math.min(35, Math.max(0, safeNumber(value, fallback)));
}

function safeBoolean(value: unknown, fallback: boolean): boolean {
  return typeof value === "boolean" ? value : fallback;
}

function safeFontFamily(value: unknown, fallback: string): string {
  return typeof value === "string" &&
    DOCUMENT_FONT_FAMILIES.includes(
      value as (typeof DOCUMENT_FONT_FAMILIES)[number]
    )
    ? value
    : fallback;
}

function safeFontWeight(value: unknown, fallback: number): number {
  return DOCUMENT_FONT_WEIGHTS.includes(
    value as (typeof DOCUMENT_FONT_WEIGHTS)[number]
  )
    ? (value as number)
    : fallback;
}

function boundedFontSize(
  value: unknown,
  fallback: number,
  minimum: number,
  maximum: number
): number {
  const number = safeNumber(value, fallback);
  return Math.max(minimum, Math.min(maximum, number));
}

function safeHexColor(value: unknown, fallback: string): string {
  return typeof value === "string" && HEX_COLOR_PATTERN.test(value.trim())
    ? value.trim()
    : fallback;
}

function isUnitRoleLine(value: string): boolean {
  return /^(?:رئيس|مدير|قائد)(?:\s|$)/u.test(value.trim());
}

function isRankLine(value: string): boolean {
  return /^(?:المقدم|مقدّم|مقدم|العقيد|عقيد|العميد|عميد|الرائد|رائد|النقيب|نقيب|الملازم|ملازم|اللواء|لواء|مساعد)(?:\s|$)/u.test(
    value.trim()
  );
}

function safeRows(
  value: unknown,
  fallback: readonly DocumentTextRow[]
): DocumentTextRow[] {
  if (!Array.isArray(value)) return fallback.map(row => ({ ...row }));

  return value.slice(0, 12).map(item => {
    const row =
      item !== null && typeof item === "object"
        ? (item as Record<string, unknown>)
        : {};
    return {
      right: safeText(row.right, "", 255),
      left: safeText(row.left, "", 255),
    };
  });
}

function safeDistanceMm(value: unknown, fallback: number): number {
  const number = safeNumber(value, fallback);
  return Math.max(0, Math.min(MAX_HEADER_FOOTER_DISTANCE_MM, number));
}

function safeGutterMm(value: unknown, fallback: number): number {
  const number = safeNumber(value, fallback);
  return Math.max(0, Math.min(MAX_GUTTER_MM, number));
}

export function normalizeDocumentPageSetup(
  input: unknown
): DocumentPageSetupSettings {
  const defaults = DEFAULT_DOCUMENT_PAGE_SETUP;
  const source =
    input !== null && typeof input === "object"
      ? (input as Partial<DocumentPageSetupSettings>)
      : {};
  const start = Math.round(
    safeNumber(source.pageNumberStart, defaults.pageNumberStart)
  );
  return {
    pageSize: DOCUMENT_PAGE_SIZES.includes(
      source.pageSize as DocumentPageSetupSettings["pageSize"]
    )
      ? (source.pageSize as DocumentPageSetupSettings["pageSize"])
      : defaults.pageSize,
    orientation: DOCUMENT_PAGE_ORIENTATIONS.includes(
      source.orientation as DocumentPageSetupSettings["orientation"]
    )
      ? (source.orientation as DocumentPageSetupSettings["orientation"])
      : defaults.orientation,
    mirrorMargins: safeBoolean(source.mirrorMargins, defaults.mirrorMargins),
    differentFirstPage: safeBoolean(
      source.differentFirstPage,
      defaults.differentFirstPage
    ),
    showPageNumbers: safeBoolean(
      source.showPageNumbers,
      defaults.showPageNumbers
    ),
    pageNumberFormat: DOCUMENT_PAGE_NUMBER_FORMATS.includes(
      source.pageNumberFormat as DocumentPageSetupSettings["pageNumberFormat"]
    )
      ? (source.pageNumberFormat as DocumentPageSetupSettings["pageNumberFormat"])
      : defaults.pageNumberFormat,
    pageNumberStart: Math.max(0, Math.min(MAX_PAGE_NUMBER_START, start)),
    headerDistanceMm: safeDistanceMm(
      source.headerDistanceMm,
      defaults.headerDistanceMm
    ),
    footerDistanceMm: safeDistanceMm(
      source.footerDistanceMm,
      defaults.footerDistanceMm
    ),
    gutterMm: safeGutterMm(source.gutterMm, defaults.gutterMm),
    showRuler: safeBoolean(source.showRuler, defaults.showRuler),
    showGrid: safeBoolean(source.showGrid, defaults.showGrid),
  };
}

export function normalizePlatformDocumentSettings(
  input: SettingsInput
): PlatformDocumentSettings {
  const source = input !== null && typeof input === "object" ? input : {};
  const defaults = DEFAULT_PLATFORM_DOCUMENT_SETTINGS;
  const storedTitle = safeText(source.headerTitle, defaults.headerTitle, 255);
  const storedSubtitle = safeText(
    source.headerSubtitle,
    defaults.headerSubtitle,
    255
  );
  const storedChiefRank = safeText(
    source.headerChiefRank,
    defaults.headerChiefRank,
    120
  );
  const storedChiefName = safeText(
    source.headerChiefName,
    defaults.headerChiefName,
    255
  );
  const rawChiefRank = safeText(source.headerChiefRank, "", 120);
  const rawChiefName = safeText(source.headerChiefName, "", 255);
  const isPreviousTwoLineDefault =
    storedTitle === "المقدم غسان صالح كنو" &&
    storedSubtitle === "رئيس قسم الشهباء" &&
    (!rawChiefRank || rawChiefRank === defaults.headerChiefRank) &&
    (!rawChiefName || rawChiefName === defaults.headerChiefName);
  const storedSignerLine = [storedTitle, storedSubtitle]
    .filter(Boolean)
    .join(" ");
  const storedRoleLine = [storedChiefRank, storedChiefName]
    .filter(Boolean)
    .join(" ");
  const isReversedSignaturePair =
    isUnitRoleLine(storedSignerLine) && isRankLine(storedRoleLine);

  return {
    ...defaults,
    showMinistryWatermarkText: safeBoolean(
      source.showMinistryWatermarkText,
      defaults.showMinistryWatermarkText
    ),
    watermarkText: safeText(source.watermarkText, defaults.watermarkText, 255),
    watermarkOpacityPercent: safeNumber(
      source.watermarkOpacityPercent,
      defaults.watermarkOpacityPercent
    ),
    watermarkScalePercent: safeNumber(
      source.watermarkScalePercent,
      defaults.watermarkScalePercent
    ),
    // Phase 6: independent text size. Legacy payloads without it inherit the
    // historical combined scale so existing documents render unchanged.
    watermarkTextSizePercent: safeNumber(
      source.watermarkTextSizePercent,
      safeNumber(
        source.watermarkScalePercent,
        defaults.watermarkTextSizePercent
      )
    ),
    headerDividerColor: safeHexColor(
      source.headerDividerColor,
      defaults.headerDividerColor
    ),
    headerDividerStyle: [
      "solid",
      "double",
      "dashed",
      "dotted",
      "tricolor-stars",
    ].includes(source.headerDividerStyle ?? "")
      ? source.headerDividerStyle!
      : defaults.headerDividerStyle,
    headerDividerWidthPt: safeNumber(
      source.headerDividerWidthPt,
      defaults.headerDividerWidthPt
    ),
    headerTitle: isPreviousTwoLineDefault
      ? defaults.headerTitle
      : isReversedSignaturePair
        ? storedChiefRank
        : storedTitle || defaults.headerTitle,
    headerSubtitle: isPreviousTwoLineDefault
      ? defaults.headerSubtitle
      : isReversedSignaturePair
        ? storedChiefName
        : storedSubtitle || defaults.headerSubtitle,
    headerChiefRank: isPreviousTwoLineDefault
      ? defaults.headerChiefRank
      : isReversedSignaturePair
        ? storedTitle
        : storedChiefRank,
    headerChiefName: isPreviousTwoLineDefault
      ? defaults.headerChiefName
      : isReversedSignaturePair
        ? storedSubtitle
        : storedChiefName,
    headerShowLogo: safeBoolean(source.headerShowLogo, defaults.headerShowLogo),
    headerLogoSize: Math.max(
      MIN_HEADER_LOGO_SIZE,
      Math.min(
        MAX_HEADER_LOGO_SIZE,
        Math.round(safeNumber(source.headerLogoSize, defaults.headerLogoSize))
      )
    ),
    documentDateFormat: DOCUMENT_DATE_FORMATS.includes(
      source.documentDateFormat as (typeof DOCUMENT_DATE_FORMATS)[number]
    )
      ? (source.documentDateFormat as (typeof DOCUMENT_DATE_FORMATS)[number])
      : defaults.documentDateFormat,
    headerTopPaddingMm: safeNumber(
      source.headerTopPaddingMm,
      defaults.headerTopPaddingMm
    ),
    headerHorizontalPaddingMm: safeNumber(
      source.headerHorizontalPaddingMm,
      defaults.headerHorizontalPaddingMm
    ),
    headerBottomPaddingMm: safeNumber(
      source.headerBottomPaddingMm,
      defaults.headerBottomPaddingMm
    ),
    headerAlignment: ["spread", "center", "right"].includes(
      source.headerAlignment ?? ""
    )
      ? source.headerAlignment!
      : defaults.headerAlignment,
    pageHeaderRows: safeRows(source.pageHeaderRows, defaults.pageHeaderRows),
    pageFooterRows: safeRows(source.pageFooterRows, defaults.pageFooterRows),
    pageMarginTopMm: safeNumber(
      source.pageMarginTopMm,
      defaults.pageMarginTopMm
    ),
    pageMarginRightMm: safeNumber(
      source.pageMarginRightMm,
      defaults.pageMarginRightMm
    ),
    pageMarginBottomMm: safeNumber(
      source.pageMarginBottomMm,
      defaults.pageMarginBottomMm
    ),
    pageMarginLeftMm: safeNumber(
      source.pageMarginLeftMm,
      defaults.pageMarginLeftMm
    ),
    frameStyle: isDocumentFrameStyle(source.frameStyle)
      ? source.frameStyle
      : defaults.frameStyle,
    framePosition: source.framePosition === "edge" ? "edge" : "text",
    frameOffsetMm: Math.min(
      35,
      Math.max(0, safeNumber(source.frameOffsetMm, defaults.frameOffsetMm))
    ),
    frameOffsetTopMm: safeFrameOffset(
      source.frameOffsetTopMm,
      safeNumber(source.frameOffsetMm, defaults.frameOffsetTopMm)
    ),
    frameOffsetRightMm: safeFrameOffset(
      source.frameOffsetRightMm,
      safeNumber(source.frameOffsetMm, defaults.frameOffsetRightMm)
    ),
    frameOffsetBottomMm: safeFrameOffset(
      source.frameOffsetBottomMm,
      safeNumber(source.frameOffsetMm, defaults.frameOffsetBottomMm)
    ),
    frameOffsetLeftMm: safeFrameOffset(
      source.frameOffsetLeftMm,
      safeNumber(source.frameOffsetMm, defaults.frameOffsetLeftMm)
    ),
    frameColor: safeHexColor(source.frameColor, defaults.frameColor),
    // Guard against zero/negative widths (e.g. partial per-document frame
    // overrides) so the border always renders with a visible stroke.
    frameWidthPt: Math.max(
      0.5,
      Math.min(4, safeNumber(source.frameWidthPt, defaults.frameWidthPt))
    ),
    documentFontFamily: safeFontFamily(
      source.documentFontFamily,
      defaults.documentFontFamily
    ) as PlatformDocumentSettings["documentFontFamily"],
    documentFontSizePt: boundedFontSize(
      source.documentFontSizePt,
      defaults.documentFontSizePt,
      MIN_DOCUMENT_FONT_SIZE_PT,
      MAX_DOCUMENT_FONT_SIZE_PT
    ),
    documentFontWeight: safeFontWeight(
      source.documentFontWeight,
      defaults.documentFontWeight
    ) as PlatformDocumentSettings["documentFontWeight"],
    documentLineSpacing: DOCUMENT_LINE_SPACING_OPTIONS.includes(
      source.documentLineSpacing as (typeof DOCUMENT_LINE_SPACING_OPTIONS)[number]
    )
      ? (source.documentLineSpacing as PlatformDocumentSettings["documentLineSpacing"])
      : defaults.documentLineSpacing,
    documentFontColor: safeHexColor(
      source.documentFontColor,
      defaults.documentFontColor
    ),
    recipientFontFamily: safeFontFamily(
      source.recipientFontFamily,
      defaults.recipientFontFamily
    ) as PlatformDocumentSettings["recipientFontFamily"],
    recipientFontSizePt: boundedFontSize(
      source.recipientFontSizePt,
      defaults.recipientFontSizePt,
      MIN_RECIPIENT_FONT_SIZE_PT,
      MAX_RECIPIENT_FONT_SIZE_PT
    ),
    recipientFontWeight: safeFontWeight(
      source.recipientFontWeight,
      defaults.recipientFontWeight
    ) as PlatformDocumentSettings["recipientFontWeight"],
    recipientFontColor: safeHexColor(
      source.recipientFontColor,
      defaults.recipientFontColor
    ),
    signatureFontFamily: safeFontFamily(
      source.signatureFontFamily,
      defaults.signatureFontFamily
    ) as PlatformDocumentSettings["signatureFontFamily"],
    signatureFontSizePt: boundedFontSize(
      source.signatureFontSizePt,
      defaults.signatureFontSizePt,
      MIN_SIGNATURE_FONT_SIZE_PT,
      MAX_SIGNATURE_FONT_SIZE_PT
    ),
    signatureFontWeight: safeFontWeight(
      source.signatureFontWeight,
      defaults.signatureFontWeight
    ) as PlatformDocumentSettings["signatureFontWeight"],
    signatureFontColor: safeHexColor(
      source.signatureFontColor,
      defaults.signatureFontColor
    ),
    headerFontFamily: safeFontFamily(
      source.headerFontFamily,
      defaults.headerFontFamily
    ) as PlatformDocumentSettings["headerFontFamily"],
    headerFontSizePt: boundedFontSize(
      source.headerFontSizePt,
      defaults.headerFontSizePt,
      MIN_HEADER_FONT_SIZE_PT,
      MAX_HEADER_FONT_SIZE_PT
    ),
    headerFontWeight: safeFontWeight(
      source.headerFontWeight,
      defaults.headerFontWeight
    ) as PlatformDocumentSettings["headerFontWeight"],
    headerFontColor: safeHexColor(
      source.headerFontColor,
      defaults.headerFontColor
    ),
    showVerificationQr: safeBoolean(
      source.showVerificationQr,
      defaults.showVerificationQr
    ),
    pageSetup: normalizeDocumentPageSetup(source.pageSetup),
    updatedAt:
      typeof source.updatedAt === "string" || source.updatedAt instanceof Date
        ? source.updatedAt
        : null,
  };
}
