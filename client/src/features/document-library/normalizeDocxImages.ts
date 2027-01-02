export function normalizeDocxLayout(root: ParentNode): void {
  root.querySelectorAll<HTMLImageElement>("img").forEach(image => {
    const container = image.parentElement;
    if (!container || image.naturalWidth <= 0 || image.naturalHeight <= 0)
      return;

    const page = image.closest<HTMLElement>(".docx");
    if (page && container !== page) {
      const pageRect = page.getBoundingClientRect();
      const imageRect = image.getBoundingClientRect();
      const preview = image.closest<HTMLElement>(".document-word-preview");
      const zoom =
        Number.parseFloat(window.getComputedStyle(preview ?? page).zoom) || 1;
      const horizontalCorrection =
        imageRect.right > pageRect.right
          ? pageRect.right - imageRect.right
          : imageRect.left < pageRect.left
            ? pageRect.left - imageRect.left
            : 0;

      // Floating Word drawings can inherit a wider RTL paragraph than the
      // rendered A4 sheet. Keep the original image intact and move only its
      // relative wrapper back inside the page when that happens.
      if (horizontalCorrection) {
        const currentLeft =
          Number.parseFloat(window.getComputedStyle(container).left) || 0;
        container.style.left = `${currentLeft + horizontalCorrection / zoom}px`;
      }
    }

    const containerWidth = container.getBoundingClientRect().width;
    const imageRect = image.getBoundingClientRect();
    if (containerWidth > 0 && imageRect.width > 0 && imageRect.height > 0)
      return;

    const computedImage = window.getComputedStyle(image);
    const computedWidth = Number.parseFloat(computedImage.width);
    const computedHeight = Number.parseFloat(computedImage.height);
    const height =
      imageRect.height ||
      computedHeight ||
      Number.parseFloat(image.getAttribute("height") ?? "") ||
      image.naturalHeight;
    const width =
      imageRect.width ||
      computedWidth ||
      Number.parseFloat(image.getAttribute("width") ?? "") ||
      height * (image.naturalWidth / image.naturalHeight);

    container.style.display = "inline-block";
    container.style.position = "relative";
    container.style.overflow = "visible";
    container.style.width = `${width}px`;
    container.style.height = `${height}px`;
    image.style.display = "block";
    image.style.width = `${width}px`;
    image.style.height = `${height}px`;
  });
}

/**
 * docx-preview renders a header picture watermark as an SVG <image> inside
 * the header element, whose height is only the header margin band — so the
 * centred-on-page watermark is clipped to the top of the sheet. Move such
 * watermark images (identified by the centred absolute style our
 * normalizer writes, or by the classic Word watermark id) up to the page
 * section and centre them on the full page, behind the text.
 */
export function promoteDocxWatermarks(root: ParentNode): void {
  const doc = root.nodeType === 9 ? (root as Document) : root.ownerDocument;
  if (!doc) return;
  const candidates = Array.from(
    root.querySelectorAll<SVGSVGElement>("svg")
  ).filter(svg => {
    const style = svg.getAttribute("style") ?? "";
    return (
      /mso-position-horizontal\s*:\s*center/i.test(style) &&
      /mso-position-vertical\s*:\s*center/i.test(style) &&
      svg.querySelector("image")
    );
  });
  for (const svg of candidates) {
    const page = svg.closest<HTMLElement>("section");
    if (!page) continue;
    const header = svg.closest("header, footer");
    // docx-preview copies the VML shape style onto the <svg>; its width /
    // height attributes are only filled in by a later animation frame, so
    // read the size and rotation from that style instead.
    const shapeStyle = svg.getAttribute("style") ?? "";
    const styleLength = (key: string): string | null => {
      const m = new RegExp(`${key}\\s*:\\s*([\\d.]+)pt`, "i").exec(shapeStyle);
      return m
        ? `${Math.round((Number.parseFloat(m[1] ?? "0") * 96) / 72)}px`
        : null;
    };
    const width =
      styleLength("width") ??
      (svg.getAttribute("width") ? `${svg.getAttribute("width")}px` : null);
    const height =
      styleLength("height") ??
      (svg.getAttribute("height") ? `${svg.getAttribute("height")}px` : null);
    const rotationMatch = /rotation\s*:\s*(-?[\d.]+)/i.exec(shapeStyle);
    const rotation = rotationMatch
      ? Number.parseFloat(rotationMatch[1] ?? "0")
      : 0;
    void header;
    svg.remove();
    svg.classList.add("wathaeqi-docx-watermark");
    svg.style.cssText = [
      "position:absolute",
      "left:50%",
      "top:50%",
      width ? `width:${width}` : "",
      height ? `height:${height}` : "",
      `transform:translate(-50%,-50%)${rotation ? ` rotate(${rotation}deg)` : ""}`,
      "z-index:0",
      "pointer-events:none",
    ]
      .filter(Boolean)
      .join(";");
    const image = svg.querySelector("image");
    if (image) {
      image.removeAttribute("width");
      image.removeAttribute("height");
      image.setAttribute("width", "100%");
      image.setAttribute("height", "100%");
      image.setAttribute("preserveAspectRatio", "none");
    }
    page.style.position = page.style.position || "relative";
    const content = page.querySelector<HTMLElement>("article");
    if (content) {
      content.style.position = "relative";
      content.style.zIndex = "1";
    }
    page.prepend(svg);
  }
}
