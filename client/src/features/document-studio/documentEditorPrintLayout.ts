type InlineLayoutState = {
  display: string;
  height: string;
  width: string;
  minHeight: string;
  boxSizing: string;
  whiteSpace: string;
  overflowWrap: string;
};

/**
 * The textarea is the editing source of truth. Its print-only text twin must
 * use the same measured width and height: otherwise a wrapped or trailing
 * final line can be clipped when the page is rasterized for printing/PDF.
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
  const previous: InlineLayoutState[] = copies.map(copy => ({
    display: copy.style.display,
    height: copy.style.height,
    width: copy.style.width,
    minHeight: copy.style.minHeight,
    boxSizing: copy.style.boxSizing,
    whiteSpace: copy.style.whiteSpace,
    overflowWrap: copy.style.overflowWrap,
  }));

  copies.forEach((copy, index) => {
    const input = inputs[index];
    copy.style.display = "block";
    copy.style.whiteSpace = "pre-wrap";
    copy.style.overflowWrap = "anywhere";
    copy.style.boxSizing = "border-box";

    if (input) {
      // scrollHeight includes the textarea's padding and its final empty line.
      // Matching its border-box dimensions preserves wrapping and trailing
      // newlines instead of relying on the div's independently calculated flow.
      const inputRect = input.getBoundingClientRect();
      copy.style.width = `${inputRect.width}px`;
      copy.style.minHeight = "0";
      copy.style.height = `${Math.max(
        input.scrollHeight,
        inputRect.height
      )}px`;
    }
  });

  return () => {
    copies.forEach((copy, index) => {
      const state = previous[index];
      if (!state) return;
      copy.style.display = state.display;
      copy.style.height = state.height;
      copy.style.width = state.width;
      copy.style.minHeight = state.minHeight;
      copy.style.boxSizing = state.boxSizing;
      copy.style.whiteSpace = state.whiteSpace;
      copy.style.overflowWrap = state.overflowWrap;
    });
  };
}
