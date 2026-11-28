import { afterEach, describe, expect, it, vi } from "vitest";
import { showDocumentEditorPrintCopies } from "./documentEditorPrintLayout";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("document editor print layout", () => {
  it("shows the print copy and restores its visibility state", () => {
    const copy = {
      style: { display: "none", height: "640px" },
    } as HTMLElement;
    const element = {
      querySelectorAll: (selector: string) =>
        selector === ".document-editor-print-copy" ? [copy] : [],
    } as unknown as HTMLElement;

    const restore = showDocumentEditorPrintCopies(element);

    expect(copy.style.display).toBe("block");

    restore();

    expect(copy.style.display).toBe("none");
    expect(copy.style.height).toBe("640px");
  });

  it("does not invent an inline height for a text copy", () => {
    const copy = {
      style: { display: "none", height: "" },
    } as HTMLElement;
    const element = {
      querySelectorAll: (selector: string) =>
        selector === ".document-editor-print-copy" ? [copy] : [],
    } as unknown as HTMLElement;

    const restore = showDocumentEditorPrintCopies(element);

    expect(copy.style.height).toBe("");
    restore();
  });
});
