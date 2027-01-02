import { useEffect, useState } from "react";
import { Loader2, Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { openPrintWindow } from "../document-library/printSheets";
import DocumentOperationProgress from "../document-progress/DocumentOperationProgress";
import { useDocumentProgress } from "../document-progress/useDocumentProgress";
import {
  measuredProgress,
  throwIfAborted,
  type DocumentOperationOptions,
} from "../document-progress/documentProgress";
import PrintSettingsPanel from "../document-library/PrintSettingsPanel";
import { applyDocumentPrintVisibility } from "./documentPrintSections";
import { getA4SourcePageBounds, type A4LineBox } from "./documentPageLayout";
import {
  freezeDocumentEditorLineLayout,
  showDocumentEditorPrintCopies,
  syncDocumentEditorTextareaValues,
} from "./documentEditorPrintLayout";
import type {
  PagesPerSheet,
  PrintLayoutMode,
  PrintOrientation,
  SourcePage,
} from "../document-library/types";
import {
  DEFAULT_CUT_MARGIN_MM,
  DEFAULT_SHOW_CUT_MARKS,
  normalizePrintPageSize,
} from "../document-library/types";
import {
  DEFAULT_DOCUMENT_PRINT_PIXEL_RATIO,
  canvasToPngObjectUrl,
  getBoundedDocumentPrintPixelRatio,
} from "../document-library/renderQuality";
import {
  getDocumentExportStyle,
  measureDocumentExportPage,
} from "./documentExportLayout";
import {
  getEffectiveDocumentPageMarginsMm,
  getDocumentPagePaddingMm,
} from "./documentPageMargins";
import type { PlatformDocumentSettings } from "@shared/features/platform-settings/platformDocumentSettings";
import { normalizeDocumentPageSetup } from "../platform-settings/normalizePlatformDocumentSettings";

const DOCUMENT_MARGIN_LABELS = [
  { key: "top", label: "أعلى" },
  { key: "right", label: "يمين" },
  { key: "bottom", label: "أسفل" },
  { key: "left", label: "يسار" },
] as const;

const PRINT_EDITOR_TYPOGRAPHY_PROPERTIES = [
  "font-family",
  "font-size",
  "font-weight",
  "font-style",
  "font-stretch",
  "font-variant",
  "font-kerning",
  "font-feature-settings",
  "font-variation-settings",
  "font-optical-sizing",
  "font-size-adjust",
  "font-synthesis",
  "line-height",
  "letter-spacing",
  "word-spacing",
  "text-align",
  "text-align-last",
  "text-indent",
  "text-transform",
  "text-rendering",
  "direction",
  "unicode-bidi",
  "white-space",
  "overflow-wrap",
  "word-break",
  "line-break",
  "text-wrap",
  "hyphens",
  "tab-size",
  "color",
] as const;

const PRINT_EDITOR_LAYOUT_PROPERTIES = [
  "box-sizing",
  "display",
  "width",
  "min-width",
  "max-width",
  "inline-size",
  "min-inline-size",
  "max-inline-size",
  "padding-top",
  "padding-right",
  "padding-bottom",
  "padding-left",
  "border-top-width",
  "border-right-width",
  "border-bottom-width",
  "border-left-width",
  "border-top-style",
  "border-right-style",
  "border-bottom-style",
  "border-left-style",
  "margin-top",
  "margin-right",
  "margin-bottom",
  "margin-left",
] as const;

const RASTER_FONT_SIZE_ATTRIBUTE = "data-document-raster-font-size";

/** Keep exact computed font sizes while html-to-image serializes its SVG. */
function markRasterFontSizes(root: HTMLElement): () => void {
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
function restoreRasterFontSizes(svgDataUrl: string): string {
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

/** Freeze resolved editor typography before rasterizing a detached page. */
export function preserveEditorPrintTypography(
  source: HTMLElement,
  clone: HTMLElement
) {
  const selector = ".document-page-aware-input, .document-page-aware-input *";
  const sourceNodes = Array.from(
    source.querySelectorAll<HTMLElement>(selector)
  );
  const cloneNodes = Array.from(clone.querySelectorAll<HTMLElement>(selector));
  if (sourceNodes.length !== cloneNodes.length) {
    throw new Error("تعذر مطابقة عناصر محرر النص في نسخة الطباعة.");
  }
  sourceNodes.forEach((sourceNode, index) => {
    const cloneNode = cloneNodes[index];
    if (!cloneNode) {
      throw new Error("تعذر مطابقة تنسيق المحرر في نسخة الطباعة.");
    }
    const computed = window.getComputedStyle(sourceNode);
    for (const property of PRINT_EDITOR_TYPOGRAPHY_PROPERTIES) {
      const value = computed.getPropertyValue(property);
      if (value) cloneNode.style.setProperty(property, value, "important");
    }
  });

  // A detached page can resolve not only the ProseMirror node, but also
  // its wrapper and paragraph content boxes differently from the live page.
  // Freeze each block-level box in the editor chain so RTL text does not gain
  // a constant horizontal offset even when its line wrapping is unchanged.
  const layoutSelector = [
    ".document-plain-editor",
    ".document-page-aware-surface",
    ".document-page-aware-input",
    ".document-page-aware-input > *",
  ].join(", ");
  const sourceLayoutNodes = Array.from(
    source.querySelectorAll<HTMLElement>(layoutSelector)
  );
  const cloneLayoutNodes = Array.from(
    clone.querySelectorAll<HTMLElement>(layoutSelector)
  );
  if (sourceLayoutNodes.length !== cloneLayoutNodes.length) {
    throw new Error("تعذر مطابقة صناديق تخطيط المحرر في نسخة الطباعة.");
  }

  sourceLayoutNodes.forEach((sourceNode, index) => {
    const cloneNode = cloneLayoutNodes[index];
    if (!cloneNode) {
      throw new Error("تعذر مطابقة صندوق النص في نسخة الطباعة.");
    }
    const computed = window.getComputedStyle(sourceNode);
    const isBlockLayout = [
      "block",
      "flow-root",
      "flex",
      "grid",
      "list-item",
      "table",
      "table-row",
      "table-cell",
    ].includes(computed.display);
    if (!isBlockLayout) return;

    for (const property of PRINT_EDITOR_LAYOUT_PROPERTIES) {
      const value = computed.getPropertyValue(property);
      if (value) cloneNode.style.setProperty(property, value, "important");
    }

    // Freeze the measured border-box width for every block in the editor
    // chain. Restricting this to existing border-box elements leaves auto-sized
    // content-box paragraphs vulnerable to different shrink/available-width
    // resolution in the detached print host (notably in RTL layouts).
    //
    // Derive the effective page scale from its rendered/layout width ratio.
    // This includes ancestor transforms and fractional preview zoom, unlike
    // reading only the page element's own transform matrix.
    const sourcePageRect = source.getBoundingClientRect();
    const pageScaleX =
      source.offsetWidth > 0 ? sourcePageRect.width / source.offsetWidth : 1;
    const measuredBorderBoxWidth =
      sourceNode.getBoundingClientRect().width / Math.max(0.01, pageScaleX);
    if (Number.isFinite(measuredBorderBoxWidth) && measuredBorderBoxWidth > 0) {
      cloneNode.style.setProperty("box-sizing", "border-box", "important");
      cloneNode.style.setProperty(
        "width",
        `${measuredBorderBoxWidth}px`,
        "important"
      );
      cloneNode.style.setProperty(
        "inline-size",
        `${measuredBorderBoxWidth}px`,
        "important"
      );
    }
  });
}

type EditorLineMetric = {
  characters: number;
  top: number;
  left: number;
  right: number;
  textAlign: string;
  textIndent: string;
  direction: string;
  sample: string;
};

/** Measure visible characters and physical bounds on each rendered line. */
function getEditorLineMetrics(page: HTMLElement): EditorLineMetric[] {
  const editor = page.querySelector<HTMLElement>(".document-page-aware-input");
  if (!editor) return [];
  const transform = new DOMMatrixReadOnly(
    window.getComputedStyle(page).transform
  );
  const scaleX = Math.max(0.01, Math.abs(transform.a) || 1);
  const scaleY = Math.max(0.01, Math.abs(transform.d) || 1);
  // Compare line bounds inside the editor's own coordinate space. The
  // detached print page can be translated horizontally by its capture host;
  // that translation does not change wrapping or the line's physical width.
  const editorRect = editor.getBoundingClientRect();
  const editorTop = editorRect.top;
  const lines = new Map<number, EditorLineMetric>();
  const walker = document.createTreeWalker(editor, NodeFilter.SHOW_TEXT);
  const textNodes: Text[] = [];
  const lastJustifiedLineTops = new Map<HTMLElement, number>();

  while (walker.nextNode()) {
    const node = walker.currentNode;
    if (!(node instanceof Text) || !node.nodeValue) continue;
    textNodes.push(node);
    const block = node.parentElement?.closest<HTMLElement>("p, h1, h2, h3");
    if (!block || window.getComputedStyle(block).textAlign !== "justify") {
      continue;
    }
    const lineRange = document.createRange();
    lineRange.selectNodeContents(node);
    for (const rect of Array.from(lineRange.getClientRects())) {
      if (rect.width <= 0 || rect.height <= 0) continue;
      const key = Math.round((rect.top - editorTop) / scaleY);
      const previous = lastJustifiedLineTops.get(block);
      if (previous === undefined || key > previous) {
        lastJustifiedLineTops.set(block, key);
      }
    }
    lineRange.detach();
  }

  textNodes.forEach(node => {
    if (!node.nodeValue) return;
    const value = node.nodeValue;
    const range = document.createRange();
    const block = node.parentElement?.closest<HTMLElement>("p, h1, h2, h3");
    const blockStyle = block ? window.getComputedStyle(block) : null;
    const blockRect = block?.getBoundingClientRect();
    const lastJustifiedLineTop =
      block && blockRect ? (lastJustifiedLineTops.get(block) ?? null) : null;

    // Measure rendered text fragments, while normalizing only non-final,
    // non-indented justified lines to the paragraph's physical content box.
    range.selectNodeContents(node);
    for (const rect of Array.from(range.getClientRects())) {
      if (rect.width <= 0 || rect.height <= 0) continue;
      const key = Math.round((rect.top - editorTop) / scaleY);
      const isFullJustifiedLine =
        blockStyle?.textAlign === "justify" &&
        blockStyle.textIndent === "0px" &&
        blockRect !== undefined &&
        lastJustifiedLineTop !== null &&
        key < lastJustifiedLineTop;
      const left = isFullJustifiedLine
        ? (blockRect.left - editorRect.left) / scaleX
        : (rect.left - editorRect.left) / scaleX;
      const right = isFullJustifiedLine
        ? (blockRect.right - editorRect.left) / scaleX
        : (rect.right - editorRect.left) / scaleX;
      const metric = lines.get(key);
      if (metric) {
        metric.left = Math.min(metric.left, left);
        metric.right = Math.max(metric.right, right);
      } else {
        lines.set(key, {
          characters: 0,
          top: key,
          left,
          right,
          textAlign: blockStyle?.textAlign ?? "none",
          textIndent: blockStyle?.textIndent ?? "none",
          direction: blockStyle?.direction ?? "none",
          sample: "",
        });
      }
    }

    // Count visible Unicode code points independently from fragment geometry.
    // This preserves the guard's exact text/line-count check without letting
    // glyph ink bounds masquerade as the physical line's horizontal extent.
    for (let offset = 0; offset < value.length;) {
      const codePoint = value.codePointAt(offset);
      const length = codePoint !== undefined && codePoint > 0xffff ? 2 : 1;
      const character = value.slice(offset, offset + length);
      if (!/\s/u.test(character)) {
        range.setStart(node, offset);
        range.setEnd(node, offset + length);
        const rect = range.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0) {
          const key = Math.round((rect.top - editorTop) / scaleY);
          const metric = lines.get(key);
          if (metric) {
            metric.characters += 1;
            metric.sample += character;
          } else {
            const left = (rect.left - editorRect.left) / scaleX;
            const right = (rect.right - editorRect.left) / scaleX;
            lines.set(key, {
              characters: 1,
              top: key,
              left,
              right,
              textAlign: blockStyle?.textAlign ?? "none",
              textIndent: blockStyle?.textIndent ?? "none",
              direction: blockStyle?.direction ?? "none",
              sample: character,
            });
          }
        }
      }
      offset += length;
    }
  });

  return Array.from(lines.entries())
    .sort((left, right) => left[0] - right[0])
    .map(([, metric]) => metric);
}

/** Ensure the detached print clone keeps the editor's physical font size. */
function assertEditorPrintTypographyFidelity(
  source: HTMLElement,
  clone: HTMLElement
) {
  const sourceEditor = source.querySelector<HTMLElement>(
    ".document-editor-input"
  );
  const printEditor = clone.querySelector<HTMLElement>(
    ".document-editor-input"
  );
  if (!sourceEditor && !printEditor) return;
  if (!sourceEditor || !printEditor) {
    throw new Error("تعذر مطابقة حجم الخط بين المحرر والطباعة.");
  }

  const sourceStyle = window.getComputedStyle(sourceEditor);
  const printStyle = window.getComputedStyle(printEditor);
  const sourceSizeMm = (Number.parseFloat(sourceStyle.fontSize) * 25.4) / 96;
  const printSizeMm = (Number.parseFloat(printStyle.fontSize) * 25.4) / 96;
  if (
    !Number.isFinite(sourceSizeMm) ||
    !Number.isFinite(printSizeMm) ||
    Math.abs(sourceSizeMm - printSizeMm) > 0.001 ||
    sourceStyle.fontFamily !== printStyle.fontFamily ||
    sourceStyle.fontWeight !== printStyle.fontWeight ||
    sourceStyle.lineHeight !== printStyle.lineHeight
  ) {
    throw new Error("اختلف حجم الخط أو خصائصه بين المحرر ونسخة الطباعة.");
  }
}

function getEditorPrintGeometry(page: HTMLElement) {
  const editor = page.querySelector<HTMLElement>(".document-page-aware-input");
  if (!editor) return null;
  const rect = editor.getBoundingClientRect();
  const style = window.getComputedStyle(editor);
  const pageStyle = window.getComputedStyle(page);
  const pageTransform = new DOMMatrixReadOnly(pageStyle.transform);
  const scaleX = Math.max(0.01, Math.abs(pageTransform.a) || 1);
  const paragraphs = Array.from(editor.querySelectorAll<HTMLElement>("p"))
    .slice(-3)
    .map(paragraph => {
      const paragraphRect = paragraph.getBoundingClientRect();
      const paragraphStyle = window.getComputedStyle(paragraph);
      return {
        left: (paragraphRect.left - rect.left) / scaleX,
        right: (paragraphRect.right - rect.left) / scaleX,
        width: paragraphRect.width / scaleX,
        marginLeft: paragraphStyle.marginLeft,
        marginRight: paragraphStyle.marginRight,
        paddingLeft: paragraphStyle.paddingLeft,
        paddingRight: paragraphStyle.paddingRight,
        textAlign: paragraphStyle.textAlign,
        textIndent: paragraphStyle.textIndent,
      };
    });
  return {
    left: rect.left,
    width: rect.width,
    normalizedWidth: rect.width / scaleX,
    scaleX,
    pageTransform: pageStyle.transform,
    paddingLeft: style.paddingLeft,
    paddingRight: style.paddingRight,
    marginLeft: style.marginLeft,
    marginRight: style.marginRight,
    paragraphs,
  };
}

/** Stop export rather than silently print a reflowed or horizontally shifted line. */
function assertEditorPrintLineFidelity(
  source: HTMLElement,
  clone: HTMLElement
) {
  assertEditorPrintTypographyFidelity(source, clone);
  const sourceLines = getEditorLineMetrics(source);
  if (sourceLines.length === 0) return;
  const cloneLines = getEditorLineMetrics(clone);
  const hasDifferentLineLayout =
    sourceLines.length !== cloneLines.length ||
    sourceLines.some((line, index) => {
      const printLine = cloneLines[index];
      return (
        !printLine ||
        line.characters !== printLine.characters ||
        Math.abs(line.top - printLine.top) > 1 ||
        Math.abs(line.left - printLine.left) > 1 ||
        Math.abs(line.right - printLine.right) > 1
      );
    });
  if (hasDifferentLineLayout) {
    const firstDifferentLine = sourceLines.findIndex((line, index) => {
      const printLine = cloneLines[index];
      return (
        !printLine ||
        line.characters !== printLine.characters ||
        Math.abs(line.top - printLine.top) > 1 ||
        Math.abs(line.left - printLine.left) > 1 ||
        Math.abs(line.right - printLine.right) > 1
      );
    });
    const mismatchIndex =
      firstDifferentLine >= 0
        ? firstDifferentLine
        : Math.min(sourceLines.length, cloneLines.length);
    const sourceLine = sourceLines[mismatchIndex] ?? null;
    const printLine = cloneLines[mismatchIndex] ?? null;
    const diagnostics = {
      sourceLineCount: sourceLines.length,
      printLineCount: cloneLines.length,
      mismatchLine: mismatchIndex + 1,
      sourceLine,
      printLine,
      sourceEditor: getEditorPrintGeometry(source),
      printEditor: getEditorPrintGeometry(clone),
      delta:
        sourceLine && printLine
          ? {
              characters: sourceLine.characters - printLine.characters,
              top: Number((sourceLine.top - printLine.top).toFixed(2)),
              left: Number((sourceLine.left - printLine.left).toFixed(2)),
              right: Number((sourceLine.right - printLine.right).toFixed(2)),
            }
          : null,
    };
    throw new Error(
      `اختلف التفاف النص أو موضع نهايات السطور بين المعاينة ونسخة الطباعة؛ أُوقف التصدير لحماية تطابق التخطيط. ${JSON.stringify(diagnostics)}`
    );
  }
}

export function collectA4LineBoxes(element: HTMLElement): A4LineBox[] {
  const pageRect = element.getBoundingClientRect();
  const transform = new DOMMatrixReadOnly(
    window.getComputedStyle(element).transform
  );
  const scaleX = Math.max(0.01, Math.abs(transform.a) || 1);
  const scaleY = Math.max(0.01, Math.abs(transform.d) || 1);
  const boxes: A4LineBox[] = [];

  // Textarea values are not exposed as child text nodes to Range. Build their
  // pagination guides from the native control's own measured line metrics so
  // page breaks remain aligned after capturing the textarea itself.
  const textareas = Array.from(
    element.querySelectorAll<HTMLTextAreaElement>(
      "textarea.document-editor-input"
    )
  );
  for (const textarea of textareas) {
    const style = window.getComputedStyle(textarea);
    const parsedLineHeight = Number.parseFloat(style.lineHeight);
    const fontSize = Number.parseFloat(style.fontSize);
    const lineHeight =
      Number.isFinite(parsedLineHeight) && parsedLineHeight > 0
        ? parsedLineHeight
        : Number.isFinite(fontSize) && fontSize > 0
          ? fontSize * 1.2
          : 19.2;
    const paddingTop = Number.parseFloat(style.paddingTop) || 0;
    const paddingRight = Number.parseFloat(style.paddingRight) || 0;
    const paddingBottom = Number.parseFloat(style.paddingBottom) || 0;
    const paddingLeft = Number.parseFloat(style.paddingLeft) || 0;
    const contentHeight = Math.max(
      lineHeight,
      textarea.scrollHeight - paddingTop - paddingBottom
    );
    const lineCount = Math.max(1, Math.ceil(contentHeight / lineHeight));
    const rect = textarea.getBoundingClientRect();
    const left = (rect.left - pageRect.left) / scaleX + paddingLeft;
    const right = (rect.right - pageRect.left) / scaleX - paddingRight;
    const firstLineTop = (rect.top - pageRect.top) / scaleY + paddingTop;

    for (let index = 0; index < lineCount; index += 1) {
      const top = firstLineTop + index * lineHeight;
      const bottom = Math.min(top + lineHeight, firstLineTop + contentHeight);
      if (bottom <= top) continue;
      boxes.push({
        xStart: Math.min(left, right),
        xEnd: Math.max(left, right),
        top,
        bottom,
        y: top + (bottom - top) / 2,
        height: bottom - top,
      });
    }
  }

  const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);

  while (walker.nextNode()) {
    const node = walker.currentNode;
    if (!(node instanceof Text) || !node.textContent?.trim()) continue;
    const range = document.createRange();
    range.selectNodeContents(node);
    for (const rect of Array.from(range.getClientRects())) {
      if (rect.width <= 0 || rect.height <= 0) continue;
      const left = (rect.left - pageRect.left) / scaleX;
      const right = (rect.right - pageRect.left) / scaleX;
      const top = (rect.top - pageRect.top) / scaleY;
      const height = rect.height / scaleY;
      boxes.push({
        xStart: Math.min(left, right),
        xEnd: Math.max(left, right),
        top,
        bottom: top + height,
        y: top + height / 2,
        height,
      });
    }
    range.detach();
  }

  return boxes;
}

export async function renderA4Pages(
  element: HTMLElement,
  options: DocumentOperationOptions = {},
  documentSettings?: Partial<PlatformDocumentSettings> | null
): Promise<SourcePage[]> {
  throwIfAborted(options.signal);
  options.onProgress?.({
    phase: "preparation",
    message: "جارٍ تحميل خطوط الوثيقة…",
  });
  await document.fonts?.ready;
  throwIfAborted(options.signal);

  // html-to-image renders the real DOM through an SVG foreignObject, so Arabic
  // shaping and the letterhead layout match the on-screen page exactly.
  const { toSvg } = await import("html-to-image");
  const noPrintNodes = Array.from(
    element.querySelectorAll<HTMLElement>(".document-studio-no-print")
  );
  const warnings = Array.from(
    element.querySelectorAll<HTMLElement>(".document-editor-warning")
  );
  const hiddenNodes = Array.from(new Set([...noPrintNodes, ...warnings]));
  const previousDisplays = hiddenNodes.map(node => node.style.display);
  const restorePrintCopies = showDocumentEditorPrintCopies(element);

  hiddenNodes.forEach(node => {
    node.style.display = "none";
  });

  let width = 0;
  let height = 0;
  let lineBoxes: A4LineBox[] = [];
  const pages: SourcePage[] = [];

  try {
    // Measure the native textarea after its caret and print-only copy are hidden.
    // Render one physical A4 page at a time: a single tall foreignObject canvas
    // can exceed browser raster limits and produce horizontal corruption.
    await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
    throwIfAborted(options.signal);
    element.getBoundingClientRect();
    const measured = measureDocumentExportPage(element);
    width = measured.width;
    height = measured.height;
    lineBoxes = collectA4LineBoxes(element);

    if (width <= 0 || height <= 0) {
      throw new Error("تعذر تحديد أبعاد صفحة الوثيقة للطباعة");
    }

    const pageHeight = (width * 297) / 210;
    const sourcePageBounds = getA4SourcePageBounds(
      height,
      pageHeight,
      lineBoxes
    );
    for (
      let pageIndex = 0;
      pageIndex < sourcePageBounds.length;
      pageIndex += 1
    ) {
      throwIfAborted(options.signal);
      options.onProgress?.(
        measuredProgress(
          "render",
          "جارٍ تجهيز صفحات A4 بدقة الطباعة…",
          pageIndex + 1,
          sourcePageBounds.length
        )
      );

      const viewport = document.createElement("div");
      const sourcePage = sourcePageBounds[pageIndex]!;
      // A final line can extend by a fraction of a CSS pixel beyond the
      // integer-rounded scrollHeight. Preserve that tail in the raster; the
      // print sheet's contain-fit scales the fraction back onto physical A4.
      const captureHeight = Math.max(pageHeight, sourcePage.height);
      const pixelRatio = getBoundedDocumentPrintPixelRatio(
        width,
        captureHeight,
        DEFAULT_DOCUMENT_PRINT_PIXEL_RATIO
      );
      viewport.style.cssText = [
        "position:fixed",
        "left:0",
        "opacity:0",
        "top:0",
        `width:${width}px`,
        `height:${captureHeight}px`,
        "overflow:hidden",
        "background:#ffffff",
        "pointer-events:none",
        "z-index:2147483647",
      ].join(";");

      const pageClone = element.cloneNode(true) as HTMLElement;
      // The detached page clone must carry the current edited value, not the
      // textarea's original/default child text. html-to-image preserves the
      // live value of the node it receives, so sync this intermediate clone.
      syncDocumentEditorTextareaValues(element, pageClone);
      const pageTop = sourcePage.top;
      Object.assign(
        pageClone.style,
        getDocumentExportStyle(element, { width, height }),
        {
          position: "absolute",
          left: "0",
          top: `-${pageTop}px`,
          width: `${width}px`,
          height: `${height}px`,
          minHeight: `${height}px`,
          margin: "0",
          padding: documentSettings
            ? getDocumentPagePaddingMm(documentSettings)
            : undefined,
          transform: "none",
          overflow: "visible",
        }
      );
      preserveEditorPrintTypography(element, pageClone);
      freezeDocumentEditorLineLayout(element, pageClone);
      viewport.appendChild(pageClone);
      // A line-aware page break may sit above the nominal A4 edge. The capture
      // viewport stays a full sheet, so mask the unused tail or the next line
      // would leak onto this page and appear partially duplicated.
      const hiddenTailHeight = pageHeight - sourcePage.height;
      if (hiddenTailHeight > 0) {
        const pageTail = document.createElement("div");
        pageTail.setAttribute("aria-hidden", "true");
        pageTail.style.cssText = [
          "position:absolute",
          "left:0",
          `top:${sourcePage.height}px`,
          `width:${width}px`,
          `height:${hiddenTailHeight}px`,
          "z-index:2147483647",
          "background:#ffffff",
          "pointer-events:none",
        ].join(";");
        viewport.appendChild(pageTail);
      }
      document.body.appendChild(viewport);
      assertEditorPrintLineFidelity(element, pageClone);

      let pageCanvas: HTMLCanvasElement | null = null;
      let rasterImage: HTMLImageElement | null = null;
      const restoreMarkedFontSizes = markRasterFontSizes(viewport);
      try {
        const svg = await toSvg(viewport, {
          pixelRatio,
          cacheBust: true,
          width,
          height: captureHeight,
          style: {
            width: `${width}px`,
            height: `${captureHeight}px`,
            overflow: "hidden",
            backgroundColor: "#ffffff",
            // Keep the live capture host transparent; reveal only its clone.
            opacity: "1",
          },
        });
        rasterImage = new Image();
        rasterImage.src = restoreRasterFontSizes(svg);
        await rasterImage.decode();
        pageCanvas = document.createElement("canvas");
        pageCanvas.width = width * pixelRatio;
        pageCanvas.height = captureHeight * pixelRatio;
        const context = pageCanvas.getContext("2d");
        if (!context) {
          throw new Error("تعذر إنشاء لوحة رستر لصفحة A4.");
        }
        context.fillStyle = "#ffffff";
        context.fillRect(0, 0, pageCanvas.width, pageCanvas.height);
        context.drawImage(
          rasterImage,
          0,
          0,
          pageCanvas.width,
          pageCanvas.height
        );
        pages.push({
          src: await canvasToPngObjectUrl(pageCanvas),
          width: pageCanvas.width,
          height: pageCanvas.height,
        });
      } finally {
        restoreMarkedFontSizes();
        if (rasterImage) rasterImage.src = "";
        if (pageCanvas) {
          pageCanvas.width = 0;
          pageCanvas.height = 0;
        }
        viewport.remove();
      }
    }

    if (pages.length === 0) {
      throw new Error("لم يتم العثور على صفحات قابلة للطباعة");
    }
    return pages;
  } catch (error) {
    pages.forEach(page => URL.revokeObjectURL(page.src));
    throw error;
  } finally {
    hiddenNodes.forEach((node, index) => {
      node.style.display = previousDisplays[index] ?? "";
    });
    restorePrintCopies();
  }
}

export default function DocumentStudioPrintDialog({
  open,
  onOpenChange,
  title,
  pageElement,
  settings,
  onBeforePrint,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  pageElement: HTMLElement | null;
  settings?: Partial<PlatformDocumentSettings> | null;
  onBeforePrint?: () => Promise<void>;
}) {
  const [layoutMode, setLayoutMode] = useState<PrintLayoutMode>("sequential");
  const [pagesPerSheet, setPagesPerSheet] = useState<PagesPerSheet>(1);
  const [copiesPerSheet, setCopiesPerSheet] = useState<PagesPerSheet>(2);
  const [orientation, setOrientation] = useState<PrintOrientation>("portrait");
  const [cutMarginMm, setCutMarginMm] = useState(DEFAULT_CUT_MARGIN_MM);
  const [showPageNumbers, setShowPageNumbers] = useState(false);
  const [showCutMarks, setShowCutMarks] = useState(DEFAULT_SHOW_CUT_MARKS);
  const [showDocumentHeader, setShowDocumentHeader] = useState(true);
  const [showDocumentFooter, setShowDocumentFooter] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const operation = useDocumentProgress();
  // Display the same effective margins used for padding: with a page frame
  // they include the guaranteed frame-to-text clearance, exactly as printed.
  const pageMarginsMm = getEffectiveDocumentPageMarginsMm(settings);

  const handleLayoutModeChange = (value: PrintLayoutMode) => {
    setLayoutMode(value);
    setOrientation(
      (value === "repeat" ? copiesPerSheet : pagesPerSheet) === 2
        ? "landscape"
        : "portrait"
    );
  };

  useEffect(() => {
    if (!open) {
      setShowDocumentHeader(true);
      setShowDocumentFooter(true);
      return;
    }
    setError(null);
    setShowDocumentHeader(true);
    setShowDocumentFooter(true);
    setLayoutMode("sequential");
    setPagesPerSheet(1);
    setCopiesPerSheet(2);
    setOrientation("portrait");
    setCutMarginMm(DEFAULT_CUT_MARGIN_MM);
    const setup = normalizeDocumentPageSetup(settings?.pageSetup);
    setOrientation(
      setup.orientation === "landscape" ? "landscape" : "portrait"
    );
    setShowPageNumbers(setup.showPageNumbers);
    setShowCutMarks(DEFAULT_SHOW_CUT_MARKS);
  }, [open, title, settings?.pageSetup]);

  useEffect(() => {
    if (!open || !pageElement) return;
    return applyDocumentPrintVisibility(pageElement, {
      showHeader: showDocumentHeader,
      showFooter: showDocumentFooter,
    });
  }, [open, pageElement, showDocumentHeader, showDocumentFooter]);

  async function handlePrint() {
    setLoading(true);
    setError(null);
    try {
      if (!pageElement || !pageElement.isConnected) {
        throw new Error("تعذر العثور على صفحة الوثيقة الحالية");
      }
      await operation.run(async progressOptions => {
        const pages = await renderA4Pages(
          pageElement,
          progressOptions,
          settings
        );
        await onBeforePrint?.();
        const setup = normalizeDocumentPageSetup(settings?.pageSetup);
        await openPrintWindow({
          ...progressOptions,
          title,
          pages,
          options: {
            pagesPerSheet,
            layoutMode,
            copiesPerSheet,
            orientation,
            pageSize: normalizePrintPageSize(setup.pageSize),
            marginMm: 0,
            headerText: "",
            footerText: "صفحة {page} من {pages}",
            showPageNumbers: showPageNumbers && setup.showPageNumbers,
            cutMarginMm,
            showCutMarks,
            pageNumberFormat: setup.pageNumberFormat,
            pageNumberStart: setup.pageNumberStart,
            differentFirstPage: setup.differentFirstPage,
          },
        });
      });
    } catch (printError) {
      if (printError instanceof Error && printError.name === "AbortError")
        return;
      setError(
        printError instanceof Error
          ? printError.message
          : "تعذرت تهيئة الوثيقة للطباعة"
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={nextOpen => {
        if (!nextOpen) {
          operation.cancel();
          setError(null);
        }
        onOpenChange(nextOpen);
      }}
    >
      <DialogContent
        data-testid="document-studio-print-dialog"
        className="min-h-0 max-h-[calc(100dvh-1rem)] w-[calc(100%-1rem)] max-w-5xl gap-4 overflow-y-auto p-4 sm:max-h-[calc(100dvh-2rem)] sm:p-6"
        dir="rtl"
      >
        <DialogHeader className="min-w-0 items-start gap-4 text-right">
          <DialogTitle
            data-testid="document-studio-print-title"
            className="break-words text-right leading-snug"
          >
            إعداد طباعة الوثيقة
          </DialogTitle>
          <DialogDescription
            data-testid="document-studio-print-description"
            className="break-words text-right leading-6"
          >
            {title} — اختر الصفحات المختلفة في الورقة أو كرر كل صفحة كنسخ، ثم
            اضبط اتجاه الورقة. تُؤخذ الهوامش من إعدادات الوثيقة.
          </DialogDescription>
        </DialogHeader>
        <PrintSettingsPanel
          mode={layoutMode}
          onModeChange={handleLayoutModeChange}
          count={layoutMode === "repeat" ? copiesPerSheet : pagesPerSheet}
          onCountChange={
            layoutMode === "repeat" ? setCopiesPerSheet : setPagesPerSheet
          }
          orientation={orientation}
          onOrientationChange={setOrientation}
          marginMm={0}
          onMarginChange={() => undefined}
          showMarginControls={false}
          showPageNumbers={showPageNumbers}
          onShowPageNumbersChange={setShowPageNumbers}
          cutMarginMm={cutMarginMm}
          onCutMarginChange={setCutMarginMm}
          showCutMarks={showCutMarks}
          onShowCutMarksChange={setShowCutMarks}
        />
        <div
          className="rounded-lg border bg-muted/30 px-3 py-2 text-sm"
          aria-label="هوامش الوثيقة المعتمدة"
          data-testid="document-print-margins"
        >
          <p className="font-semibold">هوامش الطباعة من إعدادات الوثيقة</p>
          <div
            className={[
              "mt-1 grid grid-cols-2 gap-x-4 gap-y-1",
              "text-xs text-muted-foreground sm:grid-cols-4",
            ].join(" ")}
          >
            {DOCUMENT_MARGIN_LABELS.map(({ key, label }) => (
              <span key={key}>
                {label}: {pageMarginsMm[key].toFixed(2)} مم
              </span>
            ))}
          </div>
          <p className="mt-1 text-xs text-muted-foreground">
            يُستخدم تخطيط A4 وهوامش الوثيقة المحفوظة في ملف PDF؛ ولا تُضاف هوامش
            مستقلة من نافذة الطباعة.
          </p>
        </div>
        <fieldset className="rounded-xl border bg-card p-4">
          <legend className="px-2 text-sm font-semibold">محتوى الوثيقة</legend>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="flex cursor-pointer items-start gap-2 text-sm">
              <input
                type="checkbox"
                checked={showDocumentHeader}
                onChange={event => setShowDocumentHeader(event.target.checked)}
                className="mt-1 size-4 accent-primary"
              />
              <span>
                <span className="block font-medium">إظهار الترويسة</span>
                <span className="block text-xs text-muted-foreground">
                  الشعار والبيانات ورقم الوثيقة وتاريخها.
                </span>
              </span>
            </label>
            <label className="flex cursor-pointer items-start gap-2 text-sm">
              <input
                type="checkbox"
                checked={showDocumentFooter}
                onChange={event => setShowDocumentFooter(event.target.checked)}
                className="mt-1 size-4 accent-primary"
              />
              <span>
                <span className="block font-medium">
                  إظهار التذييل والتوقيع
                </span>
                <span className="block text-xs text-muted-foreground">
                  بيانات التوقيع والسطور المخصصة أسفل الوثيقة.
                </span>
              </span>
            </label>
          </div>
          <p className="mt-3 text-xs leading-5 text-muted-foreground">
            تتغير معاينة A4 خلف هذا الحوار فوراً، وتُطبّق الخيارات نفسها على
            الطباعة والحفظ بصيغة PDF.
          </p>
        </fieldset>
        <DocumentOperationProgress progress={operation.progress} />
        {error ? (
          <p
            role="alert"
            className="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive"
          >
            {error}
          </p>
        ) : null}
        <DialogFooter className="gap-2 sm:justify-start">
          <Button
            onClick={() => void handlePrint()}
            disabled={loading}
            className="min-h-11 w-full gap-2 sm:w-auto"
          >
            {loading ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              <Printer className="size-4" />
            )}
            {loading ? "جارٍ تجهيز الطباعة..." : "متابعة الطباعة / حفظ PDF"}
          </Button>
          <Button
            variant="outline"
            className="min-h-11 w-full sm:w-auto"
            onClick={() => {
              operation.cancel();
              onOpenChange(false);
            }}
          >
            {loading ? "إلغاء التجهيز" : "إغلاق"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
