import { Query } from "node-appwrite";
import {
  DEFAULT_PLATFORM_DOCUMENT_SETTINGS,
  DOCUMENT_DATE_FORMATS,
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
  DOCUMENT_FONT_FAMILIES,
  DOCUMENT_FONT_WEIGHTS,
  DOCUMENT_LINE_SPACING_OPTIONS,
  MIN_DOCUMENT_FONT_SIZE_PT,
  MAX_DOCUMENT_FONT_SIZE_PT,
  MIN_RECIPIENT_FONT_SIZE_PT,
  MAX_RECIPIENT_FONT_SIZE_PT,
  MIN_SIGNATURE_FONT_SIZE_PT,
  MAX_SIGNATURE_FONT_SIZE_PT,
  MIN_HEADER_FONT_SIZE_PT,
  MAX_HEADER_FONT_SIZE_PT,
  isDocumentFrameStyle,
  DEFAULT_DOCUMENT_PAGE_SETUP,
  DOCUMENT_PAGE_SIZES,
  DOCUMENT_PAGE_ORIENTATIONS,
  DOCUMENT_PAGE_NUMBER_FORMATS,
  MAX_HEADER_FOOTER_DISTANCE_MM,
  MAX_GUTTER_MM,
  MAX_PAGE_NUMBER_START,
  type PlatformDocumentSettings,
  type DocumentPageSetupSettings,
  type DocumentTextRow,
} from "../../../shared/features/platform-settings/platformDocumentSettings";
import {
  getAppwriteDatabaseId,
  getAppwriteTablesDB,
} from "../../_core/appwrite";

const TABLE_ID = "platform_document_settings";
const ROW_ID = "1";

function isDocumentFontFamily(
  value: unknown
): value is PlatformDocumentSettings["documentFontFamily"] {
  return DOCUMENT_FONT_FAMILIES.includes(
    value as (typeof DOCUMENT_FONT_FAMILIES)[number]
  );
}

function safeDocumentFontWeight(
  value: unknown,
  fallback: PlatformDocumentSettings["documentFontWeight"]
): PlatformDocumentSettings["documentFontWeight"] {
  const weight = Number(value);
  return DOCUMENT_FONT_WEIGHTS.includes(
    weight as (typeof DOCUMENT_FONT_WEIGHTS)[number]
  )
    ? (weight as PlatformDocumentSettings["documentFontWeight"])
    : fallback;
}

function readDocumentLineSpacing(
  value: unknown
): PlatformDocumentSettings["documentLineSpacing"] {
  const spacing = Number(value);
  if (DOCUMENT_LINE_SPACING_OPTIONS.some(option => option === spacing)) {
    return spacing as PlatformDocumentSettings["documentLineSpacing"];
  }
  return DEFAULT_PLATFORM_DOCUMENT_SETTINGS.documentLineSpacing;
}

type AppwriteRow = Record<string, unknown> & {
  $id: string;
  data?: Record<string, unknown>;
};

const SETTINGS_DATA_KEYS = [
  "id",
  "showMinistryWatermarkText",
  "watermarkOpacityPercent",
  "watermarkScalePercent",
  "watermarkTextSizePercent",
  "headerDividerColor",
  "headerDividerStyle",
  "headerDividerWidthPt",
  "showVerificationQr",
  "updatedByUserId",
  "updatedAt",
  "watermarkText",
  "headerTitle",
  "headerSubtitle",
  "headerChiefRank",
  "headerChiefName",
  "headerShowLogo",
  "headerLogoSize",
  "documentDateFormat",
  "headerTopPaddingMm",
  "headerHorizontalPaddingMm",
  "headerBottomPaddingMm",
  "pageMarginTopMm",
  "pageMarginRightMm",
  "pageMarginBottomMm",
  "pageMarginLeftMm",
  "pageMarginTopMmExact",
  "pageMarginRightMmExact",
  "pageMarginBottomMmExact",
  "pageMarginLeftMmExact",
  "frameStyle",
  "framePosition",
  "frameOffsetMm",
  "frameOffsetTopMm",
  "frameOffsetRightMm",
  "frameOffsetBottomMm",
  "frameOffsetLeftMm",
  "frameColor",
  "frameWidthPt",
  "headerAlignment",
  "pageHeaderRows",
  "pageFooterRows",
  "documentFontFamily",
  "documentFontSizePt",
  "documentFontWeight",
  "documentLineSpacing",
  "documentFontColor",
  "recipientFontFamily",
  "recipientFontSizePt",
  "recipientFontWeight",
  "recipientFontColor",
  "signatureFontFamily",
  "signatureFontSizePt",
  "signatureFontWeight",
  "signatureFontColor",
  "headerFontFamily",
  "headerFontSizePt",
  "headerFontWeight",
  "headerFontColor",
  "pageSetup",
] as const;

function rowData(row: AppwriteRow): Record<string, unknown> {
  return row.data ?? row;
}

async function findSettingsRow(): Promise<AppwriteRow | null> {
  const result = await getAppwriteTablesDB().listRows({
    databaseId: getAppwriteDatabaseId(),
    tableId: TABLE_ID,
    queries: [Query.equal("id", 1), Query.limit(2)],
    total: false,
  });
  const rows = result.rows as AppwriteRow[];
  if (rows.length > 1) {
    throw new Error(
      "Platform document settings contains duplicate singleton rows"
    );
  }
  return rows[0] ?? null;
}

function mapPlatformDocumentSettings(
  row: Record<string, unknown>
): PlatformDocumentSettings {
  const storedOpacity = Number(row.watermarkOpacityPercent);
  const storedColor = row.headerDividerColor;
  const legacyFrameOffset = boundedNumber(
    row.frameOffsetMm,
    0,
    MAX_PAGE_MARGIN_MM,
    DEFAULT_PLATFORM_DOCUMENT_SETTINGS.frameOffsetMm
  );
  return {
    showMinistryWatermarkText:
      typeof row.showMinistryWatermarkText === "boolean"
        ? row.showMinistryWatermarkText
        : DEFAULT_PLATFORM_DOCUMENT_SETTINGS.showMinistryWatermarkText,
    watermarkOpacityPercent:
      Number.isInteger(storedOpacity) &&
      storedOpacity >= 0 &&
      storedOpacity <= MAX_WATERMARK_OPACITY_PERCENT
        ? storedOpacity
        : DEFAULT_PLATFORM_DOCUMENT_SETTINGS.watermarkOpacityPercent,
    watermarkScalePercent:
      Number.isInteger(Number(row.watermarkScalePercent)) &&
      Number(row.watermarkScalePercent) >= MIN_WATERMARK_SCALE_PERCENT &&
      Number(row.watermarkScalePercent) <= MAX_WATERMARK_SCALE_PERCENT
        ? Number(row.watermarkScalePercent)
        : DEFAULT_PLATFORM_DOCUMENT_SETTINGS.watermarkScalePercent,
    // Phase 6: legacy rows predating the independent text-size column keep
    // their historical combined scale for the text pattern.
    watermarkTextSizePercent:
      Number.isInteger(Number(row.watermarkTextSizePercent)) &&
      Number(row.watermarkTextSizePercent) >= MIN_WATERMARK_TEXT_SIZE_PERCENT &&
      Number(row.watermarkTextSizePercent) <= MAX_WATERMARK_TEXT_SIZE_PERCENT
        ? Number(row.watermarkTextSizePercent)
        : Number.isInteger(Number(row.watermarkScalePercent)) &&
            Number(row.watermarkScalePercent) >=
              MIN_WATERMARK_TEXT_SIZE_PERCENT &&
            Number(row.watermarkScalePercent) <= MAX_WATERMARK_TEXT_SIZE_PERCENT
          ? Number(row.watermarkScalePercent)
          : DEFAULT_PLATFORM_DOCUMENT_SETTINGS.watermarkTextSizePercent,
    headerDividerColor:
      typeof storedColor === "string" && HEX_COLOR_PATTERN.test(storedColor)
        ? storedColor
        : DEFAULT_PLATFORM_DOCUMENT_SETTINGS.headerDividerColor,
    headerDividerStyle:
      row.headerDividerStyle === "solid" ||
      row.headerDividerStyle === "double" ||
      row.headerDividerStyle === "dashed" ||
      row.headerDividerStyle === "dotted" ||
      row.headerDividerStyle === "tricolor-stars"
        ? row.headerDividerStyle
        : DEFAULT_PLATFORM_DOCUMENT_SETTINGS.headerDividerStyle,
    headerDividerWidthPt: boundedNumber(
      row.headerDividerWidthPt,
      MIN_DIVIDER_WIDTH_PT,
      MAX_DIVIDER_WIDTH_PT,
      DEFAULT_PLATFORM_DOCUMENT_SETTINGS.headerDividerWidthPt
    ),
    watermarkText:
      typeof row.watermarkText === "string" && row.watermarkText.trim()
        ? row.watermarkText.trim().slice(0, 255)
        : DEFAULT_PLATFORM_DOCUMENT_SETTINGS.watermarkText,
    headerTitle:
      typeof row.headerTitle === "string"
        ? row.headerTitle.trim().slice(0, 255)
        : DEFAULT_PLATFORM_DOCUMENT_SETTINGS.headerTitle,
    headerSubtitle:
      typeof row.headerSubtitle === "string"
        ? row.headerSubtitle.trim().slice(0, 255)
        : DEFAULT_PLATFORM_DOCUMENT_SETTINGS.headerSubtitle,
    headerChiefRank:
      typeof row.headerChiefRank === "string"
        ? row.headerChiefRank.trim().slice(0, 120)
        : DEFAULT_PLATFORM_DOCUMENT_SETTINGS.headerChiefRank,
    headerChiefName:
      typeof row.headerChiefName === "string"
        ? row.headerChiefName.trim().slice(0, 255)
        : DEFAULT_PLATFORM_DOCUMENT_SETTINGS.headerChiefName,
    headerShowLogo:
      typeof row.headerShowLogo === "boolean"
        ? row.headerShowLogo
        : DEFAULT_PLATFORM_DOCUMENT_SETTINGS.headerShowLogo,
    headerLogoSize:
      Number.isInteger(Number(row.headerLogoSize)) &&
      Number(row.headerLogoSize) >= MIN_HEADER_LOGO_SIZE &&
      Number(row.headerLogoSize) <= MAX_HEADER_LOGO_SIZE
        ? Number(row.headerLogoSize)
        : DEFAULT_PLATFORM_DOCUMENT_SETTINGS.headerLogoSize,
    documentDateFormat: DOCUMENT_DATE_FORMATS.includes(
      row.documentDateFormat as (typeof DOCUMENT_DATE_FORMATS)[number]
    )
      ? (row.documentDateFormat as (typeof DOCUMENT_DATE_FORMATS)[number])
      : DEFAULT_PLATFORM_DOCUMENT_SETTINGS.documentDateFormat,
    headerTopPaddingMm:
      Number.isInteger(Number(row.headerTopPaddingMm)) &&
      Number(row.headerTopPaddingMm) >= 0 &&
      Number(row.headerTopPaddingMm) <= MAX_HEADER_PADDING_MM
        ? Number(row.headerTopPaddingMm)
        : DEFAULT_PLATFORM_DOCUMENT_SETTINGS.headerTopPaddingMm,
    headerHorizontalPaddingMm:
      Number.isInteger(Number(row.headerHorizontalPaddingMm)) &&
      Number(row.headerHorizontalPaddingMm) >= 0 &&
      Number(row.headerHorizontalPaddingMm) <= MAX_HEADER_PADDING_MM
        ? Number(row.headerHorizontalPaddingMm)
        : DEFAULT_PLATFORM_DOCUMENT_SETTINGS.headerHorizontalPaddingMm,
    headerBottomPaddingMm: boundedInteger(
      row.headerBottomPaddingMm,
      MAX_HEADER_PADDING_MM,
      DEFAULT_PLATFORM_DOCUMENT_SETTINGS.headerBottomPaddingMm
    ),
    headerAlignment:
      row.headerAlignment === "center" || row.headerAlignment === "right"
        ? row.headerAlignment
        : DEFAULT_PLATFORM_DOCUMENT_SETTINGS.headerAlignment,
    pageHeaderRows: readTextRows(row.pageHeaderRows),
    pageFooterRows: readTextRows(row.pageFooterRows),
    pageMarginTopMm: readPageMargin(
      row.pageMarginTopMmExact,
      row.pageMarginTopMm,
      DEFAULT_PLATFORM_DOCUMENT_SETTINGS.pageMarginTopMm
    ),
    pageMarginRightMm: readPageMargin(
      row.pageMarginRightMmExact,
      row.pageMarginRightMm,
      DEFAULT_PLATFORM_DOCUMENT_SETTINGS.pageMarginRightMm
    ),
    pageMarginBottomMm: readPageMargin(
      row.pageMarginBottomMmExact,
      row.pageMarginBottomMm,
      DEFAULT_PLATFORM_DOCUMENT_SETTINGS.pageMarginBottomMm
    ),
    pageMarginLeftMm: readPageMargin(
      row.pageMarginLeftMmExact,
      row.pageMarginLeftMm,
      DEFAULT_PLATFORM_DOCUMENT_SETTINGS.pageMarginLeftMm
    ),
    frameStyle: isDocumentFrameStyle(row.frameStyle)
      ? row.frameStyle
      : DEFAULT_PLATFORM_DOCUMENT_SETTINGS.frameStyle,
    framePosition: row.framePosition === "edge" ? "edge" : "text",
    frameOffsetMm: legacyFrameOffset,
    frameOffsetTopMm: boundedNumber(
      row.frameOffsetTopMm,
      0,
      MAX_PAGE_MARGIN_MM,
      legacyFrameOffset
    ),
    frameOffsetRightMm: boundedNumber(
      row.frameOffsetRightMm,
      0,
      MAX_PAGE_MARGIN_MM,
      legacyFrameOffset
    ),
    frameOffsetBottomMm: boundedNumber(
      row.frameOffsetBottomMm,
      0,
      MAX_PAGE_MARGIN_MM,
      legacyFrameOffset
    ),
    frameOffsetLeftMm: boundedNumber(
      row.frameOffsetLeftMm,
      0,
      MAX_PAGE_MARGIN_MM,
      legacyFrameOffset
    ),
    frameColor:
      typeof row.frameColor === "string" &&
      HEX_COLOR_PATTERN.test(row.frameColor)
        ? row.frameColor
        : DEFAULT_PLATFORM_DOCUMENT_SETTINGS.frameColor,
    frameWidthPt: boundedNumber(
      row.frameWidthPt,
      MIN_FRAME_WIDTH_PT,
      MAX_FRAME_WIDTH_PT,
      DEFAULT_PLATFORM_DOCUMENT_SETTINGS.frameWidthPt
    ),
    documentFontFamily: isDocumentFontFamily(row.documentFontFamily)
      ? row.documentFontFamily
      : DEFAULT_PLATFORM_DOCUMENT_SETTINGS.documentFontFamily,
    documentFontSizePt: boundedNumber(
      row.documentFontSizePt,
      MIN_DOCUMENT_FONT_SIZE_PT,
      MAX_DOCUMENT_FONT_SIZE_PT,
      DEFAULT_PLATFORM_DOCUMENT_SETTINGS.documentFontSizePt
    ),
    documentFontWeight: safeDocumentFontWeight(
      row.documentFontWeight,
      DEFAULT_PLATFORM_DOCUMENT_SETTINGS.documentFontWeight
    ),
    documentLineSpacing: readDocumentLineSpacing(row.documentLineSpacing),
    documentFontColor:
      typeof row.documentFontColor === "string" &&
      HEX_COLOR_PATTERN.test(row.documentFontColor)
        ? row.documentFontColor
        : DEFAULT_PLATFORM_DOCUMENT_SETTINGS.documentFontColor,
    recipientFontFamily: isDocumentFontFamily(row.recipientFontFamily)
      ? row.recipientFontFamily
      : DEFAULT_PLATFORM_DOCUMENT_SETTINGS.recipientFontFamily,
    recipientFontSizePt: boundedNumber(
      row.recipientFontSizePt,
      MIN_RECIPIENT_FONT_SIZE_PT,
      MAX_RECIPIENT_FONT_SIZE_PT,
      DEFAULT_PLATFORM_DOCUMENT_SETTINGS.recipientFontSizePt
    ),
    recipientFontWeight: safeDocumentFontWeight(
      row.recipientFontWeight,
      DEFAULT_PLATFORM_DOCUMENT_SETTINGS.recipientFontWeight
    ),
    recipientFontColor:
      typeof row.recipientFontColor === "string" &&
      HEX_COLOR_PATTERN.test(row.recipientFontColor)
        ? row.recipientFontColor
        : DEFAULT_PLATFORM_DOCUMENT_SETTINGS.recipientFontColor,
    signatureFontFamily: isDocumentFontFamily(row.signatureFontFamily)
      ? row.signatureFontFamily
      : DEFAULT_PLATFORM_DOCUMENT_SETTINGS.signatureFontFamily,
    signatureFontSizePt: boundedNumber(
      row.signatureFontSizePt,
      MIN_SIGNATURE_FONT_SIZE_PT,
      MAX_SIGNATURE_FONT_SIZE_PT,
      DEFAULT_PLATFORM_DOCUMENT_SETTINGS.signatureFontSizePt
    ),
    signatureFontWeight: safeDocumentFontWeight(
      row.signatureFontWeight,
      DEFAULT_PLATFORM_DOCUMENT_SETTINGS.signatureFontWeight
    ),
    signatureFontColor:
      typeof row.signatureFontColor === "string" &&
      HEX_COLOR_PATTERN.test(row.signatureFontColor)
        ? row.signatureFontColor
        : DEFAULT_PLATFORM_DOCUMENT_SETTINGS.signatureFontColor,
    headerFontFamily: isDocumentFontFamily(row.headerFontFamily)
      ? row.headerFontFamily
      : DEFAULT_PLATFORM_DOCUMENT_SETTINGS.headerFontFamily,
    headerFontSizePt: boundedNumber(
      row.headerFontSizePt,
      MIN_HEADER_FONT_SIZE_PT,
      MAX_HEADER_FONT_SIZE_PT,
      DEFAULT_PLATFORM_DOCUMENT_SETTINGS.headerFontSizePt
    ),
    headerFontWeight: safeDocumentFontWeight(
      row.headerFontWeight,
      DEFAULT_PLATFORM_DOCUMENT_SETTINGS.headerFontWeight
    ),
    headerFontColor:
      typeof row.headerFontColor === "string" &&
      HEX_COLOR_PATTERN.test(row.headerFontColor)
        ? row.headerFontColor
        : DEFAULT_PLATFORM_DOCUMENT_SETTINGS.headerFontColor,
    showVerificationQr:
      typeof row.showVerificationQr === "boolean"
        ? row.showVerificationQr
        : DEFAULT_PLATFORM_DOCUMENT_SETTINGS.showVerificationQr,
    pageSetup: readDocumentPageSetup(row.pageSetup),
    updatedAt: row.updatedAt
      ? new Date(String(row.updatedAt)).toISOString()
      : null,
  };
}

function readDocumentPageSetup(value: unknown): DocumentPageSetupSettings {
  const defaults = DEFAULT_DOCUMENT_PAGE_SETUP;
  let parsed: unknown = value;
  if (typeof value === "string") {
    try {
      parsed = JSON.parse(value) as unknown;
    } catch {
      return { ...defaults };
    }
  }
  const source =
    parsed !== null && typeof parsed === "object"
      ? (parsed as Partial<DocumentPageSetupSettings>)
      : {};
  const boundedDistance = (distance: unknown, fallback: number): number => {
    const number = Number(distance);
    return Number.isFinite(number) && number >= 0
      ? Math.min(number, MAX_HEADER_FOOTER_DISTANCE_MM)
      : fallback;
  };
  const storedStart = Math.round(Number(source.pageNumberStart));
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
    mirrorMargins:
      typeof source.mirrorMargins === "boolean"
        ? source.mirrorMargins
        : defaults.mirrorMargins,
    differentFirstPage:
      typeof source.differentFirstPage === "boolean"
        ? source.differentFirstPage
        : defaults.differentFirstPage,
    showPageNumbers:
      typeof source.showPageNumbers === "boolean"
        ? source.showPageNumbers
        : defaults.showPageNumbers,
    pageNumberFormat: DOCUMENT_PAGE_NUMBER_FORMATS.includes(
      source.pageNumberFormat as DocumentPageSetupSettings["pageNumberFormat"]
    )
      ? (source.pageNumberFormat as DocumentPageSetupSettings["pageNumberFormat"])
      : defaults.pageNumberFormat,
    pageNumberStart:
      Number.isFinite(storedStart) && storedStart >= 0
        ? Math.min(storedStart, MAX_PAGE_NUMBER_START)
        : defaults.pageNumberStart,
    headerDistanceMm: boundedDistance(
      source.headerDistanceMm,
      defaults.headerDistanceMm
    ),
    footerDistanceMm: boundedDistance(
      source.footerDistanceMm,
      defaults.footerDistanceMm
    ),
    gutterMm: Math.min(
      boundedDistance(source.gutterMm, defaults.gutterMm),
      MAX_GUTTER_MM
    ),
    showRuler:
      typeof source.showRuler === "boolean"
        ? source.showRuler
        : defaults.showRuler,
    showGrid:
      typeof source.showGrid === "boolean"
        ? source.showGrid
        : defaults.showGrid,
  };
}

function readTextRows(value: unknown): DocumentTextRow[] {
  let parsed: unknown = value;
  if (typeof value === "string") {
    try {
      parsed = JSON.parse(value);
    } catch {
      parsed = [];
    }
  }
  if (!Array.isArray(parsed)) return [];
  return parsed.slice(0, 12).map(item => {
    const row =
      item && typeof item === "object" ? (item as Record<string, unknown>) : {};
    return {
      right:
        typeof row.right === "string" ? row.right.trim().slice(0, 255) : "",
      left: typeof row.left === "string" ? row.left.trim().slice(0, 255) : "",
    };
  });
}

function boundedInteger(value: unknown, max: number, fallback: number): number {
  if (value === null || value === undefined || value === "") return fallback;
  const number = Number(value);
  return Number.isInteger(number) && number >= 0 && number <= max
    ? number
    : fallback;
}
function boundedNumber(
  value: unknown,
  min: number,
  max: number,
  fallback: number
): number {
  const number = Number(value);
  return Number.isFinite(number) && number >= min && number <= max
    ? number
    : fallback;
}

function readPageMargin(
  exactValue: unknown,
  legacyValue: unknown,
  fallback: number
): number {
  const exact = boundedNumber(exactValue, 0, MAX_PAGE_MARGIN_MM, NaN);
  if (Number.isFinite(exact)) return exact;
  return boundedInteger(legacyValue, MAX_PAGE_MARGIN_MM, fallback);
}

async function writeSettingsRow(
  write: (data: Record<string, unknown>) => Promise<AppwriteRow>,
  data: Record<string, unknown>
): Promise<AppwriteRow> {
  // Never silently omit a rejected setting. A partial write would make the UI
  // report success while losing the owner's selected document configuration.
  // Surface schema drift so it can be fixed through the reviewed Appwrite
  // schema migration instead of weakening the payload.
  return write(data);
}

function dataForExistingRow(
  row: AppwriteRow,
  data: Record<string, unknown>
): Record<string, unknown> {
  const storedKeys = new Set(Object.keys(rowData(row)));
  if (storedKeys.size === 0) {
    throw new Error(
      "Cannot safely update platform document settings: Appwrite returned an empty row"
    );
  }
  // Older SDK responses and isolated repository tests may expose only the
  // user data. In that case there is no reliable schema signal to filter by;
  // retain the existing fail-loud write behavior.
  if (!storedKeys.has("id") && !storedKeys.has("updatedAt")) return data;
  const filtered = Object.fromEntries(
    SETTINGS_DATA_KEYS.filter(key => storedKeys.has(key) && key in data).map(
      key => [key, data[key]]
    )
  );
  if (!("id" in filtered) || !("updatedAt" in filtered)) {
    throw new Error(
      "Cannot safely update platform document settings: required Appwrite fields are missing"
    );
  }
  return filtered;
}

export async function getPlatformDocumentSettings(): Promise<PlatformDocumentSettings> {
  const row = await findSettingsRow();
  if (!row) {
    // A read must not create defaults or overwrite an owner's concurrent save.
    return { ...DEFAULT_PLATFORM_DOCUMENT_SETTINGS, updatedAt: null };
  }
  return mapPlatformDocumentSettings(rowData(row));
}

export async function updatePlatformDocumentSettings(
  values: Omit<PlatformDocumentSettings, "updatedAt">,
  updatedByUserId: number
): Promise<PlatformDocumentSettings> {
  const now = new Date().toISOString();
  const { pageHeaderRows, pageFooterRows, pageSetup, ...scalarValues } = values;
  const data = {
    id: 1,
    ...scalarValues,
    // pageSetup is a nested object in the API contract. Appwrite columns are
    // scalar, so persist it as JSON text; sending the raw object is rejected
    // by Appwrite ("Invalid document structure") whenever the column exists,
    // and silently dropped values would lose the owner's page setup.
    pageSetup: JSON.stringify(readDocumentPageSetup(pageSetup)),
    pageMarginTopMmExact: values.pageMarginTopMm,
    pageMarginRightMmExact: values.pageMarginRightMm,
    pageMarginBottomMmExact: values.pageMarginBottomMm,
    pageMarginLeftMmExact: values.pageMarginLeftMm,
    framePosition: values.framePosition,
    frameOffsetMm: values.frameOffsetMm,
    pageHeaderRows: JSON.stringify(readTextRows(pageHeaderRows)),
    pageFooterRows: JSON.stringify(readTextRows(pageFooterRows)),
    updatedByUserId,
    updatedAt: now,
  };
  const tables = getAppwriteTablesDB();
  const existing = await findSettingsRow();

  if (existing) {
    const existingData = dataForExistingRow(existing, data);
    const updated = await writeSettingsRow(
      nextData =>
        tables.updateRow({
          databaseId: getAppwriteDatabaseId(),
          tableId: TABLE_ID,
          rowId: existing.$id,
          data: nextData,
        }) as Promise<AppwriteRow>,
      existingData
    );
    return mapPlatformDocumentSettings(rowData(updated as AppwriteRow));
  }

  try {
    const created = await writeSettingsRow(
      nextData =>
        tables.createRow({
          databaseId: getAppwriteDatabaseId(),
          tableId: TABLE_ID,
          rowId: ROW_ID,
          data: nextData,
        }) as Promise<AppwriteRow>,
      data
    );
    return mapPlatformDocumentSettings(rowData(created as AppwriteRow));
  } catch (error) {
    // If two first-time saves race, the unique id index lets one win. Reload
    // the winning row and apply this owner's requested values to that row.
    const code =
      error && typeof error === "object" && "code" in error
        ? Number((error as { code?: unknown }).code)
        : 0;
    if (code !== 409) {
      throw new Error(
        `Failed to save platform document settings: ${
          error instanceof Error ? error.message : String(error)
        }`
      );
    }
    const raced = await findSettingsRow();
    if (!raced) throw error;
    const racedData = dataForExistingRow(raced, data);
    const updated = await writeSettingsRow(
      nextData =>
        tables.updateRow({
          databaseId: getAppwriteDatabaseId(),
          tableId: TABLE_ID,
          rowId: raced.$id,
          data: nextData,
        }) as Promise<AppwriteRow>,
      racedData
    );
    return mapPlatformDocumentSettings(rowData(updated as AppwriteRow));
  }
}
