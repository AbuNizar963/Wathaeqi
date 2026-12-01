// Keep these focused unit tests in the default Node environment; no DOM package is required.
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  showDocumentEditorPrintCopies,
  syncDocumentEditorTextareaValues,
} from "./documentEditorPrintLayout";

afterEach(() => {
  vi.unstubAllGlobals();
});

function createFixture({
  includeInput = true,
  includeCopy = true,
  inputCaretColor = "",
  inputPlaceholder = "اكتب هنا",
  copyDisplay = "block",
}: {
  includeInput?: boolean;
  includeCopy?: boolean;
  inputCaretColor?: string;
  inputPlaceholder?: string;
  copyDisplay?: string;
} = {}) {
  const computedStyle = {
    whiteSpace: "pre-wrap",
    overflowWrap: "anywhere",
    boxSizing: "border-box",
    fontFamily: "Arial",
    fontSize: "16px",
    fontWeight: "600",
    fontStyle: "normal",
    fontStretch: "normal",
    fontVariant: "normal",
    lineHeight: "32px",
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
    paddingTop: "0px",
    paddingRight: "0px",
    paddingBottom: "0px",
    paddingLeft: "0px",
  };
  const input = {
    tagName: "TEXTAREA",
    style: { caretColor: inputCaretColor },
    placeholder: inputPlaceholder,
    scrollHeight: 736,
    offsetWidth: 620,
    offsetHeight: 570,
    ownerDocument: {
      defaultView: { getComputedStyle: () => computedStyle },
    },
  } as unknown as HTMLTextAreaElement;
  const copy = {
    style: { display: copyDisplay },
  } as unknown as HTMLElement;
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

  return { element, input, copy };
}

describe("document editor print layout", () => {
  it("synchronizes and displays the print twin using native textarea metrics", () => {
    const { element, input, copy } = createFixture();
    const restore = showDocumentEditorPrintCopies(element);

    expect(input.style.caretColor).toBe("transparent");
    expect(input.placeholder).toBe("");
    expect(copy.style.display).toBe("block");
    expect(copy.style.width).toBe("620px");
    expect(copy.style.height).toBe("736px");
    expect(copy.style.minHeight).toBe("0");
    expect(copy.style.whiteSpace).toBe("pre-wrap");
    expect(copy.style.lineHeight).toBe("32px");

    restore();

    expect(input.style.caretColor).toBe("");
    expect(input.placeholder).toBe("اكتب هنا");
    expect(copy.style.display).toBe("block");
  });

  it("restores existing inline caret and print-twin styles exactly", () => {
    const { element, input, copy } = createFixture({
      inputCaretColor: "red",
      inputPlaceholder: "نص تجريبي",
      copyDisplay: "inline-block",
    });
    const restore = showDocumentEditorPrintCopies(element);

    expect(input.style.caretColor).toBe("transparent");
    expect(input.placeholder).toBe("");
    expect(copy.style.display).toBe("block");

    restore();

    expect(input.style.caretColor).toBe("red");
    expect(input.placeholder).toBe("نص تجريبي");
    expect(copy.style.display).toBe("inline-block");
  });

  it("keeps the legacy print copy visible when no native textarea exists", () => {
    const { element, copy } = createFixture({
      includeInput: false,
      copyDisplay: "none",
    });
    const restore = showDocumentEditorPrintCopies(element);

    expect(copy.style.display).toBe("block");

    restore();

    expect(copy.style.display).toBe("none");
  });

  it("restores safely when the page has neither a textarea nor a print copy", () => {
    const { element } = createFixture({
      includeInput: false,
      includeCopy: false,
    });
    const restore = showDocumentEditorPrintCopies(element);

    expect(() => restore()).not.toThrow();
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
    expect(sourceInput.value).toBe("آخر نص حرره المستخدم");
  });

  it("rejects a page clone that lost an editable textarea", () => {
    const source = {
      querySelectorAll: () => [{}],
    } as unknown as HTMLElement;
    const clone = {
      querySelectorAll: () => [],
    } as unknown as HTMLElement;

    expect(() => syncDocumentEditorTextareaValues(source, clone)).toThrow(
      "تعذر مزامنة نص المحرر مع نسخة PDF."
    );
  });
});
