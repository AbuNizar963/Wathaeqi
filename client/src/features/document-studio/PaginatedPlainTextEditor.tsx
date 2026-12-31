import { Extension, type JSONContent } from "@tiptap/core";
import { Placeholder } from "@tiptap/extension-placeholder";
import { EditorContent, useEditor } from "@tiptap/react";
import { StarterKit } from "@tiptap/starter-kit";
import { useEffect, useRef } from "react";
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
};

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
        },
      },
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
          bold: false,
          bulletList: false,
          code: false,
          codeBlock: false,
          heading: false,
          horizontalRule: false,
          italic: false,
          link: false,
          listItem: false,
          listKeymap: false,
          orderedList: false,
          strike: false,
          underline: false,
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
      onUpdate: ({ editor: currentEditor }) => {
        if (!hasSynchronizedInitialContent.current) return;
        const currentText = editorTextFromJson(currentEditor.getJSON());
        const previous = contentRef.current;
        const previousText =
          previous.type === "legacy-text" && typeof previous.text === "string"
            ? previous.text
            : editablePlainText(previous);
        if (previousText === null || previousText === currentText) return;
        if (previous.type === "legacy-text") {
          onChangeRef.current({ ...previous, text: currentText });
          return;
        }
        onChangeRef.current(
          updatePlainTextDocument(previous, currentText) as EditorContentValue
        );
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

  return (
    <div
      className={`document-plain-editor rounded-xl border border-slate-200 bg-transparent ${containerClassName}`}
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
