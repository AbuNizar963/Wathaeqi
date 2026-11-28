export type DocumentExportMetrics = {
  width: number;
  height: number;
};

/**
 * Measures the page border box rather than the preview viewport. This keeps
 * raster exports independent from RTL scroll containers and preview transforms.
 */
export function measureDocumentExportPage(
  element: HTMLElement,
  extraHeight = 0
): DocumentExportMetrics {
  const computedStyle = window.getComputedStyle(element);
  const borderHorizontal =
    (Number.parseFloat(computedStyle.borderLeftWidth) || 0) +
    (Number.parseFloat(computedStyle.borderRightWidth) || 0);
  const borderVertical =
    (Number.parseFloat(computedStyle.borderTopWidth) || 0) +
    (Number.parseFloat(computedStyle.borderBottomWidth) || 0);

  return {
    width: Math.max(
      element.offsetWidth,
      element.clientWidth + borderHorizontal
    ),
    height: Math.max(
      element.offsetHeight,
      element.scrollHeight + borderVertical + Math.max(0, extraHeight)
    ),
  };
}

/**
 * Overrides only the outer page geometry while html-to-image clones the DOM.
 * The page's own direction is preserved so Arabic shaping and internal RTL
 * layout remain unchanged; preview-only positioning cannot move the capture.
 */
export function getDocumentExportStyle(
  element: HTMLElement,
  metrics: DocumentExportMetrics
): Record<string, string> {
  const direction = window.getComputedStyle(element).direction || "rtl";
  return {
    boxSizing: "border-box",
    width: `${metrics.width}px`,
    height: `${metrics.height}px`,
    minWidth: `${metrics.width}px`,
    minHeight: `${metrics.height}px`,
    maxWidth: "none",
    maxHeight: "none",
    // Keep a containing block for absolute logo/watermark layers while
    // clearing the preview's horizontal positioning below.
    position: "relative",
    inset: "auto",
    left: "auto",
    right: "auto",
    top: "auto",
    bottom: "auto",
    transform: "none",
    transformOrigin: "top left",
    margin: "0",
    overflow: "visible",
    direction,
  };
}
