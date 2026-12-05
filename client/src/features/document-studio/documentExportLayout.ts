export type DocumentExportMetrics = {
  width: number;
  height: number;
};

function cssBorderBoxSize(
  style: CSSStyleDeclaration,
  dimension: "width" | "height"
): number | null {
  const cssSize = Number.parseFloat(style[dimension]);
  if (!Number.isFinite(cssSize) || cssSize <= 0) return null;
  if (style.boxSizing === "border-box") return cssSize;

  const sides =
    dimension === "width"
      ? (["Left", "Right"] as const)
      : (["Top", "Bottom"] as const);
  const paddingAndBorder = sides.reduce((total, side) => {
    return (
      total +
      (Number.parseFloat(style[`padding${side}`]) || 0) +
      (Number.parseFloat(style[`border${side}Width`]) || 0)
    );
  }, 0);
  return cssSize + paddingAndBorder;
}

function preciseChildBottom(element: HTMLElement, style: CSSStyleDeclaration) {
  if (
    !element.children?.length ||
    typeof element.getBoundingClientRect !== "function"
  ) {
    return 0;
  }

  const pageTop = element.getBoundingClientRect().top;
  const transform = style.transform;
  let scaleY = 1;
  if (transform && transform !== "none") {
    const matrix = new DOMMatrixReadOnly(transform);
    scaleY = Math.max(0.01, Math.hypot(matrix.c, matrix.d));
  }

  return Array.from(element.children).reduce((bottom, child) => {
    if (window.getComputedStyle(child).position === "fixed") return bottom;
    return Math.max(
      bottom,
      (child.getBoundingClientRect().bottom - pageTop) / scaleY
    );
  }, 0);
}

/**
 * Measures the fractional CSS border box rather than the preview viewport.
 * This keeps raster exports independent from RTL scroll containers and preview
 * transforms without changing the text column through integer rounding.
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
  const cssWidth = cssBorderBoxSize(computedStyle, "width");
  const cssHeight = cssBorderBoxSize(computedStyle, "height");
  const scrollHeight = element.scrollHeight + borderVertical;
  const childBottom = preciseChildBottom(element, computedStyle);

  return {
    width:
      cssWidth ??
      Math.max(element.offsetWidth, element.clientWidth + borderHorizontal),
    height:
      cssHeight === null
        ? Math.max(element.offsetHeight, scrollHeight, childBottom) +
          Math.max(0, extraHeight)
        : Math.max(
            cssHeight,
            // scrollHeight is integer-rounded; use it only when it proves overflow
            // beyond the rounded CSS box. Always retain the precise child bottom
            // too, or a fractional final-line descender can be clipped.
            scrollHeight > Math.ceil(cssHeight) ? scrollHeight : 0,
            childBottom
          ) + Math.max(0, extraHeight),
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
