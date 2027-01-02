type EditorContent = Record<string, unknown>;

export type ParagraphFormatting = {
  textAlign?: "right" | "center" | "left" | "justify";
  blockType?: "paragraph" | "heading";
  lineHeight?: "normal" | "relaxed" | "loose";
  /** Word list kind for this paragraph: bullet/numbered markers are rendered
   * from this attr so the plain paginated editor stays the single owner. */
  listKind?: "bullet" | "ordered";
  /** Numbering restart for an ordered paragraph (Word "continue/restart"). */
  listStart?: number;
  /** Paragraph spacing in points (Word قبل/بعد الفقرة). */
  spaceBeforePt?: number;
  spaceAfterPt?: number;
  /** Per-paragraph font size override in points; absent = document default. */
  fontSizePt?: number;
  /** Per-paragraph font family override; absent = document default. */
  fontFamily?: string;
  /** Per-paragraph font color override (#RRGGBB); absent = document default. */
  fontColor?: string;
  /** Word ruler indents in mm relative to the text area. */
  indentFirstLineMm?: number;
  indentHangingMm?: number;
  indentLeftMm?: number;
  indentRightMm?: number;
  /** Word tab stops in mm relative to the left text edge. */
  tabStops?: {
    positionMm: number;
    align: "left" | "center" | "right" | "decimal";
  }[];
};

function isRecord(value: unknown): value is EditorContent {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function hasOnlyKeys(value: EditorContent, keys: string[]): boolean {
  return Object.keys(value).every(key => keys.includes(key));
}

function hasParagraphAttributes(value: unknown): boolean {
  if (
    !isRecord(value) ||
    !hasOnlyKeys(value, [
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
    ])
  ) {
    return false;
  }
  const indentOk = (candidate: unknown) =>
    candidate === undefined ||
    candidate === null ||
    (typeof candidate === "number" &&
      Number.isFinite(candidate) &&
      candidate >= -50 &&
      candidate <= 50);
  const spacingOk = (candidate: unknown) =>
    candidate === undefined ||
    candidate === null ||
    (typeof candidate === "number" &&
      Number.isFinite(candidate) &&
      candidate >= 0 &&
      candidate <= 72);
  const fontSizeOk =
    value.fontSizePt === undefined ||
    value.fontSizePt === null ||
    (typeof value.fontSizePt === "number" &&
      Number.isFinite(value.fontSizePt) &&
      value.fontSizePt >= 8 &&
      value.fontSizePt <= 72);
  const fontColorOk =
    value.fontColor === undefined ||
    value.fontColor === null ||
    (typeof value.fontColor === "string" &&
      /^#[0-9a-fA-F]{6}$/.test(value.fontColor));
  const fontFamilyOk =
    value.fontFamily === undefined ||
    value.fontFamily === null ||
    (typeof value.fontFamily === "string" &&
      value.fontFamily.length >= 1 &&
      value.fontFamily.length <= 64 &&
      !/[<>"'`;{}]/.test(value.fontFamily));
  const listKindOk =
    value.listKind === undefined ||
    value.listKind === null ||
    ["bullet", "ordered"].includes(String(value.listKind));
  const listStartOk =
    value.listStart === undefined ||
    value.listStart === null ||
    (Number.isInteger(value.listStart) &&
      Number(value.listStart) >= 1 &&
      Number(value.listStart) <= 999);
  const tabStopsOk =
    value.tabStops === undefined ||
    value.tabStops === null ||
    (Array.isArray(value.tabStops) &&
      value.tabStops.every(
        stop =>
          isRecord(stop) &&
          hasOnlyKeys(stop, ["positionMm", "align"]) &&
          typeof stop.positionMm === "number" &&
          Number.isFinite(stop.positionMm) &&
          stop.positionMm >= -50 &&
          stop.positionMm <= 200 &&
          ["left", "center", "right", "decimal"].includes(String(stop.align))
      ));
  return (
    (value.textAlign === undefined ||
      value.textAlign === null ||
      ["right", "center", "left", "justify"].includes(
        String(value.textAlign)
      )) &&
    (value.blockType === undefined ||
      value.blockType === null ||
      ["paragraph", "heading"].includes(String(value.blockType))) &&
    (value.lineHeight === undefined ||
      value.lineHeight === null ||
      ["normal", "relaxed", "loose"].includes(String(value.lineHeight))) &&
    listKindOk &&
    listStartOk &&
    spacingOk(value.spaceBeforePt) &&
    spacingOk(value.spaceAfterPt) &&
    fontSizeOk &&
    fontFamilyOk &&
    fontColorOk &&
    indentOk(value.indentFirstLineMm) &&
    indentOk(value.indentHangingMm) &&
    indentOk(value.indentLeftMm) &&
    indentOk(value.indentRightMm) &&
    tabStopsOk
  );
}

const EDITABLE_INLINE_MARKS = new Set([
  "bold",
  "italic",
  "underline",
  "strike",
]);

/**
 * Inline marks the paginated editor itself produces and can round-trip
 * losslessly. Anything else (links, code, styled marks, unknown attrs)
 * keeps the safe preview path instead of being silently flattened.
 */
function hasEditableInlineMarks(value: unknown): boolean {
  if (value === undefined) return true;
  if (!Array.isArray(value)) return false;
  return value.every(
    mark =>
      isRecord(mark) &&
      hasOnlyKeys(mark, ["type"]) &&
      typeof mark.type === "string" &&
      EDITABLE_INLINE_MARKS.has(mark.type)
  );
}

/** Return null unless a textarea can represent every part of the input. */
export function editablePlainText(content: EditorContent): string | null {
  if (
    content.type === "legacy-text" &&
    hasOnlyKeys(content, ["type", "text"]) &&
    typeof content.text === "string" &&
    !content.text.includes("\r")
  ) {
    return content.text;
  }
  if (
    content.type !== "doc" ||
    !hasOnlyKeys(content, ["type", "content"]) ||
    !Array.isArray(content.content)
  ) {
    return null;
  }

  const paragraphText = (paragraph: unknown): string | null => {
    if (
      !isRecord(paragraph) ||
      paragraph.type !== "paragraph" ||
      !hasOnlyKeys(paragraph, ["type", "content", "attrs"]) ||
      (paragraph.attrs !== undefined &&
        !hasParagraphAttributes(paragraph.attrs)) ||
      (paragraph.content !== undefined && !Array.isArray(paragraph.content))
    ) {
      return null;
    }
    let line = "";
    for (const child of paragraph.content ?? []) {
      if (
        isRecord(child) &&
        child.type === "hardBreak" &&
        hasOnlyKeys(child, ["type"])
      ) {
        line += "\n";
        continue;
      }
      if (
        !isRecord(child) ||
        child.type !== "text" ||
        !hasOnlyKeys(child, ["type", "text", "marks"]) ||
        !hasEditableInlineMarks(child.marks) ||
        typeof child.text !== "string" ||
        child.text.includes("\r")
      ) {
        return null;
      }
      line += child.text;
    }
    return line;
  };
  const blockText = (node: unknown): string | null => {
    if (!isRecord(node)) return null;
    if (node.type === "paragraph") return paragraphText(node);
    if (node.type === "image") {
      if (!hasOnlyKeys(node, ["type", "attrs"])) return null;
      const attrs = node.attrs;
      if (
        !isRecord(attrs) ||
        !hasOnlyKeys(attrs, [
          "src",
          "alt",
          "title",
          "widthPercent",
          "align",
          "caption",
        ])
      )
        return null;
      if (typeof attrs.src !== "string") return null;
      if (
        !attrs.src.startsWith("data:image/") &&
        !attrs.src.startsWith("https://") &&
        !attrs.src.startsWith("http://")
      )
        return null;
      if (attrs.src.length > 3000000) return null;
      if (attrs.alt !== undefined && typeof attrs.alt !== "string") return null;
      if (
        attrs.title !== undefined &&
        attrs.title !== null &&
        typeof attrs.title !== "string"
      )
        return null;
      // Word-style image sizing/alignment/caption round-trip through the
      // editable gate with the same bounds the editor and preview enforce.
      const widthOk =
        attrs.widthPercent === undefined ||
        attrs.widthPercent === null ||
        (typeof attrs.widthPercent === "number" &&
          Number.isFinite(attrs.widthPercent) &&
          attrs.widthPercent >= 10 &&
          attrs.widthPercent <= 100);
      if (!widthOk) return null;
      if (
        attrs.align !== undefined &&
        attrs.align !== null &&
        !["right", "center", "left"].includes(String(attrs.align))
      )
        return null;
      if (
        attrs.caption !== undefined &&
        attrs.caption !== null &&
        (typeof attrs.caption !== "string" || attrs.caption.length > 500)
      )
        return null;
      return "";
    }
    if (node.type === "table") {
      if (
        !hasOnlyKeys(node, ["type", "content"]) ||
        !Array.isArray(node.content)
      )
        return null;
      const rows: string[] = [];
      for (const row of node.content) {
        if (
          !isRecord(row) ||
          row.type !== "tableRow" ||
          !hasOnlyKeys(row, ["type", "content"]) ||
          !Array.isArray(row.content)
        )
          return null;
        const cells: string[] = [];
        for (const cell of row.content) {
          if (
            !isRecord(cell) ||
            (cell.type !== "tableCell" && cell.type !== "tableHeader")
          )
            return null;
          if (
            !hasOnlyKeys(cell, ["type", "attrs", "content"]) ||
            !Array.isArray(cell.content)
          )
            return null;
          if (cell.attrs !== undefined) {
            if (
              !isRecord(cell.attrs) ||
              !hasOnlyKeys(cell.attrs, [
                "colspan",
                "rowspan",
                "colwidth",
                "background",
              ])
            )
              return null;
            const bg = cell.attrs.background;
            if (
              bg !== undefined &&
              bg !== null &&
              (typeof bg !== "string" || !/^#[0-9a-fA-F]{6}$/.test(bg))
            )
              return null;
          }
          const cellTexts: string[] = [];
          for (const child of cell.content) {
            const text = blockText(child);
            if (text === null) return null;
            cellTexts.push(text);
          }
          cells.push(cellTexts.join("\n"));
        }
        rows.push(cells.join("\t"));
      }
      return rows.join("\n");
    }
    return null;
  };
  const lines: string[] = [];
  for (const node of content.content) {
    const text = blockText(node);
    if (text === null) return null;
    lines.push(text);
  }
  return lines.join("\n");
}

/**
 * Remove one structural empty paragraph from a body below a separate recipient
 * line. Preserve whitespace-only and subsequent empty paragraphs as authored.
 */
export function withoutOneLeadingEmptyParagraph(
  content: EditorContent
): EditorContent {
  if (content.type !== "doc" || !Array.isArray(content.content)) {
    return content;
  }

  const paragraph = content.content[0];
  if (!isRecord(paragraph) || paragraph.type !== "paragraph") return content;
  if (isRecord(paragraph.attrs) && Object.keys(paragraph.attrs).length > 0) {
    return content;
  }
  if (paragraph.content !== undefined && !Array.isArray(paragraph.content)) {
    return content;
  }

  const children = Array.isArray(paragraph.content) ? paragraph.content : [];
  const isStructurallyEmpty = children.every(
    child =>
      isRecord(child) &&
      child.type === "text" &&
      typeof child.text === "string" &&
      child.text.length === 0
  );
  if (!isStructurallyEmpty) return content;

  return {
    ...content,
    content: content.content.slice(1),
  };
}

/** Each newline is a paragraph boundary, including empty and trailing lines. */
export function plainTextDocument(text: string): EditorContent {
  return {
    type: "doc",
    content: text
      .split("\n")
      .map(line =>
        line
          ? { type: "paragraph", content: [{ type: "text", text: line }] }
          : { type: "paragraph" }
      ),
  };
}

export function updatePlainTextDocument(
  previous: EditorContent,
  text: string
): EditorContent {
  const next = plainTextDocument(text);
  const previousParagraphs = Array.isArray(previous.content)
    ? previous.content
    : [];
  return {
    ...next,
    content: (next.content as unknown[]).map((node, index) => {
      const oldNode = previousParagraphs[index];
      if (!isRecord(node) || !isRecord(oldNode)) {
        return node;
      }
      // Rebuilding from plain text must not silently drop paragraph attrs
      // or inline marks (bold/italic/underline/strike): when the paragraph
      // text is unchanged, keep the previous node verbatim; otherwise carry
      // its attrs forward onto the rebuilt node.
      const previousChildren = Array.isArray(oldNode.content)
        ? (oldNode.content as unknown[])
        : [];
      const previousText = previousChildren
        .map(child =>
          isRecord(child) && child.type === "hardBreak"
            ? "\n"
            : isRecord(child) && typeof child.text === "string"
              ? child.text
              : ""
        )
        .join("");
      const nextChildren = Array.isArray(node.content)
        ? (node.content as unknown[])
        : [];
      const nextText = nextChildren
        .map(child =>
          isRecord(child) && typeof child.text === "string" ? child.text : ""
        )
        .join("");
      if (previousText === nextText) return oldNode;
      return isRecord(oldNode.attrs) && Object.keys(oldNode.attrs).length
        ? { ...node, attrs: oldNode.attrs }
        : node;
    }),
  };
}

/** Paragraph indexes touched by a [from, to] plain-text selection range. */
function paragraphIndexesInRange(
  text: string,
  from: number,
  to: number,
  paragraphCount: number
): Set<number> {
  const start = Math.min(Math.max(0, from), text.length);
  const end = Math.min(Math.max(start, to), text.length);
  const first = Math.min(
    paragraphCount - 1,
    Math.max(0, text.slice(0, start).split("\n").length - 1)
  );
  if (end <= start) return new Set([first]);
  const last = Math.min(
    paragraphCount - 1,
    Math.max(0, text.slice(0, end).split("\n").length - 1)
  );
  const indexes = new Set<number>();
  for (let index = first; index <= last; index += 1) indexes.add(index);
  return indexes;
}

/**
 * Apply lightweight paragraph formatting without introducing a heavy editor.
 * `selection` optionally targets every paragraph intersecting the range
 * (Word formats all selected paragraphs); without it only the cursor
 * paragraph is formatted, matching the previous behaviour.
 */
export function formatPlainTextParagraph(
  content: EditorContent,
  text: string,
  cursorPosition: number,
  formatting: ParagraphFormatting,
  selection?: { from: number; to: number }
): EditorContent {
  const editable = editablePlainText(content);
  const base = editable === null ? plainTextDocument(text) : content;
  if (base.type !== "doc" || !Array.isArray(base.content)) return base;

  const targets = selection
    ? paragraphIndexesInRange(
        text,
        selection.from,
        selection.to,
        base.content.length
      )
    : paragraphIndexesInRange(
        text,
        cursorPosition,
        cursorPosition,
        base.content.length
      );
  return {
    ...base,
    content: base.content.map((node, index) => {
      if (!isRecord(node) || node.type !== "paragraph" || !targets.has(index)) {
        return node;
      }
      const previous = isRecord(node.attrs) ? node.attrs : {};
      const attrs = { ...previous, ...formatting } as Record<string, unknown>;
      Object.keys(attrs).forEach(key => {
        if (attrs[key] === undefined || attrs[key] === null) delete attrs[key];
      });
      return Object.keys(attrs).length
        ? { ...node, attrs }
        : { ...node, attrs: undefined };
    }),
  };
}

const TEMPLATE_CONTAINERS = new Set([
  "doc",
  "paragraph",
  "heading",
  "blockquote",
  "bulletList",
  "orderedList",
  "listItem",
  "table",
  "tableRow",
  "tableHeader",
  "tableCell",
]);

/** Substitute text nodes only, without traversing or rewriting unknown data. */
export function applyFieldValues(
  content: EditorContent,
  values: Readonly<Record<string, string>>
): EditorContent {
  const visit = (node: unknown): unknown => {
    if (!isRecord(node)) return node;
    if (node.type === "legacy-text" && editablePlainText(node) === null) {
      return node;
    }
    if (
      (node.type === "text" || node.type === "legacy-text") &&
      typeof node.text === "string"
    ) {
      const text = node.text.replace(
        /\{\{\s*([\p{L}][\p{L}\p{N}_]{0,63})\s*\}\}/gu,
        (placeholder, key: string) =>
          Object.hasOwn(values, key) ? values[key]! : placeholder
      );
      return text === node.text ? node : { ...node, text };
    }
    if (
      typeof node.type !== "string" ||
      !TEMPLATE_CONTAINERS.has(node.type) ||
      !Array.isArray(node.content)
    ) {
      return node;
    }
    return { ...node, content: node.content.map(visit) };
  };

  return visit(content) as EditorContent;
}

/** Saved snapshots and manually applied text must not be substituted again. */
export function contentForSave(
  content: EditorContent,
  values: Readonly<Record<string, string>>,
  applyValues: boolean
): EditorContent {
  return applyValues ? applyFieldValues(content, values) : content;
}
