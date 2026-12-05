// Keep these focused unit tests in the default Node environment; no DOM package is required.
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  showDocumentEditorPrintCopies,
  syncDocumentEditorTextareaValues,
} from "./documentEditorPrintLayout";

afterEach(() => {
  vi.unstubAllGlobals();
});

const computedTypography = {
  boxSizing: "border-box",
  whiteSpace: "pre-wrap",
  overflowWrap: "anywhere",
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
  rectWidth = 740,
  rectHeight = 824,
  layoutWidth = 740,
  layoutHeight = rectHeight,
  includeInput = true,
  includeCopy = true,
  inputCaretColor = "",
  inputPlaceholder = "اكتب هنا",
  copyDisplay = "none",
  nativeInput = false,
} = {}) {
  const input = {
    ...(nativeInput ? { tagName: "TEXTAREA" } : {}),
    scrollHeight,
    offsetWidth: layoutWidth,
    offsetHeight: layoutHeight,
    ownerDocument: undefined,
    style: { caretColor: inputCaretColor },
    placeholder: inputPlaceholder,
    getBoundingClientRect: () => ({ width: rectWidth, height: rectHeight }),
  } as unknown as HTMLTextAreaElement;
  const copyStyle: Record<string, string> = {
    display: copyDisplay,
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
    querySelectorAll: (selector: string) => {
      if (selector === ".document-editor-input") {
        return includeInput ? [input] : [];
      }
      if (selector === ".document-editor-print-copy") {
        return includeCopy ? [copy] : [];
      }
      return [];
    },
  } as unknown as HTMLElement;
  vi.stubGlobal("window", { getComputedStyle: () => computedTypography });
  return { element, input, copyStyle };
}

describe("document editor print layout", () => {
  it("copies textarea typography and dimensions to the print twin, then restores every inline style", () => {
    const { element, copyStyle } = createFixture();
    const restore = showDocumentEditorPrintCopies(element);

    expect(copyStyle.display).toBe("block");
    expect(copyStyle.width).toBe("740px");
    expect(copyStyle.height).toBe("824px");
    expect(copyStyle.minHeight).toBe("0");
    expect(copyStyle.boxSizing).toBe("border-box");
    expect(copyStyle.whiteSpace).toBe("pre-wrap");
    expect(copyStyle.overflowWrap).toBe("anywhere");
    expect(copyStyle.fontFamily).toBe("Arial, sans-serif");
    expect(copyStyle.fontSize).toBe("18px");
    expect(copyStyle.fontWeight).toBe("600");
    expect(copyStyle.lineHeight).toBe("36px");
    expect(copyStyle.textAlign).toBe("right");
    expect(copyStyle.direction).toBe("rtl");
    expect(copyStyle.paddingTop).toBe("12px");

    restore();

    expect(copyStyle.display).toBe("none");
    expect(copyStyle.height).toBe("");
    expect(copyStyle.width).toBe("");
    expect(copyStyle.minHeight).toBe("");
    expect(copyStyle.boxSizing).toBe("");
    expect(copyStyle.fontFamily).toBe("");
    expect(copyStyle.paddingTop).toBe("");
  });

  it("uses untransformed layout dimensions when the preview page is scaled", () => {
    const { element, copyStyle } = createFixture({
      rectWidth: 370,
      rectHeight: 412,
      layoutWidth: 740,
      layoutHeight: 824,
    });
    const restore = showDocumentEditorPrintCopies(element);
    expect(copyStyle.width).toBe("740px");
    expect(copyStyle.height).toBe("824px");
    restore();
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
    expect(copyStyle.display).toBe("none");
  });

  it("restores native textarea caret and placeholder when its print copy is hidden", () => {
    const { element, input } = createFixture({
      inputCaretColor: "red",
      nativeInput: true,
    });
    const restore = showDocumentEditorPrintCopies(element);
    expect(input.style.caretColor).toBe("transparent");
    expect(input.placeholder).toBe("");
    restore();
    expect(input.style.caretColor).toBe("red");
    expect(input.placeholder).toBe("اكتب هنا");
  });
});

describe("PDF textarea clone synchronization", () => {
  it("copies the latest edited value into the detached page clone", () => {
    const sourceInput = {
      value: "آخر نص حرره المستخدم",
      placeholder: "",
      style: { caretColor: "transparent" },
    } as unknown as HTMLTextAreaElement;
    const clonedInput = {
      value: "النص الافتراضي القديم",
      placeholder: "اكتب المحتوى هنا",
      style: { caretColor: "auto" },
    } as unknown as HTMLTextAreaElement;
    const source = {
      querySelectorAll: () => [sourceInput],
    } as unknown as HTMLElement;
    const clone = {
      querySelectorAll: () => [clonedInput],
    } as unknown as HTMLElement;

    syncDocumentEditorTextareaValues(source, clone);

    expect(clonedInput.value).toBe("آخر نص حرره المستخدم");
    expect(clonedInput.placeholder).toBe("");
    expect(clonedInput.style.caretColor).toBe("transparent");
  });

  it("does not treat a ProseMirror editor element as a textarea value", () => {
    const editor = { textContent: "نص المحرر" } as unknown as HTMLElement;
    const sourceQuery = vi.fn((selector: string) =>
      selector === "textarea.document-editor-input" ? [] : [editor]
    );
    const cloneQuery = vi.fn((selector: string) =>
      selector === "textarea.document-editor-input" ? [] : [editor]
    );
    const source = { querySelectorAll: sourceQuery } as unknown as HTMLElement;
    const clone = { querySelectorAll: cloneQuery } as unknown as HTMLElement;

    expect(() => syncDocumentEditorTextareaValues(source, clone)).not.toThrow();
    expect(sourceQuery).toHaveBeenCalledWith("textarea.document-editor-input");
    expect(cloneQuery).toHaveBeenCalledWith("textarea.document-editor-input");
  });

  it("rejects a page clone that lost an editable textarea", () => {
    const source = { querySelectorAll: () => [{}] } as unknown as HTMLElement;
    const clone = { querySelectorAll: () => [] } as unknown as HTMLElement;
    expect(() => syncDocumentEditorTextareaValues(source, clone)).toThrow(
      "تعذر مزامنة نص المحرر مع نسخة PDF."
    );
  });
});
