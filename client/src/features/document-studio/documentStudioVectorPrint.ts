import {
  createPrintRoot,
  invokePagePrint,
  waitForPrintAssets,
} from "../document-library/printDom";
import { showDocumentEditorPrintCopies } from "./documentEditorPrintLayout";
import {
  throwIfAborted,
  type DocumentOperationOptions,
} from "../document-progress/documentProgress";
import {
  getEffectiveDocumentPageMarginsMm,
  type DocumentPageMarginsMm,
} from "./documentPageMargins";
import type { PlatformDocumentSettings } from "@shared/features/platform-settings/platformDocumentSettings";
import { prepareDocumentFrameForLandscape } from "./DocumentFrameDecoration";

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
  documentSettings?: Partial<PlatformDocumentSettings> | null;
};

export const DEFAULT_DOCUMENT_STUDIO_PRINT_MARGINS = {
  top: 0,
  right: 0,
  bottom: 0,
  left: 0,
} satisfies DocumentStudioPrintMargins;

const MAX_PRINT_MARGIN_MM = 35;
const MIN_PRINTABLE_CONTENT_HEIGHT_MM = 20;

function normalizeMargin(
  value: number | undefined,
  fallback: number,
  maximum = MAX_PRINT_MARGIN_MM
): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return fallback;
  return Math.min(maximum, Math.max(0, value));
}

function pixelsToMillimeters(value: number): number {
  return (value * 25.4) / 96;
}

function readCssMillimeters(value: string): number {
  const parsed = Number.parseFloat(value);
  if (!Number.isFinite(parsed)) return 0;
  return value.trim().endsWith("mm") ? parsed : pixelsToMillimeters(parsed);
}

function getPrintSectionHeight(source: HTMLElement, selector: string): number {
  const section = source.querySelector<HTMLElement>(selector);
  if (!section) return 0;
  const height = Math.max(section.offsetHeight, section.scrollHeight);
  return height > 0 ? pixelsToMillimeters(height) : 0;
}

const COMPACT_PRINT_LOGO_SIZE_PX = 48;

/** Shrink only the cloned logo when the header exceeds Chromium's repeat limit. */
function compactPrintHeaderForPagination(printHeader: HTMLElement): void {
  const row = printHeader.querySelector<HTMLElement>(
    ".document-letterhead__row"
  );
  const logoCell = printHeader.querySelector<HTMLElement>(
    ".document-letterhead__logo-cell"
  );
  if (
    !row ||
    !logoCell ||
    window.getComputedStyle(logoCell).display === "none"
  ) {
    return;
  }

  const logoSize = COMPACT_PRINT_LOGO_SIZE_PX;
  row.style.setProperty(
    "grid-template-columns",
    `minmax(0, 1fr) ${logoSize}px minmax(0, 1fr)`,
    "important"
  );
  row.style.setProperty("min-height", `${logoSize}px`, "important");
  logoCell.style.setProperty("width", `${logoSize}px`, "important");
  logoCell.style.setProperty("height", `${logoSize}px`, "important");

  const logo = logoCell.querySelector<HTMLElement>("img");
  logo?.style.setProperty("width", `${logoSize}px`, "important");
  logo?.style.setProperty("height", `${logoSize}px`, "important");
}

function getPrintHeaderVerticalPaddingMm(printHeader: HTMLElement): number {
  const style = window.getComputedStyle(printHeader);
  return (
    readCssMillimeters(style.paddingTop) +
    readCssMillimeters(style.paddingBottom)
  );
}

function reducePrintHeaderVerticalPadding(
  printHeader: HTMLElement,
  requiredReductionMm: number
): void {
  if (requiredReductionMm <= 0) return;

  const style = window.getComputedStyle(printHeader);
  const topPaddingMm = readCssMillimeters(style.paddingTop);
  const bottomPaddingMm = readCssMillimeters(style.paddingBottom);
  const totalPaddingMm = topPaddingMm + bottomPaddingMm;

  if (requiredReductionMm > totalPaddingMm + 0.01) {
    throw new Error(
      `لا تكفي المسافات الرأسية في الترويسة لتكرارها بأمان؛ يلزم تقليل ${requiredReductionMm.toFixed(2)} مم من أصل ${totalPaddingMm.toFixed(2)} مم من الحشو الرأسي.`
    );
  }

  const remainingPaddingRatio = Math.max(
    0,
    (totalPaddingMm - requiredReductionMm) / totalPaddingMm
  );
  printHeader.style.paddingTop = `${topPaddingMm * remainingPaddingRatio}mm`;
  printHeader.style.paddingBottom = `${
    bottomPaddingMm * remainingPaddingRatio
  }mm`;
}

/**
 * Preserve preview padding or explicit user margins as the outer page
 * margins, then reserve measured header/footer heights inside those margins.
 * This keeps the letterhead inside the requested page margin and body text
 * clear of both repeating sections.
 */
export function resolveDocumentStudioPrintMargins(
  source: HTMLElement,
  requested?: Partial<DocumentStudioPrintMargins>,
  orientation: DocumentStudioPrintOrientation = "portrait",
  sectionHeights?: { header?: number; footer?: number },
  configuredMargins?: Partial<DocumentPageMarginsMm>
): DocumentStudioPrintMargins {
  const style = window.getComputedStyle(source);
  const headerHeight =
    sectionHeights?.header ??
    getPrintSectionHeight(source, '[data-document-print-section="header"]');
  const footerHeight =
    sectionHeights?.footer ??
    getPrintSectionHeight(source, '[data-document-print-section="footer"]');
  const previewPadding = requested
    ? { top: 0, right: 0, bottom: 0, left: 0 }
    : configuredMargins
      ? {
          top: normalizeMargin(configuredMargins.top, 0),
          right: normalizeMargin(configuredMargins.right, 0),
          bottom: normalizeMargin(configuredMargins.bottom, 0),
          left: normalizeMargin(configuredMargins.left, 0),
        }
      : {
          top: readCssMillimeters(style.paddingTop),
          right: readCssMillimeters(style.paddingRight),
          bottom: readCssMillimeters(style.paddingBottom),
          left: readCssMillimeters(style.paddingLeft),
        };
  const requestedMargins = {
    top: normalizeMargin(requested?.top, 0),
    right: normalizeMargin(requested?.right, 0),
    bottom: normalizeMargin(requested?.bottom, 0),
    left: normalizeMargin(requested?.left, 0),
  };
  const resolved = {
    top: requested
      ? requestedMargins.top + headerHeight
      : previewPadding.top + headerHeight,
    right: Math.max(requestedMargins.right, previewPadding.right),
    bottom: requested
      ? requestedMargins.bottom + footerHeight
      : previewPadding.bottom + footerHeight,
    left: Math.max(requestedMargins.left, previewPadding.left),
  };
  const pageHeightMm = orientation === "landscape" ? 210 : 297;
  // The resolved margins already include the measured repeating sections.
  // Do not add their heights a second time when checking the remaining body area.
  if (
    resolved.top + resolved.bottom >
    pageHeightMm - MIN_PRINTABLE_CONTENT_HEIGHT_MM
  ) {
    throw new Error(
      "ارتفاع الترويسة والتذييل لا يترك مساحة كافية لمحتوى الوثيقة على صفحة A4؛ قلّل محتواهما ثم أعد المحاولة."
    );
  }
  return resolved;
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
 * Keep the measured letterhead in a semantic table header group and ensure
 * its height fits Chromium's repeat threshold on each page.
 */
export function buildDocumentStudioVectorPrintCss(
  options: DocumentStudioVectorPrintOptions = {}
): string {
  const orientation = options.orientation ?? "portrait";
  const pageWidthMm = orientation === "landscape" ? 297 : 210;
  const pageHeightMm = orientation === "landscape" ? 210 : 297;
  const maxVerticalMarginMm = pageHeightMm - MIN_PRINTABLE_CONTENT_HEIGHT_MM;
  const configuredMargins = options.documentSettings
    ? getEffectiveDocumentPageMarginsMm(options.documentSettings)
    : undefined;
  const margins = {
    top: normalizeMargin(
      options.margins?.top ?? configuredMargins?.top,
      0,
      maxVerticalMarginMm
    ),
    right: normalizeMargin(
      options.margins?.right ?? configuredMargins?.right,
      0
    ),
    bottom: normalizeMargin(
      options.margins?.bottom ?? configuredMargins?.bottom,
      0,
      maxVerticalMarginMm
    ),
    left: normalizeMargin(options.margins?.left ?? configuredMargins?.left, 0),
  };
  if (margins.top + margins.bottom > maxVerticalMarginMm) {
    throw new Error(
      "هوامش الطباعة والترويسة والتذييل لا تترك مساحة كافية لمحتوى الوثيقة على صفحة A4."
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
       * @page reserves the outer margins. The repeating table groups consume
       * their measured heights inside the printable area, so the cloned page
       * must not add preview padding a second time.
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
      padding: 0 !important;
      overflow: visible !important;
    }

    .document-studio-vector-root .document-studio-vector-pagination-table {
      /*
       * The preview stylesheet positions every direct page child relatively.
       * Keep the pagination table in normal flow so Chromium can fragment
       * body rows while both repeated sections remain in table flow.
       */
      position: static !important;
      z-index: auto !important;
      width: 100% !important;
      max-width: 100% !important;
      margin: 0 !important;
      padding: 0 !important;
      border-collapse: collapse !important;
      border-spacing: 0 !important;
      table-layout: fixed !important;
      background: transparent !important;
    }

    .document-studio-vector-root .document-studio-vector-pagination-table > thead,
    .document-studio-vector-root .document-studio-vector-pagination-table > tfoot {
      break-inside: avoid !important;
      page-break-inside: avoid !important;
    }

    .document-studio-vector-root .document-studio-vector-pagination-table > thead {
      display: table-header-group !important;
    }

    .document-studio-vector-root .document-studio-vector-pagination-table > tbody {
      display: table-row-group !important;
    }

    .document-studio-vector-root .document-studio-vector-pagination-table > tfoot {
      display: table-footer-group !important;
    }

    .document-studio-vector-root .document-studio-vector-pagination-table td {
      width: 100% !important;
      padding: 0 !important;
      border: 0 !important;
      background: transparent !important;
    }

    /*
     * A split ProseMirror paragraph must occupy the complete printable cell.
     * Without an explicit logical and physical width, Chromium can shrink a
     * cloned RTL editor row to its intrinsic text width, leaving the final
     * dotted/filler line visibly shorter than the same line in the preview.
     */
    .document-studio-vector-root .document-editor-print-copy.document-page-aware-input {
      display: block !important;
      box-sizing: border-box !important;
      width: 100% !important;
      min-width: 0 !important;
      max-width: 100% !important;
      inline-size: 100% !important;
      min-inline-size: 0 !important;
      max-inline-size: 100% !important;
      margin-inline: 0 !important;
      padding-inline: 0 !important;
    }

    .document-studio-vector-root .document-editor-print-copy.document-page-aware-input > p {
      display: block !important;
      box-sizing: border-box !important;
      width: 100% !important;
      min-width: 0 !important;
      max-width: 100% !important;
      inline-size: 100% !important;
      min-inline-size: 0 !important;
      max-inline-size: 100% !important;
      margin-inline: 0 !important;
    }

    .document-studio-vector-root .document-studio-vector-pagination-table > tbody > tr {
      /*
       * Each semantic paragraph is already emitted as its own row. Keep that
       * row intact so page breaks do not split ordinary paragraph content.
       * Oversized rows may still fragment when the page algorithm requires it.
       */
      break-inside: avoid !important;
      page-break-inside: avoid !important;
    }

    .document-studio-vector-root .document-studio-vector-pagination-table > tbody > tr > td {
      vertical-align: top !important;
    }

    .document-studio-vector-root .document-studio-vector-pagination-table > tfoot > tr {
      break-inside: avoid !important;
      page-break-inside: avoid !important;
    }

    .document-studio-vector-root .document-studio-vector-repeat {
      display: block !important;
      position: static !important;
      inset: auto !important;
      width: 100% !important;
      max-width: 100% !important;
      transform: none !important;
      direction: rtl;
      font-family: "Amiri", "IBM Plex Sans Arabic", "Cairo", serif;
      color: #0f172a;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }

    .document-studio-vector-root .document-studio-vector-repeat *,
    .document-studio-vector-root .document-studio-vector-repeat *::before,
    .document-studio-vector-root .document-studio-vector-repeat *::after {
      box-sizing: border-box;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }

    .document-studio-vector-root .document-studio-vector-repeat img,
    .document-studio-vector-root .document-studio-vector-repeat svg {
      max-width: 100%;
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
      max-width: none !important;
      top: -${margins.top}mm !important;
      left: -${margins.left}mm !important;
      width: ${pageWidthMm}mm !important;
      height: ${pageHeightMm}mm !important;
      overflow: hidden !important;
    }

    .document-studio-vector-root img,
    .document-studio-vector-root svg { max-width: 100%; }

    .document-studio-vector-root img,
    .document-studio-vector-root figure,
    .document-studio-vector-root blockquote,
    .document-studio-vector-root tr,
    .document-studio-vector-root .document-signature-block,
    .document-studio-vector-root [data-document-print-section="footer"] {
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
    .document-studio-vector-root textarea.document-editor-input,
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

function createDocumentStudioPaginationTable(
  clone: HTMLElement,
  header: HTMLElement | null,
  footer: HTMLElement | null
): HTMLTableElement {
  header?.remove();
  footer?.remove();

  const table = document.createElement("table");
  table.className = "document-studio-vector-pagination-table";
  table.dataset.documentStudioPagination = "true";

  const createSectionGroup = (
    tagName: "thead" | "tfoot",
    section: HTMLElement
  ): HTMLTableSectionElement => {
    const group = document.createElement(tagName);
    const row = document.createElement("tr");
    const cell = document.createElement("td");
    cell.append(section);
    row.append(cell);
    group.append(row);
    return group;
  };

  const decorations = new Set(
    Array.from(clone.children).filter(child =>
      child.matches(
        "style, .document-watermark-layer, svg[data-document-frame]"
      )
    )
  );
  const body = document.createElement("tbody");

  /*
   * Chromium does not consistently repeat a table header when the entire
   * document is placed in one table row whose cell is split over pages.
   * The print copy exposes semantic paragraph breaks as independent rows.
   * Clone the ancestor shells for each row to retain the editor's typography,
   * direction, and surrounding layout without mutating the source preview.
   */
  const splitPrintContent = (node: Node): Node[] => {
    if (
      node instanceof HTMLElement &&
      node.getAttribute("data-document-structured-content") === "true"
    ) {
      // Keep semantic blocks and inline marks rather than flattening rich text
      // through textContent. Zero block margins make the cloned ancestor shells
      // rhythm-neutral, so preview and repeated-header PDF line boxes agree.
      return Array.from(node.children).map(block => {
        const copy = node.cloneNode(false) as HTMLElement;
        copy.style.height = "auto";
        copy.style.minHeight = "0";
        copy.style.maxHeight = "none";
        copy.append(block.cloneNode(true));
        return copy;
      });
    }
    if (
      node instanceof HTMLElement &&
      node.classList.contains("document-editor-print-copy")
    ) {
      if (node.classList.contains("document-page-aware-input")) {
        const paragraphs = Array.from(node.children).filter(
          child => child.tagName === "P"
        );
        if (paragraphs.length > 0) {
          return paragraphs.map(paragraph => {
            const copy = node.cloneNode(false) as HTMLElement;
            copy.style.height = "auto";
            copy.style.minHeight = "0";
            copy.style.maxHeight = "none";
            copy.append(paragraph.cloneNode(true));
            return copy;
          });
        }
      }
      return (node.textContent ?? "").split(/\r?\n/).map(line => {
        const paragraph = node.cloneNode(false) as HTMLElement;
        // The live print twin inherits the full textarea height so wrapped and
        // trailing lines are not clipped. A split paragraph must not inherit
        // that full-document height, or every table row becomes page-sized.
        paragraph.style.height = "auto";
        paragraph.style.minHeight = "0";
        paragraph.style.maxHeight = "none";
        paragraph.textContent = line || "\u00a0";
        return paragraph;
      });
    }

    if (
      !(node instanceof HTMLElement) ||
      !node.querySelector(
        '.document-editor-print-copy, [data-document-structured-content="true"]'
      )
    ) {
      return [node];
    }

    const fragments: Node[] = [];
    for (const child of Array.from(node.childNodes)) {
      for (const fragment of splitPrintContent(child)) {
        const wrapper = node.cloneNode(false) as HTMLElement;
        wrapper.removeAttribute("id");
        wrapper.append(fragment);
        fragments.push(wrapper);
      }
    }
    return fragments;
  };

  for (const child of Array.from(clone.childNodes)) {
    if (child instanceof Element && decorations.has(child)) continue;

    for (const fragment of splitPrintContent(child)) {
      const row = document.createElement("tr");
      const cell = document.createElement("td");
      cell.append(fragment);
      row.append(cell);
      body.append(row);
    }
  }

  /*
   * Recursive splitting creates fresh ancestor shells around each paragraph.
   * Remove the original shells after their fragments have been transferred;
   * otherwise the untouched long-form preview remains before the table and
   * shifts the first content row away from the reserved page margins.
   */
  for (const child of Array.from(clone.childNodes)) {
    if (child instanceof Element && decorations.has(child)) continue;
    child.remove();
  }

  if (header) table.append(createSectionGroup("thead", header));
  table.append(body);
  if (footer) table.append(createSectionGroup("tfoot", footer));

  clone.append(table);
  return table;
}

/** Clone the live preview; the editor and its temporary styles stay untouched. */
export function createDocumentStudioVectorPrintClone(
  source: HTMLElement,
  usePreviewPadding = true,
  orientation: DocumentStudioPrintOrientation = "portrait"
): HTMLElement {
  const textOnlyPreview = source.querySelector(
    '.document-plain-editor[data-document-editor-print-fidelity="text-only"]'
  );
  if (textOnlyPreview) {
    throw new Error(
      "لا يمكن إنشاء PDF متجهي لأن معاينة الوثيقة الحالية تختزل عناصر منسقة إلى نص فقط. استخدم مسار الطباعة الحالي حتى يدعم المحرك هذه العناصر."
    );
  }

  // Synchronize any legacy print twin before cloning so its measured height is
  // available to the vector document.
  const restorePrintCopies = showDocumentEditorPrintCopies(source);

  try {
    const clone = source.cloneNode(true) as HTMLElement;
    const sourceStyle = window.getComputedStyle(source);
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
      padding: usePreviewPadding ? sourceStyle.padding : "0mm",
      overflow: "visible",
      border: "0",
      boxShadow: "none",
    });
    clone.style.setProperty(
      "--document-studio-vector-padding",
      usePreviewPadding ? sourceStyle.padding : "0mm"
    );

    clone
      .querySelectorAll<HTMLElement>(
        ".document-studio-no-print, textarea.document-editor-input, .document-editor-warning, .document-page-aware-input"
      )
      .forEach(node => {
        if (node.classList?.contains("document-page-aware-input")) {
          node
            .querySelectorAll(".document-page-break-gap")
            .forEach(gap => gap.remove());
          node.classList.remove("document-editor-input");
          node.classList.add("document-editor-print-copy");
          node.removeAttribute("contenteditable");
          node.removeAttribute("aria-readonly");
          node.removeAttribute("spellcheck");
          node.removeAttribute("tabindex");
          return;
        }
        node.remove();
      });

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
      .forEach(node => {
        if (typeof node.remove === "function") node.remove();
        else node.parentNode?.removeChild(node);
      });

    clone
      .querySelectorAll<SVGSVGElement>("svg[data-document-frame]")
      .forEach(frame => {
        if (orientation === "landscape") {
          prepareDocumentFrameForLandscape(frame);
        }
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

  // Header/footer dimensions can change when a logo or web font finishes
  // loading. Wait before validating available content height and cloning.
  await waitForPrintAssets(source, operation);
  throwIfAborted(operation.signal);

  const orientation = options.orientation ?? "portrait";
  const preliminaryMargins = resolveDocumentStudioPrintMargins(
    source,
    options.margins,
    orientation,
    undefined,
    options.documentSettings
      ? getEffectiveDocumentPageMarginsMm(options.documentSettings)
      : undefined
  );
  const pageContentWidthMm = getDocumentStudioPrintPageContentWidthMm(
    orientation,
    preliminaryMargins
  );
  const clone = createDocumentStudioVectorPrintClone(
    source,
    false,
    orientation
  );
  const header = clone.querySelector<HTMLElement>(
    '[data-document-print-section="header"]'
  );
  const footer = clone.querySelector<HTMLElement>(
    '[data-document-print-section="footer"]'
  );
  const measurementContainer = document.createElement("div");
  Object.assign(measurementContainer.style, {
    position: "absolute",
    left: "-100000px",
    top: "0",
    width: `${pageContentWidthMm}mm`,
    visibility: "hidden",
    pointerEvents: "none",
    overflow: "visible",
  });
  document.body.append(measurementContainer);

  try {
    measurementContainer.append(clone);
    let headerHeight = getPrintSectionHeight(
      clone,
      '[data-document-print-section="header"]'
    );
    const footerHeight = getPrintSectionHeight(
      clone,
      '[data-document-print-section="footer"]'
    );
    const pageHeightMm = orientation === "landscape" ? 210 : 297;
    const measurePaginationLayout = (measuredHeaderHeight: number) => {
      const margins = resolveDocumentStudioPrintMargins(
        source,
        options.margins,
        orientation,
        { header: measuredHeaderHeight, footer: footerHeight },
        options.documentSettings
          ? getEffectiveDocumentPageMarginsMm(options.documentSettings)
          : undefined
      );
      const pageMargins = {
        top: Math.max(0, margins.top - measuredHeaderHeight),
        right: margins.right,
        bottom: Math.max(0, margins.bottom - footerHeight),
        left: margins.left,
      };
      const maximumRepeatableHeaderHeightMm =
        (pageHeightMm - pageMargins.top - pageMargins.bottom - 0.5) / 4;
      return {
        pageMargins,
        maximumRepeatableHeaderHeightMm,
        requiredHeaderReductionMm: Math.max(
          0,
          measuredHeaderHeight - maximumRepeatableHeaderHeightMm
        ),
      };
    };

    let paginationLayout = measurePaginationLayout(headerHeight);
    if (
      header &&
      paginationLayout.requiredHeaderReductionMm >
        getPrintHeaderVerticalPaddingMm(header) + 0.01
    ) {
      compactPrintHeaderForPagination(header);
      headerHeight = getPrintSectionHeight(
        clone,
        '[data-document-print-section="header"]'
      );
      paginationLayout = measurePaginationLayout(headerHeight);
    }

    const {
      pageMargins,
      maximumRepeatableHeaderHeightMm,
      requiredHeaderReductionMm,
    } = paginationLayout;
    if (header) {
      reducePrintHeaderVerticalPadding(header, requiredHeaderReductionMm);
    } else if (requiredHeaderReductionMm > 0) {
      throw new Error("تعذر ضبط ارتفاع الترويسة لتكرارها في صفحات PDF.");
    }

    const adjustedHeaderHeight = getPrintSectionHeight(
      clone,
      '[data-document-print-section="header"]'
    );
    if (adjustedHeaderHeight > maximumRepeatableHeaderHeightMm + 0.05) {
      throw new Error(
        `تعذر احتواء الترويسة ضمن حد التكرار؛ الارتفاع ${adjustedHeaderHeight.toFixed(2)} مم والحد ${maximumRepeatableHeaderHeightMm.toFixed(2)} مم.`
      );
    }

    throwIfAborted(operation.signal);
    measurementContainer.remove();

    const printOptions = { orientation, margins: pageMargins };
    const session = createPrintRoot(
      title,
      buildDocumentStudioVectorPrintCss(printOptions),
      pageContentWidthMm
    );

    try {
      for (const [section, element] of [
        ["header", header],
        ["footer", footer],
      ] as const) {
        if (!element) continue;
        element.classList.add("document-studio-vector-repeat");
        element.dataset.documentPrintRepeat = section;
      }

      if (header || footer) {
        createDocumentStudioPaginationTable(clone, header, footer);
      }

      session.root.append(clone);
      await invokePagePrint(session.root, operation);
    } catch (error) {
      session.cleanup();
      throw error;
    }
  } finally {
    measurementContainer.remove();
  }
}
