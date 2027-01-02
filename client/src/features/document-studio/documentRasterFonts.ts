const RASTER_FONT_SIZE_ATTRIBUTE = "data-document-raster-font-size";

/** Keep exact computed font sizes while html-to-image serializes its SVG. */
export function markRasterFontSizes(root: HTMLElement): () => void {
  const elements = [
    root,
    ...Array.from(root.querySelectorAll<HTMLElement>("*")),
  ];
  const previousValues = elements.map(element =>
    element.getAttribute(RASTER_FONT_SIZE_ATTRIBUTE)
  );
  elements.forEach(element => {
    element.setAttribute(
      RASTER_FONT_SIZE_ATTRIBUTE,
      window.getComputedStyle(element).fontSize
    );
  });

  return () => {
    elements.forEach((element, index) => {
      const previous = previousValues[index];
      if (previous === null || previous === undefined) {
        element.removeAttribute(RASTER_FONT_SIZE_ATTRIBUTE);
      } else {
        element.setAttribute(RASTER_FONT_SIZE_ATTRIBUTE, previous);
      }
    });
  };
}

/**
 * html-to-image 1.11.x floors computed pixel font sizes before writing its
 * foreignObject. A 12pt size resolves to 15.9999px, which the library turns
 * into 14.9px and visibly shortens right-aligned lines. Restore the original
 * computed sizes in the serialized SVG before drawing it to the A4 canvas.
 */
export function restoreRasterFontSizes(svgDataUrl: string): string {
  const separator = svgDataUrl.indexOf(",");
  if (separator < 0) throw new Error("تعذر قراءة SVG الناتج من تخطيط الطباعة.");

  const svgText = decodeURIComponent(svgDataUrl.slice(separator + 1));
  const svgDocument = new DOMParser().parseFromString(svgText, "image/svg+xml");
  if (svgDocument.querySelector("parsererror")) {
    throw new Error("تعذر استعادة أحجام الخطوط في نسخة الطباعة.");
  }

  for (const element of Array.from(
    svgDocument.querySelectorAll(`[${RASTER_FONT_SIZE_ATTRIBUTE}]`)
  )) {
    const fontSize = element.getAttribute(RASTER_FONT_SIZE_ATTRIBUTE);
    const styledElement = element as Element & { style?: CSSStyleDeclaration };
    if (fontSize && styledElement.style) {
      styledElement.style.setProperty("font-size", fontSize, "important");
    }
    element.removeAttribute(RASTER_FONT_SIZE_ATTRIBUTE);
  }

  return `${svgDataUrl.slice(0, separator + 1)}${encodeURIComponent(
    new XMLSerializer().serializeToString(svgDocument)
  )}`;
}
