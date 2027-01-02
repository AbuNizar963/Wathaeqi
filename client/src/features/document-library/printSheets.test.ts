import { describe, expect, it } from "vitest";
import {
  buildPrintHtml,
  buildSinglePdfPagesHtml,
  buildPrintSheets,
  createCutMarksMarkup,
  groupPages,
  PRINT_CUT_MARKS_CSS,
} from "./printSheets";
import type { PrintOptions, SourcePage } from "./types";

function page(index: number): SourcePage {
  return {
    src: `data:image/jpeg;base64,page-${index}`,
    width: 1240,
    height: 1754,
  };
}

const pages = [1, 2, 3, 4, 5].map(page);

const baseOptions: PrintOptions = {
  pagesPerSheet: 1,
  marginMm: 8,
  headerText: "",
  footerText: "",
  showPageNumbers: true,
};

describe("document print sheet layout", () => {
  it("supports Word narrow and normal sheet margin presets without clipping", () => {
    expect(buildPrintHtml(pages, { ...baseOptions, marginMm: 12.7 })).toContain(
      "padding: 12.7mm"
    );
    expect(buildPrintHtml(pages, { ...baseOptions, marginMm: 25.4 })).toContain(
      "padding: 25.4mm"
    );
  });
  it("builds a printable document without a second manual-print screen", () => {
    const html = buildPrintHtml(pages, baseOptions);

    expect(html).toContain("@page { size: A4 portrait; margin: 0; }");
    expect(html).toContain('class="sheet"');
    expect(html).not.toContain("about:blank");
    expect(html).not.toContain("اضغط هنا لفتح الطباعة");
  });

  it("places one, two, four, six, or eight pages on each A4 sheet", () => {
    expect(groupPages(pages, 1)).toHaveLength(5);
    expect(groupPages(pages, 2)).toHaveLength(3);
    expect(groupPages(pages, 4)).toHaveLength(2);
    expect(groupPages(pages, 4).at(-1)).toHaveLength(1);
    expect(groupPages(pages, 6)).toHaveLength(1);
    expect(groupPages(pages, 8)).toHaveLength(1);
  });

  it("renders the selected grid and keeps every page in the output", () => {
    const html = buildPrintHtml(pages, {
      ...baseOptions,
      pagesPerSheet: 4,
      headerText: "وزارة الداخلية",
      footerText: "نسخة أرشيفية",
    });
    expect(html).toContain("grid portrait per-4");
    expect(html).toContain("grid-auto-flow: row");
    expect(html).toContain('class="grid portrait per-4" dir="ltr"');
    expect(html.match(/<section class="sheet">/g)).toHaveLength(2);
    expect(html.match(/<img /g)).toHaveLength(5);
    expect(html).toContain("وزارة الداخلية");
    expect(html).toContain("نسخة أرشيفية");
    expect(html).toContain("ورقة 1 من 2");
  });

  it("defaults two pages to landscape but keeps four pages portrait", () => {
    const twoUp = buildPrintHtml(pages.slice(0, 2), {
      ...baseOptions,
      pagesPerSheet: 2,
    });
    expect(twoUp).toContain("@page { size: A4 landscape; margin: 0; }");
    expect(twoUp).toContain('class="grid landscape per-2" dir="ltr"');

    const fourUp = buildPrintHtml(pages.slice(0, 4), {
      ...baseOptions,
      pagesPerSheet: 4,
    });
    expect(fourUp).toContain("@page { size: A4 portrait; margin: 0; }");
    expect(fourUp).toContain('class="grid portrait per-4" dir="ltr"');
  });

  it("repeats each source page in its own sheet without mixing sequential pages", () => {
    const sheets = buildPrintSheets(pages.slice(0, 3), "repeat", 4);
    expect(sheets).toHaveLength(3);
    expect(sheets.map(sheet => sheet.map(item => item.src))).toEqual([
      [
        "data:image/jpeg;base64,page-1",
        "data:image/jpeg;base64,page-1",
        "data:image/jpeg;base64,page-1",
        "data:image/jpeg;base64,page-1",
      ],
      [
        "data:image/jpeg;base64,page-2",
        "data:image/jpeg;base64,page-2",
        "data:image/jpeg;base64,page-2",
        "data:image/jpeg;base64,page-2",
      ],
      [
        "data:image/jpeg;base64,page-3",
        "data:image/jpeg;base64,page-3",
        "data:image/jpeg;base64,page-3",
        "data:image/jpeg;base64,page-3",
      ],
    ]);
    expect(
      buildPrintSheets(pages.slice(0, 3), "sequential", 2).map(sheet =>
        sheet.map(item => item.src)
      )
    ).toEqual([
      ["data:image/jpeg;base64,page-1", "data:image/jpeg;base64,page-2"],
      ["data:image/jpeg;base64,page-3"],
    ]);
  });

  it("keeps one-up output at full A4 size and lays out repeated copies on one sheet", () => {
    const oneUp = buildPrintHtml([page(1)], { ...baseOptions, marginMm: 0 });
    expect(oneUp).toContain("@page { size: A4 portrait; margin: 0; }");
    expect(oneUp).toContain("width: 210mm;");
    expect(oneUp).toContain("height: 297mm;");
    expect(oneUp).toContain(
      ".per-1 { grid-template-columns: 1fr; grid-template-rows: 1fr; }"
    );

    const repeated = buildPrintHtml([page(1)], {
      ...baseOptions,
      pagesPerSheet: 1,
      layoutMode: "repeat",
      copiesPerSheet: 4,
    });
    expect(repeated.match(/<section class="sheet">/g)).toHaveLength(1);
    expect(repeated.match(/<img /g)).toHaveLength(4);
    expect(repeated.match(/page-1/g)).toHaveLength(4);
  });

  it("applies landscape paper dimensions and grid orientation", () => {
    const html = buildPrintHtml(pages.slice(0, 2), {
      ...baseOptions,
      pagesPerSheet: 2,
      orientation: "landscape",
      marginMm: 0,
    });
    expect(html).toContain("@page { size: A4 landscape; margin: 0; }");
    expect(html).toContain("width: 297mm;");
    expect(html).toContain("height: 210mm;");
    expect(html).toContain(
      ".grid.landscape.per-2 { grid-template-columns: 1fr 1fr; grid-template-rows: 1fr; }"
    );
  });

  it("escapes header and footer text instead of injecting HTML", () => {
    const html = buildPrintHtml([page(1)], {
      ...baseOptions,
      headerText: '<script>alert("x")</script>',
      footerText: "A & B",
    });
    expect(html).not.toContain("<script>");
    expect(html).toContain("&lt;script&gt;");
    expect(html).toContain("A &amp; B");
  });

  it("rejects unsafe image sources instead of embedding them in generated markup", () => {
    const html = buildPrintHtml(
      [{ ...page(1), src: 'javascript:alert("x")' }],
      baseOptions
    );
    expect(html).not.toContain("javascript:");
    expect(html).toContain('<img src="" alt="" />');
  });

  it("keeps the outside page margin separate from the adjustable cut margin", () => {
    const html = buildPrintHtml(pages, {
      ...baseOptions,
      pagesPerSheet: 4,
      marginMm: 8,
      cutMarginMm: 5,
      showCutMarks: true,
    });

    expect(html).toContain("padding: 8mm;");
    expect(html).toContain('style="gap: 5mm"');
    expect(html).not.toContain("border: 0.2mm solid #e2e8f0");
    // The complete 4-up sheet has four marks; the final one-page sheet has none.
    expect(html.match(/class="cut-mark cut-mark--/g)).toHaveLength(4);
  });

  it("builds a separate physical A4 page for every rasterized PDF page", () => {
    const pdfPages = pages.slice(0, 3).map(item => ({
      ...item,
      widthPt: 595,
      heightPt: 842,
    }));
    const html = buildSinglePdfPagesHtml(pdfPages, "portrait");

    expect(html).toContain("@page pdfpage0 { size: A4 portrait; margin: 0; }");
    expect(html).toContain("@page pdfpage1 { size: A4 portrait; margin: 0; }");
    expect(html).toContain("@page pdfpage2 { size: A4 portrait; margin: 0; }");
    expect(html.match(/<section class="page page\d+">/g)).toHaveLength(3);
    expect(html.match(/<img /g)).toHaveLength(3);
    expect(html).toContain(
      ".page2 { page: pdfpage2; width: 595pt; height: 842pt; }"
    );
    expect(html).toContain(
      ".page:last-child { break-after: auto; page-break-after: auto; }"
    );
    expect(html).toContain("object-fit: contain");
  });

  it("uses landscape PDF page dimensions consistently for every page", () => {
    const html = buildSinglePdfPagesHtml(
      [{ ...page(1), widthPt: 842, heightPt: 595 }],
      "landscape"
    );

    expect(html).toContain("@page pdfpage0 { size: A4 landscape; margin: 0; }");
    expect(html).toContain(
      ".page0 { page: pdfpage0; width: 842pt; height: 595pt; }"
    );
  });

  it("rejects invalid PDF page dimensions and unsafe image schemes", () => {
    expect(() =>
      buildSinglePdfPagesHtml(
        [{ ...page(1), widthPt: 0, heightPt: 842 }],
        "portrait"
      )
    ).toThrow("أبعاد صفحة PDF غير صالحة للطباعة");

    const html = buildSinglePdfPagesHtml(
      [
        {
          ...page(1),
          src: "javascript:alert(1)",
          widthPt: 595,
          heightPt: 842,
        },
      ],
      "portrait"
    );
    expect(html).toContain('<img src="" alt="" />');
    expect(html).not.toContain("javascript:");
  });

  it("draws tiny dotted guides across real cut edges and omits them without space or adjacency", () => {
    const portrait = createCutMarksMarkup(4, 4, "portrait", 3);
    expect(portrait.match(/cut-mark--vertical/g)).toHaveLength(2);
    expect(portrait.match(/cut-mark--horizontal/g)).toHaveLength(2);
    expect(portrait).toContain("height:calc(50.0000% - 1.5000mm)");
    expect(portrait).toContain("width:calc(50.0000% - 1.5000mm)");
    expect(PRINT_CUT_MARKS_CSS).toContain("0.15mm dotted");
    expect(createCutMarksMarkup(2, 2, "landscape", 5)).toContain(
      "cut-mark--vertical"
    );
    expect(createCutMarksMarkup(2, 2, "portrait", 5)).toContain(
      "cut-mark--horizontal"
    );
    expect(createCutMarksMarkup(1, 4, "portrait", 3)).toBe("");
    expect(createCutMarksMarkup(4, 4, "portrait", 0)).toBe("");
    const oneUp = buildPrintHtml([page(1)], {
      ...baseOptions,
      showCutMarks: true,
    });
    expect(oneUp.match(/<span class="cut-mark /g)).toBeNull();
  });
});

describe("Word-style page numbering", () => {
  it("substitutes {page}/{pages} tokens with arabic numbering", () => {
    const html = buildPrintHtml([page(1), page(2)], {
      ...baseOptions,
      footerText: "صفحة {page} من {pages}",
      showPageNumbers: false,
    });
    expect(html).toContain("صفحة 1 من 2");
    expect(html).toContain("صفحة 2 من 2");
  });

  it("honours roman format and pageNumberStart", () => {
    const html = buildPrintHtml([page(1), page(2)], {
      ...baseOptions,
      footerText: "{page}/{pages}",
      showPageNumbers: false,
      pageNumberFormat: "roman-upper",
      pageNumberStart: 3,
    });
    expect(html).toContain("III/IV");
  });

  it("suppresses header/footer and counter on first page when differentFirstPage", () => {
    const html = buildPrintHtml([page(1), page(2)], {
      ...baseOptions,
      headerText: "ترويسة",
      footerText: "تذييل {page}",
      showPageNumbers: true,
      differentFirstPage: true,
    });
    expect(html).not.toContain("تذييل 1");
    expect(html).toContain("تذييل 2");
    expect(html.match(/ترويسة/g)).toHaveLength(1);
  });

  it("keeps legacy counter text when no page setup options are given", () => {
    const html = buildPrintHtml([page(1), page(2)], {
      ...baseOptions,
      showPageNumbers: true,
    });
    expect(html).toContain("ورقة 1 من 2");
    expect(html).toContain("ورقة 2 من 2");
  });
});

describe("Word-style paper size", () => {
  it("honours A5 portrait sheet size and @page", () => {
    const html = buildPrintHtml([page(1)], {
      ...baseOptions,
      pageSize: "A5",
      marginMm: 0,
    });
    expect(html).toContain("@page { size: A5 portrait; margin: 0; }");
    expect(html).toContain("width: 148mm;");
    expect(html).toContain("height: 210mm;");
  });

  it("honours A3 landscape sheet size and @page", () => {
    const html = buildPrintHtml([page(1)], {
      ...baseOptions,
      pageSize: "A3",
      orientation: "landscape",
      marginMm: 0,
    });
    expect(html).toContain("@page { size: A3 landscape; margin: 0; }");
    expect(html).toContain("width: 420mm;");
    expect(html).toContain("height: 297mm;");
  });

  it("uses explicit millimetres for Letter and swaps them in landscape", () => {
    const portrait = buildPrintHtml([page(1)], {
      ...baseOptions,
      pageSize: "Letter",
      marginMm: 0,
    });
    expect(portrait).toContain("@page { size: 215.9mm 279.4mm; margin: 0; }");
    expect(portrait).toContain("width: 215.9mm;");
    const landscape = buildPrintHtml([page(1)], {
      ...baseOptions,
      pageSize: "Legal",
      orientation: "landscape",
      marginMm: 0,
    });
    expect(landscape).toContain("@page { size: 355.6mm 215.9mm; margin: 0; }");
    expect(landscape).toContain("width: 355.6mm;");
  });

  it("falls back to A4 for unknown sizes and sizes single-PDF pages in points", () => {
    const html = buildPrintHtml([page(1)], {
      ...baseOptions,
      // @ts-expect-error runtime guard for untrusted option values
      pageSize: "Tabloid",
      marginMm: 0,
    });
    expect(html).toContain("@page { size: A4 portrait; margin: 0; }");
    const pdf = buildSinglePdfPagesHtml(
      [{ ...page(1), widthPt: 420, heightPt: 595 }],
      "portrait",
      "A5"
    );
    expect(pdf).toContain("@page pdfpage0 { size: A5 portrait; margin: 0; }");
    // 148mm at 72dpi = 420pt, 210mm = 595pt.
    expect(pdf).toContain("width: 420pt; height: 595pt;");
  });
});
