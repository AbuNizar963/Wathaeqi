import { describe, expect, it } from "vitest";
import {
  DEFAULT_DOCUMENT_PRINT_PIXEL_RATIO,
  DEFAULT_PRINT_PIXEL_RATIO,
  MAX_DOCUMENT_PRINT_EDGE,
  MAX_DOCUMENT_PRINT_PIXELS,
  MAX_RASTER_EDGE,
  MAX_RASTER_PIXELS,
  getBoundedDocumentPrintPixelRatio,
  getBoundedPngDownloadPixelRatio,
  getBoundedPixelRatio,
  classifyDeviceRasterTier,
  getMobilePngPixelRatioForTier,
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

  it("uses a mobile-safe 300 DPI budget for Document Studio printing", () => {
    const ratio = getBoundedDocumentPrintPixelRatio(794, 1123);
    expect(ratio).toBe(DEFAULT_DOCUMENT_PRINT_PIXEL_RATIO);
    expect(794 * ratio * (1123 * ratio)).toBeLessThan(
      MAX_DOCUMENT_PRINT_PIXELS
    );
  });

  it("caps large Document Studio print pages to the mobile-safe canvas budget", () => {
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

  it("keeps the full 600 DPI ratio for desktop PNG downloads", () => {
    const ratio = getBoundedPngDownloadPixelRatio(794, 1123, false);
    expect(ratio).toBe(DEFAULT_PRINT_PIXEL_RATIO);
    expect(794 * ratio * (1123 * ratio)).toBeLessThanOrEqual(MAX_RASTER_PIXELS);
  });

  it("uses the mobile-safe budget for phone PNG downloads", () => {
    // A4 at 6.25x is ~35 MP, above what phone browsers can rasterize.
    const ratio = getBoundedPngDownloadPixelRatio(794, 1123, true);
    expect(ratio).toBe(DEFAULT_DOCUMENT_PRINT_PIXEL_RATIO);
    expect(ratio).toBeLessThan(DEFAULT_PRINT_PIXEL_RATIO);
    expect(794 * ratio * (1123 * ratio)).toBeLessThanOrEqual(
      MAX_DOCUMENT_PRINT_PIXELS
    );
  });

  it("caps oversized mobile pages to the mobile-safe budget", () => {
    const ratio = getBoundedPngDownloadPixelRatio(10_000, 10_000, true);
    expect(10_000 * ratio * (10_000 * ratio)).toBeLessThanOrEqual(
      MAX_DOCUMENT_PRINT_PIXELS
    );
    expect(10_000 * ratio).toBeLessThanOrEqual(MAX_DOCUMENT_PRINT_EDGE);
  });

  it("falls back safely for invalid mobile dimensions", () => {
    expect(getBoundedPngDownloadPixelRatio(0, 100, true)).toBe(
      DEFAULT_DOCUMENT_PRINT_PIXEL_RATIO
    );
    expect(getBoundedPngDownloadPixelRatio(Number.NaN, 100, true)).toBe(
      DEFAULT_DOCUMENT_PRINT_PIXEL_RATIO
    );
  });

  it("classifies weak devices from memory and cores", () => {
    expect(
      classifyDeviceRasterTier({ deviceMemory: 2, hardwareConcurrency: 8 })
    ).toBe("weak");
    expect(
      classifyDeviceRasterTier({ deviceMemory: 8, hardwareConcurrency: 4 })
    ).toBe("weak");
    expect(
      classifyDeviceRasterTier({ deviceMemory: 4, hardwareConcurrency: 8 })
    ).toBe("medium");
    expect(
      classifyDeviceRasterTier({ deviceMemory: 8, hardwareConcurrency: 8 })
    ).toBe("strong");
    expect(classifyDeviceRasterTier({})).toBe("strong");
  });

  it("bounds weak-tier A4 raster to the 4 MP budget", () => {
    const ratio = getMobilePngPixelRatioForTier(794, 1123, "weak");
    expect(ratio).toBeLessThanOrEqual(2);
    expect(794 * ratio * (1123 * ratio)).toBeLessThanOrEqual(4_000_000);
  });

  it("keeps medium tier below the strong ratio", () => {
    const ratio = getMobilePngPixelRatioForTier(794, 1123, "medium");
    expect(ratio).toBeLessThan(DEFAULT_DOCUMENT_PRINT_PIXEL_RATIO);
    expect(794 * ratio * (1123 * ratio)).toBeLessThanOrEqual(
      MAX_DOCUMENT_PRINT_PIXELS
    );
  });
});
