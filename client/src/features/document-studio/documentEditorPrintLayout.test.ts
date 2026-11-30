import { afterEach, describe, expect, it, vi } from "vitest";
import { showDocumentEditorPrintCopies } from "./documentEditorPrintLayout";

afterEach(() => {
  vi.unstubAllGlobals();
});

const computedTypography = {
  fontFamily: "Arial, sans-serif",
  fontSize: "18px",
  fontWeight: "600",
  fontStyle: "normal",
  fontStretch: "normal",
  fontVariant: "normal",
  lineHeight: "36px",
  letterSpacing: "0.2px",
  wordSpacing: "normal",
  textAlign: "right",
  textAlignLast: "auto",
  textIndent: "0px",
  textTransform: "none",
  direction: "rtl",
  unicodeBidi: "normal",
  wordBreak: "normal",
  tabSize: "8",
  paddingTop: "12px",
  paddingRight: "12px",
  paddingBottom: "12px",
  paddingLeft: "12px",
};

function createFixture({
  scrollHeight = 824,
  rectHeight = 824,
  includeInput = true,
}: {
  scrollHeight?: number;
  rectHeight?: number;
  includeInput?: boolean;
} = {}) {
  const input = {
    scrollHeight,
    ownerDocument: undefined,
    getBoundingClientRect: () => ({ width: 740, height: rectHeight }),
  } as unknown as HTMLTextAreaElement;
  const copy = {
    style: {
      display: "none",
      height: "",
      width: "",
      minHeight: "",
      boxSizing: "",
      whiteSpace: "",
      overflowWrap: "",
    },
  } as HTMLElement;
  const element = {
    querySelectorAll: (selector: string) =>
      selector === ".document-editor-input"
        ? includeInput
          ? [input]
          : []
        : [copy],
  } as unknown as HTMLElement;
  vi.stubGlobal("window", {
    getComputedStyle: () => computedTypography,
  });
  return { element, copy };
}

describe("document editor print layout", () => {
  it("copies textarea typography and dimensions to the print twin, then restores every inline style", () => {
    const { element, copy } = createFixture();
    const restore = showDocumentEditorPrintCopies(element);

    expect(copy.style.display).toBe("block");
    expect(copy.style.width).toBe("740px");
    expect(copy.style.height).toBe("824px");
    expect(copy.style.minHeight).toBe("0");
    expect(copy.style.boxSizing).toBe("border-box");
    expect(copy.style.whiteSpace).toBe("pre-wrap");
    expect(copy.style.overflowWrap).toBe("anywhere");
    expect(copy.style.fontFamily).toBe("Arial, sans-serif");
    expect(copy.style.fontSize).toBe("18px");
    expect(copy.style.fontWeight).toBe("600");
    expect(copy.style.lineHeight).toBe("36px");
    expect(copy.style.letterSpacing).toBe("0.2px");
    expect(copy.style.textAlign).toBe("right");
    expect(copy.style.direction).toBe("rtl");
    expect(copy.style.paddingTop).toBe("12px");
    expect(copy.style.paddingRight).toBe("12px");

    restore();

    expect(copy.style.display).toBe("none");
    expect(copy.style.height).toBe("");
    expect(copy.style.width).toBe("");
    expect(copy.style.minHeight).toBe("");
    expect(copy.style.boxSizing).toBe("");
    expect(copy.style.whiteSpace).toBe("");
    expect(copy.style.overflowWrap).toBe("");
    expect(copy.style.fontFamily).toBe("");
    expect(copy.style.fontSize).toBe("");
    expect(copy.style.fontWeight).toBe("");
    expect(copy.style.lineHeight).toBe("");
    expect(copy.style.letterSpacing).toBe("");
    expect(copy.style.textAlign).toBe("");
    expect(copy.style.direction).toBe("");
    expect(copy.style.paddingTop).toBe("");
  });

  it("uses the larger rendered textarea height when it exceeds scrollHeight", () => {
    const { element, copy } = createFixture({
      scrollHeight: 600,
      rectHeight: 640,
    });
    const restore = showDocumentEditorPrintCopies(element);

    expect(copy.style.height).toBe("640px");
    restore();
  });

  it("does not invent dimensions when no editable textarea exists", () => {
    const { element, copy } = createFixture({ includeInput: false });

    const restore = showDocumentEditorPrintCopies(element);

    expect(copy.style.display).toBe("block");
    expect(copy.style.height).toBe("");
    restore();
  });
});
