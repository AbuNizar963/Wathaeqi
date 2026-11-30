import {
  DEFAULT_PAGE_MARGIN_MM,
  MAX_PAGE_MARGIN_MM,
  type PlatformDocumentSettings,
} from "@shared/features/platform-settings/platformDocumentSettings";

export type DocumentPageMarginsPt = {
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

  const millimeters = Math.min(MAX_PAGE_MARGIN_MM, Math.max(0, value));
  return millimetersToPoints(millimeters);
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
