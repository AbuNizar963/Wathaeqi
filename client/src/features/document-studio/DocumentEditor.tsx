import { createElement, type CSSProperties, type ReactNode } from "react";
import { DEFAULT_PLATFORM_DOCUMENT_SETTINGS } from "@shared/features/platform-settings/platformDocumentSettings";
import {
  editablePlainText,
  withoutOneLeadingEmptyParagraph,
} from "./documentEditorContent";
import {
  documentLineBoxStyle,
  documentParagraphStyle,
} from "./documentTypography";
import PaginatedPlainTextEditor from "./PaginatedPlainTextEditor";
import type {
  EditorImageContext,
  EditorObjectCommand,
  EditorTableContext,
} from "./PaginatedPlainTextEditor";

type EditorContentValue = Record<string, unknown>;

type DocumentEditorProps = {
  content: EditorContentValue;
  onChange: (content: EditorContentValue) => void;
  editable?: boolean;
  placeholder?: string;
  containerClassName?: string;
  hasSeparateRecipientLine?: boolean;
  textStyle?: CSSProperties;
  onCursorChange?: (position: number) => void;
  onSelectionChange?: (range: { from: number; to: number }) => void;
  onParagraphFormatChange?: (
    formatting: {
      textAlign?: "right" | "center" | "left" | "justify";
      blockType?: "paragraph" | "heading";
      lineHeight?: "normal" | "relaxed" | "loose";
    } | null
  ) => void;
  onMarksChange?: (marks: ReadonlySet<string>) => void;
  onImageContextChange?: (context: EditorImageContext | null) => void;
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

    // Parse in an inert document and extract text nodes only. Never insert
    // stored HTML into the live DOM, including in the print clone.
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
    const emptyParagraphTags = new Set([
      "H1",
      "H2",
      "H3",
      "H4",
      "H5",
      "H6",
      "LI",
      "P",
    ]);
    const isBlockNode = (current: Node) =>
      current.nodeType === Node.ELEMENT_NODE &&
      blockTags.has((current as Element).tagName);
    const extractText = (current: Node): string => {
      if (current.nodeType === Node.TEXT_NODE) return current.nodeValue ?? "";
      if (current.nodeType !== Node.ELEMENT_NODE) return "";
      const element = current as Element;
      if (element.tagName === "SCRIPT" || element.tagName === "STYLE")
        return "";
      if (element.tagName === "BR") return "\n";
      const isBlock = blockTags.has(element.tagName);
      const children = Array.from(element.childNodes);
      let text = "";
      children.forEach((child, index) => {
        const childIsBlock = isBlockNode(child);
        const formattingWhitespace =
          isBlock &&
          !emptyParagraphTags.has(element.tagName) &&
          child.nodeType === Node.TEXT_NODE &&
          !(child.nodeValue ?? "").trim() &&
          (index === 0 ||
            index === children.length - 1 ||
            (children[index - 1] !== undefined &&
              isBlockNode(children[index - 1])) ||
            (children[index + 1] !== undefined &&
              isBlockNode(children[index + 1])));
        if (formattingWhitespace) return;
        if (childIsBlock && text && !text.endsWith("\n")) text += "\n";
        text += extractText(child);
      });
      if (!isBlock) return text;
      if (!text.trim() && emptyParagraphTags.has(element.tagName)) return "\n";
      return text && !text.endsWith("\n") ? `${text}\n` : text;
    };
    // Keep intentional blank paragraphs intact; block-boundary handling above
    // already prevents nested wrappers from creating duplicate separators.
    return extractText(parsed.body).trim();
  }
  if (node.type === "hardBreak") return "\n";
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

function isRecord(value: unknown): value is EditorContentValue {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

const INLINE_MARK_TAGS = {
  bold: "strong",
  italic: "em",
  underline: "u",
  strike: "s",
  code: "code",
  subscript: "sub",
  superscript: "sup",
} as const;

/**
 * This renderer accepts only formatting it actually reproduces. Unknown nodes,
 * attributes, links and media still take the safe text-only path and cannot be
 * exported as a supposedly faithful vector PDF. Stored JSON is never rewritten.
 */
function supportsFaithfulPrintPreview(content: EditorContentValue): boolean {
  const hasOnlyKeys = (node: EditorContentValue, keys: string[]) =>
    Object.keys(node).every(key => keys.includes(key));
  const validInline = (raw: unknown): boolean => {
    if (!isRecord(raw)) return false;
    if (raw.type === "hardBreak") return hasOnlyKeys(raw, ["type"]);
    if (
      raw.type !== "text" ||
      typeof raw.text !== "string" ||
      !hasOnlyKeys(raw, ["type", "text", "marks"])
    )
      return false;
    return (
      raw.marks === undefined ||
      (Array.isArray(raw.marks) &&
        raw.marks.every(
          mark =>
            isRecord(mark) &&
            typeof mark.type === "string" &&
            Object.hasOwn(INLINE_MARK_TAGS, mark.type) &&
            hasOnlyKeys(mark, ["type"])
        ))
    );
  };
  const validBlock = (raw: unknown): boolean => {
    if (!isRecord(raw) || !hasOnlyKeys(raw, ["type", "attrs", "content"]))
      return false;
    if (raw.content !== undefined && !Array.isArray(raw.content)) return false;
    if (raw.attrs !== undefined && !isRecord(raw.attrs)) return false;
    const children = (raw.content ?? []) as unknown[];
    const attrs = (raw.attrs ?? {}) as EditorContentValue;
    if (raw.type === "paragraph" || raw.type === "heading") {
      if (
        !hasOnlyKeys(attrs, [
          "blockType",
          "textAlign",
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
          ...(raw.type === "heading" ? ["level"] : []),
        ])
      )
        return false;
      if (
        attrs.blockType !== undefined &&
        !["paragraph", "heading"].includes(String(attrs.blockType))
      )
        return false;
      if (
        attrs.listKind !== undefined &&
        !["bullet", "ordered"].includes(String(attrs.listKind))
      )
        return false;
      if (
        attrs.listStart !== undefined &&
        (!Number.isInteger(attrs.listStart) ||
          Number(attrs.listStart) < 1 ||
          Number(attrs.listStart) > 999)
      )
        return false;
      for (const key of ["spaceBeforePt", "spaceAfterPt"] as const) {
        if (
          attrs[key] !== undefined &&
          (typeof attrs[key] !== "number" ||
            !Number.isFinite(attrs[key]) ||
            Number(attrs[key]) < 0 ||
            Number(attrs[key]) > 72)
        )
          return false;
      }
      if (
        attrs.fontSizePt !== undefined &&
        (typeof attrs.fontSizePt !== "number" ||
          !Number.isFinite(attrs.fontSizePt) ||
          Number(attrs.fontSizePt) < 8 ||
          Number(attrs.fontSizePt) > 72)
      )
        return false;
      if (
        attrs.fontColor !== undefined &&
        (typeof attrs.fontColor !== "string" ||
          !/^#[0-9a-fA-F]{6}$/.test(String(attrs.fontColor)))
      )
        return false;
      if (
        attrs.fontFamily !== undefined &&
        (typeof attrs.fontFamily !== "string" ||
          attrs.fontFamily.length < 1 ||
          attrs.fontFamily.length > 64 ||
          /[<>"'`;{}]/.test(String(attrs.fontFamily)))
      )
        return false;
      for (const key of [
        "indentFirstLineMm",
        "indentHangingMm",
        "indentLeftMm",
        "indentRightMm",
      ] as const) {
        if (
          attrs[key] !== undefined &&
          (typeof attrs[key] !== "number" ||
            !Number.isFinite(attrs[key]) ||
            Number(attrs[key]) < -50 ||
            Number(attrs[key]) > 50)
        )
          return false;
      }
      if (
        attrs.tabStops !== undefined &&
        !(
          Array.isArray(attrs.tabStops) &&
          attrs.tabStops.every(
            stop =>
              isRecord(stop) &&
              hasOnlyKeys(stop, ["positionMm", "align"]) &&
              typeof stop.positionMm === "number" &&
              Number.isFinite(stop.positionMm) &&
              stop.positionMm >= -50 &&
              stop.positionMm <= 200 &&
              ["left", "center", "right", "decimal"].includes(
                String(stop.align)
              )
          )
        )
      )
        return false;
      if (
        attrs.textAlign !== undefined &&
        !["right", "center", "left", "justify"].includes(
          String(attrs.textAlign)
        )
      )
        return false;
      // Retain legacy paragraph settings in storage; the selected document-wide
      // line-height now governs every rendered paragraph, including headings.
      if (
        attrs.lineHeight !== undefined &&
        !["normal", "relaxed", "loose"].includes(String(attrs.lineHeight))
      )
        return false;
      if (
        attrs.level !== undefined &&
        (!Number.isInteger(attrs.level) ||
          Number(attrs.level) < 1 ||
          Number(attrs.level) > 6)
      )
        return false;
      return children.every(validInline);
    }
    if (raw.type === "bulletList" || raw.type === "orderedList") {
      if (!hasOnlyKeys(attrs, raw.type === "orderedList" ? ["start"] : []))
        return false;
      if (
        attrs.start !== undefined &&
        (!Number.isSafeInteger(attrs.start) || Number(attrs.start) < 1)
      )
        return false;
      return (
        children.length > 0 &&
        children.every(
          child =>
            isRecord(child) && child.type === "listItem" && validBlock(child)
        )
      );
    }
    if (raw.type === "listItem" || raw.type === "blockquote") {
      return (
        hasOnlyKeys(attrs, []) &&
        children.length > 0 &&
        children.every(
          child =>
            isRecord(child) &&
            [
              "paragraph",
              "heading",
              "bulletList",
              "orderedList",
              "blockquote",
            ].includes(String(child.type)) &&
            validBlock(child)
        )
      );
    }
    if (raw.type === "table") {
      return (
        hasOnlyKeys(attrs, []) &&
        children.length > 0 &&
        children.every(
          child =>
            isRecord(child) && child.type === "tableRow" && validBlock(child)
        )
      );
    }
    if (raw.type === "tableRow") {
      return (
        hasOnlyKeys(attrs, []) &&
        children.length > 0 &&
        children.every(
          child =>
            isRecord(child) &&
            (child.type === "tableCell" || child.type === "tableHeader") &&
            validBlock(child)
        )
      );
    }
    if (raw.type === "tableCell" || raw.type === "tableHeader") {
      const cellAttrs = attrs as EditorContentValue;
      return (
        hasOnlyKeys(cellAttrs, [
          "colspan",
          "rowspan",
          "colwidth",
          "background",
        ]) &&
        (cellAttrs.colspan === undefined ||
          (Number.isInteger(cellAttrs.colspan) &&
            Number(cellAttrs.colspan) >= 1)) &&
        (cellAttrs.rowspan === undefined ||
          (Number.isInteger(cellAttrs.rowspan) &&
            Number(cellAttrs.rowspan) >= 1)) &&
        (cellAttrs.background === undefined ||
          cellAttrs.background === null ||
          (typeof cellAttrs.background === "string" &&
            /^#[0-9a-fA-F]{6}$/.test(cellAttrs.background))) &&
        children.every(child => isRecord(child) && validBlock(child))
      );
    }
    if (raw.type === "image") {
      const imgAttrs = attrs as EditorContentValue;
      return (
        hasOnlyKeys(imgAttrs, [
          "src",
          "alt",
          "title",
          "widthPercent",
          "align",
          "caption",
        ]) &&
        typeof imgAttrs.src === "string" &&
        (String(imgAttrs.src).startsWith("data:image/") ||
          String(imgAttrs.src).startsWith("https://") ||
          String(imgAttrs.src).startsWith("http://")) &&
        String(imgAttrs.src).length <= 3000000 &&
        (imgAttrs.widthPercent === undefined ||
          imgAttrs.widthPercent === null ||
          (typeof imgAttrs.widthPercent === "number" &&
            Number.isFinite(imgAttrs.widthPercent) &&
            imgAttrs.widthPercent >= 10 &&
            imgAttrs.widthPercent <= 100)) &&
        (imgAttrs.align === undefined ||
          imgAttrs.align === null ||
          ["right", "center", "left"].includes(String(imgAttrs.align))) &&
        (imgAttrs.caption === undefined ||
          imgAttrs.caption === null ||
          (typeof imgAttrs.caption === "string" &&
            imgAttrs.caption.length <= 500))
      );
    }
    return false;
  };
  return (
    content.type === "doc" &&
    hasOnlyKeys(content, ["type", "content"]) &&
    Array.isArray(content.content) &&
    content.content.every(
      node => isRecord(node) && node.type !== "listItem" && validBlock(node)
    )
  );
}

function previewBlocks(
  content: EditorContentValue,
  lineSpacing: number
): ReactNode {
  const lineStyle = documentLineBoxStyle(lineSpacing);
  const renderInline = (raw: unknown, index: number): ReactNode => {
    const node = raw as EditorContentValue;
    if (node.type === "hardBreak") return <br key={index} />;
    let result: ReactNode = String(node.text ?? "");
    for (const rawMark of (node.marks ?? []) as EditorContentValue[]) {
      const tag =
        INLINE_MARK_TAGS[rawMark.type as keyof typeof INLINE_MARK_TAGS];
      result = createElement(tag, null, result);
    }
    return <span key={index}>{result}</span>;
  };
  const renderBlock = (raw: unknown, index: number): ReactNode => {
    const node = raw as EditorContentValue;
    const attrs = (node.attrs ?? {}) as EditorContentValue;
    const children = (node.content ?? []) as unknown[];
    if (node.type === "paragraph" || node.type === "heading") {
      const isHeading =
        node.type === "heading" || attrs.blockType === "heading";
      const headingFontSizeScale = isHeading ? 1.18 : 1;
      const tag = node.type === "heading" ? `h${attrs.level ?? 2}` : "p";
      const numAttr = (key: string): number | undefined => {
        const value = attrs[key];
        return typeof value === "number" && Number.isFinite(value)
          ? value
          : undefined;
      };
      const listKind =
        attrs.listKind === "bullet" || attrs.listKind === "ordered"
          ? (attrs.listKind as string)
          : undefined;
      const fontSizePt = numAttr("fontSizePt");
      const fontColor =
        typeof attrs.fontColor === "string" &&
        /^#[0-9a-fA-F]{6}$/.test(attrs.fontColor)
          ? attrs.fontColor
          : undefined;
      const fontFamily =
        typeof attrs.fontFamily === "string" &&
        attrs.fontFamily.length >= 1 &&
        attrs.fontFamily.length <= 64 &&
        !/[<>"'`;{}]/.test(attrs.fontFamily)
          ? attrs.fontFamily
          : undefined;
      return createElement(
        tag,
        {
          key: index,
          className: isHeading
            ? "document-paragraph document-paragraph-heading"
            : "document-paragraph",
          style: {
            ...documentParagraphStyle(lineSpacing, headingFontSizeScale),
            textAlign: attrs.textAlign ?? (isHeading ? "right" : "justify"),
            ...(numAttr("indentLeftMm") !== undefined
              ? { marginInlineStart: `${numAttr("indentLeftMm")}mm` }
              : {}),
            ...(numAttr("indentRightMm") !== undefined
              ? { marginInlineEnd: `${numAttr("indentRightMm")}mm` }
              : {}),
            ...(numAttr("indentFirstLineMm") !== undefined
              ? { textIndent: `${numAttr("indentFirstLineMm")}mm` }
              : {}),
            ...(numAttr("spaceBeforePt") !== undefined
              ? {
                  marginBlockStart: `${(Number(numAttr("spaceBeforePt")) * 25.4) / 72}mm`,
                }
              : {}),
            ...(numAttr("spaceAfterPt") !== undefined
              ? {
                  marginBlockEnd: `${(Number(numAttr("spaceAfterPt")) * 25.4) / 72}mm`,
                }
              : {}),
            ...(fontSizePt !== undefined
              ? { fontSize: `${(fontSizePt * 25.4) / 72}mm` }
              : {}),
            ...(fontFamily ? { fontFamily } : {}),
            ...(fontColor ? { color: fontColor } : {}),
            ...(listKind === "bullet"
              ? {
                  paddingInlineStart: "1.5em",
                  listStyleType: "disc" as const,
                }
              : {}),
            ...(listKind === "ordered"
              ? {
                  paddingInlineStart: "1.9em",
                  listStyleType: "decimal" as const,
                }
              : {}),
            ...(isHeading
              ? { fontWeight: 700, fontSize: `${headingFontSizeScale}em` }
              : {}),
          },
          ...(listKind ? { "data-list-kind": listKind } : {}),
          ...(fontFamily ? { "data-font-family": fontFamily } : {}),
          ...(attrs.textAlign ? { "data-text-align": attrs.textAlign } : {}),
        },
        children.length ? children.map(renderInline) : "\u00a0"
      );
    }
    if (node.type === "bulletList" || node.type === "orderedList") {
      return createElement(
        node.type === "bulletList" ? "ul" : "ol",
        {
          key: index,
          ...(node.type === "orderedList" ? { start: attrs.start ?? 1 } : {}),
          style: {
            ...lineStyle,
            paddingBlock: 0,
            paddingInlineStart: "1.5em",
            listStyleType: node.type === "bulletList" ? "disc" : "decimal",
          },
        },
        children.map(renderBlock)
      );
    }
    if (node.type === "table") {
      return createElement(
        "table",
        {
          key: index,
          style: {
            ...lineStyle,
            width: "100%",
            borderCollapse: "collapse",
            marginBlock: "0.4em",
          },
        },
        createElement(
          "tbody",
          null,
          children.map((rowRaw, rowIndex) => {
            const row = rowRaw as EditorContentValue;
            const cells = (row.content ?? []) as unknown[];
            return createElement(
              "tr",
              { key: rowIndex },
              cells.map((cellRaw, cellIndex) => {
                const cell = cellRaw as EditorContentValue;
                const cellAttrs = (cell.attrs ?? {}) as EditorContentValue;
                const tag = cell.type === "tableHeader" ? "th" : "td";
                const colspan =
                  typeof cellAttrs.colspan === "number" && cellAttrs.colspan > 1
                    ? cellAttrs.colspan
                    : undefined;
                const rowspan =
                  typeof cellAttrs.rowspan === "number" && cellAttrs.rowspan > 1
                    ? cellAttrs.rowspan
                    : undefined;
                const background =
                  typeof cellAttrs.background === "string" &&
                  /^#[0-9a-fA-F]{6}$/.test(cellAttrs.background)
                    ? cellAttrs.background
                    : undefined;
                return createElement(
                  tag,
                  {
                    key: cellIndex,
                    ...(colspan ? { colSpan: colspan } : {}),
                    ...(rowspan ? { rowSpan: rowspan } : {}),
                    style: {
                      border: "1px solid currentColor",
                      padding: "0.3em 0.5em",
                      verticalAlign: "top",
                      ...(background ? { backgroundColor: background } : {}),
                      ...(tag === "th" ? { fontWeight: 700 } : {}),
                    },
                  },
                  ((cell.content ?? []) as unknown[]).map(renderBlock)
                );
              })
            );
          })
        )
      );
    }
    if (node.type === "image") {
      const src =
        typeof attrs.src === "string" &&
        (attrs.src.startsWith("data:image/") ||
          attrs.src.startsWith("https://") ||
          attrs.src.startsWith("http://"))
          ? attrs.src
          : undefined;
      if (!src) return createElement("span", { key: index });
      const widthPercent =
        typeof attrs.widthPercent === "number" &&
        Number.isFinite(attrs.widthPercent)
          ? Math.min(100, Math.max(10, attrs.widthPercent))
          : undefined;
      const align =
        attrs.align === "right" ||
        attrs.align === "center" ||
        attrs.align === "left"
          ? attrs.align
          : "center";
      const caption =
        typeof attrs.caption === "string" && attrs.caption.trim()
          ? attrs.caption
          : undefined;
      const figureStyle: CSSProperties = {
        marginBlock: "0.4em",
        marginInline:
          align === "right"
            ? "0 auto 0 0"
            : align === "left"
              ? "0 0 0 auto"
              : "auto",
        textAlign: align,
        width: widthPercent ? `${widthPercent}%` : undefined,
        maxWidth: "100%",
      };
      const imgElement = createElement("img", {
        src,
        alt: typeof attrs.alt === "string" ? attrs.alt : "",
        style: {
          maxWidth: "100%",
          width: widthPercent ? "100%" : undefined,
          height: "auto",
          display: "block",
          marginInline: "auto",
        },
      });
      if (!caption) {
        return createElement(
          "figure",
          { key: index, style: figureStyle },
          imgElement
        );
      }
      return createElement(
        "figure",
        { key: index, style: figureStyle },
        imgElement,
        createElement(
          "figcaption",
          {
            style: {
              textAlign: "center",
              fontSize: "0.85em",
              opacity: 0.8,
              marginBlockStart: "0.25em",
            },
          },
          caption
        )
      );
    }
    return createElement(
      node.type === "listItem" ? "li" : "blockquote",
      {
        key: index,
        style: {
          ...lineStyle,
          ...(node.type === "blockquote"
            ? {
                paddingInlineStart: "1em",
                borderInlineStart: "2px solid currentColor",
              }
            : {}),
        },
      },
      children.map(renderBlock)
    );
  };
  return (content.content as unknown[]).map(renderBlock);
}

export default function DocumentEditor({
  content,
  onChange,
  editable = true,
  placeholder = "اكتب المحتوى هنا...",
  containerClassName = "",
  hasSeparateRecipientLine = false,
  textStyle,
  onCursorChange,
  onSelectionChange,
  onParagraphFormatChange,
  onMarksChange,
  onImageContextChange,
  onTableContextChange,
  onCommandRegister,
}: DocumentEditorProps) {
  // Some templates duplicate the standalone recipient line as their first
  // empty body paragraph. Hide only that structural block, never user spacing.
  const displayContent = hasSeparateRecipientLine
    ? withoutOneLeadingEmptyParagraph(content)
    : content;
  const plainText = editablePlainText(displayContent);
  // The same live ProseMirror DOM is cloned for print. Do not alter the stored
  // paragraph attributes when applying document-wide typography.
  if (plainText !== null) {
    return (
      <PaginatedPlainTextEditor
        content={displayContent}
        text={plainText}
        onChange={onChange}
        onCursorChange={onCursorChange}
        onSelectionChange={onSelectionChange}
        onParagraphFormatChange={onParagraphFormatChange}
        onMarksChange={onMarksChange}
        onImageContextChange={onImageContextChange}
        onTableContextChange={onTableContextChange}
        onCommandRegister={onCommandRegister}
        editable={editable}
        placeholder={placeholder}
        containerClassName={containerClassName}
        textStyle={textStyle}
      />
    );
  }

  const faithful = supportsFaithfulPrintPreview(displayContent);
  const lineSpacing =
    Number(textStyle?.lineHeight) ||
    DEFAULT_PLATFORM_DOCUMENT_SETTINGS.documentLineSpacing;
  const previewStyle = {
    ...textStyle,
    ...documentLineBoxStyle(lineSpacing),
    minHeight: 0,
  };
  return (
    <div
      className={`document-plain-editor rounded-xl border border-slate-200 bg-transparent ${containerClassName}`}
      data-document-editor-print-fidelity={
        faithful ? "structured-text" : "text-only"
      }
      dir="rtl"
      style={previewStyle}
    >
      {editable ? (
        <p
          role="status"
          className={
            faithful
              ? "document-editor-warning sr-only"
              : "document-editor-warning mb-3 text-sm text-warning"
          }
        >
          {faithful
            ? "هذا المحتوى منسق ويُعرض دون تعديل. يبقى المحتوى الأصلي محفوظاً بتنسيقه."
            : "هذا المحتوى يتضمن تنسيقاً أو بيانات لا يدعم تحريرها المحرر النصي. تُعرض معاينة نصية فقط، ويبقى المحتوى الأصلي دون تحويله."}
        </p>
      ) : null}
      <div
        className="document-editor-copy p-0 text-right text-[16px]"
        data-document-structured-content={faithful ? "true" : undefined}
        style={previewStyle}
      >
        {faithful
          ? previewBlocks(displayContent, lineSpacing)
          : collectText(displayContent)}
      </div>
    </div>
  );
}
