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

type PageBreakGap = {
  element: HTMLElement;
  textOffset: number;
};

/** Locate a pagination widget within a paragraph's UTF-16 text stream. */
function getTextOffsetBeforeNode(root: Node, target: Node): number {
  let textOffset = 0;
  const visit = (node: Node): boolean => {
    if (node === target) return true;
    if (node.nodeType === Node.TEXT_NODE) {
      textOffset += node.textContent?.length ?? 0;
      return false;
    }
    for (const child of Array.from(node.childNodes)) {
      if (visit(child)) return true;
    }
    return false;
  };
  visit(root);
  return textOffset;
}

/**
 * ProseMirror may place a page-break widget inside the paragraph at the
 * character position where the next visual line begins. Line freezing replaces
 * paragraph children, so retain those widgets and reinsert them at the same
 * text offset instead of silently deleting the vertical page spacer.
 */
function collectPageBreakGaps(block: HTMLElement): PageBreakGap[] {
  return Array.from(
    block.querySelectorAll<HTMLElement>(".document-page-break-gap")
  )
    .map(element => ({
      element,
      textOffset: getTextOffsetBeforeNode(block, element),
    }))
    .sort((left, right) => left.textOffset - right.textOffset);
}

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
      if (!cloneBlock) return;
      const text = sourceBlock.textContent ?? "";
      if (!text || cloneBlock.textContent !== text) return;

      // Keep the proven plain-text path unchanged. Rich paragraphs need the
      // range-based path below so their inline marks survive line freezing.
      if (sourceBlock.children.length === 0) {
        const sourceRect = sourceEditor.getBoundingClientRect();
        const walker = document.createTreeWalker(
          sourceBlock,
          NodeFilter.SHOW_TEXT
        );
        const lineKeys: number[] = [];
        let textNode: Node | null;
        while ((textNode = walker.nextNode())) {
          const value = textNode.nodeValue ?? "";
          for (let offset = 0; offset < value.length; offset += 1) {
            const range = document.createRange();
            range.setStart(textNode, offset);
            range.setEnd(textNode, offset + 1);
            const rect = range.getBoundingClientRect();
            lineKeys.push(Math.round((rect.top - sourceRect.top) * 2) / 2);
            range.detach();
          }
        }
        if (lineKeys.length !== text.length) return;
        const sourceStyle = window.getComputedStyle(sourceBlock);
        const isJustified = sourceStyle.textAlign === "justify";
        const lines: { text: string; start: number }[] = [];
        let chunk = "";
        let lineStart = 0;
        for (let index = 0; index < text.length; index += 1) {
          if (index > 0 && lineKeys[index] !== lineKeys[index - 1]) {
            lines.push({ text: chunk, start: lineStart });
            chunk = "";
            lineStart = index;
          }
          chunk += text[index];
        }
        // A leading NBSP on an RTL line affects its visual offset. Preserve
        // user-authored whitespace when freezing the line for print.
        if (chunk) lines.push({ text: chunk, start: lineStart });
        const pageBreakGaps = collectPageBreakGaps(cloneBlock);
        let pageBreakGapIndex = 0;
        const fragment = document.createDocumentFragment();
        lines.forEach(({ text: line, start }, lineIndex) => {
          while (
            pageBreakGapIndex < pageBreakGaps.length &&
            pageBreakGaps[pageBreakGapIndex]!.textOffset <= start
          ) {
            fragment.append(pageBreakGaps[pageBreakGapIndex]!.element);
            pageBreakGapIndex += 1;
          }
          const lineElement = document.createElement("span");
          lineElement.style.display = "block";
          const isFinalJustifiedLine =
            isJustified && lineIndex === lines.length - 1;
          lineElement.style.direction = sourceStyle.direction;
          // The print stylesheet has high-specificity justification rules. Keep
          // the frozen per-line alignment authoritative, especially for the
          // final RTL line which must remain aligned to the inline start.
          lineElement.style.setProperty(
            "text-align",
            isFinalJustifiedLine
              ? sourceStyle.textAlignLast === "auto"
                ? "start"
                : sourceStyle.textAlignLast
              : sourceStyle.textAlign,
            "important"
          );
          lineElement.style.setProperty(
            "text-align-last",
            isJustified && !isFinalJustifiedLine
              ? "justify"
              : sourceStyle.textAlignLast,
            "important"
          );
          lineElement.textContent = line;
          lineElement.style.textIndent =
            lineIndex === 0 ? sourceStyle.textIndent : "0";
          fragment.append(lineElement);
        });
        while (pageBreakGapIndex < pageBreakGaps.length) {
          fragment.append(pageBreakGaps[pageBreakGapIndex]!.element);
          pageBreakGapIndex += 1;
        }
        cloneBlock.replaceChildren(fragment);
        return;
      }

      const sourceRect = sourceEditor.getBoundingClientRect();
      const walker = document.createTreeWalker(
        sourceBlock,
        NodeFilter.SHOW_TEXT
      );
      type CharacterPosition = {
        node: Text;
        start: number;
        end: number;
        line: number;
      };
      const positions: CharacterPosition[] = [];
      const textNodeOffsets = new Map<Text, number>();
      let textOffset = 0;
      let node: Node | null;
      while ((node = walker.nextNode())) {
        if (!(node instanceof Text) || !node.nodeValue) continue;
        const value = node.nodeValue;
        textNodeOffsets.set(node, textOffset);
        textOffset += value.length;
        for (let offset = 0; offset < value.length;) {
          const codePoint = value.codePointAt(offset);
          const length = codePoint !== undefined && codePoint > 0xffff ? 2 : 1;
          const range = document.createRange();
          range.setStart(node, offset);
          range.setEnd(node, offset + length);
          const rect = range.getBoundingClientRect();
          if (rect.height > 0) {
            positions.push({
              node,
              start: offset,
              end: offset + length,
              line: Math.round((rect.top - sourceRect.top) * 2) / 2,
            });
          }
          range.detach();
          offset += length;
        }
      }
      if (positions.length === 0) return;

      const visualLines: CharacterPosition[][] = [];
      positions.forEach(position => {
        const currentLine = visualLines[visualLines.length - 1];
        if (!currentLine || currentLine[0]?.line !== position.line) {
          visualLines.push([position]);
        } else {
          currentLine.push(position);
        }
      });

      const sourceStyle = window.getComputedStyle(sourceBlock);
      const isJustified = sourceStyle.textAlign === "justify";
      const pageBreakGaps = collectPageBreakGaps(cloneBlock);
      let pageBreakGapIndex = 0;
      const fragment = document.createDocumentFragment();
      visualLines.forEach((line, lineIndex) => {
        const first = line[0];
        const last = line[line.length - 1];
        if (!first || !last) return;
        const lineStart = (textNodeOffsets.get(first.node) ?? 0) + first.start;
        while (
          pageBreakGapIndex < pageBreakGaps.length &&
          pageBreakGaps[pageBreakGapIndex]!.textOffset <= lineStart
        ) {
          fragment.append(pageBreakGaps[pageBreakGapIndex]!.element);
          pageBreakGapIndex += 1;
        }
        const range = document.createRange();
        range.setStart(first.node, first.start);
        range.setEnd(last.node, last.end);
        const lineElement = document.createElement("span");
        lineElement.style.display = "block";
        const isFinalJustifiedLine =
          isJustified && lineIndex === visualLines.length - 1;
        lineElement.style.direction = sourceStyle.direction;
        // The print stylesheet has high-specificity justification rules. Keep
        // the frozen per-line alignment authoritative, especially for the
        // final RTL line which must remain aligned to the inline start.
        lineElement.style.setProperty(
          "text-align",
          isFinalJustifiedLine
            ? sourceStyle.textAlignLast === "auto"
              ? "start"
              : sourceStyle.textAlignLast
            : sourceStyle.textAlign,
          "important"
        );
        lineElement.style.setProperty(
          "text-align-last",
          isJustified && !isFinalJustifiedLine
            ? "justify"
            : sourceStyle.textAlignLast,
          "important"
        );
        // cloneContents preserves inline marks, links, language spans and
        // nested formatting while splitting only at the source's visual lines.
        const lineContents = range.cloneContents();
        lineContents
          .querySelectorAll(".document-page-break-gap")
          .forEach(gap => gap.remove());
        lineElement.append(lineContents);
        range.detach();
        lineElement.style.textIndent =
          lineIndex === 0 ? sourceStyle.textIndent : "0";
        fragment.append(lineElement);
      });
      while (pageBreakGapIndex < pageBreakGaps.length) {
        fragment.append(pageBreakGaps[pageBreakGapIndex]!.element);
        pageBreakGapIndex += 1;
      }
      if (fragment.childNodes.length > 0) cloneBlock.replaceChildren(fragment);
    });
  });
}
