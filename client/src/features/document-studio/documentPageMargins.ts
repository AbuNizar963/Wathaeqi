import {
  DEFAULT_PAGE_MARGIN_MM,
  MAX_DOCUMENT_MARGIN_MM,
  getWordDocumentFrameStyle,
  type PlatformDocumentSettings,
} from "@shared/features/platform-settings/platformDocumentSettings";

export type DocumentPageMarginsPt = {
  top: number;
  right: number;
  bottom: number;
  left: number;
};

export type DocumentPageMarginsMm = {
  top: number;
  right: number;
  bottom: number;
  left: number;
};

/**
 * Word keeps a visible breathing room between the page border and the first
 * line of text. With the platform's 5mm margins and a 2mm frame offset the
 * raw gap is only ~2mm, so the letterhead looks glued to the frame. Every
 * side that actually carries a border therefore guarantees at least this
 * clearance between the outer edge of the frame stroke and the text area.
 */
export const MIN_FRAME_TEXT_CLEARANCE_MM = 6;

function normalizeFrameOffsetMm(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value)
    ? Math.min(35, Math.max(0, value))
    : 2;
}

/**
 * Effective text margins for preview and print: when a page frame is drawn,
 * each side's text margin grows (only if needed) so the frame-to-text gap
 * reaches {@link MIN_FRAME_TEXT_CLEARANCE_MM}. The frame itself is drawn
 * from the same effective margins in `DocumentFrameDecoration`, which keeps
 * preview and printed output identical. Documents without a frame keep
 * their exact configured margins.
 */
export function getEffectiveDocumentPageMarginsMm(
  settings?: Partial<PlatformDocumentSettings> | null
): DocumentPageMarginsMm {
  const margins = getDocumentPageMarginsMm(settings);
  // Preview treats a missing frame style as "none"; keep the same meaning
  // here so partial settings objects never grow phantom clearances. The
  // frame stays at its configured absolute position and only the text
  // area moves inward until the gap is wide enough.
  if (
    settings?.frameStyle == null ||
    getWordDocumentFrameStyle(settings.frameStyle) === "none"
  ) {
    return margins;
  }
  const position = settings?.framePosition === "edge" ? "edge" : "text";
  const frameWidthMm =
    (typeof settings?.frameWidthPt === "number" &&
    Number.isFinite(settings.frameWidthPt) &&
    settings.frameWidthPt > 0
      ? settings.frameWidthPt
      : 1) *
    (25.4 / 72);
  const legacyOffsetMm = normalizeFrameOffsetMm(settings?.frameOffsetMm);
  const ensureClearance = (marginMm: number, offsetMm: number): number => {
    const frameInsetMm =
      position === "edge"
        ? offsetMm + frameWidthMm
        : Math.max(
            0,
            // Outer stroke edge measured from the sheet edge (the frame
            // centerline sits half a stroke inside it).
            marginMm - offsetMm
          );
    const gapMm = marginMm - frameInsetMm;
    return gapMm >= MIN_FRAME_TEXT_CLEARANCE_MM
      ? marginMm
      : Math.min(
          MAX_DOCUMENT_MARGIN_MM,
          frameInsetMm + MIN_FRAME_TEXT_CLEARANCE_MM
        );
  };
  return {
    top: ensureClearance(
      margins.top,
      normalizeFrameOffsetMm(settings?.frameOffsetTopMm ?? legacyOffsetMm)
    ),
    right: ensureClearance(
      margins.right,
      normalizeFrameOffsetMm(settings?.frameOffsetRightMm ?? legacyOffsetMm)
    ),
    bottom: ensureClearance(
      margins.bottom,
      normalizeFrameOffsetMm(settings?.frameOffsetBottomMm ?? legacyOffsetMm)
    ),
    left: ensureClearance(
      margins.left,
      normalizeFrameOffsetMm(settings?.frameOffsetLeftMm ?? legacyOffsetMm)
    ),
  };
}

export function millimetersToPoints(value: number): number {
  return (value * 72) / 25.4;
}

function normalizePageMargin(value: unknown): number {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return millimetersToPoints(DEFAULT_PAGE_MARGIN_MM);
  }

  // Per-document margins live in the typography JSON (not Appwrite
  // columns), so they may reach the Word "Wide" preset (50.8mm). The
  // platform-settings columns keep their own stricter 35mm bound.
  const millimeters = Math.min(MAX_DOCUMENT_MARGIN_MM, Math.max(0, value));
  return millimetersToPoints(millimeters);
}

function normalizePageMarginMm(value: unknown): number {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return DEFAULT_PAGE_MARGIN_MM;
  }

  return Math.min(MAX_DOCUMENT_MARGIN_MM, Math.max(0, value));
}

export function getDocumentPageMarginsMm(
  settings?: Partial<PlatformDocumentSettings> | null
): DocumentPageMarginsMm {
  return {
    top: normalizePageMarginMm(settings?.pageMarginTopMm),
    right: normalizePageMarginMm(settings?.pageMarginRightMm),
    bottom: normalizePageMarginMm(settings?.pageMarginBottomMm),
    left: normalizePageMarginMm(settings?.pageMarginLeftMm),
  };
}

/**
 * Convert the existing document-settings margins to physical typographic
 * points. This is the single source used by the A4 editor/preview and the
 * print pipeline; it deliberately does not introduce a second margin setting.
 */
export function getDocumentPageMarginsPt(
  settings?: Partial<PlatformDocumentSettings> | null
): DocumentPageMarginsPt {
  return {
    top: normalizePageMargin(settings?.pageMarginTopMm),
    right: normalizePageMargin(settings?.pageMarginRightMm),
    bottom: normalizePageMargin(settings?.pageMarginBottomMm),
    left: normalizePageMargin(settings?.pageMarginLeftMm),
  };
}

export function getDocumentPagePaddingPt(
  settings?: Partial<PlatformDocumentSettings> | null
): string {
  const margins = getDocumentPageMarginsPt(settings);
  return [
    `${margins.top.toFixed(6)}pt`,
    `${margins.right.toFixed(6)}pt`,
    `${margins.bottom.toFixed(6)}pt`,
    `${margins.left.toFixed(6)}pt`,
  ].join(" ");
}

/**
 * Serialize the same four settings in their original physical unit. Keeping
 * the page padding in millimeters avoids a unit round-trip when the browser
 * lays out and prints the A4 page.
 */
export function getDocumentPagePaddingMm(
  settings?: Partial<PlatformDocumentSettings> | null
): string {
  const margins = getEffectiveDocumentPageMarginsMm(settings);
  return [margins.top, margins.right, margins.bottom, margins.left]
    .map(value => `${value.toFixed(6)}mm`)
    .join(" ");
}
