import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import ResponsiveA4Preview, {
  DocumentPageBreakMarkers,
} from "./ResponsiveA4Preview";
import DocumentFrameDecoration from "./DocumentFrameDecoration";
import { DEFAULT_PLATFORM_DOCUMENT_SETTINGS } from "@shared/features/platform-settings/platformDocumentSettings";

describe("ResponsiveA4Preview", () => {
  it.each([
    ["box", 'data-document-frame="box"'],
    ["shadow", 'data-document-frame="shadow"'],
    ["double", 'data-document-frame="double"'],
  ] as const)("renders the %s Word-style page border", (frameStyle, marker) => {
    const markup = renderToStaticMarkup(
      <DocumentFrameDecoration
        frameStyle={frameStyle}
        frameColor="#123456"
        frameWidthPt={1}
      />
    );

    expect(markup).toContain(marker);
    expect(markup).toContain('stroke="#123456"');
  });

  it("omits the page border when the no-border option is selected", () => {
    const markup = renderToStaticMarkup(
      <DocumentFrameDecoration
        frameStyle="none"
        frameColor="#123456"
        frameWidthPt={1}
      />
    );

    expect(markup).toBe("");
  });

  it("renders a Word-style three-dimensional page border", () => {
    const markup = renderToStaticMarkup(
      <ResponsiveA4Preview
        settings={{
          ...DEFAULT_PLATFORM_DOCUMENT_SETTINGS,
          frameStyle: "three-dimensional",
          frameColor: "#123456",
        }}
      >
        <p>محتوى الوثيقة</p>
      </ResponsiveA4Preview>
    );

    expect(markup).toContain('data-document-frame="three-dimensional"');
    expect(markup).toContain('stroke="#123456"');
    expect(markup).toContain('viewBox="0 0 794 1123"');
  });

  it("applies the configured four-sided document margins in typographic points", () => {
    const markup = renderToStaticMarkup(
      <ResponsiveA4Preview
        settings={{
          ...DEFAULT_PLATFORM_DOCUMENT_SETTINGS,
          pageMarginTopMm: 12.7,
          pageMarginRightMm: 25.4,
          pageMarginBottomMm: 5,
          pageMarginLeftMm: 0,
        }}
      >
        <p>محتوى الوثيقة</p>
      </ResponsiveA4Preview>
    );

    expect(markup).toContain(
      "padding:36.000000pt 72.000000pt 14.173228pt 0.000000pt"
    );
  });

  it("renders the fitted A4 page without a default frame or zoom controls", () => {
    const markup = renderToStaticMarkup(
      <ResponsiveA4Preview>
        <p>محتوى الوثيقة</p>
      </ResponsiveA4Preview>
    );

    expect(DEFAULT_PLATFORM_DOCUMENT_SETTINGS.frameStyle).toBe("none");
    expect(markup).toContain("document-a4-preview-page");
    expect(markup).toContain("background-image:none;");
    expect(markup).not.toContain("data-document-frame=");
    expect(markup).toContain("محتوى الوثيقة");
    expect(markup).not.toContain("document-a4-page-break-marker");
    expect(markup).not.toContain("تكبير معاينة الورقة");
    expect(markup).not.toContain("تصغير المعاينة");
    expect(markup).not.toContain("إعادة ضبط التكبير");
  });

  it("renders a visible marker at the start of the second page", () => {
    const markup = renderToStaticMarkup(
      <DocumentPageBreakMarkers pageHeight={2246} scale={0.5} />
    );

    expect(markup).toContain('class="document-a4-page-break-marker"');
    expect(markup).toContain("بداية الصفحة 2");
    expect(markup).toMatch(/top:561\.25\d+px/);
    expect(markup).toContain('aria-hidden="true"');
  });

  it("repeats the frame tile for every A4 sheet in a long document", () => {
    const markup = renderToStaticMarkup(
      <DocumentFrameDecoration
        frameStyle="f04g"
        frameColor="#123456"
        frameWidthPt={1}
        pageHeightPx={2246}
      />
    );

    expect(markup).toContain('viewBox="0 0 794 2246"');
    expect(markup).toContain('patternUnits="userSpaceOnUse"');
    expect(markup).toContain('width="794" height="1123"');
    expect(markup).toContain('fill="url(#document-page-border-');
  });
});
