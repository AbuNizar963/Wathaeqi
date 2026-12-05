import { describe, expect, it } from "vitest";
import {
  A4_PREVIEW_WIDTH,
  A4_PREVIEW_PAGE_HEIGHT,
  getA4PagePixelBounds,
  getA4SourcePageBounds,
  getDocumentPageBreakOffsets,
  getDocumentPreviewPageHeight,
} from "./documentPageLayout";

describe("document preview page layout", () => {
  it("uses the same physical A4 ratio as print rendering", () => {
    expect(A4_PREVIEW_WIDTH).toBeCloseTo((210 * 96) / 25.4, 8);
    expect(A4_PREVIEW_PAGE_HEIGHT).toBeCloseTo(
      (A4_PREVIEW_WIDTH * 297) / 210,
      8
    );
    expect(getDocumentPreviewPageHeight(900)).toBe(A4_PREVIEW_PAGE_HEIGHT);
    expect(getDocumentPreviewPageHeight(1123)).toBe(A4_PREVIEW_PAGE_HEIGHT);
    expect(getDocumentPageBreakOffsets(A4_PREVIEW_PAGE_HEIGHT, 0.5)).toEqual(
      []
    );
  });

  it("allocates full A4 sheets and a marker at every page boundary", () => {
    expect(getDocumentPreviewPageHeight(1124)).toBeCloseTo(
      A4_PREVIEW_PAGE_HEIGHT * 2,
      8
    );
    expect(
      getDocumentPageBreakOffsets(A4_PREVIEW_PAGE_HEIGHT * 2, 0.5)
    ).toEqual([A4_PREVIEW_PAGE_HEIGHT * 0.5]);
    expect(getDocumentPageBreakOffsets(A4_PREVIEW_PAGE_HEIGHT * 3, 1)).toEqual([
      A4_PREVIEW_PAGE_HEIGHT,
      A4_PREVIEW_PAGE_HEIGHT * 2,
    ]);
  });

  it("keeps adjacent rasterized page crops contiguous at fractional pixel scales", () => {
    for (const scale of [0.75, 1.25, 1.5, 2.75, 3.125]) {
      const first = getA4PagePixelBounds(0, scale);
      const second = getA4PagePixelBounds(1, scale);
      const third = getA4PagePixelBounds(2, scale);

      expect(first.top).toBe(0);
      expect(first.bottom).toBe(second.top);
      expect(second.bottom).toBe(third.top);
      expect(first.height + second.height + third.height).toBe(third.bottom);
      expect(first.height).toBeGreaterThan(0);
      expect(second.height).toBeGreaterThan(0);
      expect(third.height).toBeGreaterThan(0);
    }
  });

  it("rounds absolute pixel boundaries without accumulating page drift", () => {
    expect(getA4PagePixelBounds(0, 1)).toEqual({
      top: 0,
      bottom: 1123,
      height: 1123,
    });
    expect(getA4PagePixelBounds(1, 1)).toEqual({
      top: 1123,
      bottom: 2245,
      height: 1122,
    });
    expect(getA4PagePixelBounds(2, 1)).toEqual({
      top: 2245,
      bottom: 3368,
      height: 1123,
    });
  });

  it("moves a page break before a rendered line that crosses A4", () => {
    expect(getA4SourcePageBounds(180, 100, [{ top: 96, bottom: 108 }])).toEqual(
      [
        { top: 0, bottom: 96, height: 96 },
        { top: 96, bottom: 180, height: 84 },
      ]
    );
  });

  it("moves a page break before a line starting within the final pixel", () => {
    expect(
      getA4SourcePageBounds(180, 100, [{ top: 99.5, bottom: 108 }])
    ).toEqual([
      { top: 0, bottom: 99.5, height: 99.5 },
      { top: 99.5, bottom: 180, height: 80.5 },
    ]);
  });

  it("keeps short, exact-boundary, and multi-page content bounded", () => {
    expect(getA4SourcePageBounds(80, 100)).toEqual([
      { top: 0, bottom: 80, height: 80 },
    ]);
    expect(getA4SourcePageBounds(200, 100)).toHaveLength(2);
    expect(getA4SourcePageBounds(250, 100)).toEqual([
      { top: 0, bottom: 100, height: 100 },
      { top: 100, bottom: 200, height: 100 },
      { top: 200, bottom: 250, height: 50 },
    ]);
  });

  it("keeps a final line intact when it extends fractionally past rounded scrollHeight", () => {
    const bounds = getA4SourcePageBounds(200, 100, [
      { top: 199.5, bottom: 200.8 },
    ]);
    expect(bounds).toHaveLength(2);
    expect(bounds[0]).toEqual({ top: 0, bottom: 100, height: 100 });
    expect(bounds[1].top).toBe(100);
    expect(bounds[1].bottom).toBe(200.8);
    expect(bounds[1].height).toBeCloseTo(100.8, 10);
  });

  it("does not clip a final line moved to the top of the last sheet", () => {
    const bounds = getA4SourcePageBounds(100, 100, [
      { top: 90, bottom: 100.8 },
    ]);
    expect(bounds).toHaveLength(2);
    expect(bounds[0]).toEqual({ top: 0, bottom: 90, height: 90 });
    expect(bounds[1].top).toBe(90);
    expect(bounds[1].bottom).toBe(100.8);
    expect(bounds[1].height).toBeCloseTo(10.8, 10);
  });
});
