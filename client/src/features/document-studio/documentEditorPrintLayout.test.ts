// Keep these focused unit tests in the default Node environment; no DOM package is required.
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
  const copyStyle: Record<string, string> = {
    display: "none",
    height: "",
    width: "",
    minHeight: "",
    boxSizing: "",
    whiteSpace: "",
    overflowWrap: "",
    fontFamily: "",
    fontSize: "",
    fontWeight: "",
    fontStyle: "",
    fontStretch: "",
    fontVariant: "",
    lineHeight: "",
    letterSpacing: "",
    wordSpacing: "",
    textAlign: "",
    textAlignLast: "",
    textIndent: "",
    textTransform: "",
    direction: "",
    unicodeBidi: "",
    wordBreak: "",
    tabSize: "",
    paddingTop: "",
    paddingRight: "",
    paddingBottom: "",
    paddingLeft: "",
  };
  const copy = { style: copyStyle } as unknown as HTMLElement;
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
  return { element, copy, copyStyle };
}

describe("document editor print layout", () => {
  it("copies textarea typography and dimensions to the print twin, then restores every inline style", () => {
    const { element, copyStyle } = createFixture();
    const restore = showDocumentEditorPrintCopies(element);

    expect(copyStyle.display).toBe("block");
    expect(copyStyle.width).toBe("740px");
    expect(copyStyle.height).toBe("824px");
    expect(copyStyle.minHeight).toBe("0px");
    expect(copyStyle.boxSizing).toBe("border-box");
    expect(copyStyle.whiteSpace).toBe("pre-wrap");
    expect(copyStyle.overflowWrap).toBe("anywhere");
    expect(copyStyle.fontFamily).toBe("Arial, sans-serif");
    expect(copyStyle.fontSize).toBe("18px");
    expect(copyStyle.fontWeight).toBe("600");
    expect(copyStyle.lineHeight).toBe("36px");
    expect(copyStyle.letterSpacing).toBe("0.2px");
    expect(copyStyle.textAlign).toBe("right");
    expect(copyStyle.direction).toBe("rtl");
    expect(copyStyle.paddingTop).toBe("12px");
    expect(copyStyle.paddingRight).toBe("12px");

    restore();

    expect(copyStyle.display).toBe("none");
    expect(copyStyle.height).toBe("");
    expect(copyStyle.width).toBe("");
    expect(copyStyle.minHeight).toBe("");
    expect(copyStyle.boxSizing).toBe("");
    expect(copyStyle.whiteSpace).toBe("");
    expect(copyStyle.overflowWrap).toBe("");
    expect(copyStyle.fontFamily).toBe("");
    expect(copyStyle.fontSize).toBe("");
    expect(copyStyle.fontWeight).toBe("");
    expect(copyStyle.lineHeight).toBe("");
    expect(copyStyle.letterSpacing).toBe("");
    expect(copyStyle.textAlign).toBe("");
    expect(copyStyle.direction).toBe("");
    expect(copyStyle.paddingTop).toBe("");
  });

  it("uses the larger rendered textarea height when it exceeds scrollHeight", () => {
    const { element, copyStyle } = createFixture({
      scrollHeight: 600,
      rectHeight: 640,
    });
    const restore = showDocumentEditorPrintCopies(element);

    expect(copyStyle.height).toBe("640px");
    restore();
  });

  it("does not invent dimensions when no editable textarea exists", () => {
    const { element, copyStyle } = createFixture({ includeInput: false });
    const restore = showDocumentEditorPrintCopies(element);

    expect(copyStyle.display).toBe("block");
    expect(copyStyle.height).toBe("");
    expect(copyStyle.width).toBe("");
    restore();
  });
});
