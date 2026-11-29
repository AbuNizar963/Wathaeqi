import { afterEach, describe, expect, it, vi } from "vitest";
import {
  buildDocumentStudioVectorPrintClone,
  buildDocumentStudioVectorPrintCss,
  DEFAULT_DOCUMENT_STUDIO_PRINT_MARGINS,
  getDocumentStudioPrintPageContentWidthMm,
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
    expect(css).toContain("width: 100% !important");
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

describe("Document Studio vector print page geometry", () => {
  it(
    "reserves the requested horizontal page margins in portrait and landscape",
    () => {
      expect(
        getDocumentStudioPrintPageContentWidthMm("portrait", {
          left: 12.7,
          right: 12.7,
        })
      ).toBeCloseTo(184.6);
      expect(
        getDocumentStudioPrintPageContentWidthMm("landscape", {
          left: 10,
          right: 15,
        })
      ).toBe(272);
    }
  );

  it("clamps margins before calculating the printable page width", () => {
    expect(
      getDocumentStudioPrintPageContentWidthMm("portrait", {
        left: -5,
        right: 80,
      })
    ).toBe(175);
  });

  it(
    "keeps a full-width content box when no additional margins are requested",
    () => {
      expect(getDocumentStudioPrintPageContentWidthMm()).toBe(210);
      expect(getDocumentStudioPrintPageContentWidthMm("landscape")).toBe(297);
    }
  );
});

describe("Document Studio vector print DOM clone", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it(
    "removes editor controls and restores the print copy without mutating the source",
    () => {
      const remove = vi.fn();
      const removePrintCopyAria = vi.fn();
      const printCopy = {
        style: { display: "none", visibility: "hidden" },
        removeAttribute: removePrintCopyAria,
        tabIndex: 0,
      };
      const clone = {
        classList: { add: vi.fn() },
        removeAttribute: vi.fn(),
        style: {},
        querySelectorAll: vi
          .fn()
          .mockReturnValueOnce([{ remove }])
          .mockReturnValueOnce([printCopy]),
      };
      const source = {
        cloneNode: vi.fn(() => clone),
      } as unknown as HTMLElement;

      vi.stubGlobal("window", {
        getComputedStyle: vi.fn(() => ({ padding: "12px 16px" })),
      });

      const result = buildDocumentStudioVectorPrintClone(source);

      expect(result).toBe(clone);
      expect(source.cloneNode).toHaveBeenCalledWith(true);
      expect(clone.classList.add).toHaveBeenCalledWith(
        "document-studio-vector-root"
      );
      expect(clone.removeAttribute).toHaveBeenCalledWith("aria-hidden");
      expect(clone.style).toMatchObject({
        width: "100%",
        padding: "12px 16px",
        position: "relative",
        transform: "none",
        overflow: "visible",
      });
      expect(remove).toHaveBeenCalledOnce();
      expect(printCopy.style).toEqual({
        display: "block",
        visibility: "visible",
      });
      expect(removePrintCopyAria).toHaveBeenCalledWith("aria-hidden");
      expect(printCopy.tabIndex).toBe(-1);
    }
  );
});
