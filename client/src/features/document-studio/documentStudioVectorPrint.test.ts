import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import DocumentFrameDecoration from "./DocumentFrameDecoration";
import DocumentLetterhead from "./DocumentLetterhead";
import DocumentSignatureBlock from "./DocumentSignatureBlock";
import DocumentWatermark from "./DocumentWatermark";
import {
  normalizePlatformDocumentSettings,
} from "../platform-settings/normalizePlatformDocumentSettings";
import {
  createDocumentStudioVectorPrintClone,
  buildDocumentStudioVectorPrintCss,
  DEFAULT_DOCUMENT_STUDIO_PRINT_MARGINS,
  getDocumentStudioPrintPageContentWidthMm,
} from "./documentStudioVectorPrint";

describe("Document Studio vector print CSS", () => {
  it("uses existing preview padding without extra margins", () => {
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
    expect(css).toContain(".document-studio-vector-root.document-a4-page");
    expect(css).toContain("box-sizing: border-box !important");
    expect(css).toContain("min-height: 0 !important");
    expect(css).toContain(
      ".document-watermark-layer .page-watermark:not(:first-child)"
    );
    expect(css).toContain("position: fixed !important");
    expect(css).toContain("height: 297mm !important");
    expect(css).toContain("display: none !important");
  });

  it("supports landscape and custom per-side margins", () => {
    const css = buildDocumentStudioVectorPrintCss({
      orientation: "landscape",
      margins: { top: 12.7, right: 10, bottom: 14, left: 8 },
    });

    expect(css).toContain("size: A4 landscape");
    expect(css).toContain("margin: 12.7mm 10mm 14mm 8mm");
  });

  it("clamps invalid and out-of-range margins", () => {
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

  it("preserves text and avoids raster page capture", () => {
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
  it("reserves horizontal margins for portrait and landscape", () => {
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
  });

  it("clamps margins before calculating printable width", () => {
    expect(
      getDocumentStudioPrintPageContentWidthMm("portrait", {
        left: -5,
        right: 80,
      })
    ).toBe(175);
  });

  it("keeps full page width when margins are omitted", () => {
    expect(getDocumentStudioPrintPageContentWidthMm()).toBe(210);
    expect(getDocumentStudioPrintPageContentWidthMm("landscape")).toBe(297);
  });
});

describe("Document Studio vector print DOM clone", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it(
    "cleans editor controls and clones synchronized multi-page print layers",
    () => {
    const remove = vi.fn();
    const removePrintCopyAria = vi.fn();
    const sourcePrintCopy = {
      style: {
        display: "none",
        height: "",
        width: "",
        minHeight: "",
        boxSizing: "",
        whiteSpace: "",
        overflowWrap: "",
      },
    };
    const printCopy = {
      style: {
        ...sourcePrintCopy.style,
        visibility: "hidden",
      },
      removeAttribute: removePrintCopyAria,
      tabIndex: 0,
    };
    const removeLaterWatermark = vi.fn();
    const frame = {
      getAttribute: vi.fn(() => "0 0 794 2246"),
      setAttribute: vi.fn(),
    };
    const cloneStyle = { setProperty: vi.fn() };
    const clone = {
      classList: { add: vi.fn() },
      removeAttribute: vi.fn(),
      style: cloneStyle,
      querySelectorAll: vi
        .fn()
        .mockReturnValueOnce([{ remove }])
        .mockReturnValueOnce([printCopy])
        .mockReturnValueOnce([{ remove: removeLaterWatermark }])
        .mockReturnValueOnce([frame]),
    };
    const input = {
      scrollHeight: 160,
      getBoundingClientRect: vi.fn(() => ({ width: 620, height: 120 })),
    };
    const source = {
      cloneNode: vi.fn(() => {
        Object.assign(printCopy.style, sourcePrintCopy.style);
        return clone;
      }),
      querySelectorAll: vi
        .fn()
        .mockReturnValueOnce([input])
        .mockReturnValueOnce([sourcePrintCopy]),
      scrollHeight: 1200,
      offsetHeight: 1123,
      getBoundingClientRect: vi.fn(() => ({ height: 1123 })),
    } as unknown as HTMLElement;

    vi.stubGlobal("window", {
      getComputedStyle: vi.fn(() => ({ padding: "12px 16px" })),
    });

    const result = createDocumentStudioVectorPrintClone(source);

    expect(result).toBe(clone);
    expect(source.cloneNode).toHaveBeenCalledWith(true);
    expect(clone.classList.add).toHaveBeenCalledWith(
      "document-studio-vector-root"
    );
    expect(clone.removeAttribute).toHaveBeenCalledWith("aria-hidden");
    expect(clone.style.setProperty).not.toHaveBeenCalledWith(
      "--document-studio-vector-content-height",
      expect.any(String)
    );
    expect(clone.style.setProperty).toHaveBeenCalledWith(
      "--document-studio-vector-padding",
      "12px 16px"
    );
    expect(remove).toHaveBeenCalledOnce();
    expect(removeLaterWatermark).toHaveBeenCalledOnce();
    expect(frame.setAttribute).toHaveBeenCalledWith("viewBox", "0 0 794 1123");
    expect(printCopy.style).toMatchObject({
      display: "block",
      visibility: "visible",
      width: "620px",
      height: "160px",
    });
    expect(removePrintCopyAria).toHaveBeenCalledWith("aria-hidden");
    expect(printCopy.tabIndex).toBe(-1);
    expect(sourcePrintCopy.style).toEqual({
      display: "none",
      height: "",
      width: "",
      minHeight: "",
      boxSizing: "",
      whiteSpace: "",
      overflowWrap: "",
    });
  });
});

describe("Document Studio vector print against live component markup", () => {
  it(
    "retains the real letterhead, watermark, frame, signature, and page footer",
    () => {
    const markup = renderToStaticMarkup(
      createElement(
        "div",
        {
          className: "document-a4-page",
          dir: "rtl",
          style: { padding: "10mm" },
        },
        createElement(DocumentWatermark, {
          logoUrl: null,
          watermarkText: "علامة مائية اختبارية",
          opacityPercent: 12,
          scalePercent: 100,
          showMinistryText: true,
        }),
        createElement(DocumentFrameDecoration, {
          frameStyle: "box",
          frameColor: "#123456",
          frameWidthPt: 1,
        }),
        createElement(DocumentLetterhead, {
          logoUrl: null,
          dividerColor: "#b49a55",
          headerSettings: normalizePlatformDocumentSettings({
            pageHeaderRows: [{ right: "LIVE_HEADER_MARKER", left: "" }],
          }),
        }),
        createElement(
          "main",
          null,
          createElement("p", null, "LIVE_DOCUMENT_BODY_MARKER")
        ),
        createElement(DocumentSignatureBlock, {
          organizationName: "جهة اختبارية",
          unitName: "وحدة اختبارية",
          chiefRank: "رئيس قسم",
          chiefName: "اسم تجريبي",
        }),
        createElement(
          "footer",
          {
            className: "document-page-footer",
            "data-document-print-section": "footer",
          },
          createElement("p", null, "LIVE_PAGE_FOOTER_MARKER")
        )
      )
    );
    const host = document.createElement("div");
    host.innerHTML = markup;
    const source = host.firstElementChild as HTMLElement;
    document.body.append(source);

    vi.stubGlobal("window", {
      getComputedStyle: vi.fn(() => ({ padding: "10mm" })),
    });

    try {
      const clone = createDocumentStudioVectorPrintClone(source);

      expect(
        clone.querySelector(
          'header.document-letterhead[data-document-print-section="header"]'
        )
      ).not.toBeNull();
      expect(
        clone.querySelector(".document-watermark-layer .page-watermark")
      ).not.toBeNull();
      expect(clone.querySelector("svg[data-document-frame]")).not.toBeNull();
      expect(
        clone.querySelector(
          ".document-signature-block[data-document-print-section='footer']"
        )
      ).not.toBeNull();
      expect(
        clone.querySelector('[data-document-print-section="footer"]')
          ?.textContent
      ).toContain("LIVE_PAGE_FOOTER_MARKER");
      expect(clone.textContent).toContain("LIVE_DOCUMENT_BODY_MARKER");
      expect(clone.textContent).toContain("LIVE_HEADER_MARKER");
    } finally {
      source.remove();
    }
  });
});

