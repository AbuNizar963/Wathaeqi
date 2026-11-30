// Keep these focused unit tests in the default Node environment; no DOM package is required.
import { afterEach, describe, expect, it, vi } from "vitest";
import { showDocumentEditorPrintCopies } from "./documentEditorPrintLayout";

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
