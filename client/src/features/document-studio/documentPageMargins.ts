import {
  DEFAULT_PAGE_MARGIN_MM,
  MAX_DOCUMENT_MARGIN_MM,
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
  const margins = getDocumentPageMarginsMm(settings);
  return [margins.top, margins.right, margins.bottom, margins.left]
    .map(value => `${value.toFixed(6)}mm`)
    .join(" ");
}
