export type PagesPerSheet = 1 | 2 | 4 | 6 | 8;
export type PrintLayoutMode = "sequential" | "repeat";
export type PrintOrientation = "portrait" | "landscape";
/** Physical paper sizes offered by the Word-style page setup. */
export type PrintPageSize = "A4" | "A5" | "A3" | "Letter" | "Legal";

/** Portrait paper dimensions in millimetres (mirrors the shared page-setup table). */
export const PRINT_PAGE_DIMENSIONS_MM: Record<
  PrintPageSize,
  { widthMm: number; heightMm: number }
> = {
  A4: { widthMm: 210, heightMm: 297 },
  A5: { widthMm: 148, heightMm: 210 },
  A3: { widthMm: 297, heightMm: 420 },
  Letter: { widthMm: 215.9, heightMm: 279.4 },
  Legal: { widthMm: 215.9, heightMm: 355.6 },
};

/** CSS `@page` size keyword for a paper size (Letter/Legal use explicit mm). */
export function printPageSizeCss(size: PrintPageSize): string {
  if (size === "Letter") return "215.9mm 279.4mm";
  if (size === "Legal") return "215.9mm 355.6mm";
  return size;
}

export function normalizePrintPageSize(value?: string): PrintPageSize {
  return value === "A5" ||
    value === "A3" ||
    value === "Letter" ||
    value === "Legal"
    ? value
    : "A4";
}

/** Physical sheet margins modelled on Microsoft Word's standard presets. */
export const PRINT_MARGIN_PRESETS = {
  none: 0,
  narrow: 12.7,
  normal: 25.4,
} as const;
export type PrintMarginPreset = keyof typeof PRINT_MARGIN_PRESETS;

export function getPrintMarginMm(preset: PrintMarginPreset): number {
  return PRINT_MARGIN_PRESETS[preset];
}

/** Normalize physical sheet margins while preserving Word presets and custom 0–35 mm values. */
export const MAX_PRINT_MARGIN_MM = 35;

export function normalizePrintMarginMm(value?: number): number {
  const numericValue =
    typeof value === "number" && Number.isFinite(value) ? value : 0;
  return Math.min(MAX_PRINT_MARGIN_MM, Math.max(0, numericValue));
}

export const DEFAULT_CUT_MARGIN_MM = 3;
export const MAX_CUT_MARGIN_MM = 20;
export const DEFAULT_SHOW_CUT_MARKS = true;

export function normalizeCutMarginMm(value?: number): number {
  const numericValue =
    typeof value === "number" && Number.isFinite(value)
      ? value
      : DEFAULT_CUT_MARGIN_MM;
  return Math.min(MAX_CUT_MARGIN_MM, Math.max(0, numericValue));
}

export function getPrintGridDimensions(
  count: PagesPerSheet,
  orientation: PrintOrientation
): { columns: number; rows: number } {
  const columns =
    orientation === "landscape"
      ? count === 1
        ? 1
        : count <= 2
          ? count
          : count <= 4
            ? 2
            : count <= 6
              ? 3
              : 4
      : count <= 2
        ? 1
        : 2;
  return { columns, rows: Math.ceil(count / columns) };
}

export type DocumentFileKind = "word" | "pdf" | "image";

export interface SourcePage {
  src: string;
  width: number;
  height: number;
}

export interface PrintOptions {
  pagesPerSheet: PagesPerSheet;
  layoutMode?: PrintLayoutMode;
  copiesPerSheet?: PagesPerSheet;
  orientation?: PrintOrientation;
  /** Physical paper size; defaults to A4 for backward compatibility. */
  pageSize?: PrintPageSize;
  marginMm: number;
  cutMarginMm?: number;
  headerText: string;
  footerText: string;
  showPageNumbers: boolean;
  showCutMarks?: boolean;
  /**
   * Word-style page numbering (optional, back-compatible). When present,
   * {page}/{pages} tokens in header/footer are substituted and the counter
   * uses this format/start; differentFirstPage suppresses header/footer
   * and the counter on the first sheet.
   */
  pageNumberFormat?: "arabic" | "roman-lower" | "roman-upper" | "none";
  pageNumberStart?: number;
  differentFirstPage?: boolean;
}

export const DOCUMENT_CATEGORIES = [
  { value: "general", label: "عام" },
  { value: "administrative", label: "إداري" },
  { value: "personnel", label: "شؤون الموظفين" },
  { value: "correspondence", label: "مراسلات" },
] as const;

export function fileKind(
  fileName: string,
  mimeType: string
): DocumentFileKind | null {
  const extension = fileName.split(".").pop()?.toLowerCase() ?? "";
  const mime = mimeType.toLowerCase().split(";", 1)[0]?.trim();
  if (extension === "pdf" && mime === "application/pdf") return "pdf";
  if (
    extension === "docx" &&
    mime ===
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
  )
    return "word";
  const imageMimeByExtension: Record<string, string> = {
    png: "image/png",
    jpg: "image/jpeg",
    jpeg: "image/jpeg",
    webp: "image/webp",
  };
  if (imageMimeByExtension[extension] === mime) return "image";
  return null;
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 ب";
  const units = ["ب", "ك.ب", "م.ب", "غ.ب"];
  const index = Math.min(
    units.length - 1,
    Math.floor(Math.log(bytes) / Math.log(1024))
  );
  const value = bytes / 1024 ** index;
  return `${value.toLocaleString("ar", {
    maximumFractionDigits: value >= 10 || index === 0 ? 0 : 1,
  })} ${units[index]}`;
}

export function formatDate(value: string | Date | null | undefined): string {
  if (!value) return "—";
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return "—";
  return new Intl.DateTimeFormat("ar", {
    year: "numeric",
    month: "long",
    day: "numeric",
  }).format(date);
}
