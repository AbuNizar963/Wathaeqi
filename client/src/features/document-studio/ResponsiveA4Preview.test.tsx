import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import ResponsiveA4Preview, {
  DocumentPageBreakMarkers,
  getResponsiveA4PreviewLayout,
} from "./ResponsiveA4Preview";
import DocumentFrameDecoration, {
  mapLandscapeFrameInsetsToPortrait,
  prepareDocumentFrameForLandscape,
} from "./DocumentFrameDecoration";
import { DEFAULT_PLATFORM_DOCUMENT_SETTINGS } from "@shared/features/platform-settings/platformDocumentSettings";
import { A4_PREVIEW_PAGE_HEIGHT, A4_PREVIEW_WIDTH } from "./documentPageLayout";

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

  it("positions the frame outside the text margins with a 2 mm safety gap", () => {
    const markup = renderToStaticMarkup(
      <DocumentFrameDecoration
        frameStyle="box"
        frameColor="#123456"
        frameWidthPt={1}
        pageMarginsMm={{ top: 5, right: 8, bottom: 6, left: 10 }}
      />
    );

    expect(markup).toMatch(/x="29\.58/);
    expect(markup).toMatch(/y="10\.67/);
    expect(markup).toMatch(/width="742\.39/);
    expect(markup).toMatch(/height="1097\.86/);
  });

  it("keeps the complete border stroke inside the paper at zero edge offset", () => {
    const markup = renderToStaticMarkup(
      <DocumentFrameDecoration
        frameStyle="box"
        frameColor="#123456"
        frameWidthPt={100}
        pageMarginsMm={{ top: 0, right: 0, bottom: 0, left: 0 }}
        framePosition="edge"
        frameOffsetsMm={{ top: 0, right: 0, bottom: 0, left: 0 }}
      />
    );

    expect(markup).toContain('x="2.5"');
    expect(markup).toContain('y="2.5"');
    expect(markup).toContain('width="789"');
    expect(markup).toContain('height="1118"');
  });

  it("keeps a text-relative border stroke inside the paper when margins collapse to zero", () => {
    const markup = renderToStaticMarkup(
      <DocumentFrameDecoration
        frameStyle="box"
        frameColor="#123456"
        frameWidthPt={100}
        pageMarginsMm={{ top: 0, right: 0, bottom: 0, left: 0 }}
        framePosition="text"
        frameOffsetsMm={{ top: 0, right: 0, bottom: 0, left: 0 }}
      />
    );

    expect(markup).toContain('x="2.5"');
    expect(markup).toContain('y="2.5"');
    expect(markup).toContain('width="789"');
    expect(markup).toContain('height="1118"');
  });

  it("falls back safely when persisted frame geometry contains invalid numbers", () => {
    const markup = renderToStaticMarkup(
      <DocumentFrameDecoration
        frameStyle="box"
        frameColor="#123456"
        frameWidthPt={Number.NaN}
        pageHeightPx={Number.POSITIVE_INFINITY}
        pageMarginsMm={{
          top: Number.NaN,
          right: Number.POSITIVE_INFINITY,
          bottom: -4,
          left: 0,
        }}
      />
    );

    expect(markup).toContain('viewBox="0 0 794 1123"');
    expect(markup).not.toContain("NaN");
    expect(markup).not.toContain("Infinity");
    expect(markup).toContain('stroke-width="1.333"');
  });

  it("measures the border from the paper edge when selected", () => {
    const markup = renderToStaticMarkup(
      <DocumentFrameDecoration
        frameStyle="box"
        frameColor="#123456"
        frameWidthPt={1}
        pageMarginsMm={{ top: 12, right: 12, bottom: 12, left: 12 }}
        framePosition="edge"
        frameOffsetMm={7}
      />
    );

    expect(markup).toMatch(/x="27\.13/);
    expect(markup).toMatch(/y="27\.13/);
  });

  it("keeps at least 6 mm between the frame stroke and the text with live 5 mm margins", () => {
    const markup = renderToStaticMarkup(
      <ResponsiveA4Preview
        settings={{
          ...DEFAULT_PLATFORM_DOCUMENT_SETTINGS,
          frameStyle: "box",
          framePosition: "text",
          frameOffsetMm: 2,
          frameOffsetTopMm: 2,
          frameOffsetRightMm: 2,
          frameOffsetBottomMm: 2,
          frameOffsetLeftMm: 2,
          pageMarginTopMm: 5,
          pageMarginRightMm: 5,
          pageMarginBottomMm: 5,
          pageMarginLeftMm: 5,
        }}
      >
        <p>محتوى الوثيقة</p>
      </ResponsiveA4Preview>
    );

    // Frame inner edge sits 2mm inside the 5mm margin (at 3mm); the text
    // padding grows to 9mm so the visible frame-to-text gap is 6mm.
    expect(markup).toContain(
      "padding:9.000000mm 9.000000mm 9.000000mm 9.000000mm"
    );
    expect(markup).toMatch(/data-document-frame-insets="10\.67/);
  });

  it("maps physical landscape offsets to the rotated portrait SVG axes", () => {
    expect(
      mapLandscapeFrameInsetsToPortrait({
        top: 10,
        right: 20,
        bottom: 30,
        left: 40,
      })
    ).toEqual({ top: 20, right: 30, bottom: 40, left: 10 });
  });

  it("supports independent border distances on all four sides", () => {
    const markup = renderToStaticMarkup(
      <DocumentFrameDecoration
        frameStyle="box"
        frameColor="#123456"
        frameWidthPt={1}
        pageMarginsMm={{ top: 10, right: 12, bottom: 14, left: 16 }}
        framePosition="edge"
        frameOffsetsMm={{ top: 3, right: 5, bottom: 7, left: 9 }}
      />
    );

    expect(markup).toMatch(/x="34\.69/);
    expect(markup).toMatch(/y="12\.00/);
    expect(markup).toMatch(/width="739\.73/);
    expect(markup).toMatch(/height="1083\.85/);
  });

  it.each(["box", "shadow", "double", "three-dimensional"] as const)(
    "rebuilds the %s border using physical landscape offsets",
    style => {
      type FakeSvgElement = {
        tagName: string;
        children: FakeSvgElement[];
        getAttribute: (name: string) => string | null;
        setAttribute: (name: string, value: string) => void;
        append: (child: FakeSvgElement) => void;
        querySelector: (selector: string) => FakeSvgElement | null;
        querySelectorAll: (selector: string) => FakeSvgElement[];
      };
      const createElement = (tagName: string): FakeSvgElement => {
        const attributes = new Map<string, string>();
        const children: FakeSvgElement[] = [];
        return {
          tagName,
          children,
          getAttribute: (name: string) => attributes.get(name) ?? null,
          setAttribute: (name: string, value: string) =>
            attributes.set(name, value),
          append: (child: FakeSvgElement) => {
            children.push(child);
          },
          querySelector: (selector: string) =>
            selector === "defs pattern" ? pattern : null,
          querySelectorAll: (selector: string) =>
            children.filter(child =>
              selector === ":scope > rect"
                ? child.tagName === "rect"
                : selector === ":scope > path" && child.tagName === "path"
            ),
        };
      };
      const pattern = createElement("pattern");
      const frame = createElement("svg");
      const rectangleCount = style === "shadow" || style === "double" ? 2 : 1;
      frame.setAttribute("data-document-frame", style);
      frame.setAttribute("data-document-frame-insets", "10,20,30,40");

      for (let index = 0; index < rectangleCount; index += 1) {
        pattern.append(createElement("rect"));
      }
      if (style === "three-dimensional") {
        pattern.append(createElement("path"));
        pattern.append(createElement("path"));
      }

      prepareDocumentFrameForLandscape(frame as unknown as SVGSVGElement);

      const rectangles = pattern.querySelectorAll(":scope > rect");
      expect(rectangles).toHaveLength(rectangleCount);
      const baseRectangle =
        style === "double" ? rectangles[0] : rectangles[rectangles.length - 1];
      expect(baseRectangle?.getAttribute("x")).toBe("10");
      expect(baseRectangle?.getAttribute("y")).toBe("20");
      expect(baseRectangle?.getAttribute("width")).toBe("754");
      expect(baseRectangle?.getAttribute("height")).toBe("1063");

      if (style === "shadow") {
        expect(rectangles[0]?.getAttribute("x")).toBe("21");
        expect(rectangles[0]?.getAttribute("y")).toBe("31");
        expect(rectangles[0]?.getAttribute("width")).toBe("743");
        expect(rectangles[0]?.getAttribute("height")).toBe("1052");
      }
      if (style === "double") {
        expect(rectangles[1]?.getAttribute("x")).toBe("21");
        expect(rectangles[1]?.getAttribute("y")).toBe("31");
        expect(rectangles[1]?.getAttribute("width")).toBe("732");
        expect(rectangles[1]?.getAttribute("height")).toBe("1041");
      }
      if (style === "three-dimensional") {
        const paths = pattern.querySelectorAll(":scope > path");
        expect(paths[0]?.getAttribute("d")).toBe("M18 1075V28H756");
        expect(paths[1]?.getAttribute("d")).toBe("M756 28V1075H18");
      }
    }
  );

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

  it("applies the configured four-sided document margins in millimeters", () => {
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
      "padding:12.700000mm 25.400000mm 5.000000mm 0.000000mm"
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
    expect(markup).toContain("border-radius:0;");
    expect(markup).not.toContain("data-document-frame=");
    expect(markup).toContain("محتوى الوثيقة");
    expect(markup).not.toContain("document-a4-page-break-marker");
    expect(markup).not.toContain("تكبير المعاينة");
    expect(markup).not.toContain("تصغير المعاينة");
    expect(markup).not.toContain("إعادة ضبط التكبير");
  });

  it("opts into accessible controls outside the physical page and export clone", () => {
    const markup = renderToStaticMarkup(
      <ResponsiveA4Preview showControls>
        <p>محتوى الوثيقة</p>
      </ResponsiveA4Preview>
    );
    const pageStart = markup.indexOf(
      'class="document-a4-page document-a4-preview-page"'
    );

    expect(markup).toContain('aria-label="تصغير المعاينة"');
    expect(markup).toContain('aria-label="تكبير المعاينة"');
    expect(markup).toContain('aria-label="ملاءمة المعاينة لعرض الشاشة"');
    expect(markup).toContain('aria-label="ملء الشاشة"');
    expect(markup).toContain('aria-label="نسبة تكبير المعاينة"');
    expect(markup).toContain('aria-pressed="false"');
    expect(markup).toContain('class="document-a4-preview-scrollport"');
    expect(markup).toContain('class="document-a4-preview-canvas"');
    expect(markup.indexOf("document-a4-preview-toolbar")).toBeLessThan(
      pageStart
    );
    expect(markup.slice(pageStart)).not.toContain("<button");
    expect(markup.slice(pageStart)).toContain(`width:${A4_PREVIEW_WIDTH}px`);
    expect(markup.slice(pageStart)).toContain("محتوى الوثيقة");
    expect(markup).not.toContain('role="dialog"');
  });

  it.each([280, 288, 320, 390, 768, 1440])(
    "fits the preview in a %ipx container without changing A4 dimensions",
    availableWidth => {
      const layout = getResponsiveA4PreviewLayout(availableWidth, 100);

      expect(layout.width).toBeLessThanOrEqual(availableWidth);
      expect(A4_PREVIEW_WIDTH * layout.scale).toBeLessThanOrEqual(
        availableWidth
      );
      expect(layout.scale).toBeLessThanOrEqual(1);
      expect(layout.pageHeight).toBe(A4_PREVIEW_PAGE_HEIGHT);
      expect(layout.height).toBe(
        Math.ceil(A4_PREVIEW_PAGE_HEIGHT * layout.scale)
      );
    }
  );

  it("retains the entire scaled height and scrollable width of a zoomed multi-page document", () => {
    const fit = getResponsiveA4PreviewLayout(288, A4_PREVIEW_PAGE_HEIGHT * 3);
    const zoomed = getResponsiveA4PreviewLayout(
      288,
      A4_PREVIEW_PAGE_HEIGHT * 3,
      2
    );

    expect(zoomed.pageHeight).toBe(A4_PREVIEW_PAGE_HEIGHT * 3);
    expect(zoomed.scale).toBe(fit.scale * 2);
    expect(zoomed.width).toBe(576);
    expect(zoomed.height).toBe(Math.ceil(zoomed.pageHeight * zoomed.scale));
    expect(getResponsiveA4PreviewLayout(288, 100).pageHeight).toBe(
      A4_PREVIEW_PAGE_HEIGHT
    );
  });

  it("bounds zoom and rejects invalid screen geometry without corrupting A4 size", () => {
    expect(getResponsiveA4PreviewLayout(320, 100, 0).scale).toBeCloseTo(
      320 / A4_PREVIEW_WIDTH
    );
    expect(getResponsiveA4PreviewLayout(320, 100, 99).scale).toBeCloseTo(
      (320 / A4_PREVIEW_WIDTH) * 3
    );
    expect(getResponsiveA4PreviewLayout(NaN, NaN, NaN)).toMatchObject({
      scale: 1,
      pageHeight: A4_PREVIEW_PAGE_HEIGHT,
    });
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
