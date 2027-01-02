import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { DOCUMENT_LINE_SPACING_OPTIONS } from "@shared/features/platform-settings/platformDocumentSettings";
import DocumentEditor from "./DocumentEditor";
import { editorTextFromJson } from "./PaginatedPlainTextEditor";

describe("DocumentEditor", () => {
  it("renders the page-aware editor shell without a formatting toolbar", () => {
    const markup = renderToStaticMarkup(
      <DocumentEditor
        content={{
          type: "doc",
          content: [{ type: "paragraph", content: [] }],
        }}
        onChange={() => undefined}
      />
    );

    expect(markup).toContain(
      'data-document-editor-engine="paginated-prosemirror"'
    );
    expect(markup).toContain('class="document-page-aware-surface"');
    expect(markup).not.toContain("<textarea");
    expect(markup).not.toContain('role="toolbar"');
    expect(markup).not.toContain("تنسيق الفقرة");
    expect(markup).not.toContain("محاذاة يمين");
  });

  it("passes document typography through to the page-aware surface", () => {
    const markup = renderToStaticMarkup(
      <DocumentEditor
        content={{ type: "legacy-text", text: "نص" }}
        onChange={() => undefined}
        textStyle={{ fontSize: "16px", lineHeight: 2 }}
      />
    );

    expect(markup).toMatch(
      /class="document-page-aware-surface"[^>]*style="[^"]*font-size:16px/
    );
    expect(markup).toMatch(/line-height:2/);
  });

  it("applies the selected line spacing to structured read-only content", () => {
    const markup = renderToStaticMarkup(
      <DocumentEditor
        content={{
          type: "doc",
          content: [
            {
              type: "paragraph",
              content: [
                {
                  type: "text",
                  text: "نص منسق",
                  marks: [{ type: "bold" }],
                },
              ],
            },
          ],
        }}
        onChange={() => undefined}
        editable={false}
        textStyle={{ fontFamily: "Cairo", lineHeight: 1.5 }}
      />
    );

    expect(markup).toContain("line-height:1.5");
    expect(markup).toContain("font-family:Cairo");
  });

  it.each(DOCUMENT_LINE_SPACING_OPTIONS)(
    "keeps paragraphs, headings, lists, blank lines and inline formatting at spacing %s",
    spacing => {
      const content = {
        type: "doc",
        content: [
          {
            type: "heading",
            attrs: { level: 2, textAlign: "center" },
            content: [{ type: "text", text: "عنوان" }],
          },
          {
            type: "paragraph",
            attrs: { lineHeight: "loose" },
            content: [
              { type: "text", text: "نص عريض", marks: [{ type: "bold" }] },
              { type: "hardBreak" },
              {
                type: "text",
                text: "سطر ثانٍ\nسطر ثالث",
                marks: [{ type: "italic" }, { type: "underline" }],
              },
            ],
          },
          { type: "paragraph" },
          {
            type: "bulletList",
            content: [
              {
                type: "listItem",
                content: [
                  {
                    type: "paragraph",
                    content: [
                      { type: "text", text: "عنصر طويل يلتف على أكثر من سطر" },
                    ],
                  },
                ],
              },
            ],
          },
          {
            type: "orderedList",
            attrs: { start: 3 },
            content: [
              {
                type: "listItem",
                content: [
                  {
                    type: "paragraph",
                    content: [{ type: "text", text: "العنصر الثالث" }],
                  },
                ],
              },
            ],
          },
          {
            type: "blockquote",
            content: [
              {
                type: "paragraph",
                content: [{ type: "text", text: "اقتباس" }],
              },
            ],
          },
        ],
      };
      const before = JSON.stringify(content);
      const onChange = vi.fn();
      const markup = renderToStaticMarkup(
        <DocumentEditor
          content={content}
          onChange={onChange}
          editable={false}
          textStyle={{
            fontFamily: "Amiri",
            fontSize: "12pt",
            lineHeight: spacing,
          }}
        />
      );
      expect(markup).toContain(
        'data-document-editor-print-fidelity="structured-text"'
      );
      expect(markup).toContain('data-document-structured-content="true"');
      expect(markup).toContain("<strong>نص عريض</strong>");
      expect(markup).toContain("<u><em>سطر ثانٍ\nسطر ثالث</em></u>");
      expect(markup).toContain("<br/>");
      expect(markup).toContain("<h2");
      expect(markup).toContain(
        "text-align:center;font-weight:700;font-size:1.18em"
      );
      expect(markup).toContain('<ol start="3"');
      expect(markup).toContain("list-style-type:disc");
      // Paragraphs and headings own the selected block gap. Lists retain the
      // selected line-height without adding a second list-level gap.
      const blockTags =
        markup.match(/<(?:p|h2|ul|ol|li|blockquote)\b[^>]*>/g) ?? [];
      expect(blockTags.length).toBe(11);
      for (const tag of blockTags) {
        expect(tag).toContain(
          `line-height:${spacing};margin:0;white-space:pre-wrap;overflow-wrap:anywhere`
        );
        if (/^<(?:p|h2)\b/.test(tag)) {
          const fontSizeScale = tag.startsWith("<h2") ? 1.18 : 1;
          expect(tag).toContain(
            `margin-block-end:${Number(((spacing - 1) / fontSizeScale).toFixed(4))}em`
          );
        }
      }
      expect(markup).toMatch(/<p\b[^>]*>\u00a0<\/p>/);
      expect(markup).not.toContain("min-height:570");
      expect(markup).not.toContain("leading-[2]");
      expect(JSON.stringify(content)).toBe(before);
      expect(onChange).not.toHaveBeenCalled();
    }
  );

  it("keeps unsupported marks and attributes on the safe text-only print path", () => {
    for (const marks of [
      [{ type: "link", attrs: { href: "javascript:alert(1)" } }],
      [{ type: "bold", attrs: { style: "color:red" } }],
    ]) {
      const markup = renderToStaticMarkup(
        <DocumentEditor
          content={{
            type: "doc",
            content: [
              {
                type: "paragraph",
                content: [
                  {
                    type: "text",
                    text: "<script>not executable</script>",
                    marks,
                  },
                ],
              },
            ],
          }}
          onChange={() => undefined}
          editable={false}
        />
      );
      expect(markup).toContain(
        'data-document-editor-print-fidelity="text-only"'
      );
      expect(markup).not.toContain("<script>");
      expect(markup).not.toContain("href=");
      expect(markup).toContain("&lt;script&gt;");
    }
  });

  it("uses the same page-aware editor engine for read-only plain-text preview", () => {
    const markup = renderToStaticMarkup(
      <DocumentEditor
        content={{ type: "legacy-text", text: "نص معاينة محاذى" }}
        onChange={() => undefined}
        editable={false}
      />
    );

    expect(markup).toContain(
      'data-document-editor-engine="paginated-prosemirror"'
    );
    expect(markup).toContain('class="document-page-aware-surface"');
    expect(markup).not.toContain("<textarea");
  });

  it("renders one page-aware surface instead of a textarea and duplicate print copy", () => {
    const markup = renderToStaticMarkup(
      <DocumentEditor
        content={{
          type: "doc",
          content: [
            {
              type: "paragraph",
              content: [
                { type: "text", text: "نص للتأكد من تطابق نهاية السطر" },
              ],
            },
          ],
        }}
        onChange={() => undefined}
      />
    );

    expect((markup.match(/document-page-aware-surface/g) ?? []).length).toBe(1);
    expect((markup.match(/<textarea\b/g) ?? []).length).toBe(0);
    expect(markup).not.toContain("document-editor-print-copy");
    expect(markup).not.toContain('aria-hidden="true"');
  });

  it("preserves hard line breaks when serializing editor text", () => {
    expect(
      editorTextFromJson({
        type: "doc",
        content: [
          {
            type: "paragraph",
            content: [
              { type: "text", text: "قبل" },
              { type: "hardBreak" },
              { type: "text", text: "بعد" },
            ],
          },
        ],
      })
    ).toBe("قبل\nبعد");
  });

  it("renders list, spacing, font size and color attrs on the structured path", () => {
    // A heading node keeps this content on the structured (non-editable)
    // preview path while the paragraphs carry the new attrs.
    const content = {
      type: "doc",
      content: [
        {
          type: "heading",
          attrs: { level: 2 },
          content: [{ type: "text", text: "عنوان" }],
        },
        {
          type: "paragraph",
          attrs: {
            textAlign: "center",
            listKind: "bullet",
            spaceBeforePt: 6,
            spaceAfterPt: 12,
            fontSizePt: 16,
            fontColor: "#7F1D1D",
            indentLeftMm: 5,
          },
          content: [{ type: "text", text: "عنصر منسق" }],
        },
        {
          type: "paragraph",
          attrs: { listKind: "ordered", listStart: 3 },
          content: [{ type: "text", text: "عنصر مرقم" }],
        },
      ],
    };
    const markup = renderToStaticMarkup(
      <DocumentEditor
        content={content}
        onChange={() => undefined}
        editable={false}
      />
    );
    expect(markup).toContain(
      'data-document-editor-print-fidelity="structured-text"'
    );
    expect(markup).toContain('data-list-kind="bullet"');
    expect(markup).toContain('data-list-kind="ordered"');
    expect(markup).toContain("color:#7F1D1D");
    // 16pt = 5.6444mm, 6pt before = 2.1167mm, 12pt after = 4.2333mm.
    expect(markup).toContain("font-size:5.644444444444444mm");
    expect(markup).toContain("margin-block-start:2.1166666666666663mm");
    expect(markup).toContain("margin-block-end:4.2333333333333325mm");
    expect(markup).toContain("margin-inline-start:5mm");
  });
});
