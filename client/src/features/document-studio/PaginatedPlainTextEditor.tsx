import { Extension, type JSONContent } from "@tiptap/core";
import Image from "@tiptap/extension-image";
import { Placeholder } from "@tiptap/extension-placeholder";
import { Table } from "@tiptap/extension-table";
import { TableCell } from "@tiptap/extension-table/cell";
import { TableHeader } from "@tiptap/extension-table/header";
import { TableRow } from "@tiptap/extension-table/row";
import { EditorContent, useEditor } from "@tiptap/react";
import { StarterKit } from "@tiptap/starter-kit";
import { useEffect, useRef } from "react";
import { closeHistory } from "@tiptap/pm/history";
import type { Node as ProseMirrorNode } from "@tiptap/pm/model";
import {
  NodeSelection,
  Plugin,
  PluginKey,
  type EditorState,
} from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import { DEFAULT_PLATFORM_DOCUMENT_SETTINGS } from "@shared/features/platform-settings/platformDocumentSettings";
import { DocumentPagePagination } from "./documentEditorPagination";
import { documentLineBoxStyle } from "./documentTypography";
import {
  editablePlainText,
  updatePlainTextDocument,
} from "./documentEditorContent";

type EditorContentValue = Record<string, unknown>;

export type EditorImageContext = {
  widthPercent: number;
  align: "right" | "center" | "left";
  alt: string;
  caption: string;
};

export type EditorTableContext = {
  inTable: boolean;
  canMerge: boolean;
  canSplit: boolean;
  background: string | null;
};

export type EditorObjectCommand =
  | { type: "setImageSize"; widthPercent: number }
  | { type: "setImageAlign"; align: "right" | "center" | "left" }
  | { type: "setImageAlt"; alt: string }
  | { type: "setImageCaption"; caption: string }
  | { type: "replaceImage" }
  | { type: "deleteImage" }
  | { type: "addRowBefore" }
  | { type: "addRowAfter" }
  | { type: "addColumnBefore" }
  | { type: "addColumnAfter" }
  | { type: "deleteRow" }
  | { type: "deleteColumn" }
  | { type: "deleteTable" }
  | { type: "toggleHeaderRow" }
  | { type: "mergeCells" }
  | { type: "splitCell" }
  | { type: "setCellBackground"; background: string | null };

type PaginatedPlainTextEditorProps = {
  content: EditorContentValue;
  text: string;
  onChange: (content: EditorContentValue) => void;
  editable: boolean;
  placeholder: string;
  containerClassName: string;
  textStyle?: React.CSSProperties;
  /** Reports the plain-text cursor offset so the Word toolbar can target the active paragraph. */
  onCursorChange?: (position: number) => void;
  /** Reports the current selection range in plain-text offsets (Word-style). */
  onSelectionChange?: (range: { from: number; to: number }) => void;
  onParagraphFormatChange?: (
    formatting: {
      textAlign?: "right" | "center" | "left" | "justify";
      blockType?: "paragraph" | "heading";
      lineHeight?: "normal" | "relaxed" | "loose";
    } | null
  ) => void;
  onMarksChange?: (marks: ReadonlySet<string>) => void;
  /** Reports the selected image (Word-style object context) or null. */
  onImageContextChange?: (context: EditorImageContext | null) => void;
  /** Reports table context for the active cell (Word table tools). */
  onTableContextChange?: (context: EditorTableContext | null) => void;
  onCommandRegister?: (
    command:
      | ((
          action:
            | "bold"
            | "italic"
            | "underline"
            | "strike"
            | "undo"
            | "redo"
            | "clearFormatting"
            | "insertTable"
            | "insertImage"
            | EditorObjectCommand
        ) => void)
      | null
  ) => void;
};

/**
 * Convert a ProseMirror document position to a plain-text offset.
 * `doc.slice(0, pos).content.size` counts paragraph boundary tokens, so it
 * drifts by one per preceding paragraph versus the plain-text model used
 * by formatPlainTextParagraph (paragraphs joined by single "\n"). Counting
 * only text (hardBreak = 1) plus one separator per completed paragraph
 * keeps cursor/selection offsets aligned with the stored text.
 */
function textOffsetAtPosition(doc: JSONContent, position: number): number {
  const paragraphs = doc.content ?? [];
  let remaining = position;
  let offset = 0;
  for (const node of paragraphs) {
    // Paragraph opening token.
    if (remaining <= 1) return offset;
    remaining -= 1;
    for (const child of node.content ?? []) {
      const size =
        child.type === "hardBreak"
          ? 1
          : typeof child.text === "string"
            ? child.text.length
            : 0;
      if (remaining <= size) return offset + remaining;
      remaining -= size;
      offset += size;
    }
    // Paragraph closing token, then the "\n" separator in plain text.
    if (remaining <= 1) return offset;
    remaining -= 1;
    offset += 1;
  }
  return offset;
}

function paragraphFormattingAt(
  doc: JSONContent,
  textOffset: number
): {
  textAlign?: "right" | "center" | "left" | "justify";
  blockType?: "paragraph" | "heading";
  lineHeight?: "normal" | "relaxed" | "loose";
  indentFirstLineMm?: number;
  indentHangingMm?: number;
  indentLeftMm?: number;
  indentRightMm?: number;
  tabStops?: {
    positionMm: number;
    align: "left" | "center" | "right" | "decimal";
  }[];
} | null {
  const paragraphs = doc.content ?? [];
  let consumed = 0;
  for (const node of paragraphs) {
    const line = (node.content ?? [])
      .map(child =>
        child.type === "hardBreak"
          ? "\n"
          : typeof child.text === "string"
            ? child.text
            : ""
      )
      .join("");
    const next = consumed + line.length;
    if (textOffset <= next) {
      const attrs = (node.attrs ?? {}) as Record<string, unknown>;
      const result: Record<string, unknown> = {};
      if (typeof attrs.textAlign === "string")
        result.textAlign = attrs.textAlign;
      if (typeof attrs.blockType === "string")
        result.blockType = attrs.blockType;
      if (typeof attrs.lineHeight === "string")
        result.lineHeight = attrs.lineHeight;
      for (const key of [
        "indentFirstLineMm",
        "indentHangingMm",
        "indentLeftMm",
        "indentRightMm",
        "spaceBeforePt",
        "spaceAfterPt",
        "fontSizePt",
        "listStart",
      ] as const) {
        const value = attrs[key];
        if (typeof value === "number" && Number.isFinite(value))
          result[key] = value;
      }
      if (
        typeof attrs.fontColor === "string" &&
        /^#[0-9a-fA-F]{6}$/.test(attrs.fontColor)
      )
        result.fontColor = attrs.fontColor;
      if (
        typeof attrs.fontFamily === "string" &&
        attrs.fontFamily.length >= 1 &&
        attrs.fontFamily.length <= 64 &&
        !/[<>"'`;{}]/.test(attrs.fontFamily)
      )
        result.fontFamily = attrs.fontFamily;
      if (attrs.listKind === "bullet" || attrs.listKind === "ordered")
        result.listKind = attrs.listKind;
      if (Array.isArray(attrs.tabStops)) {
        const stops: { positionMm: number; align: string }[] = [];
        for (const stop of attrs.tabStops) {
          if (
            !!stop &&
            typeof stop === "object" &&
            typeof (stop as { positionMm?: unknown }).positionMm === "number" &&
            ["left", "center", "right", "decimal"].includes(
              String((stop as { align?: unknown }).align)
            )
          ) {
            stops.push(stop as { positionMm: number; align: string });
          }
        }
        if (stops.length)
          result.tabStops = stops.map(stop => ({
            positionMm: stop.positionMm,
            align: stop.align as "left" | "center" | "right" | "decimal",
          }));
      }
      return Object.keys(result).length
        ? (result as {
            textAlign?: "right" | "center" | "left" | "justify";
            blockType?: "paragraph" | "heading";
            lineHeight?: "normal" | "relaxed" | "loose";
            indentFirstLineMm?: number;
            indentHangingMm?: number;
            indentLeftMm?: number;
            indentRightMm?: number;
            tabStops?: {
              positionMm: number;
              align: "left" | "center" | "right" | "decimal";
            }[];
          })
        : null;
    }
    consumed = next + 1; // newline separator
  }
  return null;
}

function nodeText(node: JSONContent): string {
  if (node.type === "hardBreak") return "\n";
  if (typeof node.text === "string") return node.text;
  if (node.type === "image") return "";
  const children = node.content ?? [];
  if (node.type === "table") {
    return children.map(row => nodeText(row)).join("\n");
  }
  if (node.type === "tableRow") {
    return children.map(cell => nodeText(cell)).join("\t");
  }
  if (node.type === "tableCell" || node.type === "tableHeader") {
    return children.map(child => nodeText(child)).join("\n");
  }
  return children.map(child => nodeText(child)).join("");
}

/** Word-style object context: attrs of the selected image node, if any. */
function imageContextAt(
  editor: { state: EditorState },
  json: JSONContent
): EditorImageContext | null {
  const selection = editor.state.selection;
  const from = Math.min(selection.from, selection.to);
  let found: EditorImageContext | null = null;
  (editor.state.doc as ProseMirrorNode).descendants((node, pos) => {
    if (found) return false;
    if (
      node.type.name === "image" &&
      pos <= from &&
      from <= pos + node.nodeSize
    ) {
      const attrs = (node.attrs ?? {}) as Record<string, unknown>;
      const width =
        typeof attrs.widthPercent === "number" &&
        Number.isFinite(attrs.widthPercent)
          ? Math.min(100, Math.max(10, attrs.widthPercent))
          : 100;
      const align =
        attrs.align === "right" || attrs.align === "left"
          ? attrs.align
          : "center";
      found = {
        widthPercent: width,
        align,
        alt: typeof attrs.alt === "string" ? attrs.alt : "",
        caption: typeof attrs.caption === "string" ? attrs.caption : "",
      };
      return false;
    }
    return true;
  });
  void json;
  return found;
}

/** Table context for the active cell: merge/split availability + shading. */
function tableContextAt(editor: {
  state: EditorState;
  isActive: (name: string) => boolean;
  can: () => { mergeCells?: () => boolean; splitCell?: () => boolean };
}): EditorTableContext | null {
  if (!editor.isActive("table")) return null;
  const selection = editor.state.selection;
  let background: string | null = null;
  editor.state.doc.nodesBetween(
    Math.min(selection.from, selection.to),
    Math.max(selection.from, selection.to),
    (node, pos) => {
      if (
        (node.type.name === "tableCell" || node.type.name === "tableHeader") &&
        pos <= selection.from
      ) {
        const value = (node.attrs as Record<string, unknown>).background;
        background =
          typeof value === "string" && /^#[0-9a-fA-F]{6}$/.test(value)
            ? value
            : null;
      }
      return true;
    }
  );
  const can = editor.can();
  return {
    inTable: true,
    canMerge: Boolean(can.mergeCells?.()),
    canSplit: Boolean(can.splitCell?.()),
    background,
  };
}

/**
 * Pointer-driven resize handles for the selected image (Word corner grips).
 * Uses Pointer Events so mouse, touch and pen share one path; the handle is
 * a 44px touch target rendered only while the image is selected/active.
 */
function installImageResizeHandles(editor: {
  view: { dom: HTMLElement; dispatch: (tr: never) => void };
  state: EditorState;
}): void {
  const root = editor.view.dom;
  const onPointerDown = (event: PointerEvent) => {
    const target = event.target as HTMLElement;
    if (!target.classList.contains("document-image-resize-handle")) return;
    // The widget handle sits after the image node in the live editor DOM
    // (no figure wrapper), so resolve the image as the nearest preceding
    // sibling, falling back to a figure ancestor for wrapped markup.
    const figure = target.closest("figure");
    const img =
      figure?.querySelector("img") ??
      (target.previousElementSibling instanceof HTMLImageElement
        ? target.previousElementSibling
        : target.parentElement?.querySelector("img"));
    if (!img) return;
    const frame = (img as HTMLElement).parentElement ?? img;
    event.preventDefault();
    event.stopPropagation();
    const startX = event.clientX;
    const container = frame.parentElement;
    const containerWidth = container?.getBoundingClientRect().width ?? 0;
    if (containerWidth <= 0) return;
    const startWidth = img.getBoundingClientRect().width;
    const rtl = document.dir === "rtl";
    const move = (moveEvent: PointerEvent) => {
      const delta = rtl
        ? startX - moveEvent.clientX
        : moveEvent.clientX - startX;
      const percent = Math.min(
        100,
        Math.max(10, Math.round(((startWidth + delta) / containerWidth) * 100))
      );
      img.style.width = `${percent}%`;
      target.dataset.liveWidth = String(percent);
    };
    const up = () => {
      document.removeEventListener("pointermove", move);
      document.removeEventListener("pointerup", up);
      document.removeEventListener("pointercancel", up);
      const percent = Number(target.dataset.liveWidth ?? "");
      delete target.dataset.liveWidth;
      img.style.width = "";
      if (!Number.isFinite(percent) || percent < 10 || percent > 100) return;
      const state = editor.state;
      const selection = state.selection;
      // Prefer the node position recorded on the handle at creation time;
      // fall back to the selection only when the handle has no position.
      let pos = Number(target.dataset.imagePos ?? -1);
      if (!Number.isInteger(pos) || pos < 0) pos = -1;
      if (pos >= 0 && state.doc.nodeAt(pos)?.type.name !== "image") pos = -1;
      if (pos < 0) {
        state.doc.descendants((node, nodePos) => {
          if (
            pos < 0 &&
            node.type.name === "image" &&
            nodePos <= selection.from &&
            selection.from <= nodePos + node.nodeSize
          )
            pos = nodePos;
          return pos < 0;
        });
      }
      if (pos < 0) return;
      const node = state.doc.nodeAt(pos);
      if (!node) return;
      const tr = state.tr.setNodeMarkup(pos, undefined, {
        ...node.attrs,
        widthPercent: percent,
      });
      editor.view.dispatch(tr as never);
    };
    document.addEventListener("pointermove", move);
    document.addEventListener("pointerup", up);
    document.addEventListener("pointercancel", up);
  };
  root.addEventListener("pointerdown", onPointerDown, true);
}

export function editorTextFromJson(document: JSONContent): string {
  return (document.content ?? []).map(node => nodeText(node)).join("\n");
}

/** Drop null-valued paragraph attrs so getJSON() output matches stored content shape. */
function normalizeNullParagraphAttrs(document: JSONContent): JSONContent {
  const normalizeNode = (node: JSONContent): JSONContent => {
    const base: JSONContent = Array.isArray(node.content)
      ? { ...node, content: node.content.map(normalizeNode) }
      : node;
    if (!base.attrs || typeof base.attrs !== "object") return base;
    const attrs = Object.fromEntries(
      Object.entries(base.attrs).filter(([, value]) => value != null)
    );
    return Object.keys(attrs).length
      ? { ...base, attrs }
      : { type: base.type, content: base.content };
  };
  return {
    ...document,
    content: (document.content ?? []).map(normalizeNode),
  };
}

/**
 * Semantic JSON equality for editor content: object key order is ignored
 * (ProseMirror re-serializes attrs in schema order while stored content
 * keeps authoring order), arrays stay order-sensitive. Comparing raw
 * JSON.stringify output treated that key reordering as a user edit and
 * wrote the editor's display content back over the stored document.
 */
function editorContentEquals(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (Array.isArray(a) || Array.isArray(b)) {
    return (
      Array.isArray(a) &&
      Array.isArray(b) &&
      a.length === b.length &&
      a.every((item, index) => editorContentEquals(item, b[index]))
    );
  }
  if (
    a !== null &&
    b !== null &&
    typeof a === "object" &&
    typeof b === "object"
  ) {
    const aKeys = Object.keys(a as Record<string, unknown>);
    const bKeys = Object.keys(b as Record<string, unknown>);
    return (
      aKeys.length === bKeys.length &&
      aKeys.every(key =>
        editorContentEquals(
          (a as Record<string, unknown>)[key],
          (b as Record<string, unknown>)[key]
        )
      )
    );
  }
  return false;
}

function editorDocumentFromContent(
  content: EditorContentValue,
  text: string
): JSONContent {
  if (content.type === "doc" && Array.isArray(content.content)) {
    return content as JSONContent;
  }
  return updatePlainTextDocument(
    { type: "doc", content: [] },
    text
  ) as JSONContent;
}

/**
 * Build one history-isolated ProseMirror transaction that rewrites only the
 * paragraph attributes (alignment, lists, spacing, font) from the stored
 * content. Word toolbar formatting arrives from outside the editor as
 * React state; pushing it through a full setContent replacement merges
 * rapid external steps into one history group, so a single undo jumps
 * several formats at once (and can even empty the paragraph). A
 * setNodeMarkup transaction per toolbar action keeps every format its own
 * undo step, exactly like Word. Returns null when the text itself differs
 * or the paragraph shapes do not line up, so the caller falls back to the
 * full content sync.
 */
function paragraphAttributesTransaction(
  state: EditorState,
  next: JSONContent
): ReturnType<typeof closeHistory> | null {
  const doc = state.doc;
  const currentParagraphs = doc.content.toJSON() as JSONContent[];
  const nextParagraphs = next.content ?? [];
  if (currentParagraphs.length !== nextParagraphs.length) return null;
  // Only paragraphs carry managed layout attrs. Images/tables between
  // paragraphs must be skipped with their own counter, otherwise the
  // index alignment below mixes paragraph attrs into object nodes.
  const nextParagraphIndexByTopIndex: number[] = [];
  let paragraphCursor = 0;
  for (const node of nextParagraphs) {
    nextParagraphIndexByTopIndex.push(
      node.type === "paragraph" ? paragraphCursor : -1
    );
    if (node.type === "paragraph") paragraphCursor += 1;
  }
  for (let index = 0; index < currentParagraphs.length; index += 1) {
    if (
      editorTextFromJson({ content: [currentParagraphs[index]] }) !==
      editorTextFromJson({ content: [nextParagraphs[index]] })
    )
      return null;
  }
  const tr = state.tr;
  let position = 0;
  doc.forEach((node, offset) => {
    const paragraphIndex = nextParagraphIndexByTopIndex[position] ?? -1;
    position += 1;
    if (paragraphIndex < 0 || node.type.name !== "paragraph") return;
    const nextParagraph = nextParagraphs.filter(
      item => item.type === "paragraph"
    )[paragraphIndex];
    const nextAttrs = (nextParagraph?.attrs ?? {}) as Record<string, unknown>;
    // Stored content is authoritative for every managed paragraph attr:
    // an attr missing from the next shape was cleared (e.g. the toolbar's
    // clear-formatting action) and must be deleted, not merged back.
    // Unmanaged attrs keep their current editor value.
    const managed = new Set([
      "textAlign",
      "blockType",
      "lineHeight",
      "listKind",
      "listStart",
      "spaceBeforePt",
      "spaceAfterPt",
      "fontSizePt",
      "fontFamily",
      "fontColor",
      "indentFirstLineMm",
      "indentHangingMm",
      "indentLeftMm",
      "indentRightMm",
      "tabStops",
    ]);
    const merged: Record<string, unknown> = { ...nextAttrs };
    for (const [key, value] of Object.entries(
      node.attrs as Record<string, unknown>
    )) {
      if (!managed.has(key) && !(key in merged)) merged[key] = value;
    }
    for (const key of Object.keys(merged)) {
      if (merged[key] == null) delete merged[key];
    }
    tr.setNodeMarkup(offset, null, merged, node.marks);
  });
  // closeHistory forces this transaction into its own undo group even when
  // toolbar actions follow each other within the 500ms grouping window.
  return closeHistory(tr);
}

/**
 * Word-style image attrs: widthPercent (10-100), align and caption persist
 * in the stored JSON beside src/alt/title. Rendered as data-* attributes so
 * the print clone resolves identical geometry via wordEditor.css.
 */
const ImageObjectAttributes = Extension.create({
  name: "documentImageObjectAttributes",

  addGlobalAttributes() {
    return [
      {
        types: ["image"],
        attributes: {
          widthPercent: {
            default: null,
            parseHTML: (element: HTMLElement) => {
              const value = element.getAttribute("data-width-percent");
              const parsed = value === null ? NaN : Number(value);
              return Number.isFinite(parsed) && parsed >= 10 && parsed <= 100
                ? parsed
                : null;
            },
            renderHTML: attributes =>
              typeof attributes.widthPercent === "number"
                ? { "data-width-percent": String(attributes.widthPercent) }
                : {},
          },
          align: {
            default: null,
            parseHTML: (element: HTMLElement) => {
              const value = element.getAttribute("data-align");
              return value === "right" || value === "center" || value === "left"
                ? value
                : null;
            },
            renderHTML: attributes =>
              attributes.align
                ? { "data-align": String(attributes.align) }
                : {},
          },
          caption: {
            default: null,
            parseHTML: (element: HTMLElement) => {
              const value = element.getAttribute("data-caption");
              return value && value.length <= 500 ? value : null;
            },
            renderHTML: attributes =>
              attributes.caption
                ? { "data-caption": String(attributes.caption) }
                : {},
          },
        },
      },
    ];
  },

  addProseMirrorPlugins() {
    const key = new PluginKey("documentImageObjectHandles");
    return [
      new Plugin({
        key,
        props: {
          decorations(state) {
            const decorations: Decoration[] = [];
            const selection = state.selection;
            const from = Math.min(selection.from, selection.to);
            state.doc.descendants((node, pos) => {
              if (node.type.name !== "image") return;
              const attrs = (node.attrs ?? {}) as Record<string, unknown>;
              const styleParts: string[] = [];
              const width =
                typeof attrs.widthPercent === "number" &&
                Number.isFinite(attrs.widthPercent)
                  ? Math.min(100, Math.max(10, attrs.widthPercent))
                  : null;
              if (width) styleParts.push(`--image-width:${width}%`);
              const align =
                attrs.align === "right" ||
                attrs.align === "center" ||
                attrs.align === "left"
                  ? attrs.align
                  : null;
              if (align) styleParts.push(`--image-align:${align}`);
              if (styleParts.length) {
                decorations.push(
                  Decoration.node(pos, pos + node.nodeSize, {
                    style: styleParts.join(";"),
                  })
                );
              }
              const selected = pos <= from && from <= pos + node.nodeSize;
              if (selected) {
                decorations.push(
                  Decoration.widget(
                    pos + node.nodeSize,
                    () => {
                      const handle = document.createElement("button");
                      handle.type = "button";
                      handle.className = "document-image-resize-handle";
                      handle.setAttribute(
                        "aria-label",
                        "تغيير حجم الصورة بالسحب"
                      );
                      handle.title = "اسحب لتغيير حجم الصورة";
                      handle.dataset.role = "image-resize-handle";
                      handle.dataset.imagePos = String(pos);
                      return handle;
                    },
                    { side: 1, key: `image-handle-${pos}` }
                  )
                );
              }
            });
            return DecorationSet.create(state.doc, decorations);
          },
        },
      }),
    ];
  },
});

/**
 * Cell shading: persist `background` (#RRGGBB) on table cells. TipTap's
 * cell schema does not declare it, so setCellAttribute alone would drop
 * the value on save; this global attribute round-trips it as a data-*
 * attribute and the preview/print layer reads the same stored value.
 */
const TableCellBackgroundAttributes = Extension.create({
  name: "documentTableCellBackground",
  addGlobalAttributes() {
    return [
      {
        types: ["tableCell", "tableHeader"],
        attributes: {
          background: {
            default: null,
            parseHTML: (element: HTMLElement) => {
              const value = element.getAttribute("data-cell-background");
              return value && /^#[0-9a-fA-F]{6}$/.test(value) ? value : null;
            },
            renderHTML: attributes =>
              typeof attributes.background === "string" &&
              /^#[0-9a-fA-F]{6}$/.test(attributes.background)
                ? { "data-cell-background": attributes.background }
                : {},
          },
        },
      },
    ];
  },
  addProseMirrorPlugins() {
    const key = new PluginKey("documentTableCellBackground");
    return [
      new Plugin({
        key,
        props: {
          decorations(state) {
            const decorations: Decoration[] = [];
            state.doc.descendants((node, pos) => {
              if (
                node.type.name !== "tableCell" &&
                node.type.name !== "tableHeader"
              )
                return;
              const value = (node.attrs as Record<string, unknown>).background;
              if (
                typeof value === "string" &&
                /^#[0-9a-fA-F]{6}$/.test(value)
              ) {
                decorations.push(
                  Decoration.node(pos, pos + node.nodeSize, {
                    style: `--cell-background:${value}`,
                  })
                );
              }
            });
            return DecorationSet.create(state.doc, decorations);
          },
        },
      }),
    ];
  },
});

const ParagraphLayoutAttributes = Extension.create({
  name: "documentParagraphLayoutAttributes",

  addGlobalAttributes() {
    return [
      {
        types: ["paragraph"],
        attributes: {
          textAlign: {
            default: null,
            parseHTML: element => element.getAttribute("data-text-align"),
            renderHTML: attributes =>
              attributes.textAlign
                ? { "data-text-align": attributes.textAlign }
                : {},
          },
          lineHeight: {
            default: null,
            parseHTML: element => element.getAttribute("data-line-height"),
            renderHTML: attributes =>
              attributes.lineHeight
                ? { "data-line-height": attributes.lineHeight }
                : {},
          },
          blockType: {
            default: null,
            parseHTML: element => element.getAttribute("data-block-type"),
            renderHTML: attributes =>
              attributes.blockType
                ? { "data-block-type": attributes.blockType }
                : {},
          },
          listKind: {
            default: null,
            parseHTML: element => element.getAttribute("data-list-kind"),
            renderHTML: attributes =>
              attributes.listKind
                ? { "data-list-kind": attributes.listKind }
                : {},
          },
          listStart: {
            default: null,
            parseHTML: (element: HTMLElement) => {
              const value = element.getAttribute("data-list-start");
              const parsed = value === null ? NaN : Number(value);
              return Number.isInteger(parsed) && parsed >= 1 ? parsed : null;
            },
            renderHTML: attributes =>
              typeof attributes.listStart === "number"
                ? { "data-list-start": String(attributes.listStart) }
                : {},
          },
          spaceBeforePt: {
            default: null,
            parseHTML: (element: HTMLElement) => {
              const value = element.getAttribute("data-space-before-pt");
              const parsed = value === null ? NaN : Number(value);
              return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
            },
            renderHTML: attributes =>
              typeof attributes.spaceBeforePt === "number"
                ? { "data-space-before-pt": String(attributes.spaceBeforePt) }
                : {},
          },
          spaceAfterPt: {
            default: null,
            parseHTML: (element: HTMLElement) => {
              const value = element.getAttribute("data-space-after-pt");
              const parsed = value === null ? NaN : Number(value);
              return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
            },
            renderHTML: attributes =>
              typeof attributes.spaceAfterPt === "number"
                ? { "data-space-after-pt": String(attributes.spaceAfterPt) }
                : {},
          },
          fontSizePt: {
            default: null,
            parseHTML: (element: HTMLElement) => {
              const value = element.getAttribute("data-font-size-pt");
              const parsed = value === null ? NaN : Number(value);
              return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
            },
            renderHTML: attributes =>
              typeof attributes.fontSizePt === "number"
                ? { "data-font-size-pt": String(attributes.fontSizePt) }
                : {},
          },
          fontColor: {
            default: null,
            parseHTML: element => element.getAttribute("data-font-color"),
            renderHTML: attributes =>
              attributes.fontColor
                ? { "data-font-color": attributes.fontColor }
                : {},
          },
          fontFamily: {
            default: null,
            parseHTML: (element: HTMLElement) => {
              const value = element.getAttribute("data-font-family");
              return value &&
                value.length >= 1 &&
                value.length <= 64 &&
                !/[<>"'`;{}]/.test(value)
                ? value
                : null;
            },
            renderHTML: attributes =>
              attributes.fontFamily
                ? { "data-font-family": String(attributes.fontFamily) }
                : {},
          },
          indentFirstLineMm: {
            default: null,
            parseHTML: (element: HTMLElement) => {
              const value = element.getAttribute("data-indent-first-line-mm");
              const parsed = value === null ? NaN : Number(value);
              return Number.isFinite(parsed) ? parsed : null;
            },
            renderHTML: attributes =>
              typeof attributes.indentFirstLineMm === "number"
                ? {
                    "data-indent-first-line-mm": String(
                      attributes.indentFirstLineMm
                    ),
                  }
                : {},
          },
          indentHangingMm: {
            default: null,
            parseHTML: (element: HTMLElement) => {
              const value = element.getAttribute("data-indent-hanging-mm");
              const parsed = value === null ? NaN : Number(value);
              return Number.isFinite(parsed) ? parsed : null;
            },
            renderHTML: attributes =>
              typeof attributes.indentHangingMm === "number"
                ? {
                    "data-indent-hanging-mm": String(
                      attributes.indentHangingMm
                    ),
                  }
                : {},
          },
          indentLeftMm: {
            default: null,
            parseHTML: (element: HTMLElement) => {
              const value = element.getAttribute("data-indent-left-mm");
              const parsed = value === null ? NaN : Number(value);
              return Number.isFinite(parsed) ? parsed : null;
            },
            renderHTML: attributes =>
              typeof attributes.indentLeftMm === "number"
                ? {
                    "data-indent-left-mm": String(attributes.indentLeftMm),
                  }
                : {},
          },
          indentRightMm: {
            default: null,
            parseHTML: (element: HTMLElement) => {
              const value = element.getAttribute("data-indent-right-mm");
              const parsed = value === null ? NaN : Number(value);
              return Number.isFinite(parsed) ? parsed : null;
            },
            renderHTML: attributes =>
              typeof attributes.indentRightMm === "number"
                ? {
                    "data-indent-right-mm": String(attributes.indentRightMm),
                  }
                : {},
          },
          tabStops: {
            default: null,
            parseHTML: (element: HTMLElement) => {
              const value = element.getAttribute("data-tab-stops");
              if (!value) return null;
              try {
                const parsed = JSON.parse(value) as unknown;
                return Array.isArray(parsed) ? parsed : null;
              } catch {
                return null;
              }
            },
            renderHTML: attributes =>
              Array.isArray(attributes.tabStops) && attributes.tabStops.length
                ? {
                    "data-tab-stops": JSON.stringify(attributes.tabStops),
                  }
                : {},
          },
        },
      },
    ];
  },

  addProseMirrorPlugins() {
    const indentKey = new PluginKey("documentParagraphIndents");
    return [
      new Plugin({
        key: indentKey,
        props: {
          decorations(state) {
            const decorations: Decoration[] = [];
            state.doc.descendants((node, pos) => {
              if (node.type.name !== "paragraph") return;
              const attrs = (node.attrs ?? {}) as Record<string, unknown>;
              const styleParts: string[] = [];
              const mm = (value: unknown) =>
                typeof value === "number" && Number.isFinite(value)
                  ? `${value}mm`
                  : null;
              const left = mm(attrs.indentLeftMm);
              if (left) styleParts.push(`--indent-left:${left}`);
              const right = mm(attrs.indentRightMm);
              if (right) styleParts.push(`--indent-right:${right}`);
              const first = mm(attrs.indentFirstLineMm);
              if (first) styleParts.push(`--indent-first-line:${first}`);
              const hanging = mm(attrs.indentHangingMm);
              if (hanging) styleParts.push(`--indent-hanging:${hanging}`);
              const num = (value: unknown) =>
                typeof value === "number" && Number.isFinite(value)
                  ? String(value)
                  : null;
              const spaceBefore = num(attrs.spaceBeforePt);
              if (spaceBefore)
                styleParts.push(`--space-before-pt:${spaceBefore}`);
              const spaceAfter = num(attrs.spaceAfterPt);
              if (spaceAfter) styleParts.push(`--space-after-pt:${spaceAfter}`);
              const fontSize = num(attrs.fontSizePt);
              if (fontSize) styleParts.push(`--font-size-pt:${fontSize}`);
              if (
                typeof attrs.fontColor === "string" &&
                /^#[0-9a-fA-F]{6}$/.test(attrs.fontColor)
              )
                styleParts.push(`--font-color:${attrs.fontColor}`);
              if (
                typeof attrs.fontFamily === "string" &&
                attrs.fontFamily.length >= 1 &&
                attrs.fontFamily.length <= 64 &&
                !/[<>"'`;{}]/.test(attrs.fontFamily)
              )
                styleParts.push(
                  `--font-family:${attrs.fontFamily.replace(/"/g, "")}`
                );
              if (styleParts.length) {
                decorations.push(
                  Decoration.node(pos, pos + node.nodeSize, {
                    style: styleParts.join(";"),
                  })
                );
              }
            });
            return DecorationSet.create(state.doc, decorations);
          },
        },
      }),
    ];
  },
});

export default function PaginatedPlainTextEditor({
  content,
  text,
  onChange,
  editable,
  placeholder,
  containerClassName,
  textStyle,
  onCursorChange,
  onSelectionChange,
  onParagraphFormatChange,
  onMarksChange,
  onImageContextChange,
  onTableContextChange,
  onCommandRegister,
}: PaginatedPlainTextEditorProps) {
  const contentRef = useRef(content);
  const onChangeRef = useRef(onChange);
  const hasSynchronizedInitialContent = useRef(false);
  const applyingExternalSyncRef = useRef(false);
  const lineSpacing =
    Number(textStyle?.lineHeight) ||
    DEFAULT_PLATFORM_DOCUMENT_SETTINGS.documentLineSpacing;
  const editorStyle = {
    ...textStyle,
    ...documentLineBoxStyle(lineSpacing),
  } as React.CSSProperties;
  contentRef.current = content;
  onChangeRef.current = onChange;

  const editor = useEditor(
    {
      extensions: [
        StarterKit.configure({
          blockquote: false,
          bulletList: false,
          code: false,
          codeBlock: false,
          heading: false,
          horizontalRule: false,
          link: false,
          listItem: false,
          listKeymap: false,
          orderedList: false,
          underline: {},
        }),
        Table.configure({ resizable: true, handleWidth: 10 }),
        TableRow,
        TableHeader,
        TableCell,
        TableCellBackgroundAttributes,
        Image.configure({ inline: false, allowBase64: true }),
        ImageObjectAttributes,
        ParagraphLayoutAttributes,
        Placeholder.configure({ placeholder }),
        DocumentPagePagination,
      ],
      content: editorDocumentFromContent(content, text),
      editable,
      immediatelyRender: false,
      editorProps: {
        attributes: {
          class: "document-editor-input document-page-aware-input",
          dir: "rtl",
          "aria-label": "نص الوثيقة",
          "aria-readonly": editable ? "false" : "true",
        },
        handleClickOn(view, pos) {
          const node = view.state.doc.nodeAt(pos);
          if (node?.type.name === "image") {
            view.dispatch(
              view.state.tr.setSelection(
                NodeSelection.create(view.state.doc, pos)
              )
            );
            view.focus();
            return true;
          }
          return false;
        },
      },
      onSelectionUpdate: ({ editor: currentEditor }) => {
        const selection = currentEditor.state.selection;
        const from = Math.min(selection.from, selection.to);
        const to = Math.max(selection.from, selection.to);
        const json = currentEditor.getJSON();
        const textOffset = textOffsetAtPosition(json, from);
        const textEnd = textOffsetAtPosition(json, to);
        onCursorChange?.(textOffset);
        onSelectionChange?.({ from: textOffset, to: textEnd });
        onParagraphFormatChange?.(paragraphFormattingAt(json, textOffset));
        const marks = new Set<string>();
        for (const name of ["bold", "italic", "underline", "strike"] as const) {
          if (currentEditor.isActive(name)) marks.add(name);
        }
        onMarksChange?.(marks);
        onImageContextChange?.(imageContextAt(currentEditor, json));
        onTableContextChange?.(tableContextAt(currentEditor));
      },
      onUpdate: ({ editor: currentEditor }) => {
        // Report cursor/paragraph/marks for the Word toolbar even when the
        // text itself is unchanged (selection-only moves).
        const selection = currentEditor.state.selection;
        const from = Math.min(selection.from, selection.to);
        const to = Math.max(selection.from, selection.to);
        const json = currentEditor.getJSON();
        const textOffset = textOffsetAtPosition(json, from);
        const textEnd = textOffsetAtPosition(json, to);
        onCursorChange?.(textOffset);
        onSelectionChange?.({ from: textOffset, to: textEnd });
        onParagraphFormatChange?.(paragraphFormattingAt(json, textOffset));
        const marks = new Set<string>();
        for (const name of ["bold", "italic", "underline", "strike"] as const) {
          if (currentEditor.isActive(name)) marks.add(name);
        }
        onMarksChange?.(marks);
        onImageContextChange?.(imageContextAt(currentEditor, json));
        onTableContextChange?.(tableContextAt(currentEditor));
        // The initial content sync (and every attribute sync below) must
        // not become an undo step: the user cannot "undo" the document
        // they just opened, and toolbar formats must stay single steps.
        if (
          !hasSynchronizedInitialContent.current ||
          applyingExternalSyncRef.current
        )
          return;
        const currentText = editorTextFromJson(currentEditor.getJSON());
        const previous = contentRef.current;
        // StarterKit serializes unset paragraph attrs as explicit nulls in
        // getJSON(), while stored content omits them. Normalize null-valued
        // attrs away before comparing/reporting so plain paragraphs stay on
        // the editable path after the first keystroke instead of flipping
        // the whole editor into the read-only preview.
        const normalizedEditorJson = normalizeNullParagraphAttrs(
          currentEditor.getJSON()
        );
        // Compare normalized shapes on BOTH sides. The raw stored content
        // may omit null attrs (and may legitimately be longer than the
        // editor's display content, e.g. a structural leading paragraph
        // hidden below a separate recipient line). Comparing raw `previous`
        // against normalized editor JSON made the very first selection
        // update look like a real edit, so the shortened display content
        // was written back over the stored document and the opening
        // structural paragraph was lost. Normalizing `previous` too keeps
        // serialization differences from masquerading as edits, while true
        // attribute-only changes (image/table attrs) still differ after
        // normalization and fall through to the report below.
        const normalizedPrevious =
          previous.type === "doc" && Array.isArray(previous.content)
            ? normalizeNullParagraphAttrs(previous as JSONContent)
            : previous;
        const normalizedCurrentText = editorTextFromJson(normalizedEditorJson);
        const previousText =
          previous.type === "legacy-text" && typeof previous.text === "string"
            ? previous.text
            : editablePlainText(previous);
        if (previousText === null || previousText === normalizedCurrentText)
          // Attribute-only edits (image width/align/caption, cell shading)
          // keep the same plain text. Only skip when the normalized JSON
          // is also identical; otherwise fall through so the change is
          // reported to the parent instead of being reverted by the
          // external sync effect.
          if (
            previousText !== null &&
            editorContentEquals(normalizedPrevious, normalizedEditorJson)
          )
            return;
        if (previous.type === "legacy-text") {
          onChangeRef.current({ ...previous, text: normalizedCurrentText });
          return;
        }
        // Guard against an update loop: only report when the editor JSON
        // actually differs from the content prop. Without this check,
        // normalization differences (e.g. empty attrs added by StarterKit)
        // make every keystroke look like a change, re-render the parent,
        // and reset the editor content while typing.
        if (editorContentEquals(normalizedPrevious, normalizedEditorJson))
          return;
        // Preserve inline marks (bold/italic/underline/strike) stored in the
        // editor JSON; plain-text reconstruction would silently drop them.
        onChangeRef.current(normalizedEditorJson as EditorContentValue);
      },
    },
    []
  );

  useEffect(() => {
    if (!editor) return;
    const currentText = editorTextFromJson(editor.getJSON());
    // Attribute-only changes (Word toolbar alignment/list/font) keep the
    // same plain text, so comparing text alone would silently drop them.
    // Compare the normalized JSON shape as well and re-apply content when
    // either differs, preserving the caret position across the update.
    const normalizedCurrent = JSON.stringify(
      normalizeNullParagraphAttrs(editor.getJSON())
    );
    const nextDocument = editorDocumentFromContent(content, text);
    const normalizedNext = JSON.stringify(
      normalizeNullParagraphAttrs(nextDocument)
    );
    if (currentText === text && normalizedCurrent !== normalizedNext) {
      // Attribute-only external change: apply paragraph attrs as real
      // history-isolated transactions so each toolbar format undoes alone.
      const transaction = paragraphAttributesTransaction(
        editor.state,
        normalizeNullParagraphAttrs(nextDocument)
      );
      if (transaction) {
        applyingExternalSyncRef.current = true;
        try {
          editor.view.dispatch(transaction);
        } finally {
          applyingExternalSyncRef.current = false;
        }
        hasSynchronizedInitialContent.current = true;
        return;
      }
    }
    if (currentText !== text || normalizedCurrent !== normalizedNext) {
      const selection = editor.state.selection;
      applyingExternalSyncRef.current = true;
      try {
        editor.commands.setContent(nextDocument, { emitUpdate: false });
      } finally {
        applyingExternalSyncRef.current = false;
      }
      try {
        editor.commands.setTextSelection({
          from: selection.from,
          to: selection.to,
        });
      } catch {
        // Caret restore is best-effort; a clamped selection is acceptable.
      }
    }
    hasSynchronizedInitialContent.current = true;
  }, [content, editor, text]);

  useEffect(() => {
    editor?.setEditable(editable);
  }, [editable, editor]);

  // Word corner grips: one pointer listener drives mouse/touch/pen drags.
  useEffect(() => {
    if (!editor) return;
    installImageResizeHandles(editor as never);
  }, [editor]);

  useEffect(() => {
    if (!editor) return;
    onCommandRegister?.(mark => {
      if (mark === "insertTable") {
        editor
          .chain()
          .focus()
          .insertTable({ rows: 3, cols: 3, withHeaderRow: true })
          .run();
        return;
      }
      if (mark === "insertImage") {
        const input = document.createElement("input");
        input.type = "file";
        input.accept = "image/png,image/jpeg,image/webp,image/gif";
        input.onchange = () => {
          const file = input.files?.[0];
          if (!file || file.size > 2_000_000) return;
          const reader = new FileReader();
          reader.onload = () => {
            const src = String(reader.result ?? "");
            if (src.startsWith("data:image/"))
              editor.chain().focus().setImage({ src, alt: file.name }).run();
          };
          reader.readAsDataURL(file);
        };
        input.click();
        return;
      }
      if (mark !== null && typeof mark === "object") {
        const runImageCommand = (patch: Record<string, unknown>) => {
          const state = editor.state;
          const selection = state.selection;
          const from = Math.min(selection.from, selection.to);
          let pos = -1;
          state.doc.descendants((node, nodePos) => {
            if (
              pos < 0 &&
              node.type.name === "image" &&
              nodePos <= from &&
              from <= nodePos + node.nodeSize
            )
              pos = nodePos;
            return pos < 0;
          });
          if (pos < 0) return;
          const node = state.doc.nodeAt(pos);
          if (!node) return;
          const attrs = { ...node.attrs, ...patch } as Record<string, unknown>;
          for (const key of Object.keys(attrs)) {
            if (attrs[key] == null) delete attrs[key];
          }
          editor.view.dispatch(state.tr.setNodeMarkup(pos, undefined, attrs));
        };
        switch (mark.type) {
          case "setImageSize":
            runImageCommand({
              widthPercent: Math.min(
                100,
                Math.max(10, Math.round(mark.widthPercent))
              ),
            });
            return;
          case "setImageAlign":
            runImageCommand({ align: mark.align });
            return;
          case "setImageAlt":
            runImageCommand({ alt: mark.alt.slice(0, 500) });
            return;
          case "setImageCaption":
            runImageCommand({
              caption: mark.caption.trim() ? mark.caption.slice(0, 500) : null,
            });
            return;
          case "deleteImage": {
            const state = editor.state;
            const selection = state.selection;
            const from = Math.min(selection.from, selection.to);
            let pos = -1;
            state.doc.descendants((node, nodePos) => {
              if (
                pos < 0 &&
                node.type.name === "image" &&
                nodePos <= from &&
                from <= nodePos + node.nodeSize
              )
                pos = nodePos;
              return pos < 0;
            });
            if (pos >= 0) editor.view.dispatch(state.tr.delete(pos, pos + 1));
            return;
          }
          case "replaceImage": {
            const input = document.createElement("input");
            input.type = "file";
            input.accept = "image/png,image/jpeg,image/webp,image/gif";
            input.onchange = () => {
              const file = input.files?.[0];
              if (!file || file.size > 2_000_000) return;
              const reader = new FileReader();
              reader.onload = () => {
                const src = String(reader.result ?? "");
                if (src.startsWith("data:image/"))
                  runImageCommand({ src, alt: file.name });
              };
              reader.readAsDataURL(file);
            };
            input.click();
            return;
          }
          case "addRowBefore":
            editor.chain().focus().addRowBefore().run();
            return;
          case "addRowAfter":
            editor.chain().focus().addRowAfter().run();
            return;
          case "addColumnBefore":
            editor.chain().focus().addColumnBefore().run();
            return;
          case "addColumnAfter":
            editor.chain().focus().addColumnAfter().run();
            return;
          case "deleteRow":
            editor.chain().focus().deleteRow().run();
            return;
          case "deleteColumn":
            editor.chain().focus().deleteColumn().run();
            return;
          case "deleteTable":
            editor.chain().focus().deleteTable().run();
            return;
          case "toggleHeaderRow":
            editor.chain().focus().toggleHeaderRow().run();
            return;
          case "mergeCells":
            editor.chain().focus().mergeCells().run();
            return;
          case "splitCell":
            editor.chain().focus().splitCell().run();
            return;
          case "setCellBackground":
            editor
              .chain()
              .focus()
              .setCellAttribute(
                "background",
                mark.background && /^#[0-9a-fA-F]{6}$/.test(mark.background)
                  ? mark.background
                  : null
              )
              .run();
            return;
        }
        return;
      }
      const chain = editor.chain().focus();
      if (mark === "bold") chain.toggleBold();
      else if (mark === "italic") chain.toggleItalic();
      else if (mark === "underline") chain.toggleUnderline();
      else if (mark === "strike") chain.toggleStrike();
      else if (mark === "undo") chain.undo();
      else if (mark === "redo") chain.redo();
      else if (mark === "clearFormatting") chain.unsetAllMarks();
      chain.run();
    });
    return () => onCommandRegister?.(null);
  }, [editor, onCommandRegister]);

  return (
    <div
      className={`document-plain-editor rounded-xl border border-border bg-transparent ${containerClassName}`}
      data-document-editor-engine="paginated-prosemirror"
      dir="rtl"
    >
      <EditorContent
        editor={editor}
        className="document-page-aware-surface"
        style={editorStyle}
      />
    </div>
  );
}
