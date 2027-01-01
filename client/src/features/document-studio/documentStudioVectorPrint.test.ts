import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DOCUMENT_LINE_SPACING_OPTIONS } from "@shared/features/platform-settings/platformDocumentSettings";
import DocumentEditor from "./DocumentEditor";
import DocumentFrameDecoration from "./DocumentFrameDecoration";
import DocumentLetterhead from "./DocumentLetterhead";
import DocumentSignatureBlock from "./DocumentSignatureBlock";
import DocumentWatermark from "./DocumentWatermark";
import { normalizePlatformDocumentSettings } from "../platform-settings/normalizePlatformDocumentSettings";
import {
  createDocumentStudioVectorPrintClone,
  buildDocumentStudioVectorPrintCss,
  DEFAULT_DOCUMENT_STUDIO_PRINT_MARGINS,
  getDocumentStudioPrintPageContentWidthMm,
  resolveDocumentStudioPrintMargins,
} from "./documentStudioVectorPrint";

describe("Document Studio vector print CSS", () => {
  it.each(DOCUMENT_LINE_SPACING_OPTIONS)(
    "leaves selected line spacing %s on the cloned live document instead of imposing print leading",
    spacing => {
      const css = buildDocumentStudioVectorPrintCss({
        documentSettings: { documentLineSpacing: spacing },
      });
      expect(css).not.toMatch(/line-height\s*:/);
      expect(css).not.toContain("margin-block");
    }
  );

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

  it("uses document settings for PDF margins when no print override is provided", () => {
    const css = buildDocumentStudioVectorPrintCss({
      documentSettings: {
        pageMarginTopMm: 7,
        pageMarginRightMm: 11.5,
        pageMarginBottomMm: 19,
        pageMarginLeftMm: 23.25,
      },
    });

    expect(css).toContain("margin: 7mm 11.5mm 19mm 23.25mm");
  });

  it("sizes fixed page decorations to landscape A4 height", () => {
    const css = buildDocumentStudioVectorPrintCss({ orientation: "landscape" });

    expect(css).toContain("size: A4 landscape");
    expect(css.match(/height: 210mm !important;/g)).toHaveLength(2);
    expect(css).not.toContain("height: 297mm !important");
  });

  it("keeps repeating decorations aligned to the physical sheet with custom margins", () => {
    const css = buildDocumentStudioVectorPrintCss({
      orientation: "landscape",
      margins: { top: 12, right: 8, bottom: 10, left: 15 },
    });

    expect(css).toContain("margin: 12mm 8mm 10mm 15mm");
    expect(css).toContain(".document-studio-vector-pagination-table");
    expect(css).toContain("width: 100% !important");
    expect(css).toContain(
      ".document-editor-print-copy.document-page-aware-input > p"
    );
    expect(css).toContain("inline-size: 100% !important");
    expect(css).toContain("max-inline-size: 100% !important");
    expect(css.match(/left: -15mm !important;/g)).toHaveLength(2);
    expect(css.match(/width: 297mm !important;/g)).toHaveLength(2);
    expect(css.match(/height: 210mm !important;/g)).toHaveLength(2);
  });

  it("repeats measured headers and footers without overlapping body margins", () => {
    const css = buildDocumentStudioVectorPrintCss({
      margins: { top: 8, right: 10, bottom: 18, left: 10 },
    });

    expect(css).toContain(".document-studio-vector-pagination-table > thead");
    expect(css).toContain(".document-studio-vector-pagination-table > tfoot");
    expect(css).toContain(".document-studio-vector-repeat");
    expect(css).toContain("display: table-header-group !important");
    expect(css).toContain("display: table-footer-group !important");
    expect(css).toContain("break-inside: avoid !important");
    expect(css).toContain("padding: 0 !important");
    expect(css).toContain("max-width: none !important");
  });

  it("preserves measured vertical reservations beyond the user margin limit", () => {
    const css = buildDocumentStudioVectorPrintCss({
      margins: { top: 82, right: 10, bottom: 15, left: 10 },
    });

    expect(css).toContain("margin: 82mm 10mm 15mm 10mm");
    expect(() =>
      buildDocumentStudioVectorPrintCss({
        orientation: "landscape",
        margins: { top: 180, bottom: 20 },
      })
    ).toThrow("لا تترك مساحة كافية");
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
    expect(css).toContain(".document-studio-vector-pagination-table > tfoot");
    expect(css).toContain(".document-studio-vector-repeat");
    expect(css).toContain("break-after: avoid");
    expect(css).toContain("display: block !important");
    expect(css).not.toContain("canvas");
    expect(css).not.toContain("toDataURL");
  });
});

describe("Document Studio vector print page geometry", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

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

  it("reserves measured header and footer heights in preview and explicit margins", () => {
    vi.stubGlobal("window", {
      getComputedStyle: vi.fn(() => ({
        paddingTop: "10mm",
        paddingRight: "10mm",
        paddingBottom: "10mm",
        paddingLeft: "10mm",
      })),
    });
    const header = { offsetHeight: 48, scrollHeight: 48 };
    const footer = { offsetHeight: 24, scrollHeight: 24 };
    const source = {
      querySelector: vi.fn(selector =>
        selector.includes('"header"') ? header : footer
      ),
    } as unknown as HTMLElement;

    const previewMargins = resolveDocumentStudioPrintMargins(source);
    expect(previewMargins.top).toBeCloseTo(22.7, 1);
    expect(previewMargins.right).toBe(10);
    expect(previewMargins.bottom).toBeCloseTo(16.35, 1);
    expect(previewMargins.left).toBe(10);
    expect(
      resolveDocumentStudioPrintMargins(source, {
        top: 20,
        right: 15,
        bottom: 18,
        left: 25,
      })
    ).toEqual({
      top: 20 + (48 * 25.4) / 96,
      right: 15,
      bottom: 18 + (24 * 25.4) / 96,
      left: 25,
    });
  });

  it("allows tall repeating sections when the A4 page keeps usable body space", () => {
    vi.stubGlobal("window", {
      getComputedStyle: vi.fn(() => ({
        paddingTop: "0mm",
        paddingRight: "0mm",
        paddingBottom: "0mm",
        paddingLeft: "0mm",
      })),
    });
    const header = { offsetHeight: 180, scrollHeight: 180 };
    const footer = { offsetHeight: 0, scrollHeight: 0 };
    const source = {
      querySelector: vi.fn(selector =>
        selector.includes('"header"') ? header : footer
      ),
    } as unknown as HTMLElement;

    const margins = resolveDocumentStudioPrintMargins(source);

    expect(margins.top).toBeCloseTo((180 * 25.4) / 96);
    expect(margins.top).toBeGreaterThan(35);
  });

  it("does not double-count section heights already reserved in page margins", () => {
    vi.stubGlobal("window", {
      getComputedStyle: vi.fn(() => ({
        paddingTop: "0mm",
        paddingRight: "0mm",
        paddingBottom: "0mm",
        paddingLeft: "0mm",
      })),
    });
    const header = { offsetHeight: 400, scrollHeight: 400 };
    const footer = { offsetHeight: 200, scrollHeight: 200 };
    const source = {
      querySelector: vi.fn(selector =>
        selector.includes('"header"') ? header : footer
      ),
    } as unknown as HTMLElement;

    const margins = resolveDocumentStudioPrintMargins(
      source,
      undefined,
      "landscape"
    );

    expect(margins.top).toBeCloseTo((400 * 25.4) / 96);
    expect(margins.bottom).toBeCloseTo((200 * 25.4) / 96);
    expect(margins.top + margins.bottom).toBeLessThan(190);
  });

  it("rejects repeating sections that leave less than the minimum A4 body area", () => {
    vi.stubGlobal("window", {
      getComputedStyle: vi.fn(() => ({
        paddingTop: "0mm",
        paddingRight: "0mm",
        paddingBottom: "0mm",
        paddingLeft: "0mm",
      })),
    });
    const header = { offsetHeight: 180, scrollHeight: 180 };
    const footer = { offsetHeight: 600, scrollHeight: 600 };
    const source = {
      querySelector: vi.fn(selector =>
        selector.includes('"header"') ? header : footer
      ),
    } as unknown as HTMLElement;

    expect(() =>
      resolveDocumentStudioPrintMargins(source, undefined, "landscape")
    ).toThrow("لا يترك مساحة كافية");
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

  it("rejects lossy text-only preview content before cloning", () => {
    const cloneNode = vi.fn();
    const source = {
      querySelector: vi.fn(() => ({})),
      cloneNode,
    } as unknown as HTMLElement;

    expect(() => createDocumentStudioVectorPrintClone(source)).toThrow(
      "لا يمكن إنشاء PDF متجهي"
    );
    expect(source.querySelector).toHaveBeenCalledWith(
      '.document-plain-editor[data-document-editor-print-fidelity="text-only"]'
    );
    expect(cloneNode).not.toHaveBeenCalled();
  });

  it("removes preview padding when explicit page margins replace it", () => {
    const cloneStyle = { setProperty: vi.fn() };
    const clone = {
      classList: { add: vi.fn() },
      removeAttribute: vi.fn(),
      style: cloneStyle,
      querySelectorAll: vi.fn().mockReturnValue([]),
    };
    const source = {
      cloneNode: vi.fn(() => clone),
      querySelector: vi.fn(() => null),
      querySelectorAll: vi.fn().mockReturnValue([]),
    } as unknown as HTMLElement;

    vi.stubGlobal("window", {
      getComputedStyle: vi.fn(() => ({ padding: "12px 16px" })),
    });

    createDocumentStudioVectorPrintClone(source, false);

    expect(clone.style.padding).toBe("0mm");
    expect(clone.style.setProperty).toHaveBeenCalledWith(
      "--document-studio-vector-padding",
      "0mm"
    );
  });

  it("rotates the page frame instead of stretching it in landscape", () => {
    type TestNode = {
      name: string;
      children: TestNode[];
      attributes: Record<string, string>;
      setAttribute: (key: string, value: string) => void;
      getAttribute: (key: string) => string | null;
      append: (child: TestNode) => void;
      querySelector: (selector: string) => TestNode | null;
    };
    const createNode = (
      name: string,
      initial: Record<string, string> = {}
    ): TestNode => {
      const attributes = { ...initial };
      const children: TestNode[] = [];
      return {
        name,
        children,
        attributes,
        setAttribute: (key, value) => {
          attributes[key] = value;
        },
        getAttribute: key => attributes[key] ?? null,
        append: child => {
          children.push(child);
        },
        querySelector: selector => {
          if (selector === "defs" || selector === "rect") {
            return children.find(child => child.name === selector) ?? null;
          }
          return null;
        },
      };
    };
    const defs = createNode("defs");
    const pageRect = createNode("rect", {
      width: "100%",
      height: "100%",
    });
    const frame = createNode("svg", {
      viewBox: "0 0 794 2246",
      "data-document-frame": "box",
    }) as TestNode & {
      ownerDocument: { createElementNS: ReturnType<typeof vi.fn> };
      firstChild: TestNode | null;
    };
    frame.children.push(defs, pageRect);
    Object.defineProperty(frame, "firstChild", {
      get: () => frame.children[0] ?? null,
    });
    frame.querySelector = selector => {
      if (selector === ":scope > rect") {
        return frame.children.find(child => child.name === "rect") ?? null;
      }
      if (selector === ":scope > g[data-document-frame-landscape]") {
        return (
          frame.children.find(
            child =>
              child.name === "g" &&
              child.attributes["data-document-frame-landscape"] === "true"
          ) ?? null
        );
      }
      return null;
    };
    const group = createNode("g");
    group.append = child => {
      group.children.push(child);
      frame.children.shift();
    };
    frame.ownerDocument = {
      createElementNS: vi.fn(() => group),
    };
    const clone = {
      classList: { add: vi.fn() },
      removeAttribute: vi.fn(),
      style: { setProperty: vi.fn() },
      querySelectorAll: vi
        .fn()
        .mockReturnValueOnce([])
        .mockReturnValueOnce([])
        .mockReturnValueOnce([])
        .mockReturnValueOnce([frame]),
    };
    const source = {
      cloneNode: vi.fn(() => clone),
      querySelector: vi.fn(() => null),
      querySelectorAll: vi.fn().mockReturnValue([]),
    } as unknown as HTMLElement;

    vi.stubGlobal("window", {
      getComputedStyle: vi.fn(() => ({ padding: "10mm" })),
    });

    createDocumentStudioVectorPrintClone(source, true, "landscape");

    const landscapeGroup = frame.querySelector(
      ":scope > g[data-document-frame-landscape]"
    );
    expect(frame.getAttribute("viewBox")).toBe("0 0 1123 794");
    expect(landscapeGroup?.getAttribute("transform")).toBe(
      "translate(1123 0) rotate(90)"
    );
    expect(landscapeGroup?.querySelector("defs")).not.toBeNull();
    expect(landscapeGroup?.querySelector("rect")?.getAttribute("width")).toBe(
      "794"
    );
    expect(landscapeGroup?.querySelector("rect")?.getAttribute("height")).toBe(
      "1123"
    );
  });

  it("cleans controls and clones synchronized print layers", () => {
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
      offsetWidth: 620,
      offsetHeight: 120,
      getBoundingClientRect: vi.fn(() => ({ width: 620, height: 120 })),
    };
    const source = {
      cloneNode: vi.fn(() => {
        Object.assign(printCopy.style, sourcePrintCopy.style);
        return clone;
      }),
      querySelector: vi.fn(() => null),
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
  it("renders actual preview components with print markers", () => {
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
        createElement(DocumentEditor, {
          content: {
            type: "legacy-text",
            text: "LIVE_DOCUMENT_BODY_MARKER",
          },
          onChange: vi.fn(),
          editable: true,
        }),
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

    expect(markup).toContain('class="document-watermark-layer"');
    expect(markup).toContain('data-document-frame="box"');
    expect(markup).toContain('class="document-letterhead"');
    expect(markup).toContain('data-document-print-section="header"');
    expect(markup).toContain("document-signature-block");
    expect(markup).toContain('data-document-print-section="signature"');
    expect(markup).toContain(
      'data-document-editor-engine="paginated-prosemirror"'
    );
    expect(markup).toContain("document-page-aware-surface");
    expect(markup).not.toContain("document-editor-print-copy");

    const markedTextMarkup = renderToStaticMarkup(
      createElement(DocumentEditor, {
        content: {
          type: "doc",
          content: [
            {
              type: "paragraph",
              content: [
                {
                  type: "text",
                  text: "BOLD_TEXT_MUST_NOT_BE_SILENTLY_FLATTENED",
                  marks: [{ type: "bold" }],
                },
              ],
            },
          ],
        },
        onChange: vi.fn(),
        editable: false,
      })
    );
    // Supported marks now stay in the live paginated editor (which is
    // cloned for print) instead of falling back to the structured preview;
    // the bold run must not be silently flattened either way.
    expect(markedTextMarkup).toContain(
      'data-document-editor-engine="paginated-prosemirror"'
    );
    expect(markedTextMarkup).not.toContain(
      'data-document-editor-print-fidelity="text-only"'
    );

    const attributedMarkup = renderToStaticMarkup(
      createElement(DocumentEditor, {
        content: {
          type: "doc",
          content: [
            {
              type: "paragraph",
              attrs: { textAlign: "right", indent: 2 },
              content: [{ type: "text", text: "UNSUPPORTED_PARAGRAPH_STYLE" }],
            },
          ],
        },
        onChange: vi.fn(),
        editable: false,
      })
    );
    expect(attributedMarkup).toContain(
      'data-document-editor-print-fidelity="text-only"'
    );

    for (const attrs of [
      { textAlign: "start" },
      { lineHeight: 1.5 },
      { blockType: "quote" },
      { lineHeight: "compact" },
    ]) {
      const unsupportedStyleMarkup = renderToStaticMarkup(
        createElement(DocumentEditor, {
          content: {
            type: "doc",
            content: [
              {
                type: "paragraph",
                attrs,
                content: [{ type: "text", text: "UNSUPPORTED_STYLE_VALUE" }],
              },
            ],
          },
          onChange: vi.fn(),
          editable: false,
        })
      );
      expect(unsupportedStyleMarkup).toContain(
        'data-document-editor-print-fidelity="text-only"'
      );
    }

    const fallbackMarkup = renderToStaticMarkup(
      createElement(DocumentEditor, {
        content: {
          type: "legacy-html",
          html: "<table><tr><td>UNSUPPORTED_TABLE</td></tr></table>",
        },
        onChange: vi.fn(),
        editable: false,
      })
    );
    expect(fallbackMarkup).toContain(
      'data-document-editor-print-fidelity="text-only"'
    );
    expect(markup).toContain("LIVE_HEADER_MARKER");
    expect(markup).toContain("LIVE_PAGE_FOOTER_MARKER");
  });
});
