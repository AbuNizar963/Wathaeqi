const PRINT_TYPOGRAPHY_PROPERTIES = [
  "fontFamily",
  "fontSize",
  "fontWeight",
  "fontStyle",
  "fontStretch",
  "fontVariant",
  "lineHeight",
  "letterSpacing",
  "wordSpacing",
  "textAlign",
  "textAlignLast",
  "textIndent",
  "textTransform",
  "direction",
  "unicodeBidi",
  "wordBreak",
  "tabSize",
  "paddingTop",
  "paddingRight",
  "paddingBottom",
  "paddingLeft",
] as const;

type InputPrintState = {
  input: HTMLTextAreaElement | null;
  caretColor: string;
  placeholder: string;
};

type PrintCopyState = {
  copy: HTMLElement;
  display: string;
  height: string;
  width: string;
  minHeight: string;
  boxSizing: string;
  whiteSpace: string;
  overflowWrap: string;
  typography: Record<string, string | undefined>;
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
 * Legacy PNG/vector paths without a native textarea retain the synchronized
 * print-copy fallback, including the original measured dimensions.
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
  const inputStates: InputPrintState[] = inputs.map(candidate => {
    const input =
      candidate.tagName === "TEXTAREA"
        ? (candidate as HTMLTextAreaElement)
        : null;
    return {
      input,
      caretColor: input?.style.caretColor ?? "",
      placeholder: input?.placeholder ?? "",
    };
  });
  const copyStates: PrintCopyState[] = copies.map(copy => ({
    copy,
    display: copy.style.display,
    height: copy.style.height,
    width: copy.style.width,
    minHeight: copy.style.minHeight,
    boxSizing: copy.style.boxSizing,
    whiteSpace: copy.style.whiteSpace,
    overflowWrap: copy.style.overflowWrap,
    typography: Object.fromEntries(
      PRINT_TYPOGRAPHY_PROPERTIES.map(property => [
        property,
        copy.style[property],
      ])
    ),
  }));

  inputs.forEach((candidate, index) => {
    const state = inputStates[index];
    const copy = copies[index];
    if (state?.input) {
      state.input.style.caretColor = "transparent";
      state.input.placeholder = "";
      if (copy) copy.style.display = "none";
      return;
    }

    if (!copy) return;
    copy.style.display = "block";

    // Preserve the old print-copy sizing path for vector/legacy callers whose
    // source is a measured layout element rather than a native textarea.
    const measuredInput = candidate as
      | (HTMLElement & {
          scrollHeight?: number;
          offsetWidth?: number;
          offsetHeight?: number;
        })
      | undefined;
    if (
      !measuredInput ||
      !Number.isFinite(measuredInput.offsetWidth) ||
      !Number.isFinite(measuredInput.offsetHeight) ||
      !Number.isFinite(measuredInput.scrollHeight)
    ) {
      return;
    }

    const inputStyle =
      measuredInput.ownerDocument?.defaultView?.getComputedStyle(
        measuredInput
      ) ??
      (typeof window !== "undefined"
        ? window.getComputedStyle(measuredInput)
        : undefined);
    if (inputStyle) {
      copy.style.whiteSpace = inputStyle.whiteSpace;
      copy.style.overflowWrap = inputStyle.overflowWrap;
      copy.style.boxSizing = inputStyle.boxSizing;
      for (const property of PRINT_TYPOGRAPHY_PROPERTIES) {
        copy.style[property] = inputStyle[property];
      }
    }
    copy.style.width = `${measuredInput.offsetWidth}px`;
    copy.style.minHeight = "0";
    copy.style.height = `${Math.max(
      measuredInput.scrollHeight,
      measuredInput.offsetHeight
    )}px`;
  });

  copies.forEach((copy, index) => {
    if (inputs[index]) return;
    copy.style.display = "block";
  });

  return () => {
    inputStates.forEach(state => {
      if (!state.input) return;
      state.input.style.caretColor = state.caretColor;
      state.input.placeholder = state.placeholder;
    });
    copyStates.forEach(state => {
      state.copy.style.display = state.display;
      state.copy.style.height = state.height;
      state.copy.style.width = state.width;
      state.copy.style.minHeight = state.minHeight;
      state.copy.style.boxSizing = state.boxSizing;
      state.copy.style.whiteSpace = state.whiteSpace;
      state.copy.style.overflowWrap = state.overflowWrap;
      for (const property of PRINT_TYPOGRAPHY_PROPERTIES) {
        const value = state.typography[property];
        if (value !== undefined) state.copy.style[property] = value;
      }
    });
  };
}

/**
 * DOM cloneNode does not consistently preserve a textarea's live value.
 * Synchronize the detached page clone before html-to-image clones it again;
 * otherwise the PDF can silently render the textarea's original/default text.
 */
export function syncDocumentEditorTextareaValues(
  source: HTMLElement,
  clone: HTMLElement
): void {
  const sourceInputs = Array.from(
    source.querySelectorAll<HTMLTextAreaElement>(
      "textarea.document-editor-input"
    )
  );
  const clonedInputs = Array.from(
    clone.querySelectorAll<HTMLTextAreaElement>(
      "textarea.document-editor-input"
    )
  );

  if (sourceInputs.length !== clonedInputs.length) {
    throw new Error("تعذر مزامنة نص المحرر مع نسخة PDF.");
  }

  sourceInputs.forEach((input, index) => {
    const clonedInput = clonedInputs[index];
    if (!clonedInput) {
      throw new Error("تعذر العثور على حقل النص المطابق في نسخة PDF.");
    }
    clonedInput.value = input.value;
    clonedInput.placeholder = "";
    clonedInput.style.caretColor = "transparent";
  });
}
