import {
  DOCUMENT_PAGE_DIMENSIONS_MM,
  type DocumentPageNumberFormat,
  type DocumentPageSetupSettings,
  type DocumentPageSize,
  type PlatformDocumentSettings,
} from "@shared/features/platform-settings/platformDocumentSettings";
import { normalizeDocumentPageSetup } from "@/features/platform-settings/normalizePlatformDocumentSettings";

export const PAGE_SETUP_PRESETS_MM = {
  normal: { top: 25.4, right: 25.4, bottom: 25.4, left: 25.4 },
  narrow: { top: 12.7, right: 12.7, bottom: 12.7, left: 12.7 },
  moderate: { top: 25.4, right: 19.1, bottom: 25.4, left: 19.1 },
  wide: { top: 25.4, right: 50.8, bottom: 25.4, left: 50.8 },
  mirror: { top: 25.4, right: 31.8, bottom: 25.4, left: 25.4 },
} as const;

export type PageSetupPresetId = keyof typeof PAGE_SETUP_PRESETS_MM;

/**
 * Header/footer distances (mm) paired with each Word margin preset.
 * Word defaults: 0.5" (12.7mm) for Normal/Moderate/Wide/Mirror and
 * 0.25" (6.35mm) for Narrow.
 */
export const PAGE_SETUP_PRESET_HEADER_FOOTER_MM: Record<
  PageSetupPresetId,
  { header: number; footer: number }
> = {
  normal: { header: 12.7, footer: 12.7 },
  narrow: { header: 6.35, footer: 6.35 },
  moderate: { header: 12.7, footer: 12.7 },
  wide: { header: 12.7, footer: 12.7 },
  mirror: { header: 12.7, footer: 12.7 },
};

/** Arabic labels for the four physical edges used by the page-setup UI. */
export const PAGE_EDGE_LABELS = {
  top: "علوي",
  right: "أيمن",
  bottom: "سفلي",
  left: "أيسر",
} as const;

export function getPageDimensionsMm(
  setup: Pick<DocumentPageSetupSettings, "pageSize" | "orientation">
): { widthMm: number; heightMm: number } {
  const base = DOCUMENT_PAGE_DIMENSIONS_MM[setup.pageSize];
  return setup.orientation === "landscape"
    ? { widthMm: base.heightMm, heightMm: base.widthMm }
    : { widthMm: base.widthMm, heightMm: base.heightMm };
}

/** CSS-pixel width/height at 96dpi for the on-screen A4-style preview. */
export function getPagePreviewSizePx(
  setup: Pick<DocumentPageSetupSettings, "pageSize" | "orientation">
): { widthPx: number; heightPx: number } {
  const { widthMm, heightMm } = getPageDimensionsMm(setup);
  return {
    widthPx: (widthMm / 25.4) * 96,
    heightPx: (heightMm / 25.4) * 96,
  };
}

export function formatPageNumber(
  pageIndex: number,
  setup: Pick<
    DocumentPageSetupSettings,
    "showPageNumbers" | "pageNumberFormat" | "pageNumberStart"
  >
): string {
  if (!setup.showPageNumbers || setup.pageNumberFormat === "none") return "";
  const value = setup.pageNumberStart + Math.max(0, pageIndex);
  if (setup.pageNumberFormat === "roman-lower")
    return toRoman(value).toLowerCase();
  if (setup.pageNumberFormat === "roman-upper") return toRoman(value);
  return String(value);
}

export function toRoman(value: number): string {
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
  return result;
}

/**
 * Resolve effective margins. Mirror margins swap inner/outer (right/left in
 * RTL reading order: inside = right edge for odd pages) — we keep the simple,
 * predictable Word behaviour: when mirroring is on, even pages swap
 * left/right so the binding edge stays consistent.
 */
export function getEffectivePageMarginsMm(
  settings: Pick<
    PlatformDocumentSettings,
    | "pageMarginTopMm"
    | "pageMarginRightMm"
    | "pageMarginBottomMm"
    | "pageMarginLeftMm"
    | "pageSetup"
  >,
  pageIndex = 0
): { top: number; right: number; bottom: number; left: number } {
  const setup = normalizeDocumentPageSetup(settings.pageSetup);
  const base = {
    top: settings.pageMarginTopMm,
    right: settings.pageMarginRightMm,
    bottom: settings.pageMarginBottomMm,
    left: settings.pageMarginLeftMm,
  };
  const mirrored =
    setup.mirrorMargins && pageIndex % 2 === 1
      ? { ...base, right: base.left, left: base.right }
      : base;
  // Word gutter: extra space on the binding (inner) edge. In this RTL
  // reading order the binding edge is the right edge on odd pages and the
  // left edge on even pages when margins are mirrored; otherwise the
  // right edge (first-page binding side) receives the gutter.
  const gutter = setup.gutterMm ?? 0;
  if (!gutter) return mirrored;
  if (setup.mirrorMargins && pageIndex % 2 === 1) {
    return { ...mirrored, left: mirrored.left + gutter };
  }
  return { ...mirrored, right: mirrored.right + gutter };
}

export function shouldShowHeaderFooter(
  setup: Pick<DocumentPageSetupSettings, "differentFirstPage">,
  pageIndex: number
): boolean {
  return !(setup.differentFirstPage && pageIndex === 0);
}

export type DocumentStylePreset = {
  id: string;
  label: string;
  textAlign: "right" | "center" | "left" | "justify";
  blockType: "paragraph" | "heading";
  lineHeight: "normal" | "relaxed" | "loose";
};

export const DOCUMENT_STYLE_PRESETS: DocumentStylePreset[] = [
  {
    id: "normal",
    label: "عادي",
    textAlign: "justify",
    blockType: "paragraph",
    lineHeight: "normal",
  },
  {
    id: "heading1",
    label: "عنوان 1",
    textAlign: "right",
    blockType: "heading",
    lineHeight: "normal",
  },
  {
    id: "heading2",
    label: "عنوان 2",
    textAlign: "right",
    blockType: "heading",
    lineHeight: "relaxed",
  },
  {
    id: "title",
    label: "عنوان رئيسي",
    textAlign: "center",
    blockType: "heading",
    lineHeight: "normal",
  },
  {
    id: "quote",
    label: "اقتباس",
    textAlign: "right",
    blockType: "paragraph",
    lineHeight: "loose",
  },
  {
    id: "list",
    label: "قائمة",
    textAlign: "right",
    blockType: "paragraph",
    lineHeight: "relaxed",
  },
];

export function pageSizeLabel(size: DocumentPageSize): string {
  const dims = DOCUMENT_PAGE_DIMENSIONS_MM[size];
  return `${size} (${dims.widthMm}×${dims.heightMm} مم)`;
}
