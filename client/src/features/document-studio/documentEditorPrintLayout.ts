type PrintElementState = {
  inputCaretColor: string;
  inputPlaceholder: string;
  copyDisplay: string;
};

/**
 * Keep the live textarea as the source rendered by the PDF capture.
 *
 * A div with copied typography is not a faithful substitute for a textarea:
 * Chromium can wrap Arabic text differently between form controls and normal
 * block elements. html-to-image 1.11.13 preserves textarea values when it
 * clones the DOM, so capturing the real control avoids a second line-layout
 * engine and keeps the final line exactly where the editor placed it.
 */
export function showDocumentEditorPrintCopies(
  element: HTMLElement
): () => void {
  const inputs = Array.from(
    element.querySelectorAll<HTMLTextAreaElement>(".document-editor-input")
  );
  const copies = Array.from(
    element.querySelectorAll<HTMLElement>(".document-editor-print-copy")
  );
  const previous: PrintElementState[] = inputs.map((input, index) => ({
    inputCaretColor: input.style.caretColor,
    inputPlaceholder: input.placeholder,
    copyDisplay: copies[index]?.style.display ?? "",
  }));

  inputs.forEach((input, index) => {
    input.style.caretColor = "transparent";
    input.placeholder = "";
    const copy = copies[index];
    if (copy) copy.style.display = "none";
  });

  return () => {
    inputs.forEach((input, index) => {
      const state = previous[index];
      if (!state) return;
      input.style.caretColor = state.inputCaretColor;
      input.placeholder = state.inputPlaceholder;
      const copy = copies[index];
      if (copy) copy.style.display = state.copyDisplay;
    });
  };
}
