import type { CSSProperties, ReactNode } from "react";
import { Textarea } from "@/components/ui/textarea";
import {
  editablePlainText,
  updatePlainTextDocument,
} from "./documentEditorContent";
import PaginatedPlainTextEditor from "./PaginatedPlainTextEditor";

type EditorContentValue = Record<string, unknown>;
const EDITOR_TEXTAREA_CLASS_NAME =
  "min-h-[570px] resize-none overflow-hidden rounded-none border-0 bg-transparent p-0 text-right text-[16px] leading-[2] shadow-none focus-visible:ring-0";

type DocumentEditorProps = {
  content: EditorContentValue;
  onChange: (content: EditorContentValue) => void;
  editable?: boolean;
  placeholder?: string;
  containerClassName?: string;
  textStyle?: CSSProperties;
};

function collectText(value: unknown): string {
  if (typeof value === "string") return value;
  if (Array.isArray(value)) return value.map(collectText).join("");
  if (!value || typeof value !== "object") return "";
  const node = value as Record<string, unknown>;
  if (node.type === "legacy-text" && typeof node.text === "string")
    return node.text;
  if (node.type === "legacy-html" && typeof node.html === "string") {
    // Server rendering has no DOM parser; retain the value as plain React text.
    if (typeof DOMParser === "undefined") return node.html;

    // Parse in an inert document and extract text nodes only.
    // DOMParser decodes entities once without inserting HTML into the live DOM.
    const parsed = new DOMParser().parseFromString(node.html, "text/html");
    const blockTags = new Set([
      "ADDRESS",
      "ARTICLE",
      "BLOCKQUOTE",
      "DD",
      "DIV",
      "DL",
      "DT",
      "H1",
      "H2",
      "H3",
      "H4",
      "H5",
      "H6",
      "LI",
      "OL",
      "P",
      "SECTION",
      "TABLE",
      "TR",
      "UL",
    ]);
    const extractText = (current: Node): string => {
      if (current.nodeType === Node.TEXT_NODE) {
        return current.nodeValue ?? "";
      }
      if (current.nodeType !== Node.ELEMENT_NODE) return "";

      const element = current as Element;
      if (element.tagName === "SCRIPT" || element.tagName === "STYLE") {
        return "";
      }
      if (element.tagName === "BR") return "\n";

      const text = Array.from(element.childNodes, extractText).join("");
      return blockTags.has(element.tagName) ? text + "\n" : text;
    };

    return extractText(parsed.body)
      .replace(/\n{3,}/g, "\n\n")
      .trim();
  }
  if (node.type === "text" && typeof node.text === "string") return node.text;
  const children = Array.isArray(node.content) ? node.content : [];
  return children
    .map(child => {
      const text = collectText(child);
      const childType =
        child && typeof child === "object"
          ? (child as Record<string, unknown>).type
          : undefined;
      return ["paragraph", "heading", "listItem"].includes(String(childType))
        ? `${text}\n`
        : text;
    })
    .join("")
    .replace(/\n{3,}/g, "\n\n")
    .replace(/\n+$/g, "");
}

function paragraphText(node: Record<string, unknown>): string {
  return collectText(node).replace(/\n+$/g, "");
}

function supportsFaithfulPrintPreview(content: EditorContentValue): boolean {
  if (content.type === "legacy-text") {
    return editablePlainText(content) !== null;
  }
  if (content.type !== "doc" || !Array.isArray(content.content)) return false;

  return content.content.every(rawNode => {
    if (!rawNode || typeof rawNode !== "object") return false;
    const node = rawNode as Record<string, unknown>;
    if (node.type !== "paragraph" && node.type !== "heading") return false;

    // The preview currently renders only these paragraph attributes. Treat
    // unknown attributes as unsupported instead of silently dropping styling.
    if (
      node.attrs !== undefined &&
      (node.attrs === null ||
        typeof node.attrs !== "object" ||
        Array.isArray(node.attrs))
    ) {
      return false;
    }
    const attrs = (node.attrs ?? {}) as Record<string, unknown>;
    if (
      Object.keys(attrs).some(
        key => !["blockType", "textAlign", "lineHeight"].includes(key)
      ) ||
      (attrs.blockType !== undefined &&
        attrs.blockType !== "paragraph" &&
        attrs.blockType !== "heading") ||
      (attrs.textAlign !== undefined &&
        !["right", "center", "left", "justify"].includes(
          String(attrs.textAlign)
        )) ||
      (attrs.lineHeight !== undefined &&
        !["normal", "relaxed", "loose"].includes(String(attrs.lineHeight)))
    ) {
      return false;
    }

    if (node.content === undefined) return true;
    if (!Array.isArray(node.content)) return false;

    return node.content.every(child => {
      if (!child || typeof child !== "object") return false;
      const textNode = child as Record<string, unknown>;
      // Inline marks (bold, italic, links, etc.) are not represented by the
      // current plain-text preview, so they must use the existing safe path.
      return (
        textNode.type === "text" &&
        typeof textNode.text === "string" &&
        (textNode.marks === undefined ||
          (Array.isArray(textNode.marks) && textNode.marks.length === 0)) &&
        textNode.attrs === undefined
      );
    });
  });
}

function resizeTextareaToContent(textarea: HTMLTextAreaElement | null) {
  if (!textarea) return;
  textarea.style.height = "auto";
  const minHeight = Number.parseFloat(
    window.getComputedStyle(textarea).minHeight
  );
  textarea.style.height = `${Math.max(
    textarea.scrollHeight,
    Number.isFinite(minHeight) ? minHeight : 0
  )}px`;
  textarea.style.overflowY = "hidden";
}

function autoResizeTextarea(textarea: HTMLTextAreaElement | null) {
  if (!textarea) return;

  const resizeToContent = () => resizeTextareaToContent(textarea);
  const getLayoutStyle = () => {
    const style = window.getComputedStyle(textarea);
    return [
      style.fontFamily,
      style.fontSize,
      style.fontWeight,
      style.lineHeight,
      style.paddingBlock,
    ].join("|");
  };

  resizeToContent();
  textarea.addEventListener("input", resizeToContent);
  let previousWidth = textarea.clientWidth;
  const resizeObserver =
    typeof ResizeObserver === "undefined"
      ? null
      : new ResizeObserver(() => {
          const width = textarea.clientWidth;
          if (width === previousWidth) return;
          previousWidth = width;
          resizeToContent();
        });
  resizeObserver?.observe(textarea.parentElement ?? textarea);

  let previousLayoutStyle = getLayoutStyle();
  const styleObserver =
    typeof MutationObserver === "undefined"
      ? null
      : new MutationObserver(() => {
          const layoutStyle = getLayoutStyle();
          if (layoutStyle === previousLayoutStyle) return;
          previousLayoutStyle = layoutStyle;
          resizeToContent();
        });
  styleObserver?.observe(textarea, {
    attributes: true,
    attributeFilter: ["style"],
  });

  const contentMirror = textarea.parentElement?.querySelector(
    ".document-editor-print-copy"
  );
  const contentObserver =
    typeof MutationObserver === "undefined"
      ? null
      : new MutationObserver(resizeToContent);
  if (contentMirror) {
    contentObserver?.observe(contentMirror, {
      childList: true,
      characterData: true,
      subtree: true,
    });
  }

  const fonts = typeof document === "undefined" ? undefined : document.fonts;
  let active = true;
  let fontResizeFrame: number | null = null;
  const resizeAfterFontChange = () => {
    if (!active) return;
    if (typeof window.requestAnimationFrame === "function") {
      if (fontResizeFrame !== null) {
        window.cancelAnimationFrame(fontResizeFrame);
      }
      fontResizeFrame = window.requestAnimationFrame(() => {
        fontResizeFrame = null;
        if (active) resizeToContent();
      });
    } else {
      resizeToContent();
    }
  };
  fonts?.addEventListener("loadingdone", resizeAfterFontChange);
  if (fonts) void fonts.ready.then(resizeAfterFontChange);

  return () => {
    active = false;
    fonts?.removeEventListener("loadingdone", resizeAfterFontChange);
    if (fontResizeFrame !== null) {
      window.cancelAnimationFrame(fontResizeFrame);
    }
    textarea.removeEventListener("input", resizeToContent);
    resizeObserver?.disconnect();
    styleObserver?.disconnect();
    contentObserver?.disconnect();
  };
}

function previewParagraphs(
  content: EditorContentValue,
  defaultLineHeight: number
): ReactNode {
  if (content.type !== "doc" || !Array.isArray(content.content)) return null;
  return content.content.map((rawNode, index) => {
    const node = rawNode as Record<string, unknown>;
    const attrs = (node.attrs ?? {}) as Record<string, unknown>;
    const isHeading = attrs.blockType === "heading";
    const align = String(attrs.textAlign ?? (isHeading ? "right" : "justify"));
    const lineHeight = String(attrs.lineHeight ?? "");
    return (
      <div
        key={index}
        className={
          isHeading
            ? "document-paragraph document-paragraph-heading"
            : "document-paragraph"
        }
        style={{
          textAlign: align as "right" | "center" | "left" | "justify",
          lineHeight:
            lineHeight === "loose"
              ? 2.25
              : lineHeight === "relaxed"
                ? 2
                : defaultLineHeight,
        }}
      >
        {isHeading ? (
          <strong>{paragraphText(node) || "\u00a0"}</strong>
        ) : (
          paragraphText(node) || "\u00a0"
        )}
      </div>
    );
  });
}

export default function DocumentEditor({
  content,
  onChange,
  editable = true,
  placeholder = "اكتب المحتوى هنا...",
  containerClassName = "",
  textStyle,
}: DocumentEditorProps) {
  const plainText = editablePlainText(content);
  const canEditText = editable && plainText !== null;
  const text = plainText ?? collectText(content);

  if (plainText !== null) {
    return (
      <PaginatedPlainTextEditor
        content={content}
        text={plainText}
        onChange={onChange}
        editable={editable}
        placeholder={placeholder}
        containerClassName={containerClassName}
        textStyle={textStyle}
      />
    );
  }

  return (
    <div
      className={`document-plain-editor rounded-xl border border-slate-200 bg-transparent ${containerClassName}`}
      data-document-editor-print-fidelity={
        supportsFaithfulPrintPreview(content) ? "structured-text" : "text-only"
      }
      dir="rtl"
      style={textStyle}
    >
      {editable && !canEditText ? (
        <p
          role="status"
          className="document-editor-warning mb-3 text-sm text-amber-800"
        >
          هذا المحتوى يتضمن تنسيقاً أو بيانات لا يدعم تحريرها المحرر النصي.
          تُعرض معاينة نصية فقط، ويبقى المحتوى الأصلي دون تحويله.
        </p>
      ) : null}
      {canEditText ? (
        <Textarea
          ref={autoResizeTextarea}
          value={text}
          onChange={event =>
            onChange(updatePlainTextDocument(content, event.target.value))
          }
          placeholder={placeholder}
          aria-label="نص الوثيقة"
          className={`document-editor-input ${EDITOR_TEXTAREA_CLASS_NAME}`}
          style={textStyle}
        />
      ) : null}
      {canEditText ? (
        <div
          tabIndex={-1}
          aria-hidden="true"
          className="document-editor-copy document-editor-print-copy p-0 text-right text-[16px] leading-[2]"
          style={textStyle}
        >
          {text}
        </div>
      ) : (
        <div
          className="document-editor-copy p-0 text-right text-[16px] leading-[2]"
          style={textStyle}
        >
          {content.type === "doc"
            ? previewParagraphs(
                content,
                typeof textStyle?.lineHeight === "number"
                  ? textStyle.lineHeight
                  : Number(textStyle?.lineHeight) || 1.15
              )
            : text}
        </div>
      )}
    </div>
  );
}
