import { createPrintRoot, invokePagePrint } from "../document-library/printDom";
import { showDocumentEditorPrintCopies } from "./documentEditorPrintLayout";
import {
  throwIfAborted,
  type DocumentOperationOptions,
} from "../document-progress/documentProgress";

export type DocumentStudioPrintOrientation = "portrait" | "landscape";

export type DocumentStudioPrintMargins = {
  top: number;
  right: number;
  bottom: number;
  left: number;
};

export type DocumentStudioVectorPrintOptions = {
  orientation?: DocumentStudioPrintOrientation;
  margins?: Partial<DocumentStudioPrintMargins>;
};

export type DocumentStudioVectorPrintLayout = {
  previewPaddingMm: DocumentStudioPrintMargins;
  repeatingHeaderHeightMm: number;
  repeatingFooterHeightMm: number;
};

const ZERO_PRINT_MARGINS: DocumentStudioPrintMargins = {
  top: 0,
  right: 0,
  bottom: 0,
  left: 0,
};

function pixelsToMillimeters(value: number): number {
  return (value * 25.4) / 96;
}

function cssPixelsToMillimeters(value: string): number {
  const pixels = Number.parseFloat(value);
  return Number.isFinite(pixels) ? pixelsToMillimeters(pixels) : 0;
}

function formatMillimeters(value: number): string {
  return `${Number(value.toFixed(3))}mm`;
}

/** Measure semantic page furniture before creating the isolated print clone. */
export function measureDocumentStudioVectorPrintLayout(
  source: HTMLElement,
  usePreviewPadding = true
): DocumentStudioVectorPrintLayout {
  const sourceStyle = window.getComputedStyle(source);
  const previewPaddingMm = usePreviewPadding
    ? {
        top: cssPixelsToMillimeters(sourceStyle.paddingTop),
        right: cssPixelsToMillimeters(sourceStyle.paddingRight),
        bottom: cssPixelsToMillimeters(sourceStyle.paddingBottom),
        left: cssPixelsToMillimeters(sourceStyle.paddingLeft),
      }
    : { ...ZERO_PRINT_MARGINS };

  const measureSection = (
    selector: string,
    requireContent: boolean
  ): number => {
    const sections = source.querySelectorAll<HTMLElement>(selector);
    if (sections.length > 1) {
      throw new Error(
        "تعذر تجهيز الطباعة: توجد أكثر من ترويسة أو تذييل للصفحة."
      );
    }
    const section = sections.item(0);
    if (!section) return 0;
    const style = window.getComputedStyle(section);
    if (style.display === "none" || style.visibility === "hidden") {
      return 0;
    }
    if (
      requireContent &&
      !section.textContent?.trim() &&
      !section.querySelector("img, svg")
    ) {
      return 0;
    }
    const height = section.offsetHeight;
    return Number.isFinite(height) && height > 0
      ? pixelsToMillimeters(height)
      : 0;
  };

  return {
    previewPaddingMm,
    repeatingHeaderHeightMm: measureSection(
      '[data-document-print-section="header"]',
      false
    ),
    repeatingFooterHeightMm: measureSection(
      '[data-document-print-section="footer"]',
      true
    ),
  };
}

export const DEFAULT_DOCUMENT_STUDIO_PRINT_MARGINS = {
  top: 0,
  right: 0,
  bottom: 0,
  left: 0,
} satisfies DocumentStudioPrintMargins;

const MAX_PRINT_MARGIN_MM = 35;

function normalizeMargin(value: number | undefined, fallback: number): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return fallback;
  return Math.min(MAX_PRINT_MARGIN_MM, Math.max(0, value));
}

export function getDocumentStudioPrintPageContentWidthMm(
  orientation: DocumentStudioPrintOrientation = "portrait",
  margins: Partial<DocumentStudioPrintMargins> = {}
): number {
  const pageWidthMm = orientation === "landscape" ? 297 : 210;
  const left = normalizeMargin(margins.left, 0);
  const right = normalizeMargin(margins.right, 0);
  return pageWidthMm - left - right;
}

/**
 * Native Chromium paged media preserves DOM text and vector elements.
 * Semantic headers and footers repeat in the page margins; their measured
 * heights are reserved before body pagination so they cannot cover content.
 */
export function buildDocumentStudioVectorPrintCss(
  options: DocumentStudioVectorPrintOptions = {},
  layout: DocumentStudioVectorPrintLayout = {
    previewPaddingMm: { ...ZERO_PRINT_MARGINS },
    repeatingHeaderHeightMm: 0,
    repeatingFooterHeightMm: 0,
  }
): string {
  const orientation = options.orientation ?? "portrait";
  const pageWidthMm = orientation === "landscape" ? 297 : 210;
  const pageHeightMm = orientation === "landscape" ? 210 : 297;
  const hasExplicitMargins = options.margins !== undefined;
  const previewPadding = hasExplicitMargins
    ? { ...ZERO_PRINT_MARGINS }
    : layout.previewPaddingMm;
  const margins = {
    top:
      normalizeMargin(options.margins?.top, previewPadding.top) +
      layout.repeatingHeaderHeightMm,
    right: normalizeMargin(options.margins?.right, 0),
    bottom:
      normalizeMargin(options.margins?.bottom, previewPadding.bottom) +
      layout.repeatingFooterHeightMm,
    left: normalizeMargin(options.margins?.left, 0),
  };

  if (margins.top + margins.bottom > pageHeightMm - 25) {
    throw new Error(
      "تعذر تجهيز الطباعة: ارتفاع الترويسة والتذييل والهوامش يترك مساحة غير كافية لمحتوى الصفحة."
    );
  }

  return `
    @page {
      size: A4 ${orientation};
      margin: ${margins.top}mm ${margins.right}mm ${margins.bottom}mm ${margins.left}mm;
    }

    html, body {
      width: auto !important;
      min-width: 0 !important;
      max-width: none !important;
      min-height: 0 !important;
      margin: 0 !important;
      padding: 0 !important;
      overflow: visible !important;
      background: #fff !important;
      color: #0f172a !important;
      direction: ltr !important;
    }

    .document-studio-vector-root {
      display: block !important;
      position: relative !important;
      inset: auto !important;
      width: 100% !important;
      min-width: 0 !important;
      max-width: none !important;
      min-height: 0 !important;
      height: auto !important;
      margin: 0 !important;
      overflow: visible !important;
      background: #fff !important;
      color: #0f172a !important;
      direction: rtl;
      font-family: "Amiri", "IBM Plex Sans Arabic", "Cairo", serif;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }

    .document-studio-vector-root *,
    .document-studio-vector-root *::before,
    .document-studio-vector-root *::after {
      box-sizing: border-box;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }

    /*
     * The application-wide raster print stylesheet positions .document-a4-page
     * absolutely. Restore normal flow for the long DOM, then use page-fixed
     * watermark and frame layers so Chromium repeats them on every printed sheet.
     */
    .document-studio-vector-root.document-a4-page {
      /*
       * The print root is exactly one physical sheet wide. Include its preview
       * padding inside that width so the content cannot overflow the A4 page.
       */
      box-sizing: border-box !important;
      position: relative !important;
      inset: auto !important;
      top: auto !important;
      left: auto !important;
      width: 100% !important;
      min-height: 0 !important;
      height: auto !important;
      margin: 0 !important;
      padding: 0 var(--document-studio-vector-padding-right, 0mm) 0 var(--document-studio-vector-padding-left, 0mm) !important;
      overflow: visible !important;
    }

    .document-studio-vector-root.document-a4-page .document-watermark-layer {
      position: fixed !important;
      top: -${margins.top}mm !important;
      left: -${margins.left}mm !important;
      width: ${pageWidthMm}mm !important;
      height: ${pageHeightMm}mm !important;
      overflow: hidden !important;
    }

    .document-studio-vector-root.document-a4-page .document-watermark-layer .page-watermark:not(:first-child) {
      display: none !important;
    }

    .document-studio-vector-root.document-a4-page svg[data-document-frame] {
      position: fixed !important;
      top: -${margins.top}mm !important;
      left: -${margins.left}mm !important;
      width: ${pageWidthMm}mm !important;
      height: ${pageHeightMm}mm !important;
      overflow: hidden !important;
    }

    /*
     * Keep repeating furniture as direct print-root children. The document
     * preview page establishes its own stacking/positioning context, which
     * can prevent Chromium from repeating nested fixed elements reliably.
     * Negative offsets place these siblings into the reserved @page margins.
     */
    .document-studio-vector-page-header {
      position: fixed !important;
      top: -${layout.repeatingHeaderHeightMm}mm !important;
      left: ${previewPadding.left}mm !important;
      right: ${previewPadding.right}mm !important;
      width: auto !important;
      margin: 0 !important;
      z-index: 2;
      break-inside: avoid;
      page-break-inside: avoid;
    }

    .document-studio-vector-page-footer {
      position: fixed !important;
      bottom: -${layout.repeatingFooterHeightMm}mm !important;
      left: ${previewPadding.left}mm !important;
      right: ${previewPadding.right}mm !important;
      width: auto !important;
      margin: 0 !important;
      z-index: 2;
      break-inside: avoid;
      page-break-inside: avoid;
    }

    .document-studio-vector-root img,
    .document-studio-vector-root svg { max-width: 100%; }

    .document-studio-vector-root img,
    .document-studio-vector-root figure,
    .document-studio-vector-root blockquote,
    .document-studio-vector-root tr,
    .document-studio-vector-root .document-signature-block {
      break-inside: avoid;
      page-break-inside: avoid;
    }

    .document-studio-vector-root table {
      width: 100%;
      border-collapse: collapse;
      break-inside: auto;
      page-break-inside: auto;
    }

    .document-studio-vector-root h1,
    .document-studio-vector-root h2,
    .document-studio-vector-root h3 {
      break-after: avoid;
      page-break-after: avoid;
    }

    .document-studio-vector-root .document-studio-no-print,
    .document-studio-vector-root .document-editor-input,
    .document-studio-vector-root .document-editor-warning {
      display: none !important;
    }

    .document-studio-vector-root .document-editor-print-copy {
      display: block !important;
      visibility: visible !important;
    }

    @media screen {
      .document-studio-vector-root { width: 100% !important; }
    }
  `;
}

/**
 * Detach repeating page furniture from the preview page's positioning context.
 * Chromium repeats fixed direct children of the print root more consistently
 * than fixed descendants of the transformed A4 preview tree.
 */
export function extractDocumentStudioVectorPrintFurniture(
  clone: HTMLElement
): {
  header: HTMLElement | null;
  footer: HTMLElement | null;
} {
  const header = clone.querySelector<HTMLElement>(
    '[data-document-print-section="header"]'
  );
  const footer = clone.querySelector<HTMLElement>(
    '[data-document-print-section="footer"]'
  );

  if (header) {
    header.classList.add("document-studio-vector-page-header");
    header.remove();
  }
  if (footer) {
    footer.classList.add("document-studio-vector-page-footer");
    footer.remove();
  }

  return { header, footer };
}

/** Clone the live preview; the editor and its temporary styles stay untouched. */
export function createDocumentStudioVectorPrintClone(
  source: HTMLElement,
  usePreviewPadding = true,
  orientation: DocumentStudioPrintOrientation = "portrait",
  layout: DocumentStudioVectorPrintLayout = {
    previewPaddingMm: { ...ZERO_PRINT_MARGINS },
    repeatingHeaderHeightMm: 0,
    repeatingFooterHeightMm: 0,
  }
): HTMLElement {
  const textOnlyPreview = source.querySelector(
    '.document-plain-editor[data-document-editor-print-fidelity="text-only"]'
  );
  if (textOnlyPreview) {
    throw new Error(
      "لا يمكن إنشاء PDF متجهي لأن معاينة الوثيقة الحالية تختزل عناصر منسقة إلى نص فقط. استخدم مسار الطباعة الحالي حتى يدعم المحرك هذه العناصر."
    );
  }

  // Synchronize the print-only text twin before cloning so wrapped and trailing
  // textarea lines keep their measured height in the vector document.
  const restorePrintCopies = showDocumentEditorPrintCopies(source);

  try {
    const clone = source.cloneNode(true) as HTMLElement;
    clone.classList.add("document-studio-vector-root");
    clone.removeAttribute("aria-hidden");
    Object.assign(clone.style, {
      width: "100%",
      minWidth: "0",
      maxWidth: "none",
      minHeight: "0",
      height: "auto",
      position: "relative",
      left: "auto",
      right: "auto",
      top: "auto",
      transform: "none",
      transformOrigin: "initial",
      margin: "0",
      padding: "0",
      overflow: "visible",
      border: "0",
      boxShadow: "none",
    });
    const padding = usePreviewPadding
      ? layout.previewPaddingMm
      : ZERO_PRINT_MARGINS;
    clone.style.setProperty(
      "--document-studio-vector-padding-left",
      formatMillimeters(padding.left)
    );
    clone.style.setProperty(
      "--document-studio-vector-padding-right",
      formatMillimeters(padding.right)
    );
    clone.dataset.documentStudioPrintHeaderHeightMm = String(
      layout.repeatingHeaderHeightMm
    );
    clone.dataset.documentStudioPrintFooterHeightMm = String(
      layout.repeatingFooterHeightMm
    );

    clone
      .querySelectorAll(
        ".document-studio-no-print, .document-editor-input, .document-editor-warning"
      )
      .forEach(node => node.remove());

    clone
      .querySelectorAll<HTMLElement>(".document-editor-print-copy")
      .forEach(node => {
        node.style.display = "block";
        node.style.visibility = "visible";
        node.removeAttribute("aria-hidden");
        node.tabIndex = -1;
      });

    clone
      .querySelectorAll(
        ".document-watermark-layer .page-watermark:not(:first-child)"
      )
      .forEach(node => node.remove());

    clone
      .querySelectorAll<SVGSVGElement>("svg[data-document-frame]")
      .forEach(frame => {
        const viewBox = frame
          .getAttribute("viewBox")
          ?.trim()
          .split(/\s+/)
          .map(Number);
        const width =
          viewBox?.length === 4 && Number.isFinite(viewBox[2])
            ? viewBox[2]
            : 794;
        frame.setAttribute("viewBox", `0 0 ${width} 1123`);

        if (orientation === "landscape") {
          const landscapeGroup = frame.querySelector(
            ":scope > g[data-document-frame-landscape]"
          );
          if (!landscapeGroup) {
            const group = frame.ownerDocument.createElementNS(
              "http://www.w3.org/2000/svg",
              "g"
            );
            group.setAttribute("data-document-frame-landscape", "true");
            group.setAttribute("transform", "translate(1123 0) rotate(90)");
            const pageRect = frame.querySelector(":scope > rect");
            if (pageRect) {
              pageRect.setAttribute("width", String(width));
              pageRect.setAttribute("height", "1123");
            }
            while (frame.firstChild) group.append(frame.firstChild);
            frame.append(group);
          }
          frame.setAttribute("viewBox", "0 0 1123 794");
        }
      });

    return clone;
  } finally {
    restorePrintCopies();
  }
}

/**
 * Experimental browser-native print. Call from a user gesture; the browser's
 * print dialog can save the resulting selectable-text/vector PDF.
 */
export async function printDocumentStudioVectorDocument(
  source: HTMLElement,
  title: string,
  options: DocumentStudioVectorPrintOptions = {},
  operation: DocumentOperationOptions = {}
): Promise<void> {
  throwIfAborted(operation.signal);
  if (!source.isConnected) {
    throw new Error("تعذر العثور على صفحة الوثيقة الحالية");
  }

  const orientation = options.orientation ?? "portrait";
  await document.fonts?.ready;
  const usePreviewPadding = options.margins === undefined;
  const layout = measureDocumentStudioVectorPrintLayout(
    source,
    usePreviewPadding
  );
  const pageContentWidthMm = getDocumentStudioPrintPageContentWidthMm(
    orientation,
    options.margins
  );
  const session = createPrintRoot(
    title,
    buildDocumentStudioVectorPrintCss(options, layout),
    pageContentWidthMm
  );

  try {
    // Explicit @page margins replace the preview's built-in padding; keeping
    // both would silently apply the margin twice on every side.
    const clone = createDocumentStudioVectorPrintClone(
      source,
      usePreviewPadding,
      orientation,
      layout
    );
    const pageFurniture = extractDocumentStudioVectorPrintFurniture(clone);
    session.root.append(clone);
    if (pageFurniture.header) session.root.append(pageFurniture.header);
    if (pageFurniture.footer) session.root.append(pageFurniture.footer);
    await invokePagePrint(session.root, operation);
  } catch (error) {
    session.cleanup();
    throw error;
  }
}
