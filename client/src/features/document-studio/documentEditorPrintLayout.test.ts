// Keep these focused unit tests in the default Node environment; no DOM package is required.
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  showDocumentEditorPrintCopies,
  syncDocumentEditorPrintCopiesFromTextareas,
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
  const input = {
    tagName: "TEXTAREA",
    style: { caretColor: inputCaretColor },
    placeholder: inputPlaceholder,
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
  it("captures the live textarea and hides the layout-div substitute", () => {
    const { element, input, copy } = createFixture();
    const restore = showDocumentEditorPrintCopies(element);

    expect(input.style.caretColor).toBe("transparent");
    expect(input.placeholder).toBe("");
    expect(copy.style.display).toBe("none");

    restore();

    expect(input.style.caretColor).toBe("");
    expect(input.placeholder).toBe("اكتب هنا");
    expect(copy.style.display).toBe("block");
  });

  it("restores existing inline caret and display styles exactly", () => {
    const { element, input, copy } = createFixture({
      inputCaretColor: "red",
      inputPlaceholder: "نص تجريبي",
      copyDisplay: "inline-block",
    });
    const restore = showDocumentEditorPrintCopies(element);

    expect(input.style.caretColor).toBe("transparent");
    expect(input.placeholder).toBe("");
    expect(copy.style.display).toBe("none");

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

describe("vector print-copy synchronization", () => {
  it(
    "copies the live Arabic textarea value and measured typography to the detached twin",
    () => {
      const computedStyle = {
        whiteSpace: "pre-wrap",
        overflowWrap: "break-word",
        boxSizing: "border-box",
        fontFamily: '"Amiri", serif',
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
        value: "آخر سطر عربي حرره المستخدم",
        offsetWidth: 620,
        offsetHeight: 570,
        scrollHeight: 736,
        ownerDocument: {
          defaultView: { getComputedStyle: vi.fn(() => computedStyle) },
        },
      } as unknown as HTMLTextAreaElement;
      const copy = {
        textContent: "النص القديم",
        style: {} as Record<string, string>,
      } as unknown as HTMLElement;
      const source = {
        querySelectorAll: vi.fn(() => [input]),
      } as unknown as HTMLElement;
      const clone = {
        querySelectorAll: vi.fn(() => [copy]),
      } as unknown as HTMLElement;
  
      syncDocumentEditorPrintCopiesFromTextareas(source, clone);
  
      expect(copy.textContent).toBe("آخر سطر عربي حرره المستخدم");
      expect(copy.style.width).toBe("620px");
      expect(copy.style.height).toBe("736px");
      expect(copy.style.minHeight).toBe("0");
      expect(copy.style.whiteSpace).toBe("pre-wrap");
      expect(copy.style.overflowWrap).toBe("break-word");
      expect(copy.style.fontFamily).toBe('"Amiri", serif');
      expect(copy.style.lineHeight).toBe("32px");
      expect(copy.style.direction).toBe("rtl");
      expect(copy.style.display).toBe("block");
      expect(copy.style.visibility).toBe("visible");
    }
  );

  it("fails closed when a live textarea has no matching print twin", () => {
    const input = { tagName: "TEXTAREA" } as HTMLTextAreaElement;
    const source = {
      querySelectorAll: vi.fn(() => [input]),
    } as unknown as HTMLElement;
    const clone = {
      querySelectorAll: vi.fn(() => []),
    } as unknown as HTMLElement;

    expect(() =>
      syncDocumentEditorPrintCopiesFromTextareas(source, clone)
    ).toThrow("تعذر مزامنة نسخة الطباعة المتجهية مع نص المحرر.");
  });

  it("leaves legacy non-editable previews unchanged", () => {
    const source = {
      querySelectorAll: vi.fn(() => []),
    } as unknown as HTMLElement;
    const clone = {
      querySelectorAll: vi.fn(() => []),
    } as unknown as HTMLElement;

    expect(() =>
      syncDocumentEditorPrintCopiesFromTextareas(source, clone)
    ).not.toThrow();
  });
});
