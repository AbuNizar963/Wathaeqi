export const OFFICIAL_ORGANIZATION_NAME = "وزارة الداخلية";
export const DOCUMENT_WATERMARK_ROWS = 33;
export const DOCUMENT_WATERMARK_COLUMNS = 13;
export const DOCUMENT_WATERMARK_DEFAULT_OPACITY = 0.2;

/** The same physical A4 geometry and staggered Ruqaa pattern as the reference. */
export const DOCUMENT_WATERMARK_TEXT_DEFAULT_SCALE = 1;
export const DOCUMENT_WATERMARK_TEXT_MIN_SCALE = 0.4;
export const DOCUMENT_WATERMARK_TEXT_MAX_SCALE = 2;

function clampWatermarkScale(value: number, fallback: number, max: number) {
  return Number.isFinite(value)
    ? Math.min(max, Math.max(DOCUMENT_WATERMARK_TEXT_MIN_SCALE, value))
    : fallback;
}

/**
 * Phase 6: the repeated text pattern and the centred logo scale
 * independently. `scale` (logo) keeps its historical 0.4–1.8 clamp;
 * `textScale` defaults to the logo scale for legacy callers that only
 * pass the combined value.
 */
export function buildDocumentWatermarkCss(
  opacity: number,
  scale = 1,
  textScale?: number
): string {
  const safeOpacity = Number.isFinite(opacity)
    ? Math.min(0.6, Math.max(0, opacity))
    : DOCUMENT_WATERMARK_DEFAULT_OPACITY;
  const safeScale = clampWatermarkScale(scale, 1, 1.8);
  const safeTextScale = clampWatermarkScale(
    textScale ?? safeScale,
    DOCUMENT_WATERMARK_TEXT_DEFAULT_SCALE,
    DOCUMENT_WATERMARK_TEXT_MAX_SCALE
  );
  return [
    ".document-watermark-layer {",
    `  --document-watermark-opacity: ${safeOpacity};`,
    `  --document-watermark-scale: ${safeScale};`,
    `  --document-watermark-text-scale: ${safeTextScale};`,
    "}",
  ].join("\n");
}

/**
 * Returns how many vertically stacked A4 sheets are needed for a measured
 * preview.
 */
export function getA4PreviewPageCount(
  width: number,
  contentHeight: number
): number {
  if (
    !Number.isFinite(width) ||
    !Number.isFinite(contentHeight) ||
    width <= 0 ||
    contentHeight <= 0
  ) {
    return 1;
  }
  const pageHeight = (width * 297) / 210;
  return Math.max(1, Math.ceil(Math.max(0, contentHeight - 1) / pageHeight));
}
