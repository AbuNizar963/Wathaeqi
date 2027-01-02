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
import { Plugin, PluginKey, type EditorState } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import { DEFAULT_PLATFORM_DOCUMENT_SETTINGS } from "@shared/features/platform-settings/platformDocumentSettings";
import { DocumentPagePagination } from "./documentEditorPagination";
import { documentLineBoxStyle } from "./documentTypography";
import {
  editablePlainText,
  updatePlainTextDocument,
} from "./documentEditorContent";

type EditorContentValue = Record<string, unknown>;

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
    const nextAttrs = (nextParagraphs[position]?.attrs ?? {}) as Record<
      string,
      unknown
    >;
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
    position += 1;
  });
  // closeHistory forces this transaction into its own undo group even when
  // toolbar actions follow each other within the 500ms grouping window.
  return closeHistory(tr);
}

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
        Table.configure({ resizable: false }),
        TableRow,
        TableHeader,
        TableCell,
        Image.configure({ inline: false, allowBase64: true }),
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
        const normalizedCurrentText = editorTextFromJson(normalizedEditorJson);
        const previousText =
          previous.type === "legacy-text" && typeof previous.text === "string"
            ? previous.text
            : editablePlainText(previous);
        if (previousText === null || previousText === normalizedCurrentText)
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
        if (JSON.stringify(previous) === JSON.stringify(normalizedEditorJson))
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
