import { afterEach, describe, expect, it, vi } from "vitest";
import { showDocumentEditorPrintCopies } from "./documentEditorPrintLayout";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("document editor print layout", () => {
  it("synchronizes the print copy dimensions with the textarea and restores styles", () => {
    const input = {
      scrollHeight: 824,
      getBoundingClientRect: () => ({ width: 740, height: 824 }),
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
        selector === ".document-editor-input" ? [input] : [copy],
    } as unknown as HTMLElement;

    const restore = showDocumentEditorPrintCopies(element);

    expect(copy.style.display).toBe("block");
    expect(copy.style.width).toBe("740px");
    expect(copy.style.height).toBe("824px");
    expect(copy.style.minHeight).toBe("0");
    expect(copy.style.boxSizing).toBe("border-box");
    expect(copy.style.whiteSpace).toBe("pre-wrap");
    expect(copy.style.overflowWrap).toBe("anywhere");

    restore();

    expect(copy.style.display).toBe("none");
    expect(copy.style.height).toBe("");
    expect(copy.style.width).toBe("");
    expect(copy.style.minHeight).toBe("");
    expect(copy.style.boxSizing).toBe("");
    expect(copy.style.whiteSpace).toBe("");
    expect(copy.style.overflowWrap).toBe("");
  });

  it("uses the larger rendered textarea height when it exceeds scrollHeight", () => {
    const input = {
      scrollHeight: 600,
      getBoundingClientRect: () => ({ width: 700, height: 640 }),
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
        selector === ".document-editor-input" ? [input] : [copy],
    } as unknown as HTMLElement;

    const restore = showDocumentEditorPrintCopies(element);

    expect(copy.style.height).toBe("640px");
    restore();
  });

  it("does not invent dimensions when no editable textarea exists", () => {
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
        selector === ".document-editor-input" ? [] : [copy],
    } as unknown as HTMLElement;

    const restore = showDocumentEditorPrintCopies(element);

    expect(copy.style.display).toBe("block");
    expect(copy.style.height).toBe("");
    restore();
  });
});
