import { Children, isValidElement, type ReactElement } from "react";
import { describe, expect, it, vi } from "vitest";
import DocumentEditor from "./DocumentEditor";
import PaginatedPlainTextEditor from "./PaginatedPlainTextEditor";
import {
  applyFieldValues,
  contentForSave,
  editablePlainText,
  formatPlainTextParagraph,
  updatePlainTextDocument,
  withoutOneLeadingEmptyParagraph,
} from "./documentEditorContent";

type ElementProps = {
  children?: unknown;
  className?: string;
  content?: Record<string, unknown>;
  text?: string;
};

function editorChildren(
  content: Record<string, unknown>,
  onChange = vi.fn(),
  options: { hasSeparateRecipientLine?: boolean } = {}
) {
  const element = DocumentEditor({
    content,
    onChange,
    editable: true,
    ...options,
  }) as ReactElement<ElementProps>;
  const children =
    element.type === PaginatedPlainTextEditor
      ? [element]
      : Children.toArray(element.props.children);
  return { children, onChange };
}

function paginatedEditor(children: unknown[]) {
  return children.find(
    child => isValidElement(child) && child.type === PaginatedPlainTextEditor
  ) as ReactElement<ElementProps> | undefined;
}

describe("Document Studio initial body spacing", () => {
  it("removes one structural opening paragraph but preserves whitespace-only and later blank lines", () => {
    const content = {
      type: "doc",
      content: [
        { type: "paragraph" },
        {
          type: "paragraph",
          content: [{ type: "text", text: "   " }],
        },
        {
          type: "paragraph",
          content: [{ type: "text", text: "أول سطر" }],
        },
        { type: "paragraph" },
        {
          type: "paragraph",
          content: [{ type: "text", text: "السطر التالي" }],
        },
        { type: "paragraph" },
      ],
    };

    expect(withoutOneLeadingEmptyParagraph(content)).toEqual({
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [{ type: "text", text: "   " }],
        },
        {
          type: "paragraph",
          content: [{ type: "text", text: "أول سطر" }],
        },
        { type: "paragraph" },
        {
          type: "paragraph",
          content: [{ type: "text", text: "السطر التالي" }],
        },
        { type: "paragraph" },
      ],
    });
    expect(content.content).toHaveLength(6);
  });

  it("preserves an opening blank when there is no separate recipient line", () => {
    const content = {
      type: "doc",
      content: [
        { type: "paragraph" },
        { type: "paragraph", content: [{ type: "text", text: "أول سطر" }] },
      ],
    };
    const { children } = editorChildren(content);
    const editor = paginatedEditor(children);

    expect(editor?.props.text).toBe("\nأول سطر");
    expect(editor?.props.content).toEqual(content);
  });

  it("removes only the structural first paragraph below a separate recipient line", () => {
    const content = {
      type: "doc",
      content: [
        { type: "paragraph" },
        {
          type: "paragraph",
          content: [
            { type: "text", text: "يُكلف الشرطيون أدناه بتنفيذ دورية أمنية" },
          ],
        },
        { type: "paragraph" },
        {
          type: "paragraph",
          content: [{ type: "text", text: "وفق التفاصيل التالية" }],
        },
        { type: "paragraph" },
      ],
    };
    const original = structuredClone(content);
    const { children, onChange } = editorChildren(content, vi.fn(), {
      hasSeparateRecipientLine: true,
    });
    const editor = paginatedEditor(children);

    expect(editor?.props.text).toBe(
      "يُكلف الشرطيون أدناه بتنفيذ دورية أمنية\n\nوفق التفاصيل التالية\n"
    );
    expect(editor?.props.content).toEqual({
      type: "doc",
      content: content.content.slice(1),
    });
    expect(content).toEqual(original);
    expect(onChange).not.toHaveBeenCalled();
  });

  it("does not remove non-paragraph content or paragraphs containing non-text nodes", () => {
    const content = {
      type: "doc",
      content: [
        { type: "paragraph", content: [{ type: "hardBreak" }] },
        { type: "image", attrs: { src: "image.png" } },
      ],
    };
    expect(withoutOneLeadingEmptyParagraph(content)).toBe(content);
  });
});

describe("Document Studio safe content editing", () => {
  it("passes legacy plain text to the paginated editor and preserves blank and trailing lines when serialized", () => {
    const { children, onChange } = editorChildren({
      type: "legacy-text",
      text: "سطر قديم",
    });
    const editor = paginatedEditor(children);
    expect(editor?.props.text).toBe("سطر قديم");
    expect(editor?.props.content).toEqual({
      type: "legacy-text",
      text: "سطر قديم",
    });
    expect(
      updatePlainTextDocument(editor?.props.content ?? {}, "أول\n\nثالث\n")
    ).toEqual({
      type: "doc",
      content: [
        { type: "paragraph", content: [{ type: "text", text: "أول" }] },
        { type: "paragraph" },
        { type: "paragraph", content: [{ type: "text", text: "ثالث" }] },
        { type: "paragraph" },
      ],
    });
    expect(onChange).not.toHaveBeenCalled();
  });

  it("keeps legacy HTML as inert text when the DOM parser is unavailable", () => {
    const { children } = editorChildren({
      type: "legacy-html",
      html: "<p>&amp;lt; &amp;amp;lt;</p>",
    });
    const preview = children.find(
      child =>
        isValidElement(child) &&
        typeof child.props.className === "string" &&
        child.props.className.includes("document-editor-copy")
    ) as ReactElement<ElementProps> | undefined;

    expect(preview?.props.children).toBe("<p>&amp;lt; &amp;amp;lt;</p>");
  });

  it("preserves internal blank paragraphs when passing content to the pagination editor", () => {
    const { children, onChange } = editorChildren({
      type: "doc",
      content: [
        { type: "paragraph", content: [{ type: "text", text: "الأول" }] },
        { type: "paragraph" },
        { type: "paragraph", content: [{ type: "text", text: "الثالث" }] },
      ],
    });
    const editor = paginatedEditor(children);
    expect(editor?.props.text).toBe("الأول\n\nالثالث");
    expect(editor?.props.content).toEqual({
      type: "doc",
      content: [
        { type: "paragraph", content: [{ type: "text", text: "الأول" }] },
        { type: "paragraph" },
        { type: "paragraph", content: [{ type: "text", text: "الثالث" }] },
      ],
    });
    expect(
      updatePlainTextDocument(editor?.props.content ?? {}, "أول\n\nثان")
    ).toEqual({
      type: "doc",
      content: [
        { type: "paragraph", content: [{ type: "text", text: "أول" }] },
        { type: "paragraph" },
        { type: "paragraph", content: [{ type: "text", text: "ثان" }] },
      ],
    });
    expect(onChange).not.toHaveBeenCalled();
  });

  it.each([
    { type: "legacy-html", html: "<p><strong>نص</strong></p>" },
    { type: "legacy-text", text: "نص", metadata: { keep: true } },
    { type: "legacy-text", text: "one\r\ntwo" },
    { type: "unknown", content: [{ type: "text", text: "نص" }] },
    {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [{ type: "text", text: "نص", marks: [{ type: "bold" }] }],
        },
        { type: "image", attrs: { src: "image.png", custom: "keep" } },
      ],
    },
  ])(
    "never provides the editable pagination engine for unsupported content %#",
    content => {
      const snapshot = structuredClone(content);
      const { children, onChange } = editorChildren(content);
      expect(paginatedEditor(children)).toBeUndefined();
      expect(
        children.some(
          child =>
            isValidElement(child) &&
            child.props &&
            (child.props as { role?: string }).role === "status"
        )
      ).toBe(true);
      expect(onChange).not.toHaveBeenCalled();
      expect(content).toEqual(snapshot);
    }
  );
});

describe("Document Studio paragraph alignment", () => {
  it("keeps supported bold marks in the live editor without flattening them", () => {
    const content = {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            {
              type: "text",
              text: "فقرة عربية طويلة للاختبار",
              marks: [{ type: "bold" }],
            },
          ],
        },
        {
          type: "paragraph",
          attrs: { textAlign: "right" },
          content: [
            {
              type: "text",
              text: "فقرة بمحاذاة اليمين",
              marks: [{ type: "bold" }],
            },
          ],
        },
        {
          type: "paragraph",
          attrs: { blockType: "heading" },
          content: [
            {
              type: "text",
              text: "عنوان الوثيقة",
              marks: [{ type: "bold" }],
            },
          ],
        },
      ],
    };
    const { children } = editorChildren(content);
    const editor = paginatedEditor(children);
    expect(editor).toBeDefined();
    expect(editor?.props.content).toEqual(content);
    expect(editor?.props.text).toBe(
      "فقرة عربية طويلة للاختبار\nفقرة بمحاذاة اليمين\nعنوان الوثيقة"
    );
  });

  it("justifies unformatted body paragraphs while preserving explicit and heading alignment", () => {
    // Plain paragraphs now render in the live paginated editor, so exercise
    // the structured preview alignment through an unsupported mark that
    // keeps this content on the faithful preview path.
    const { children } = editorChildren({
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            {
              type: "text",
              text: "فقرة عربية طويلة للاختبار",
              marks: [{ type: "code" }],
            },
          ],
        },
        {
          type: "paragraph",
          attrs: { textAlign: "right" },
          content: [
            {
              type: "text",
              text: "فقرة بمحاذاة اليمين",
              marks: [{ type: "code" }],
            },
          ],
        },
        {
          type: "paragraph",
          attrs: { blockType: "heading" },
          content: [
            {
              type: "text",
              text: "عنوان الوثيقة",
              marks: [{ type: "code" }],
            },
          ],
        },
      ],
    });

    const preview = children.find(
      child =>
        isValidElement(child) &&
        typeof child.props.className === "string" &&
        child.props.className.includes("document-editor-copy")
    ) as ReactElement<ElementProps> | undefined;
    const paragraphs = Children.toArray(
      preview?.props.children
    ) as ReactElement<{ style?: { textAlign?: string } }>[];

    expect(
      paragraphs.map(paragraph => paragraph.props.style?.textAlign)
    ).toEqual(["justify", "right", "right"]);
  });
});

describe("Word ruler paragraph indents and tab stops", () => {
  const indentedDoc = {
    type: "doc",
    content: [
      {
        type: "paragraph",
        attrs: {
          indentFirstLineMm: 7.5,
          indentHangingMm: -5,
          indentLeftMm: 10,
          indentRightMm: 12,
          tabStops: [
            { positionMm: 40, align: "left" },
            { positionMm: 80.5, align: "decimal" },
          ],
        },
        content: [{ type: "text", text: "فقرة ممسوحة" }],
      },
    ],
  };

  it("keeps indented/tabbed paragraphs editable", () => {
    expect(editablePlainText(indentedDoc)).toBe("فقرة ممسوحة");
  });

  it("rejects out-of-range indents and tab stops", () => {
    const badIndent = structuredClone(indentedDoc);
    (badIndent.content[0]!.attrs as Record<string, unknown>).indentLeftMm = 80;
    expect(editablePlainText(badIndent)).toBeNull();
    const badTab = structuredClone(indentedDoc);
    (badTab.content[0]!.attrs as Record<string, unknown>).tabStops = [
      { positionMm: 300, align: "left" },
    ];
    expect(editablePlainText(badTab)).toBeNull();
  });

  it("applies one indent without erasing the others", () => {
    const updated = formatPlainTextParagraph(indentedDoc, "فقرة ممسوحة", 3, {
      indentLeftMm: 15,
    }) as typeof indentedDoc;
    expect(updated.content[0]!.attrs).toMatchObject({
      indentFirstLineMm: 7.5,
      indentLeftMm: 15,
      indentRightMm: 12,
      tabStops: [
        { positionMm: 40, align: "left" },
        { positionMm: 80.5, align: "decimal" },
      ],
    });
  });
});

describe("template substitutions", () => {
  it("updates text only in known content nodes, preserving marks, attrs and unknown nodes", () => {
    const content = {
      type: "doc",
      attrs: { untouched: "{{name}}" },
      content: [
        {
          type: "paragraph",
          attrs: { id: "p1" },
          content: [
            { type: "text", text: "مرحبا {{name}}", marks: [{ type: "bold" }] },
          ],
        },
        {
          type: "unknownWidget",
          content: [{ type: "text", text: "{{name}}" }],
          data: "keep",
        },
      ],
    };
    const original = structuredClone(content);
    expect(applyFieldValues(content, { name: "أحمد" })).toEqual({
      ...content,
      content: [
        {
          ...content.content[0],
          content: [
            { type: "text", text: "مرحبا أحمد", marks: [{ type: "bold" }] },
          ],
        },
        content.content[1],
      ],
    });
    expect(content).toEqual(original);
  });

  it("does not reinterpret placeholders in field values and preserves unsupported HTML", () => {
    const doc = {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [{ type: "text", text: "{{name}} {{title}}" }],
        },
      ],
    };
    expect(applyFieldValues(doc, { name: "{{title}}", title: "مدير" })).toEqual(
      {
        type: "doc",
        content: [
          {
            type: "paragraph",
            content: [{ type: "text", text: "{{title}} مدير" }],
          },
        ],
      }
    );
    const html = { type: "legacy-html", html: "<p>{{name}}</p>" };
    expect(applyFieldValues(html, { name: "أحمد" })).toEqual(html);
    const unknownLegacy = {
      type: "legacy-text",
      text: "{{name}}",
      custom: { preserve: true },
    };
    expect(applyFieldValues(unknownLegacy, { name: "أحمد" })).toEqual(
      unknownLegacy
    );
  });

  it("does not reapply values after explicit application or on a saved snapshot", () => {
    const doc = {
      type: "doc",
      content: [
        { type: "paragraph", content: [{ type: "text", text: "{{name}}" }] },
      ],
    };
    const values = { name: "{{title}}", title: "مدير" };
    const applied = applyFieldValues(doc, values);
    expect(contentForSave(doc, values, true)).toEqual(applied);
    expect(contentForSave(applied, values, false)).toEqual(applied);
    expect(contentForSave(applied, values, false)).toBe(applied);
  });

  it("substitutes Arabic Word-style placeholder keys", () => {
    const doc = {
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            {
              type: "text",
              text: "إلى {{الجهة_المرسل_إليها}} بتاريخ {{التاريخ}}",
            },
          ],
        },
      ],
    };
    expect(
      applyFieldValues(doc, {
        الجهة_المرسل_إليها: "مديرية الشرطة",
        التاريخ: "2026-11-22",
      })
    ).toEqual({
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            {
              type: "text",
              text: "إلى مديرية الشرطة بتاريخ 2026-11-22",
            },
          ],
        },
      ],
    });
  });

  it("formats the paragraph at the caret without changing other paragraphs", () => {
    const doc = {
      type: "doc",
      content: [
        { type: "paragraph", content: [{ type: "text", text: "الأول" }] },
        { type: "paragraph", content: [{ type: "text", text: "الثاني" }] },
      ],
    };
    expect(
      formatPlainTextParagraph(doc, "الأول\nالثاني", 8, {
        textAlign: "center",
        blockType: "heading",
        lineHeight: "relaxed",
      })
    ).toEqual({
      type: "doc",
      content: [
        { type: "paragraph", content: [{ type: "text", text: "الأول" }] },
        {
          type: "paragraph",
          attrs: {
            textAlign: "center",
            blockType: "heading",
            lineHeight: "relaxed",
          },
          content: [{ type: "text", text: "الثاني" }],
        },
      ],
    });
  });

  it("keeps paragraph formatting when text changes", () => {
    const doc = {
      type: "doc",
      content: [
        {
          type: "paragraph",
          attrs: { textAlign: "center" },
          content: [{ type: "text", text: "قديم" }],
        },
      ],
    };
    expect(updatePlainTextDocument(doc, "جديد")).toEqual({
      type: "doc",
      content: [
        {
          type: "paragraph",
          attrs: { textAlign: "center" },
          content: [{ type: "text", text: "جديد" }],
        },
      ],
    });
  });
});
