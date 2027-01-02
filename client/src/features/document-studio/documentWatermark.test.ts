import { describe, expect, it } from "vitest";
import {
  buildDocumentWatermarkCss,
  DOCUMENT_WATERMARK_COLUMNS,
  DOCUMENT_WATERMARK_DEFAULT_OPACITY,
  DOCUMENT_WATERMARK_ROWS,
  getA4PreviewPageCount,
} from "./documentWatermark";

describe("official document watermark", () => {
  it("exposes its opacity setting to the shared watermark stylesheet", () => {
    const css = buildDocumentWatermarkCss(0.2, 1.25);
    // Phase 6: legacy two-argument callers inherit the combined scale for text.
    expect(css).toContain("--document-watermark-text-scale: 1.25;");
    expect(DOCUMENT_WATERMARK_ROWS).toBe(33);
    expect(DOCUMENT_WATERMARK_COLUMNS).toBe(13);
    expect(css).toContain("--document-watermark-opacity: 0.2;");
    expect(css).toContain("--document-watermark-scale: 1.25;");
  });

  it("calculates one or more continuous A4 preview sheets from measured content", () => {
    const a4PageHeight = (793.7 * 297) / 210;
    expect(getA4PreviewPageCount(793.7, a4PageHeight - 10)).toBe(1);
    expect(getA4PreviewPageCount(793.7, a4PageHeight + 10)).toBe(2);
    expect(getA4PreviewPageCount(793.7, a4PageHeight * 2 + 10)).toBe(3);
    expect(getA4PreviewPageCount(0, 1200)).toBe(1);
    expect(getA4PreviewPageCount(793.7, Number.NaN)).toBe(1);
  });

  it("phase 6: scales the repeated text independently from the centred logo", () => {
    const css = buildDocumentWatermarkCss(0.2, 1.5, 0.8);
    expect(css).toContain("--document-watermark-scale: 1.5;");
    expect(css).toContain("--document-watermark-text-scale: 0.8;");
    // Text clamp is wider than the logo clamp (40–200 vs 40–180).
    expect(buildDocumentWatermarkCss(0.2, 1, 3)).toContain(
      "--document-watermark-text-scale: 2;"
    );
    expect(buildDocumentWatermarkCss(0.2, 1, 0)).toContain(
      "--document-watermark-text-scale: 0.4;"
    );
    expect(buildDocumentWatermarkCss(0.2, 1, Number.NaN)).toContain(
      "--document-watermark-text-scale: 1;"
    );
  });

  it("clamps malformed opacity and scale values without disabling the watermark", () => {
    expect(buildDocumentWatermarkCss(2)).toContain(
      "--document-watermark-opacity: 0.6;"
    );
    expect(buildDocumentWatermarkCss(-1)).toContain(
      "--document-watermark-opacity: 0;"
    );
    expect(buildDocumentWatermarkCss(Number.NaN)).toContain(
      `--document-watermark-opacity: ${DOCUMENT_WATERMARK_DEFAULT_OPACITY};`
    );
    expect(buildDocumentWatermarkCss(0.2, 3)).toContain(
      "--document-watermark-scale: 1.8;"
    );
    expect(buildDocumentWatermarkCss(0.2, 0)).toContain(
      "--document-watermark-scale: 0.4;"
    );
  });
});
