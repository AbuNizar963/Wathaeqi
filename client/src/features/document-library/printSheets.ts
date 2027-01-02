import { createPrintRoot, invokePagePrint } from "./printDom";
import type { DocumentOperationOptions } from "../document-progress/documentProgress";
import type {
  PagesPerSheet,
  PrintLayoutMode,
  PrintOptions,
  PrintOrientation,
  SourcePage,
} from "./types";
import {
  getPrintGridDimensions,
  normalizeCutMarginMm,
  normalizePrintMarginMm,
  normalizePrintPageSize,
  PRINT_PAGE_DIMENSIONS_MM,
  printPageSizeCss,
} from "./types";

function formatPrintPageNumber(
  sheetIndex: number,
  options: PrintOptions
): string {
  const format = options.pageNumberFormat ?? "arabic";
  if (format === "none") return "";
  const start =
    typeof options.pageNumberStart === "number" &&
    Number.isFinite(options.pageNumberStart)
      ? Math.max(0, Math.min(999, Math.round(options.pageNumberStart)))
      : 1;
  const value = start + sheetIndex;
  if (format === "roman-lower" || format === "roman-upper") {
    if (!Number.isInteger(value) || value <= 0 || value > 3999)
      return String(value);
    const table: [number, string][] = [
      [1000, "M"],
      [900, "CM"],
      [500, "D"],
      [400, "CD"],
      [100, "C"],
      [90, "XC"],
      [50, "L"],
      [40, "XL"],
      [10, "X"],
      [9, "IX"],
      [5, "V"],
      [4, "IV"],
      [1, "I"],
    ];
    let remaining = value;
    let result = "";
    for (const [amount, numeral] of table) {
      while (remaining >= amount) {
        result += numeral;
        remaining -= amount;
      }
    }
    return format === "roman-lower" ? result.toLowerCase() : result;
  }
  return String(value);
}

function resolvePrintHeaderFooter(
  text: string,
  sheetIndex: number,
  totalSheets: number,
  options: PrintOptions
): string {
  if (options.differentFirstPage && sheetIndex === 0) return "";
  const page = formatPrintPageNumber(sheetIndex, options);
  const pages = formatPrintPageNumber(totalSheets - 1, options);
  return text
    .replaceAll("{page}", page)
    .replaceAll("{pages}", pages)
    .replaceAll("{total}", pages);
}

export function groupPages(
  pages: SourcePage[],
  perSheet: PagesPerSheet
): SourcePage[][] {
  const sheets: SourcePage[][] = [];
  for (let index = 0; index < pages.length; index += perSheet) {
    sheets.push(pages.slice(index, index + perSheet));
  }
  return sheets;
}

/** Build sheets without mixing sequential document pages with repeated copies. */
export function buildPrintSheets(
  pages: SourcePage[],
  mode: PrintLayoutMode,
  count: PagesPerSheet
): SourcePage[][] {
  if (mode === "sequential") return groupPages(pages, count);
  return pages.map(page => Array.from({ length: count }, () => page));
}

export interface PrintWindowContent extends DocumentOperationOptions {
  pages: SourcePage[];
  options: PrintOptions;
  title?: string;
}

function safeImageSource(source: string): string {
  if (/^data:image\/(?:png|jpeg|webp|gif|svg\+xml);base64,/i.test(source)) {
    return source;
  }
  try {
    const url = new URL(source, window.location.href);
    if (url.protocol === "blob:" && url.origin === window.location.origin) {
      return source;
    }
  } catch {
    // Invalid and non-image URL schemes are never accepted for print images.
  }
  return "";
}

/** Fit one rasterized PDF page on each standard A4 print sheet. */
export function buildSinglePdfPagesHtml(
  pages: Array<SourcePage & { widthPt: number; heightPt: number }>,
  orientation: PrintOrientation = "portrait",
  pageSize?: string
): string {
  const size = normalizePrintPageSize(pageSize);
  const dims = PRINT_PAGE_DIMENSIONS_MM[size];
  const sheetWidthMm =
    orientation === "landscape" ? dims.heightMm : dims.widthMm;
  const sheetHeightMm =
    orientation === "landscape" ? dims.widthMm : dims.heightMm;
  const pageWidth = Math.round((sheetWidthMm / 25.4) * 72);
  const pageHeight = Math.round((sheetHeightMm / 25.4) * 72);
  const pageSizeValue =
    size === "Letter" || size === "Legal"
      ? `${sheetWidthMm}mm ${sheetHeightMm}mm`
      : `${printPageSizeCss(size)} ${orientation}`;
  const rules = pages
    .map((page, index) => {
      if (
        !Number.isFinite(page.widthPt) ||
        !Number.isFinite(page.heightPt) ||
        page.widthPt <= 0 ||
        page.heightPt <= 0
      ) {
        throw new Error("أبعاد صفحة PDF غير صالحة للطباعة");
      }
      return `@page pdfpage${index} { size: ${pageSizeValue}; margin: 0; }
        .page${index} { page: pdfpage${index}; width: ${pageWidth}pt; height: ${pageHeight}pt; }`;
    })
    .join("\n");
  const content = pages
    .map(
      (page, index) =>
        `<section class="page page${index}"><img src="${escapeHtml(safeImageSource(page.src))}" alt="" /></section>`
    )
    .join("");
  return `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8" />
    <title>طباعة الوثيقة</title><style>
    ${rules}
    html, body { margin: 0; padding: 0; background: white; }
    .page { break-after: page; page-break-after: always; overflow: hidden; }
    .page:last-child { break-after: auto; page-break-after: auto; }
    .page img { width: 100%; height: 100%; object-fit: contain; display: block; }
    </style></head><body>${content}</body></html>`;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/\"/g, "&quot;");
}

export const PRINT_CUT_MARKS_CSS = `
  .cut-marks { position: absolute; inset: 0; z-index: 3; pointer-events: none; }
  .cut-mark { position: absolute; display: block; box-sizing: content-box; }
  .cut-mark--vertical { width: 0; border-left: 0.15mm dotted #64748b; transform: translateX(-50%); }
  .cut-mark--horizontal { height: 0; border-top: 0.15mm dotted #64748b; transform: translateY(-50%); }
`;

function gridAxisPosition(
  percent: number,
  gapCoefficient: number,
  cutMarginMm: number
): string {
  const gapOffset = gapCoefficient * cutMarginMm;
  const percentValue = `${(percent * 100).toFixed(4)}%`;
  if (Math.abs(gapOffset) < 0.0001) return percentValue;
  return `calc(${percentValue} ${gapOffset < 0 ? "-" : "+"} ${Math.abs(gapOffset).toFixed(4)}mm)`;
}

function gridAxisLength(cellCount: number, cutMarginMm: number): string {
  const percent = (100 / cellCount).toFixed(4);
  const gapOffset = ((cellCount - 1) / cellCount) * cutMarginMm;
  if (gapOffset < 0.0001) return `${percent}%`;
  return `calc(${percent}% - ${gapOffset.toFixed(4)}mm)`;
}

/** Add tiny dotted guides across shared page edges, staying inside real gutters. */
export function createCutMarksMarkup(
  pageCount: number,
  pagesPerSheet: PagesPerSheet,
  orientation: PrintOrientation,
  cutMarginMm: number
): string {
  const gap = normalizeCutMarginMm(cutMarginMm);
  if (pageCount < 2 || pagesPerSheet < 2 || gap <= 0) return "";

  const { columns, rows } = getPrintGridDimensions(pagesPerSheet, orientation);
  const actualPageCount = Math.min(pageCount, pagesPerSheet);
  const rowHeight = gridAxisLength(rows, gap);
  const columnWidth = gridAxisLength(columns, gap);
  const markers: string[] = [];

  for (let index = 0; index < actualPageCount; index += 1) {
    const row = Math.floor(index / columns);
    const column = index % columns;
    const markerStyle = (
      left: string,
      top: string,
      dimension: "height" | "width",
      length: string
    ) => `left:${left};top:${top};${dimension}:${length}`;

    if (column < columns - 1 && index + 1 < actualPageCount) {
      const left = gridAxisPosition(
        (column + 1) / columns,
        (column + 1) / columns - 0.5,
        gap
      );
      const top = gridAxisPosition(row / rows, row / rows, gap);
      markers.push(
        `<span class="cut-mark cut-mark--vertical" style="${markerStyle(left, top, "height", rowHeight)}"></span>`
      );
    }
    if (row < rows - 1 && index + columns < actualPageCount) {
      const left = gridAxisPosition(column / columns, column / columns, gap);
      const top = gridAxisPosition(
        (row + 1) / rows,
        (row + 1) / rows - 0.5,
        gap
      );
      markers.push(
        `<span class="cut-mark cut-mark--horizontal" style="${markerStyle(left, top, "width", columnWidth)}"></span>`
      );
    }
  }

  return markers.length
    ? `<div class="cut-marks" aria-hidden="true">${markers.join("")}</div>`
    : "";
}

/** Build cut guides with DOM APIs for the live print document. */
export function createCutMarksElement(
  pageCount: number,
  pagesPerSheet: PagesPerSheet,
  orientation: PrintOrientation,
  cutMarginMm: number,
  ownerDocument: Document = document
): HTMLDivElement | null {
  const gap = normalizeCutMarginMm(cutMarginMm);
  if (pageCount < 2 || pagesPerSheet < 2 || gap <= 0) return null;

  const { columns, rows } = getPrintGridDimensions(pagesPerSheet, orientation);
  const actualPageCount = Math.min(pageCount, pagesPerSheet);
  const rowHeight = gridAxisLength(rows, gap);
  const columnWidth = gridAxisLength(columns, gap);
  const container = ownerDocument.createElement("div");
  container.className = "cut-marks";
  container.setAttribute("aria-hidden", "true");

  for (let index = 0; index < actualPageCount; index += 1) {
    const row = Math.floor(index / columns);
    const column = index % columns;

    if (column < columns - 1 && index + 1 < actualPageCount) {
      const mark = ownerDocument.createElement("span");
      mark.className = "cut-mark cut-mark--vertical";
      mark.style.left = gridAxisPosition(
        (column + 1) / columns,
        (column + 1) / columns - 0.5,
        gap
      );
      mark.style.top = gridAxisPosition(row / rows, row / rows, gap);
      mark.style.height = rowHeight;
      container.append(mark);
    }

    if (row < rows - 1 && index + columns < actualPageCount) {
      const mark = ownerDocument.createElement("span");
      mark.className = "cut-mark cut-mark--horizontal";
      mark.style.left = gridAxisPosition(
        column / columns,
        column / columns,
        gap
      );
      mark.style.top = gridAxisPosition(
        (row + 1) / rows,
        (row + 1) / rows - 0.5,
        gap
      );
      mark.style.width = columnWidth;
      container.append(mark);
    }
  }

  return container.childElementCount > 0 ? container : null;
}

export function buildPrintHtml(
  pages: SourcePage[],
  options: PrintOptions
): string {
  const mode = options.layoutMode ?? "sequential";
  const count =
    mode === "repeat" ? (options.copiesPerSheet ?? 1) : options.pagesPerSheet;
  // The common n-up default is landscape for two pages side by side. Four,
  // six, and eight pages remain portrait by default so their denser grids
  // retain the expected vertical reading direction.
  const orientation: PrintOrientation =
    options.orientation ?? (count === 2 ? "landscape" : "portrait");
  const isLandscape = orientation === "landscape";
  const paperSize = normalizePrintPageSize(options.pageSize);
  const paperDims = PRINT_PAGE_DIMENSIONS_MM[paperSize];
  const sheetWidthMm = isLandscape ? paperDims.heightMm : paperDims.widthMm;
  const sheetHeightMm = isLandscape ? paperDims.widthMm : paperDims.heightMm;
  const pageSizeValue =
    paperSize === "Letter" || paperSize === "Legal"
      ? `${sheetWidthMm}mm ${sheetHeightMm}mm`
      : `${printPageSizeCss(paperSize)} ${orientation}`;
  const sheets = buildPrintSheets(pages, mode, count);
  const margin = normalizePrintMarginMm(options.marginMm);
  const cutMarginMm = normalizeCutMarginMm(options.cutMarginMm);
  const header = options.headerText.trim();
  const footer = options.footerText.trim();
  const sheetMarkup = sheets
    .map((sheet, sheetIndex) => {
      const sheetHeader = resolvePrintHeaderFooter(
        header,
        sheetIndex,
        sheets.length,
        options
      );
      const sheetFooter = resolvePrintHeaderFooter(
        footer,
        sheetIndex,
        sheets.length,
        options
      );
      const cells = sheet
        .map(
          page =>
            `<div class="cell"><img src="${escapeHtml(safeImageSource(page.src))}" alt="" /></div>`
        )
        .join("");
      const cutMarks = options.showCutMarks
        ? createCutMarksMarkup(sheet.length, count, orientation, cutMarginMm)
        : "";
      const showCounter =
        options.showPageNumbers &&
        !(options.differentFirstPage && sheetIndex === 0) &&
        formatPrintPageNumber(sheetIndex, options) !== "";
      const counter = showCounter
        ? `<span class="counter">ورقة ${formatPrintPageNumber(sheetIndex, options)} من ${formatPrintPageNumber(sheets.length - 1, options)}</span>`
        : "";
      return `<section class="sheet">
        ${sheetHeader ? `<header class="sheet-header">${escapeHtml(sheetHeader)}</header>` : ""}
        <div class="grid ${isLandscape ? "landscape" : "portrait"} per-${count}" dir="ltr" style="gap: ${cutMarginMm}mm">${cells}${cutMarks}</div>
        ${
          sheetFooter || counter
            ? `<footer class="sheet-footer"><span>${escapeHtml(sheetFooter)}</span>${counter}</footer>`
            : ""
        }
      </section>`;
    })
    .join("");

  return `<!doctype html>
<html dir="rtl" lang="ar">
<head>
<meta charset="utf-8" />
<title>طباعة الوثيقة</title>
<style>
  @page { size: ${pageSizeValue}; margin: 0; }
  * { box-sizing: border-box; }
  html, body { margin: 0; padding: 0; background: #ffffff; }
  body { font-family: "Cairo", "Noto Naskh Arabic", "Segoe UI", Tahoma, sans-serif; color: #0f172a; }
  .sheet {
    width: ${sheetWidthMm}mm;
    height: ${sheetHeightMm}mm;
    padding: ${margin}mm;
    margin: 0;
    margin-inline: 0;
    display: flex;
    flex-direction: column;
    gap: 2mm;
    page-break-after: always;
    break-after: page;
    overflow: hidden;
    background: #ffffff;
  }
  .sheet:last-child { page-break-after: auto; break-after: auto; }
  .sheet-header {
    flex: 0 0 auto;
    font-size: 9pt;
    color: #475569;
    text-align: center;
    border-bottom: 0.25mm solid #cbd5e1;
    padding-bottom: 1.5mm;
  }
  .sheet-footer {
    flex: 0 0 auto;
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 4mm;
    font-size: 8pt;
    color: #64748b;
    border-top: 0.25mm solid #cbd5e1;
    padding-top: 1.5mm;
  }
  .counter { margin-inline-start: auto; white-space: nowrap; }
  .grid { position: relative; flex: 1 1 auto; display: grid; grid-auto-flow: row; min-height: 0; direction: ltr; }
  .per-1 { grid-template-columns: 1fr; grid-template-rows: 1fr; }
  .per-2 { grid-template-columns: 1fr; grid-template-rows: 1fr 1fr; }
  .per-4 { grid-template-columns: 1fr 1fr; grid-template-rows: 1fr 1fr; }
  .per-6 { grid-template-columns: 1fr 1fr; grid-template-rows: repeat(3, 1fr); }
  .per-8 { grid-template-columns: 1fr 1fr; grid-template-rows: repeat(4, 1fr); }
  .grid.landscape.per-2 { grid-template-columns: 1fr 1fr; grid-template-rows: 1fr; }
  .grid.landscape.per-6 { grid-template-columns: repeat(3, 1fr); grid-template-rows: repeat(2, 1fr); }
  .grid.landscape.per-8 { grid-template-columns: repeat(4, 1fr); grid-template-rows: repeat(2, 1fr); }
  .cell {
    min-width: 0;
    min-height: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    overflow: hidden;
    background: #ffffff;
    direction: rtl;
  }
  .cell img { width: 100%; height: 100%; object-fit: contain; display: block; }
  /* A rasterized A4 source already has the exact sheet aspect ratio. Avoid
     sub-pixel contain-centering in the one-up path, which can create unequal
     physical margins on print engines. */
  .grid.per-1,
  .grid.per-1 .cell { align-items: stretch; justify-items: stretch; }
  .grid.per-1 .cell img { object-fit: fill; }
  ${PRINT_CUT_MARKS_CSS}
  @media screen {
    body { background: #e2e8f0; padding: 8mm 0; }
    .sheet { margin: 0 auto 8mm; box-shadow: 0 2mm 8mm rgba(15, 23, 42, 0.18); }
  }
</style>
</head>
<body>${sheetMarkup}</body>
</html>`;
}

/** Print generated markup using DOM APIs; never parse an HTML string. */
export async function openPrintWindow(
  content: PrintWindowContent,
  targetWindow: Window = window
): Promise<void> {
  if (targetWindow !== window)
    throw new Error("الطباعة متاحة داخل الصفحة الحالية فقط");

  const { pages, options } = content;
  if (!pages.length) throw new Error("لا توجد صفحات قابلة للطباعة");

  const singleOriginal =
    (options.layoutMode ?? "sequential") === "sequential" &&
    options.pagesPerSheet === 1 &&
    options.marginMm === 0 &&
    !options.headerText &&
    !options.footerText &&
    !options.showPageNumbers;
  const hasPdfPageSizes = pages.every(
    page =>
      "widthPt" in page &&
      "heightPt" in page &&
      Number.isFinite(page.widthPt) &&
      Number.isFinite(page.heightPt)
  );
  const isSinglePdfDocument = hasPdfPageSizes && singleOriginal;
  const html = isSinglePdfDocument
    ? buildSinglePdfPagesHtml(
        pages as Array<SourcePage & { widthPt: number; heightPt: number }>,
        options.orientation,
        options.pageSize
      )
    : buildPrintHtml(pages, options);

  // The generated string is retained for the public HTML builders and their
  // regression tests. Only its static stylesheet is read here; user-controlled
  // content is never parsed or interpreted as markup.
  const styleMatch = html.match(/<style>([\s\S]*?)<\/style>/i);
  if (!styleMatch) throw new Error("تعذر تجهيز أنماط الطباعة");
  const css = styleMatch[1] ?? "";
  const paperSize = normalizePrintPageSize(options.pageSize);
  const paperDims = PRINT_PAGE_DIMENSIONS_MM[paperSize];
  const resolvedOrientation: PrintOrientation =
    options.orientation ??
    ((options.layoutMode ?? "sequential") === "repeat"
      ? (options.copiesPerSheet ?? 1) === 2
        ? "landscape"
        : "portrait"
      : options.pagesPerSheet === 2
        ? "landscape"
        : "portrait");
  const printWidthMm =
    resolvedOrientation === "landscape"
      ? paperDims.heightMm
      : paperDims.widthMm;
  const urls = new Set(
    pages.map(page => page.src).filter(src => src.startsWith("blob:"))
  );
  let released = false;
  const release = () => {
    if (released) return;
    released = true;
    urls.forEach(url => URL.revokeObjectURL(url));
  };

  let cleanup: (() => void) | undefined;
  try {
    const session = createPrintRoot(
      content.title ?? "طباعة الوثيقة",
      css,
      printWidthMm
    );
    cleanup = session.cleanup;
    session.addCleanup(release);

    if (isSinglePdfDocument) {
      pages.forEach((page, index) => {
        const section = document.createElement("section");
        section.className = `page page${index}`;
        const image = document.createElement("img");
        image.src = safeImageSource(page.src);
        image.alt = "";
        section.append(image);
        session.root.append(section);
      });
    } else {
      const mode = options.layoutMode ?? "sequential";
      const count =
        mode === "repeat"
          ? (options.copiesPerSheet ?? 1)
          : options.pagesPerSheet;
      const orientation =
        options.orientation ?? (count === 2 ? "landscape" : "portrait");
      const isLandscape = orientation === "landscape";
      const sheets = buildPrintSheets(pages, mode, count);
      const cutMarginMm = normalizeCutMarginMm(options.cutMarginMm);
      const header = options.headerText.trim();
      const footer = options.footerText.trim();

      sheets.forEach((sheet, sheetIndex) => {
        const sheetHeader = resolvePrintHeaderFooter(
          header,
          sheetIndex,
          sheets.length,
          options
        );
        const sheetFooter = resolvePrintHeaderFooter(
          footer,
          sheetIndex,
          sheets.length,
          options
        );
        const section = document.createElement("section");
        section.className = "sheet";

        if (sheetHeader) {
          const heading = document.createElement("header");
          heading.className = "sheet-header";
          heading.textContent = sheetHeader;
          section.append(heading);
        }

        const grid = document.createElement("div");
        grid.className = `grid ${isLandscape ? "landscape" : "portrait"} per-${count}`;
        grid.dir = "ltr";
        grid.style.gap = `${cutMarginMm}mm`;

        sheet.forEach(page => {
          const cell = document.createElement("div");
          cell.className = "cell";
          const image = document.createElement("img");
          image.src = safeImageSource(page.src);
          image.alt = "";
          cell.append(image);
          grid.append(cell);
        });

        if (options.showCutMarks) {
          const marks = createCutMarksElement(
            sheet.length,
            count,
            orientation,
            cutMarginMm
          );
          if (marks) grid.append(marks);
        }
        section.append(grid);

        const showCounter =
          options.showPageNumbers &&
          !(options.differentFirstPage && sheetIndex === 0) &&
          formatPrintPageNumber(sheetIndex, options) !== "";
        const counter = showCounter
          ? `ورقة ${formatPrintPageNumber(sheetIndex, options)} من ${formatPrintPageNumber(sheets.length - 1, options)}`
          : "";
        if (sheetFooter || counter) {
          const footerElement = document.createElement("footer");
          footerElement.className = "sheet-footer";
          const footerText = document.createElement("span");
          footerText.textContent = sheetFooter;
          footerElement.append(footerText);
          if (counter) {
            const counterElement = document.createElement("span");
            counterElement.className = "counter";
            counterElement.textContent = counter;
            footerElement.append(counterElement);
          }
          section.append(footerElement);
        }

        session.root.append(section);
      });
    }

    await invokePagePrint(session.root, content);
  } catch (error) {
    cleanup?.();
    release();
    throw error;
  }
}
