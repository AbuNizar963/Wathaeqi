import { Extension } from "@tiptap/core";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { Decoration, DecorationSet, type EditorView } from "@tiptap/pm/view";
import { A4_PREVIEW_PAGE_HEIGHT } from "./documentPageLayout";

export type DocumentTextLine = {
  position: number;
  top: number;
  height: number;
};

export type DocumentPageGap = {
  position: number;
  height: number;
};

function gapHeightBeforePosition(
  position: number,
  gaps: readonly DocumentPageGap[]
): number {
  return gaps.reduce(
    (height, gap) => height + (gap.position <= position ? gap.height : 0),
    0
  );
}

/**
 * Derive vertical spacer widgets from rendered line boxes. Existing widgets are
 * subtracted first so edits can reflow or remove stale page breaks without
 * changing the saved document or adding steps to the user's undo history.
 */
export function calculateDocumentPageGaps(
  lines: readonly DocumentTextLine[],
  pageHeight: number,
  margins: { top: number; bottom: number },
  existingGaps: readonly DocumentPageGap[] = []
): DocumentPageGap[] {
  if (
    !Number.isFinite(pageHeight) ||
    pageHeight <= 0 ||
    !Number.isFinite(margins.top) ||
    !Number.isFinite(margins.bottom) ||
    margins.top < 0 ||
    margins.bottom < 0 ||
    margins.top + margins.bottom >= pageHeight
  ) {
    return [];
  }

  const safeLines = [...lines]
    .filter(
      line =>
        Number.isFinite(line.position) &&
        Number.isFinite(line.top) &&
        Number.isFinite(line.height) &&
        line.position >= 0 &&
        line.top >= 0 &&
        line.height > 0
    )
    .sort(
      (left, right) => left.top - right.top || left.position - right.position
    );
  const safeExisting = [...existingGaps]
    .filter(
      gap =>
        Number.isFinite(gap.position) &&
        Number.isFinite(gap.height) &&
        gap.position >= 0 &&
        gap.height > 0
    )
    .sort((left, right) => left.position - right.position);

  const planned: DocumentPageGap[] = [];
  let insertedHeight = 0;
  let previousPosition = -1;
  let previousTop = Number.NaN;
  const epsilon = 0.5;

  for (const line of safeLines) {
    if (
      line.position === previousPosition &&
      Math.abs(line.top - previousTop) < 1
    ) {
      continue;
    }
    previousPosition = line.position;
    previousTop = line.top;

    const unpaginatedTop =
      line.top - gapHeightBeforePosition(line.position, safeExisting);
    const projectedTop = unpaginatedTop + insertedHeight;
    const pageIndex = Math.floor(projectedTop / pageHeight);
    const localTop = projectedTop - pageIndex * pageHeight;
    let height = 0;

    if (pageIndex > 0 && localTop < margins.top - epsilon) {
      height = margins.top - localTop;
    } else if (localTop + line.height > pageHeight - margins.bottom + epsilon) {
      height = pageHeight - localTop + margins.top;
    }

    if (height <= epsilon) continue;
    planned.push({ position: line.position, height });
    insertedHeight += height;
  }

  return planned;
}

type GapDecorationSpec = DocumentPageGap & { key: string };

const pageGapPluginKey = new PluginKey<DecorationSet>(
  "wathaeqi-document-page-gaps"
);

function readExistingPageGaps(view: EditorView): DocumentPageGap[] {
  const decorations = pageGapPluginKey.getState(view.state);
  if (!decorations) return [];
  return decorations.find().flatMap(decoration => {
    const spec = decoration.spec as { pageGapHeight?: unknown };
    return typeof spec.pageGapHeight === "number"
      ? [{ position: decoration.from, height: spec.pageGapHeight }]
      : [];
  });
}

function collectRenderedTextLines(
  view: EditorView,
  page: HTMLElement
): DocumentTextLine[] {
  const pageRect = page.getBoundingClientRect();
  const transform = new DOMMatrixReadOnly(
    page.ownerDocument.defaultView?.getComputedStyle(page).transform ?? "none"
  );
  const scaleY = Math.max(0.01, Math.abs(transform.d) || 1);
  const lines = new Map<string, DocumentTextLine>();
  const addLine = (position: number, rect: { top: number; bottom: number }) => {
    const rectHeight = rect.bottom - rect.top;
    if (rectHeight <= 0) return;
    const top = (rect.top - pageRect.top) / scaleY;
    const key = (Math.round(top * 2) / 2).toFixed(1);
    const existing = lines.get(key);
    if (!existing || position < existing.position) {
      lines.set(key, {
        position,
        top,
        height: rectHeight / scaleY,
      });
    }
  };

  const document = page.ownerDocument;
  const walker = document.createTreeWalker(view.dom, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const textNode = walker.currentNode;
    if (!(textNode instanceof Text) || !textNode.nodeValue) continue;
    const value = textNode.nodeValue;
    for (let offset = 0; offset < value.length;) {
      const codePoint = value.codePointAt(offset);
      const length = codePoint !== undefined && codePoint > 0xffff ? 2 : 1;
      let position: number;
      try {
        position = view.posAtDOM(textNode, offset);
      } catch {
        offset += length;
        continue;
      }
      const cursor = view.coordsAtPos(position, 1);
      addLine(position, cursor);
      offset += length;
    }
  }

  // Empty paragraphs still consume a visual line and can themselves cross a
  // page boundary, so include their DOM position when no text line was found.
  view.dom.querySelectorAll<HTMLParagraphElement>("p").forEach(paragraph => {
    if (paragraph.textContent) return;
    const rect = paragraph.getBoundingClientRect();
    if (rect.height <= 0) return;
    try {
      addLine(view.posAtDOM(paragraph, 0), rect);
    } catch {
      // Ignore transient nodes removed while the editor is rerendering.
    }
  });

  return [...lines.values()].sort(
    (left, right) => left.top - right.top || left.position - right.position
  );
}

function sameGaps(
  left: readonly DocumentPageGap[],
  right: readonly DocumentPageGap[]
): boolean {
  return (
    left.length === right.length &&
    left.every(
      (gap, index) =>
        gap.position === right[index]?.position &&
        Math.abs(gap.height - (right[index]?.height ?? 0)) < 0.5
    )
  );
}

function createGapDecorations(gaps: readonly DocumentPageGap[]) {
  return gaps.map((gap, index) => ({
    ...gap,
    key: `page-gap-${index}-${gap.position}-${gap.height.toFixed(2)}`,
  }));
}

function createPageGapDecoration(
  gap: GapDecorationSpec
): ReturnType<typeof Decoration.widget> {
  return Decoration.widget(
    gap.position,
    () => {
      const element = document.createElement("div");
      element.className = "document-page-break-gap";
      element.setAttribute("aria-hidden", "true");
      element.setAttribute("contenteditable", "false");
      element.style.height = `${gap.height}px`;
      return element;
    },
    {
      key: gap.key,
      side: -1,
      pageGapHeight: gap.height,
    }
  );
}

/**
 * A single ProseMirror editor keeps one selection and one undo history. Page
 * gaps are view decorations only: they follow the saved margins, affect both
 * the visible editor and its raster clone, and never enter the document JSON.
 */
export const DocumentPagePagination = Extension.create({
  name: "documentPagePagination",

  addProseMirrorPlugins() {
    return [
      new Plugin<DecorationSet>({
        key: pageGapPluginKey,
        state: {
          init: () => DecorationSet.empty,
          apply(transaction, previous) {
            const replacement = transaction.getMeta(pageGapPluginKey) as
              GapDecorationSpec[] | undefined;
            if (replacement) {
              return DecorationSet.create(
                transaction.doc,
                replacement.map(createPageGapDecoration)
              );
            }
            return previous.map(transaction.mapping, transaction.doc);
          },
        },
        props: {
          decorations(state) {
            return pageGapPluginKey.getState(state) ?? DecorationSet.empty;
          },
        },
        view(initialView) {
          let destroyed = false;
          let frame: number | null = null;
          let observedPage: HTMLElement | null = null;
          let observedWidth = 0;
          const ownerWindow = initialView.dom.ownerDocument.defaultView;
          const schedule = () => {
            if (destroyed || frame !== null || !ownerWindow) return;
            frame = ownerWindow.requestAnimationFrame(() => {
              frame = null;
              const page = initialView.dom.closest<HTMLElement>(
                ".document-a4-preview-page"
              );
              if (!page) return;
              observedPage = page;
              const style = ownerWindow.getComputedStyle(page);
              const margins = {
                top: Number.parseFloat(style.paddingTop) || 0,
                bottom: Number.parseFloat(style.paddingBottom) || 0,
              };
              const lines = collectRenderedTextLines(initialView, page);
              const previous = readExistingPageGaps(initialView);
              const next = calculateDocumentPageGaps(
                lines,
                A4_PREVIEW_PAGE_HEIGHT,
                margins,
                previous
              );
              if (sameGaps(previous, next)) return;
              initialView.dispatch(
                initialView.state.tr
                  .setMeta(pageGapPluginKey, createGapDecorations(next))
                  .setMeta("addToHistory", false)
              );
            });
          };
          const resizeObserver = ownerWindow
            ? new ownerWindow.ResizeObserver(() => {
                if (!observedPage) return;
                const width = observedPage.getBoundingClientRect().width;
                if (Math.abs(width - observedWidth) < 0.5) return;
                observedWidth = width;
                schedule();
              })
            : null;
          const pageMutationObserver = ownerWindow
            ? new ownerWindow.MutationObserver(() => schedule())
            : null;
          const fonts = initialView.dom.ownerDocument.fonts;
          const onFontsLoaded = () => schedule();

          const bindObservers = () => {
            const page = initialView.dom.closest<HTMLElement>(
              ".document-a4-preview-page"
            );
            if (!page || page === observedPage) return;
            resizeObserver?.disconnect();
            pageMutationObserver?.disconnect();
            observedPage = page;
            observedWidth = page.getBoundingClientRect().width;
            resizeObserver?.observe(page);
            pageMutationObserver?.observe(page, {
              attributes: true,
              attributeFilter: ["style"],
            });
          };
          bindObservers();
          fonts?.addEventListener("loadingdone", onFontsLoaded);
          void fonts?.ready.then(onFontsLoaded);
          schedule();

          return {
            update(view, previousState) {
              bindObservers();
              if (view.state.doc !== previousState.doc) {
                schedule();
              }
            },
            destroy() {
              destroyed = true;
              if (frame !== null && ownerWindow) {
                ownerWindow.cancelAnimationFrame(frame);
              }
              resizeObserver?.disconnect();
              pageMutationObserver?.disconnect();
              fonts?.removeEventListener("loadingdone", onFontsLoaded);
            },
          };
        },
      }),
    ];
  },
});
