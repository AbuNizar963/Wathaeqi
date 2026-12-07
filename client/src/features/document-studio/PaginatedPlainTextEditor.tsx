import { Extension, type JSONContent } from "@tiptap/core";
import { Placeholder } from "@tiptap/extension-placeholder";
import { EditorContent, useEditor } from "@tiptap/react";
import { StarterKit } from "@tiptap/starter-kit";
import { useEffect, useRef } from "react";
import { DocumentPagePagination } from "./documentEditorPagination";
import {
  getDottedGuideLetterSpacing,
  isDottedGuideLine,
} from "./documentDottedLineLayout";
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
    const currentText = editorTextFromJson(editor.getJSON());
    if (currentText !== text) {
      editor.commands.setContent(editorDocumentFromContent(content, text), {
        emitUpdate: false,
      });
    }
  }, [content, editor, text]);

  useEffect(() => {
    if (!editor) return;
    const root = editor.view.dom;
    const ownerDocument = root.ownerDocument;
    const applyDottedGuideLayout = () => {
      for (const paragraph of Array.from(root.querySelectorAll("p"))) {
        paragraph.style.removeProperty("letter-spacing");
        const value = paragraph.textContent ?? "";
        const dots = value.trim();
        if (!isDottedGuideLine(dots)) continue;

        const style = ownerDocument.defaultView?.getComputedStyle(paragraph);
        if (!style) continue;
        const range = ownerDocument.createRange();
        range.selectNodeContents(paragraph);
        const textWidth = range.getBoundingClientRect().width;
        range.detach();
        const padding =
          (Number.parseFloat(style.paddingLeft) || 0) +
          (Number.parseFloat(style.paddingRight) || 0);
        const availableWidth = paragraph.clientWidth - padding;
        const baseLetterSpacing =
          style.letterSpacing === "normal"
            ? 0
            : Number.parseFloat(style.letterSpacing) || 0;
        const letterSpacing = getDottedGuideLetterSpacing(
          textWidth,
          availableWidth,
          dots.length,
          baseLetterSpacing
        );
        if (letterSpacing !== null) {
          paragraph.style.letterSpacing = `${letterSpacing}px`;
        }
      }
    };

    applyDottedGuideLayout();
    const ResizeObserverConstructor = ownerDocument.defaultView?.ResizeObserver;
    const resizeObserver = ResizeObserverConstructor
      ? new ResizeObserverConstructor(applyDottedGuideLayout)
      : null;
    resizeObserver?.observe(root);
    const MutationObserverConstructor =
      ownerDocument.defaultView?.MutationObserver;
    const mutationObserver = MutationObserverConstructor
      ? new MutationObserverConstructor(applyDottedGuideLayout)
      : null;
    mutationObserver?.observe(root, {
      childList: true,
      characterData: true,
      subtree: true,
    });
    editor.on("update", applyDottedGuideLayout);
    root.addEventListener("input", applyDottedGuideLayout);
    const animationFrame = ownerDocument.defaultView?.requestAnimationFrame(
      applyDottedGuideLayout
    );
    void ownerDocument.fonts?.ready.then(applyDottedGuideLayout);

    return () => {
      resizeObserver?.disconnect();
      mutationObserver?.disconnect();
      editor.off("update", applyDottedGuideLayout);
      root.removeEventListener("input", applyDottedGuideLayout);
      if (animationFrame !== undefined) {
        ownerDocument.defaultView?.cancelAnimationFrame(animationFrame);
      }
    };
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
