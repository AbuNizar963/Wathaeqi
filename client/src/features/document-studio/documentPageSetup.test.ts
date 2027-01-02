import { describe, expect, it } from "vitest";
import {
  formatPageNumber,
  getEffectivePageMarginsMm,
  getPageDimensionsMm,
  getPagePreviewSizePx,
  PAGE_SETUP_PRESET_HEADER_FOOTER_MM,
  shouldShowHeaderFooter,
  toRoman,
} from "./documentPageSetup";
import { DEFAULT_DOCUMENT_PAGE_SETUP } from "@shared/features/platform-settings/platformDocumentSettings";
import { normalizeDocumentPageSetup } from "@/features/platform-settings/normalizePlatformDocumentSettings";

const baseSettings = {
  pageMarginTopMm: 10,
  pageMarginRightMm: 20,
  pageMarginBottomMm: 10,
  pageMarginLeftMm: 30,
  pageSetup: { ...DEFAULT_DOCUMENT_PAGE_SETUP },
};

describe("getPageDimensionsMm", () => {
  it("returns A4 portrait dimensions", () => {
    expect(
      getPageDimensionsMm({ pageSize: "A4", orientation: "portrait" })
    ).toEqual({ widthMm: 210, heightMm: 297 });
  });
  it("swaps dimensions for landscape", () => {
    expect(
      getPageDimensionsMm({ pageSize: "A4", orientation: "landscape" })
    ).toEqual({ widthMm: 297, heightMm: 210 });
  });
  it("converts A4 to preview pixels at 96dpi", () => {
    const { widthPx, heightPx } = getPagePreviewSizePx({
      pageSize: "A4",
      orientation: "portrait",
    });
    expect(widthPx).toBeCloseTo(793.7, 0);
    expect(heightPx).toBeCloseTo(1122.5, 0);
  });
});

describe("formatPageNumber", () => {
  it("formats arabic numbers from the start offset", () => {
    expect(
      formatPageNumber(0, {
        showPageNumbers: true,
        pageNumberFormat: "arabic",
        pageNumberStart: 1,
      })
    ).toBe("1");
    expect(
      formatPageNumber(2, {
        showPageNumbers: true,
        pageNumberFormat: "arabic",
        pageNumberStart: 5,
      })
    ).toBe("7");
  });
  it("formats roman numerals", () => {
    expect(toRoman(4)).toBe("IV");
    expect(toRoman(9)).toBe("IX");
    expect(toRoman(14)).toBe("XIV");
    expect(
      formatPageNumber(1, {
        showPageNumbers: true,
        pageNumberFormat: "roman-lower",
        pageNumberStart: 1,
      })
    ).toBe("ii");
  });
  it("hides numbers when disabled or format is none", () => {
    expect(
      formatPageNumber(0, {
        showPageNumbers: false,
        pageNumberFormat: "arabic",
        pageNumberStart: 1,
      })
    ).toBe("");
    expect(
      formatPageNumber(0, {
        showPageNumbers: true,
        pageNumberFormat: "none",
        pageNumberStart: 1,
      })
    ).toBe("");
  });
});

describe("getEffectivePageMarginsMm", () => {
  it("returns margins unchanged without mirroring", () => {
    expect(getEffectivePageMarginsMm(baseSettings, 1)).toEqual({
      top: 10,
      right: 20,
      bottom: 10,
      left: 30,
    });
  });
  it("swaps left/right on even pages when mirroring", () => {
    const mirrored = {
      ...baseSettings,
      pageSetup: { ...DEFAULT_DOCUMENT_PAGE_SETUP, mirrorMargins: true },
    };
    expect(getEffectivePageMarginsMm(mirrored, 0).right).toBe(20);
    expect(getEffectivePageMarginsMm(mirrored, 1).right).toBe(30);
    expect(getEffectivePageMarginsMm(mirrored, 1).left).toBe(20);
  });
  it("adds the binding gutter to the binding edge", () => {
    const withGutter = {
      ...baseSettings,
      pageSetup: { ...DEFAULT_DOCUMENT_PAGE_SETUP, gutterMm: 6 },
    };
    // Non-mirrored: gutter lands on the right (binding) edge of every page.
    expect(getEffectivePageMarginsMm(withGutter, 0)).toEqual({
      top: 10,
      right: 26,
      bottom: 10,
      left: 30,
    });
    expect(getEffectivePageMarginsMm(withGutter, 1).right).toBe(26);
    // Mirrored: the binding edge alternates with the inside edge.
    const mirroredGutter = {
      ...baseSettings,
      pageSetup: {
        ...DEFAULT_DOCUMENT_PAGE_SETUP,
        mirrorMargins: true,
        gutterMm: 6,
      },
    };
    expect(getEffectivePageMarginsMm(mirroredGutter, 0).right).toBe(26);
    expect(getEffectivePageMarginsMm(mirroredGutter, 1).left).toBe(26);
  });
});

describe("Word preset header/footer distances", () => {
  it("pairs Narrow with 0.25 inch and the rest with 0.5 inch", () => {
    expect(PAGE_SETUP_PRESET_HEADER_FOOTER_MM.narrow).toEqual({
      header: 6.35,
      footer: 6.35,
    });
    for (const preset of ["normal", "moderate", "wide", "mirror"] as const) {
      expect(PAGE_SETUP_PRESET_HEADER_FOOTER_MM[preset]).toEqual({
        header: 12.7,
        footer: 12.7,
      });
    }
  });
  it("normalizes the gutter with a safe Word default", () => {
    expect(normalizeDocumentPageSetup({}).gutterMm).toBe(0);
    expect(normalizeDocumentPageSetup({ gutterMm: 6 }).gutterMm).toBe(6);
    expect(normalizeDocumentPageSetup({ gutterMm: 999 }).gutterMm).toBe(25);
    expect(normalizeDocumentPageSetup({}).headerDistanceMm).toBe(12.7);
  });
});

describe("shouldShowHeaderFooter", () => {
  it("hides header/footer on first page when differentFirstPage", () => {
    expect(shouldShowHeaderFooter({ differentFirstPage: true }, 0)).toBe(false);
    expect(shouldShowHeaderFooter({ differentFirstPage: true }, 1)).toBe(true);
    expect(shouldShowHeaderFooter({ differentFirstPage: false }, 0)).toBe(true);
  });
});
