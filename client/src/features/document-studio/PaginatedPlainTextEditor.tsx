import { Extension, type JSONContent } from "@tiptap/core";
import { Placeholder } from "@tiptap/extension-placeholder";
import { EditorContent, useEditor } from "@tiptap/react";
import { StarterKit } from "@tiptap/starter-kit";
import { useEffect, useRef } from "react";
import { Plugin, PluginKey } from "@tiptap/pm/state";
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
  onParagraphFormatChange?: (
    formatting: {
      textAlign?: "right" | "center" | "left" | "justify";
      blockType?: "paragraph" | "heading";
      lineHeight?: "normal" | "relaxed" | "loose";
    } | null
  ) => void;
  onMarksChange?: (marks: ReadonlySet<string>) => void;
  onCommandRegister?: (
    command: ((mark: "bold" | "italic" | "underline" | "strike") => void) | null
  ) => void;
};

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
      ] as const) {
        const value = attrs[key];
        if (typeof value === "number" && Number.isFinite(value))
          result[key] = value;
      }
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

export function editorTextFromJson(document: JSONContent): string {
  return (document.content ?? [])
    .map(node =>
      (node.content ?? [])
        .map(child =>
          child.type === "hardBreak"
            ? "\n"
            : typeof child.text === "string"
              ? child.text
              : ""
        )
        .join("")
    )
    .join("\n");
}

/** Drop null-valued paragraph attrs so getJSON() output matches stored content shape. */
function normalizeNullParagraphAttrs(document: JSONContent): JSONContent {
  return {
    ...document,
    content: (document.content ?? []).map(node => {
      if (!node.attrs || typeof node.attrs !== "object") return node;
      const attrs = Object.fromEntries(
        Object.entries(node.attrs).filter(([, value]) => value != null)
      );
      return Object.keys(attrs).length
        ? { ...node, attrs }
        : { type: node.type, content: node.content };
    }),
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
  onParagraphFormatChange,
  onMarksChange,
  onCommandRegister,
}: PaginatedPlainTextEditorProps) {
  const contentRef = useRef(content);
  const onChangeRef = useRef(onChange);
  const hasSynchronizedInitialContent = useRef(false);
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
        let textOffset = from;
        try {
          textOffset = currentEditor.state.doc.slice(0, from).content.size;
        } catch {
          textOffset = from;
        }
        onCursorChange?.(textOffset);
        onParagraphFormatChange?.(
          paragraphFormattingAt(currentEditor.getJSON(), textOffset)
        );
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
        let textOffset = 0;
        try {
          const before = currentEditor.state.doc.slice(0, from);
          textOffset = before.content.size;
        } catch {
          textOffset = from;
        }
        onCursorChange?.(textOffset);
        onParagraphFormatChange?.(
          paragraphFormattingAt(currentEditor.getJSON(), textOffset)
        );
        const marks = new Set<string>();
        for (const name of ["bold", "italic", "underline", "strike"] as const) {
          if (currentEditor.isActive(name)) marks.add(name);
        }
        onMarksChange?.(marks);
        if (!hasSynchronizedInitialContent.current) return;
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
    if (currentText !== text) {
      editor.commands.setContent(editorDocumentFromContent(content, text), {
        emitUpdate: false,
      });
    }
    hasSynchronizedInitialContent.current = true;
  }, [content, editor, text]);

  useEffect(() => {
    editor?.setEditable(editable);
  }, [editable, editor]);

  useEffect(() => {
    if (!editor) return;
    onCommandRegister?.(mark => {
      const chain = editor.chain().focus();
      if (mark === "bold") chain.toggleBold();
      else if (mark === "italic") chain.toggleItalic();
      else if (mark === "underline") chain.toggleUnderline();
      else chain.toggleStrike();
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
