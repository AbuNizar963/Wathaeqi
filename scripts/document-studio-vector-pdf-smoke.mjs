import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { getDocument, OPS } from "pdfjs-dist/legacy/build/pdf.mjs";
import { tsImport } from "tsx/esm/api";

const browser = await chromium.launch({ headless: true });

function normalizeExtractedPdfText(value) {
  const words = value
    .normalize("NFKC")
    .split(/\s{2,}/)
    .map(word => {
      const compact = word.replace(/\s+/g, "");
      return /[\u0600-\u06ff]/.test(compact)
        ? Array.from(compact).reverse().join("")
        : compact;
    });
  return words.reverse().join(" ");
}

try {
  const page = await browser.newPage();
  const html = [
    "<!doctype html>",
    '<html lang="ar" dir="rtl">',
    "<head>",
    '<meta charset="utf-8" />',
    "<style>",
    "@page { size: A4; margin: 12.7mm; }",
    "html, body { margin: 0; padding: 0; }",
    "body { color: #111827; font-family: Arial, sans-serif; direction: rtl; font-size: 16pt; }",
    ".document-page { min-height: 250mm; break-after: page; page-break-after: always; }",
    ".document-page:last-child { break-after: auto; page-break-after: auto; }",
    "</style>",
    "</head>",
    "<body>",
    "<main>",
    '<section class="document-page">',
    "<h1>وثائقي اختبار PDF المتجهي</h1>",
    "<p>هذا نص عربي قابل للتحديد والبحث داخل ملف PDF.</p>",
    "</section>",
    '<section class="document-page">',
    "<h2>الصفحة الثانية</h2>",
    "<p>اختبار فواصل الصفحات وتدفق المستند.</p>",
    "</section>",
    "</main>",
    "</body>",
    "</html>",
  ].join("\n");

  await page.setContent(html);
  const pdf = await page.pdf({
    format: "A4",
    printBackground: true,
    preferCSSPageSize: true,
  });

  assert.equal(pdf.subarray(0, 5).toString("ascii"), "%PDF-");
  const loadingTask = getDocument({
    data: new Uint8Array(pdf),
    useSystemFonts: true,
  });
  const document = await loadingTask.promise;

  let normalizedText;
  try {
    assert.equal(document.numPages, 2, "Expected exactly two A4 pages.");

    const extracted = [];
    for (let pageNumber = 1; pageNumber <= document.numPages; pageNumber++) {
      const pdfPage = await document.getPage(pageNumber);
      const textContent = await pdfPage.getTextContent();
      extracted.push(textContent.items.map(item => item.str).join(" "));
    }

    normalizedText = extracted.map(normalizeExtractedPdfText);
    console.log("Normalized PDF page text:", JSON.stringify(normalizedText));

    assert.ok(
      normalizedText[0].includes("وثائقي") &&
        normalizedText[0].includes("المتجهي"),
      "Arabic text was not recoverable from page one."
    );
    assert.ok(
      normalizedText[1].includes("الثانية"),
      "Page-two Arabic text was not recoverable."
    );

    console.log(
      "Vector PDF smoke test passed:",
      JSON.stringify({
        bytes: pdf.length,
        pages: document.numPages,
        extractedText: normalizedText,
      })
    );
  } finally {
    await loadingTask.destroy();
  }

  // Exercise the production vector-print CSS against the app's raster print
  // rules. Those legacy rules force one A4 sheet and hide later watermarks.
  const { buildDocumentStudioVectorPrintCss } = await tsImport(
    "../client/src/features/document-studio/documentStudioVectorPrint.ts",
    import.meta.url
  );
  const vectorPrintCss = buildDocumentStudioVectorPrintCss();
  const scopedVectorPrintCss = vectorPrintCss
    .replace("html, body {", "#wathaeqi-print-root {")
    .replaceAll(
      ".document-studio-vector-root",
      "#wathaeqi-print-root .document-studio-vector-root"
    );
  const appRasterPrintCss = `
    @page { size: A4 portrait; margin: 0; }
    html, body { margin: 0; padding: 0; }
    body:has(.document-a4-page) * { visibility: hidden; }
    body:has(.document-a4-page) *:has(.document-a4-page) {
      position: static !important;
      overflow: visible !important;
      transform: none !important;
    }
    body:has(.document-a4-page) .document-a4-page {
      position: absolute !important;
      top: 0;
      left: 0;
      width: 210mm;
      max-width: none;
      min-height: 297mm;
      margin: 0;
      padding: 10mm;
      overflow: visible;
    }
    .document-a4-page .document-watermark-layer {
      position: fixed;
      top: 0;
      left: 0;
      width: 210mm;
      height: 297mm;
      overflow: hidden;
    }
    .document-a4-page .document-watermark-layer .page-watermark:not(:first-child) {
      display: none;
    }
    .document-a4-page .document-watermark-layer .page-watermark:first-child {
      top: 0 !important;
      width: 210mm !important;
      height: 297mm !important;
    }
    .document-a4-page > :not(style):not(.document-watermark-layer) {
      min-width: 0;
      position: relative;
      z-index: 2;
    }
    .document-watermark-layer {
      position: absolute;
      inset: 0 auto auto 0;
      width: 100%;
      height: 100%;
      overflow: hidden;
    }
    .page-watermark {
      position: absolute;
      inset: 0;
      width: 210mm;
      height: 297mm;
      overflow: hidden;
    }
    .page-watermark span { font: 18pt Arial, sans-serif; }
    #wathaeqi-print-root,
    #wathaeqi-print-root * { visibility: visible !important; }
    .document-page {
      min-height: 240mm;
      break-inside: avoid;
      page-break-inside: avoid;
    }
  `;
  const vectorFixture = [
    "<!doctype html>",
    '<html lang="en" dir="ltr">',
    '<head><meta charset="utf-8"></head>',
    "<body>",
    '<div id="wathaeqi-print-root" dir="ltr">',
    '<div class="document-studio-vector-root document-a4-page" style="--document-studio-vector-content-height:594mm;--document-studio-vector-padding:10mm;min-height:594mm;padding:10mm">',
    '<div class="document-watermark-layer">',
    '<div class="page-watermark" style="top:0"><span>WATERMARK_FIRST_PAGE</span></div>',
    '<div class="page-watermark" style="top:297mm"><span>WATERMARK_SECOND_PAGE</span></div>',
    "</div>",
    '<svg data-document-frame viewBox="0 0 794 1123" preserveAspectRatio="none" style="position:absolute;inset:0;width:100%;height:100%;pointer-events:none"><rect x="20" y="20" width="754" height="1083" fill="none" stroke="#111827" stroke-width="2"/></svg>',
    "<main>",
    '<section class="document-page"><header class="document-letterhead" data-document-print-section="header"><p>LIVE_HEADER_MARKER</p></header><h1>FIRST_PAGE_CONTENT</h1><p>Long first-page content remains selectable.</p><table><thead><tr><th>TABLE_HEADING_MARKER</th></tr></thead><tbody><tr><td>TABLE_CELL_MARKER</td></tr></tbody></table><svg viewBox="0 0 48 24" width="48" height="24" aria-label="vector image fixture"><rect x="1" y="1" width="46" height="22" fill="none" stroke="#111827" stroke-width="2"/><path d="M4 18 16 6 28 18 36 10 44 18" fill="none" stroke="#111827" stroke-width="2"/></svg></section>',
    '<section class="document-page"><h2>SECOND_PAGE_OK</h2><p>Long second-page content remains selectable.</p><footer class="document-signature-block" data-document-print-section="footer"><p>SIGNATURE_BLOCK_MARKER</p></footer></section>',
    "</main>",
    "</div>",
    "</div>",
    "</body>",
    "</html>",
  ].join("\\n");

  // Match the live A4 preview width instead of Chromium's default desktop viewport.
  await page.setViewportSize({ width: 794, height: 1123 });
  await page.setContent(vectorFixture);
  await page.addStyleTag({ content: appRasterPrintCss });
  await page.addStyleTag({ content: scopedVectorPrintCss });
  await page.emulateMedia({ media: "print" });
  const printLayout = await page.evaluate(() => {
    const root = document.querySelector(".document-studio-vector-root");
    const layer = root?.querySelector(".document-watermark-layer");
    const secondWatermark = layer?.querySelector(
      ".page-watermark:nth-child(2)"
    );
    const frame = root?.querySelector("svg[data-document-frame]");
    if (!root || !layer || !secondWatermark || !frame) {
      throw new Error("The vector print fixture is missing its page layers.");
    }
    return {
      rootPosition: getComputedStyle(root).position,
      rootMinHeight: getComputedStyle(root).minHeight,
      layerPosition: getComputedStyle(layer).position,
      layerHeight: getComputedStyle(layer).height,
      secondWatermarkDisplay: getComputedStyle(secondWatermark).display,
      framePosition: getComputedStyle(frame).position,
      frameHeight: getComputedStyle(frame).height,
      rootBoxSizing: getComputedStyle(root).boxSizing,
      rootWidth: getComputedStyle(root).width,
      rootClientWidth: root.clientWidth,
      rootScrollWidth: root.scrollWidth,
      firstSection: root
        .querySelector(".document-page")
        ?.getBoundingClientRect()
        .toJSON(),
      secondSection: root
        .querySelectorAll(".document-page")[1]
        ?.getBoundingClientRect()
        .toJSON(),
    };
  });
  assert.equal(printLayout.rootPosition, "relative");
  assert.equal(
    printLayout.rootBoxSizing,
    "border-box",
    "The A4 root must include its padding within the physical page width."
  );
  assert.ok(
    printLayout.rootScrollWidth <= printLayout.rootClientWidth + 1,
    "The vector print root overflows horizontally beyond the A4 sheet."
  );
  assert.ok(
    printLayout.firstSection.right <= 794 + 1,
    "The first page content extends beyond the A4 sheet."
  );
  assert.ok(
    printLayout.secondSection.right <= 794 + 1,
    "The second page content extends beyond the A4 sheet."
  );
  assert.equal(printLayout.layerPosition, "fixed");
  assert.equal(printLayout.secondWatermarkDisplay, "none");
  assert.equal(printLayout.framePosition, "fixed");
  console.log("Vector print CSS overrides:", JSON.stringify(printLayout));

  const vectorPdf = await page.pdf({
    format: "A4",
    printBackground: true,
    preferCSSPageSize: true,
  });
  assert.equal(
    vectorPdf.subarray(0, 5).toString("ascii"),
    "%PDF-",
    "The A4 vector fixture did not produce a PDF."
  );

  const vectorLoadingTask = getDocument({
    data: new Uint8Array(vectorPdf),
    useSystemFonts: true,
  });
  const vectorDocument = await vectorLoadingTask.promise;
  try {
    const vectorText = [];
    const vectorPageGeometry = [];
    for (
      let pageNumber = 1;
      pageNumber <= vectorDocument.numPages;
      pageNumber += 1
    ) {
      const pdfPage = await vectorDocument.getPage(pageNumber);
      const textContent = await pdfPage.getTextContent();
      vectorText.push(textContent.items.map(item => item.str).join(" "));
      vectorPageGeometry.push({
        pageNumber,
        view: pdfPage.view,
        textItems: textContent.items.length,
      });
    }
    console.log(
      "Vector PDF page diagnostics:",
      JSON.stringify({
        pages: vectorDocument.numPages,
        geometry: vectorPageGeometry,
        text: vectorText,
      })
    );
    assert.equal(
      vectorDocument.numPages,
      2,
      "The long A4 vector clone should remain exactly two pages."
    );
    const vectorTextDiagnostics = [];
    for (
      let pageNumber = 1;
      pageNumber <= vectorDocument.numPages;
      pageNumber += 1
    ) {
      const pdfPage = await vectorDocument.getPage(pageNumber);
      const textContent = await pdfPage.getTextContent();
      vectorTextDiagnostics.push(
        textContent.items.map(item => ({
          text: item.str,
          length: item.str.length,
          transform: item.transform,
          width: item.width,
          height: item.height,
        }))
      );
    }
    console.log(
      "Vector PDF text item diagnostics:",
      JSON.stringify(vectorTextDiagnostics)
    );
    assert.ok(
      vectorText[0].includes("WATERMARK_FIRST_PAGE"),
      "The first-page watermark is missing."
    );
    assert.ok(
      vectorText[1].includes("WATERMARK_FIRST_PAGE"),
      "The fixed watermark did not repeat on page two."
    );
    assert.ok(
      !vectorText.join(" ").includes("WATERMARK_SECOND_PAGE"),
      "A later preview watermark was not removed from the print clone."
    );
    const firstPdfPage = await vectorDocument.getPage(1);
    const secondPdfPage = await vectorDocument.getPage(2);
    const [firstPageOperators, secondPageOperators] = await Promise.all([
      firstPdfPage.getOperatorList(),
      secondPdfPage.getOperatorList(),
    ]);
    const hasVectorFramePath = operatorList =>
      operatorList.fnArray.includes(OPS.constructPath) ||
      operatorList.fnArray.includes(OPS.stroke);
    assert.ok(
      hasVectorFramePath(firstPageOperators) &&
        hasVectorFramePath(secondPageOperators),
      "The vector frame paths were not repeated on both A4 pages."
    );
    assert.ok(
      vectorText[0].includes("LIVE_HEADER_MARKER"),
      "The live letterhead fixture was not retained on page one."
    );
    assert.ok(
      vectorText[0].includes("TABLE_CELL_MARKER"),
      "The structured table cell was not retained on page one."
    );
    assert.ok(
      vectorText[1].includes("SECOND_PAGE_OK"),
      "The second A4 page content was lost."
    );
    assert.ok(
      vectorText[1].includes("SIGNATURE_BLOCK_MARKER"),
      "The signature block fixture was not retained on page two."
    );
    console.log(
      "A4 vector/raster-CSS conflict smoke test passed:",
      JSON.stringify({
        bytes: vectorPdf.length,
        pages: vectorDocument.numPages,
        markers: [
          "WATERMARK_FIRST_PAGE",
          "repeated SVG frame paths",
          "SECOND_PAGE_OK",
        ],
      })
    );
  } finally {
    await vectorLoadingTask.destroy();
  }

  // Validate Chromium page geometry and fixed decorations in landscape.
  const landscapePage = await browser.newPage();
  await landscapePage.setViewportSize({ width: 1122, height: 794 });
  try {
    const landscapeCss = buildDocumentStudioVectorPrintCss({
      orientation: "landscape",
    });
    const scopedLandscapeCss = landscapeCss
      .replace("html, body {", "#wathaeqi-print-root {")
      .replaceAll(
        ".document-studio-vector-root",
        "#wathaeqi-print-root .document-studio-vector-root"
      );
    await landscapePage.setContent(
      [
        "<!doctype html>",
        '<html lang="ar" dir="rtl">',
        '<head><meta charset="utf-8"></head>',
        "<body>",
        '<div id="wathaeqi-print-root">',
        '<div class="document-studio-vector-root document-a4-page" style="padding:10mm">',
        '<div class="document-watermark-layer"><div class="page-watermark"><span>LANDSCAPE_WATERMARK</span></div></div>',
        '<svg data-document-frame viewBox="0 0 794 1123" preserveAspectRatio="none"><rect x="20" y="20" width="754" height="1083" fill="none" stroke="#111827" stroke-width="2"/></svg>',
        "<main><h1>LANDSCAPE_VECTOR_PAGE</h1><p>اختبار أبعاد الصفحة الأفقية.</p></main>",
        "</div>",
        "</div>",
        "</body>",
        "</html>",
      ].join("\n")
    );
    await landscapePage.addStyleTag({ content: appRasterPrintCss });
    await landscapePage.addStyleTag({ content: scopedLandscapeCss });
    await landscapePage.emulateMedia({ media: "print" });

    const landscapeLayout = await landscapePage.evaluate(() => {
      const root = document.querySelector(".document-studio-vector-root");
      const watermark = root?.querySelector(".document-watermark-layer");
      const frame = root?.querySelector("svg[data-document-frame]");
      if (!root || !watermark || !frame) {
        throw new Error("Landscape fixture is missing a page decoration.");
      }
      return {
        watermarkHeight: getComputedStyle(watermark).height,
        frameHeight: getComputedStyle(frame).height,
      };
    });
    const expectedLandscapeHeightPx = (210 / 25.4) * 96;
    assert.ok(
      Math.abs(
        Number.parseFloat(landscapeLayout.watermarkHeight) -
          expectedLandscapeHeightPx
      ) < 1,
      "Landscape watermark height must match the 210 mm A4 page height."
    );
    assert.ok(
      Math.abs(
        Number.parseFloat(landscapeLayout.frameHeight) -
          expectedLandscapeHeightPx
      ) < 1,
      "Landscape frame height must match the 210 mm A4 page height."
    );

    const landscapePdf = await landscapePage.pdf({
      format: "A4",
      landscape: true,
      printBackground: true,
      preferCSSPageSize: true,
    });
    const landscapeLoadingTask = getDocument({
      data: new Uint8Array(landscapePdf),
      useSystemFonts: true,
    });
    const landscapeDocument = await landscapeLoadingTask.promise;
    try {
      assert.equal(landscapeDocument.numPages, 1);
      const landscapePdfPage = await landscapeDocument.getPage(1);
      const [left, bottom, right, top] = landscapePdfPage.view;
      const widthPt = right - left;
      const heightPt = top - bottom;
      assert.ok(
        widthPt > heightPt,
        "Landscape PDF page is not wider than tall."
      );
      assert.ok(
        Math.abs(widthPt - 841.89) < 1,
        "Landscape A4 width is incorrect."
      );
      assert.ok(
        Math.abs(heightPt - 595.28) < 1,
        "Landscape A4 height is incorrect."
      );
      console.log(
        "Landscape vector PDF geometry passed:",
        JSON.stringify({
          ...landscapeLayout,
          pages: landscapeDocument.numPages,
          widthPt,
          heightPt,
        })
      );
    } finally {
      await landscapeLoadingTask.destroy();
    }
  } finally {
    await landscapePage.close();
  }
} finally {
  await browser.close();
}
