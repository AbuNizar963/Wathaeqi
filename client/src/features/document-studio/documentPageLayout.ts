// CSS pixels at 96dpi; this keeps the preview aligned with @page size: A4.
export const A4_PREVIEW_WIDTH = (210 / 25.4) * 96;
export const A4_PAGE_HEIGHT_RATIO = 297 / 210;
export const A4_PREVIEW_PAGE_HEIGHT = A4_PREVIEW_WIDTH * A4_PAGE_HEIGHT_RATIO;
export const A4_PAGE_ROUNDING_TOLERANCE_PX = 1;

export type A4LineBox = {
  xStart: number;
  xEnd: number;
  top: number;
  bottom: number;
  y: number;
  height: number;
};

export type A4SourcePageBounds = {
  top: number;
  bottom: number;
  height: number;
};

export function getDocumentPreviewPageHeight(contentHeight: number): number {
  if (!Number.isFinite(contentHeight)) return A4_PREVIEW_PAGE_HEIGHT;

  const pages = Math.max(
    1,
    Math.ceil(
      Math.max(0, contentHeight - A4_PAGE_ROUNDING_TOLERANCE_PX) /
        A4_PREVIEW_PAGE_HEIGHT
    )
  );
  return pages * A4_PREVIEW_PAGE_HEIGHT;
}

export function getDocumentPageBreakOffsets(
  pageHeight: number,
  scale: number
): number[] {
  const safeHeight = Number.isFinite(pageHeight)
    ? Math.max(A4_PREVIEW_PAGE_HEIGHT, pageHeight)
    : A4_PREVIEW_PAGE_HEIGHT;
  const safeScale = Number.isFinite(scale) ? Math.max(0, scale) : 1;
  const pageCount = Math.ceil(
    Math.max(0, safeHeight - A4_PAGE_ROUNDING_TOLERANCE_PX) /
      A4_PREVIEW_PAGE_HEIGHT
  );

  return Array.from(
    { length: Math.max(0, pageCount - 1) },
    (_, index) => (index + 1) * A4_PREVIEW_PAGE_HEIGHT * safeScale
  );
}

/** Calculate source-page ranges without splitting a rendered line box. */
export function getA4SourcePageBounds(
  contentHeight: number,
  pageHeight: number,
  lineBoxes: A4LineBox[] = []
): A4SourcePageBounds[] {
  const safeContentHeight = Number.isFinite(contentHeight)
    ? Math.max(1, contentHeight)
    : Math.max(1, pageHeight);
  const safePageHeight = Number.isFinite(pageHeight)
    ? Math.max(1, pageHeight)
    : A4_PREVIEW_PAGE_HEIGHT;
  const safeLines = lineBoxes
    .filter(
      line =>
        Number.isFinite(line.top) &&
        Number.isFinite(line.bottom) &&
        line.bottom > line.top
    )
    .sort((left, right) => left.top - right.top);
  const bounds: A4SourcePageBounds[] = [];
  let top = 0;

  while (top < safeContentHeight) {
    const nominalBottom = Math.min(safeContentHeight, top + safePageHeight);
    const crossingLine = safeLines.find(
      line =>
        line.top < nominalBottom &&
        line.bottom > nominalBottom &&
        line.bottom <= safeContentHeight + A4_PAGE_ROUNDING_TOLERANCE_PX
    );
    const bottom =
      crossingLine && crossingLine.top > top + 1
        ? crossingLine.top
        : nominalBottom;
    const remainingHeight = safeContentHeight - bottom;

    // When the line has already been moved to the top of this final sheet,
    // its top no longer crosses the nominal boundary. The previous condition
    // then fell through to nominalBottom and clipped a fractional tail.
    // Extend the final capture to the measured line bottom instead.
    if (
      crossingLine &&
      crossingLine.top <= top + 1 &&
      crossingLine.bottom > safeContentHeight &&
      crossingLine.bottom <=
        safeContentHeight + A4_PAGE_ROUNDING_TOLERANCE_PX
    ) {
      const finalBottom = Math.max(safeContentHeight, crossingLine.bottom);
      bounds.push({
        top,
        bottom: finalBottom,
        height: Math.max(1, finalBottom - top),
      });
      break;
    }

    if (
      remainingHeight > 0 &&
      remainingHeight <= A4_PAGE_ROUNDING_TOLERANCE_PX
    ) {
      // scrollHeight is integer-rounded. If the final rendered line extends
      // fractionally past that edge, retain the whole line in this sheet
      // instead of silently clipping its lower edge during raster capture.
      const finalBottom = Math.max(
        safeContentHeight,
        crossingLine?.bottom ?? nominalBottom
      );
      bounds.push({
        top,
        bottom: finalBottom,
        height: Math.max(1, finalBottom - top),
      });
      break;
    }

    bounds.push({ top, bottom, height: Math.max(1, bottom - top) });
    if (bottom >= safeContentHeight) break;
    top = bottom;
  }

  return bounds.length
    ? bounds
    : [{ top: 0, bottom: safePageHeight, height: safePageHeight }];
}

/**
 * Calculate each page boundary from its absolute position. Rounding each
 * boundary avoids accumulating a fractional-pixel error across printed pages.
 */
export function getA4PagePixelBounds(
  pageIndex: number,
  pixelScale: number
): { top: number; bottom: number; height: number } {
  const safePageIndex = Number.isFinite(pageIndex)
    ? Math.max(0, Math.floor(pageIndex))
    : 0;
  const safeScale = Number.isFinite(pixelScale) ? Math.max(0, pixelScale) : 1;
  const top = Math.round(safePageIndex * A4_PREVIEW_PAGE_HEIGHT * safeScale);
  const bottom = Math.round(
    (safePageIndex + 1) * A4_PREVIEW_PAGE_HEIGHT * safeScale
  );

  return { top, bottom, height: Math.max(1, bottom - top) };
}
