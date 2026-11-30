type InlineLayoutState = {
  display: string;
  height: string;
  width: string;
  minHeight: string;
  boxSizing: string;
  whiteSpace: string;
  overflowWrap: string;
  typography: Record<string, string | undefined>;
};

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

/**
 * The textarea is the editing source of truth. Its print-only text twin must
 * use the same measured box AND typography: otherwise browser-specific
 * textarea defaults (especially line metrics and padding on Android) change
 * wrapping, moving the final dotted lines and the signature in the PDF.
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
  const previous: InlineLayoutState[] = copies.map(copy => {
    const typography = Object.fromEntries(
      PRINT_TYPOGRAPHY_PROPERTIES.map(property => [
        property,
        copy.style[property],
      ])
    );
    return {
      display: copy.style.display,
      height: copy.style.height,
      width: copy.style.width,
      minHeight: copy.style.minHeight,
      boxSizing: copy.style.boxSizing,
      whiteSpace: copy.style.whiteSpace,
      overflowWrap: copy.style.overflowWrap,
      typography,
    };
  });

  copies.forEach((copy, index) => {
    const input = inputs[index];
    copy.style.display = "block";
    if (input) {
      const inputStyle =
        input.ownerDocument?.defaultView?.getComputedStyle(input) ??
        (typeof window !== "undefined"
          ? window.getComputedStyle(input)
          : undefined);
      if (inputStyle) {
        // Do not force "anywhere": textarea and a normal block can choose
        // different soft-wrap opportunities, especially for Arabic and
        // punctuation-heavy lines. Inherit the browser's actual editor rules.
        copy.style.whiteSpace = inputStyle.whiteSpace;
        copy.style.overflowWrap = inputStyle.overflowWrap;
        copy.style.boxSizing = inputStyle.boxSizing;
        for (const property of PRINT_TYPOGRAPHY_PROPERTIES) {
          copy.style[property] = inputStyle[property];
        }
      }
      // The editable textarea and its print twin must share the same content
      // box width. Matching computed padding above keeps wrapping identical.
      // getBoundingClientRect() includes ancestor transforms. The preview page
      // is scaled on phones, so using its visual width here would scale the
      // print twin a second time. offsetWidth/offsetHeight retain native layout
      // dimensions and keep editor wrapping independent from preview zoom.
      copy.style.width = `${input.offsetWidth}px`;
      copy.style.minHeight = "0";
      copy.style.height = `${Math.max(input.scrollHeight, input.offsetHeight)}px`;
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
      for (const property of PRINT_TYPOGRAPHY_PROPERTIES) {
        const value = state.typography[property];
        if (value !== undefined) copy.style[property] = value;
      }
    });
  };
}
