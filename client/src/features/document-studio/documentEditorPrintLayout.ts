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

/**
 * Freeze the line wrapping produced by the live ProseMirror editor before a
 * detached SVG/canvas/print clone is measured. Detached DOM trees can receive
 * a slightly different font or fractional width and consequently re-wrap a
 * long paragraph. That is especially visible with repeated punctuation and
 * Arabic text. Plain paragraphs are converted to explicit visual line breaks
 * in the clone only; the saved document and the live editor are untouched.
 */
export function freezeDocumentEditorLineLayout(
  source: HTMLElement,
  clone: HTMLElement
): void {
  if (
    typeof source.querySelectorAll !== "function" ||
    typeof clone.querySelectorAll !== "function"
  ) {
    return;
  }
  const sourceEditorNodes = source.querySelectorAll<HTMLElement>(
    ".document-page-aware-input:not(textarea)"
  );
  const clonedEditorNodes = clone.querySelectorAll<HTMLElement>(
    ".document-page-aware-input:not(textarea)"
  );
  if (!sourceEditorNodes || !clonedEditorNodes) return;
  const sourceEditors = Array.from(sourceEditorNodes);
  const clonedEditors = Array.from(clonedEditorNodes);
  if (sourceEditors.length !== clonedEditors.length) return;

  sourceEditors.forEach((sourceEditor, editorIndex) => {
    const cloneEditor = clonedEditors[editorIndex];
    if (!cloneEditor) return;
    const sourceBlockNodes = sourceEditor.querySelectorAll<HTMLElement>(
      ":scope > p, :scope > h1, :scope > h2, :scope > h3"
    );
    const cloneBlockNodes = cloneEditor.querySelectorAll<HTMLElement>(
      ":scope > p, :scope > h1, :scope > h2, :scope > h3"
    );
    if (!sourceBlockNodes || !cloneBlockNodes) return;
    const sourceBlocks = Array.from(sourceBlockNodes);
    const cloneBlocks = Array.from(cloneBlockNodes);
    if (sourceBlocks.length !== cloneBlocks.length) return;

    sourceBlocks.forEach((sourceBlock, blockIndex) => {
      const cloneBlock = cloneBlocks[blockIndex];
      if (!cloneBlock || sourceBlock.children.length > 0) return;
      const text = sourceBlock.textContent ?? "";
      if (!text || cloneBlock.textContent !== text) return;

      const sourceRect = sourceEditor.getBoundingClientRect();
      const walker = document.createTreeWalker(
        sourceBlock,
        NodeFilter.SHOW_TEXT
      );
      const lineKeys: number[] = [];
      let node: Node | null;
      while ((node = walker.nextNode())) {
        const value = node.nodeValue ?? "";
        for (let offset = 0; offset < value.length; offset += 1) {
          const range = document.createRange();
          range.setStart(node, offset);
          range.setEnd(node, offset + 1);
          const rect = range.getBoundingClientRect();
          lineKeys.push(Math.round((rect.top - sourceRect.top) * 2) / 2);
          range.detach();
        }
      }
      if (lineKeys.length !== text.length) return;

      const sourceStyle = window.getComputedStyle(sourceBlock);
      const isJustified = sourceStyle.textAlign === "justify";
      const lines: string[] = [];
      let chunk = "";
      for (let index = 0; index < text.length; index += 1) {
        if (index > 0 && lineKeys[index] !== lineKeys[index - 1]) {
          // Whitespace at a visual line boundary is collapsed by normal HTML
          // layout. Remove it from the frozen line so a detached block does
          // not measure or justify a boundary space differently.
          lines.push(chunk.trim());
          chunk = "";
        }
        chunk += text[index];
      }
      if (chunk) lines.push(chunk.trim());

      const fragment = document.createDocumentFragment();
      lines.forEach((line, lineIndex) => {
        const lineElement = document.createElement("span");
        lineElement.style.display = "block";
        lineElement.textContent = line;
        // text-indent belongs to the first visual line of the original
        // paragraph. Once each frozen line becomes its own block, allowing
        // the paragraph indent to cascade would shift every line in the print
        // clone by the same amount (including RTL lines with unchanged wraps).
        lineElement.style.textIndent =
          lineIndex === 0 ? sourceStyle.textIndent : "0";
        if (isJustified && lineIndex < lines.length - 1) {
          // A forced <br> makes a wrapped line behave like a paragraph's last
          // line in some browsers. Give each frozen non-final line its own
          // block and explicitly justify it to preserve the source geometry.
          lineElement.style.textAlign = "justify";
          lineElement.style.textAlignLast = "justify";
        }
        fragment.append(lineElement);
      });
      cloneBlock.replaceChildren(fragment);
    });
  });
}
