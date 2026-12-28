import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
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
});
