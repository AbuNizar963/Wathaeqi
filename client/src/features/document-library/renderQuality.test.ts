import { describe, expect, it } from "vitest";
import {
  DEFAULT_DOCUMENT_PRINT_PIXEL_RATIO,
  DEFAULT_PRINT_PIXEL_RATIO,
  MAX_DOCUMENT_PRINT_EDGE,
  MAX_DOCUMENT_PRINT_PIXELS,
  MAX_RASTER_EDGE,
  MAX_RASTER_PIXELS,
  getBoundedDocumentPrintPixelRatio,
  getBoundedPixelRatio,
} from "./renderQuality";

describe("document raster quality limits", () => {
  it("keeps the full high-quality ratio for ordinary A4 pages", () => {
    expect(getBoundedPixelRatio(794, 1123)).toBe(DEFAULT_PRINT_PIXEL_RATIO);
    expect(getBoundedPixelRatio(595, 842, 5)).toBe(5);
  });

  it("caps large page output to the browser canvas pixel budget", () => {
    const ratio = getBoundedPixelRatio(
      10_000,
      10_000,
      DEFAULT_PRINT_PIXEL_RATIO
    );
    expect(ratio).toBeLessThan(DEFAULT_PRINT_PIXEL_RATIO);
    expect(10_000 * ratio * (10_000 * ratio)).toBeLessThanOrEqual(
      MAX_RASTER_PIXELS
    );
  });

  it("caps unusually long pages to the maximum canvas edge", () => {
    const ratio = getBoundedPixelRatio(50_000, 100, 5);
    expect(50_000 * ratio).toBeLessThanOrEqual(MAX_RASTER_EDGE);
  });

  it("renders ordinary A4 Document Studio pages at the 600-DPI target", () => {
    const ratio = getBoundedDocumentPrintPixelRatio(794, 1123);
    expect(ratio).toBe(DEFAULT_DOCUMENT_PRINT_PIXEL_RATIO);
    expect(ratio).toBe(6.25);
    expect(794 * ratio * (1123 * ratio)).toBeLessThan(
      MAX_DOCUMENT_PRINT_PIXELS
    );
  });

  it("caps large Document Studio print pages to the browser canvas budget", () => {
    const ratio = getBoundedDocumentPrintPixelRatio(10_000, 10_000);
    expect(ratio).toBeLessThan(DEFAULT_DOCUMENT_PRINT_PIXEL_RATIO);
    expect(10_000 * ratio * (10_000 * ratio)).toBeLessThanOrEqual(
      MAX_DOCUMENT_PRINT_PIXELS
    );
    expect(10_000 * ratio).toBeLessThanOrEqual(MAX_DOCUMENT_PRINT_EDGE);
  });

  it("uses a safe default for invalid dimensions", () => {
    expect(getBoundedPixelRatio(0, 100)).toBe(DEFAULT_PRINT_PIXEL_RATIO);
    expect(getBoundedPixelRatio(Number.NaN, 100)).toBe(
      DEFAULT_PRINT_PIXEL_RATIO
    );
    expect(getBoundedDocumentPrintPixelRatio(0, 100)).toBe(
      DEFAULT_DOCUMENT_PRINT_PIXEL_RATIO
    );
  });
});
