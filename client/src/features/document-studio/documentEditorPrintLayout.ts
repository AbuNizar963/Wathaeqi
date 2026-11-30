type PrintElementState = {
  input: HTMLTextAreaElement | null;
  inputCaretColor: string;
  inputPlaceholder: string;
  copy: HTMLElement | null;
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
 *
 * Older image-export and vector-print fixtures may contain only a print copy.
 * In that case, keep the existing fallback visible instead of hiding it.
 */
export function showDocumentEditorPrintCopies(
  element: HTMLElement
): () => void {
  const inputs = Array.from(
    element.querySelectorAll<HTMLElement>(".document-editor-input")
  );
  const copies = Array.from(
    element.querySelectorAll<HTMLElement>(".document-editor-print-copy")
  );
  const previous: PrintElementState[] = copies.map((copy, index) => {
    const candidate = inputs[index];
    const input =
      candidate?.tagName === "TEXTAREA"
        ? (candidate as HTMLTextAreaElement)
        : null;
    return {
      input,
      inputCaretColor: input?.style.caretColor ?? "",
      inputPlaceholder: input?.placeholder ?? "",
      copy,
      copyDisplay: copy.style.display,
    };
  });

  if (previous.length === 0) {
    return () => undefined;
  }

  previous.forEach(state => {
    if (state.input) {
      state.input.style.caretColor = "transparent";
      state.input.placeholder = "";
      if (state.copy) state.copy.style.display = "none";
    } else if (state.copy) {
      state.copy.style.display = "block";
    }
  });

  // A native textarea without a matching print-copy node still needs its
  // caret and placeholder hidden while the page is rasterized.
  inputs.forEach((candidate, index) => {
    if (candidate.tagName !== "TEXTAREA" || previous[index]) return;
    const input = candidate as HTMLTextAreaElement;
    input.style.caretColor = "transparent";
    input.placeholder = "";
  });

  return () => {
    previous.forEach(state => {
      if (state.input) {
        state.input.style.caretColor = state.inputCaretColor;
        state.input.placeholder = state.inputPlaceholder;
      }
      if (state.copy) state.copy.style.display = state.copyDisplay;
    });
    inputs.forEach((candidate, index) => {
      if (candidate.tagName !== "TEXTAREA" || previous[index]) return;
      const input = candidate as HTMLTextAreaElement;
      input.style.caretColor = "";
      // No saved print state exists for an unpaired native textarea.
      input.placeholder = input.getAttribute("placeholder") ?? "";
    });
  };
}
