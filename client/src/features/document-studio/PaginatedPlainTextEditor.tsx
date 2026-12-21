import { Extension, type JSONContent } from "@tiptap/core";
import { Placeholder } from "@tiptap/extension-placeholder";
import { EditorContent, useEditor } from "@tiptap/react";
import { StarterKit } from "@tiptap/starter-kit";
import { useEffect, useRef } from "react";
import { DocumentPagePagination } from "./documentEditorPagination";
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

function paragraphLayoutSignature(document: JSONContent): string {
  return JSON.stringify(
    (document.content ?? []).map(node => ({
      type: node.type,
      textAlign: node.attrs?.textAlign ?? null,
      lineHeight: node.attrs?.lineHeight ?? null,
      blockType: node.attrs?.blockType ?? null,
    }))
  );
}

/**
 * Compare the visible editor state with incoming plain-text content.
 * Text alone is insufficient: formatting can change while the words stay the
 * same, for example when a saved document is reloaded or a paragraph is styled.
 */
export function editorDocumentsMatch(
  current: JSONContent,
  incoming: JSONContent
): boolean {
  return (
    editorTextFromJson(current) === editorTextFromJson(incoming) &&
    paragraphLayoutSignature(current) === paragraphLayoutSignature(incoming)
  );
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
        const currentText = editorTextFromJson(currentEditor.getJSON());
        const previous = contentRef.current;
        if (previous.type === "legacy-text") {
          onChangeRef.current({ ...previous, text: currentText });
          return;
        }
        const previousText = editablePlainText(previous);
        if (previousText === null) return;
        onChangeRef.current(
          updatePlainTextDocument(previous, currentText) as EditorContentValue
        );
      },
    },
    []
  );

  useEffect(() => {
    if (!editor) return;
    const nextDocument = editorDocumentFromContent(content, text);
    if (!editorDocumentsMatch(editor.getJSON(), nextDocument)) {
      editor.commands.setContent(nextDocument, { emitUpdate: false });
    }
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
        style={textStyle}
      />
    </div>
  );
}
