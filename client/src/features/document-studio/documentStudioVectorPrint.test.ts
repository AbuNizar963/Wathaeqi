import { describe, expect, it } from "vitest";
import {
  buildDocumentStudioVectorPrintCss,
  DEFAULT_DOCUMENT_STUDIO_PRINT_MARGINS,
} from "./documentStudioVectorPrint";

describe("Document Studio vector print CSS", () => {
  it("uses the existing preview padding without adding print margins", () => {
    const css = buildDocumentStudioVectorPrintCss();

    expect(DEFAULT_DOCUMENT_STUDIO_PRINT_MARGINS).toEqual({
      top: 0,
      right: 0,
      bottom: 0,
      left: 0,
    });
    expect(css).toContain("size: A4 portrait");
    expect(css).toContain("margin: 0mm 0mm 0mm 0mm");
    expect(css).toContain("width: 210mm !important");
  });

  it("supports landscape pages and independent narrow/custom margins", () => {
    const css = buildDocumentStudioVectorPrintCss({
      orientation: "landscape",
      margins: { top: 12.7, right: 10, bottom: 14, left: 8 },
    });

    expect(css).toContain("size: A4 landscape");
    expect(css).toContain("margin: 12.7mm 10mm 14mm 8mm");
  });

  it("clamps invalid and out-of-range margins before emitting CSS", () => {
    const css = buildDocumentStudioVectorPrintCss({
      margins: {
        top: Number.NaN,
        right: Number.POSITIVE_INFINITY,
        bottom: -4,
        left: 80,
      },
    });

    expect(css).toContain("margin: 0mm 0mm 0mm 35mm");
    expect(css).not.toContain("NaN");
    expect(css).not.toContain("Infinity");
  });

  it("preserves semantic text and avoids raster page capture", () => {
    const css = buildDocumentStudioVectorPrintCss();

    expect(css).toContain(
      'font-family: "Amiri", "IBM Plex Sans Arabic", "Cairo", serif'
    );
    expect(css).toContain("break-inside: avoid");
    expect(css).toContain("break-after: avoid");
    expect(css).toContain("display: block !important");
    expect(css).not.toContain("canvas");
    expect(css).not.toContain("toDataURL");
  });
});
