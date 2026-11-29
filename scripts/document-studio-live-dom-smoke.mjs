import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { getDocument, OPS } from "pdfjs-dist/legacy/build/pdf.mjs";

const baseUrl = process.env.DOCUMENT_STUDIO_TEST_URL ?? "http://127.0.0.1:4174";
const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({ serviceWorkers: "block" });

function normalizeArabicPdfText(value) {
  return value
    .normalize("NFKC")
    .replace(/[\u200e\u200f\u202a-\u202e]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

try {
  const page = await context.newPage();
  await page.addInitScript(() => {
    window.__wathaeqiPrintCalls = 0;
    window.print = () => {
      window.__wathaeqiPrintCalls += 1;
    };
  });

  await page.route("**/*", async route => {
    const requestUrl = new URL(route.request().url());
    if (requestUrl.hostname === "127.0.0.1" && requestUrl.port === "4174") {
      await route.continue();
      return;
    }
    await route.abort();
  });

  const response = await page.goto(baseUrl, {
    waitUntil: "domcontentloaded",
    timeout: 30_000,
  });
  assert.equal(response?.status(), 200);

  await page.evaluate(async () => {
    const harness =
      await import("/src/features/document-studio/DocumentStudioPrintHarness.tsx");
    const container = document.createElement("div");
    container.id = "document-studio-live-print-test";
    document.body.append(container);
    harness.mountDocumentStudioPrintHarness(container);
  });

  await page.getByTestId("document-studio-live-print-harness").waitFor();
  await page.locator(".document-a4-preview-page").waitFor();
  await page.evaluate(() => document.fonts.ready);

  const sourceBefore = await page.evaluate(() => {
    const source = document.querySelector(".document-a4-preview-page");
    const input = source?.querySelector(".document-editor-input");
    if (!(input instanceof HTMLElement)) {
      throw new Error("The live editor input was not rendered.");
    }
    return {
      inputDisplay: input.style.display,
      inputVisibility: input.style.visibility,
      pageDirection: getComputedStyle(source).direction,
    };
  });

  await page.getByTestId("print-vector-document").click();
  await page
    .getByTestId("vector-print-result")
    .filter({
      hasText: "print-invoked",
    })
    .waitFor({ timeout: 20_000 });

  const printState = await page.evaluate(() => {
    const root = document.getElementById("wathaeqi-print-root");
    const clone = root?.querySelector(".document-studio-vector-root");
    const source = document.querySelector(".document-a4-preview-page");
    const sourceInput = source?.querySelector(".document-editor-input");
    const printCopy = clone?.querySelector(".document-editor-print-copy");
    if (!root || !clone || !(sourceInput instanceof HTMLElement)) {
      throw new Error("The production print clone was not attached correctly.");
    }
    return {
      printCalls: window.__wathaeqiPrintCalls,
      title: document.title,
      cloneText: clone.textContent ?? "",
      hasLetterhead: Boolean(
        clone.querySelector('[data-testid="document-letterhead-row"]')
      ),
      hasSignature: Boolean(
        clone.querySelector('[data-testid="document-signature-block"]')
      ),
      hasFooter: Boolean(
        clone.querySelector('[data-testid="document-studio-live-footer"]')
      ),
      hasWatermark: Boolean(
        clone.querySelector(".document-watermark-layer .page-watermark")
      ),
      editorInputRemoved: !clone.querySelector(".document-editor-input"),
      printCopyVisible:
        printCopy instanceof HTMLElement &&
        getComputedStyle(printCopy).display !== "none" &&
        getComputedStyle(printCopy).visibility !== "hidden",
      sourceInputDisplay: sourceInput.style.display,
      sourceInputVisibility: sourceInput.style.visibility,
      sourcePageDirection: getComputedStyle(source).direction,
    };
  });

  assert.equal(printState.printCalls, 1, "The print action was not invoked.");
  assert.equal(printState.hasLetterhead, true);
  assert.equal(printState.hasSignature, true);
  assert.equal(printState.hasFooter, true);
  assert.match(printState.cloneText, /REPEATING_HEADER_MARKER/);
  assert.match(printState.cloneText, /FOOTER_TEXT_MARKER/);
  assert.equal(printState.hasWatermark, true);
  assert.equal(printState.editorInputRemoved, true);
  assert.equal(printState.printCopyVisible, true);
  assert.equal(printState.sourceInputDisplay, sourceBefore.inputDisplay);
  assert.equal(printState.sourceInputVisibility, sourceBefore.inputVisibility);
  assert.equal(printState.sourcePageDirection, sourceBefore.pageDirection);
  assert.match(printState.cloneText, /اختبار واجهة استوديو الوثائق/);
  assert.match(printState.cloneText, /TEST-2026-001/);

  await page.emulateMedia({ media: "print" });
  const pdfBytes = await page.pdf({
    format: "A4",
    printBackground: true,
    preferCSSPageSize: true,
  });
  const loadingTask = getDocument({
    data: new Uint8Array(pdfBytes),
    useSystemFonts: true,
  });
  const pdf = await loadingTask.promise;
  try {
    assert.ok(pdf.numPages >= 2, "The live document did not paginate.");
    const extractedPages = [];
    const pageGeometry = [];
    for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
      const pdfPage = await pdf.getPage(pageNumber);
      const viewport = pdfPage.getViewport({ scale: 1 });
      const textContent = await pdfPage.getTextContent();
      const textItems = textContent.items.filter(
        item => "str" in item && item.str.trim().length > 0
      );

      assert.ok(
        Math.abs(viewport.width - 595.28) < 1.5 &&
          Math.abs(viewport.height - 841.89) < 1.5,
        `Page ${pageNumber} is not A4 portrait: ${viewport.width} x ${viewport.height} pt.`
      );

      const outOfBoundsText = textItems
        .map(item => {
          const x = item.transform[4];
          const y = item.transform[5];
          const left = Math.min(x, x + item.width);
          const right = Math.max(x, x + item.width);
          const bottom = y - item.height * 0.2;
          const top = y + item.height * 0.85;
          return {
            text: item.str,
            left,
            right,
            bottom,
            top,
          };
        })
        .filter(
          item =>
            item.left < -6 ||
            item.right > viewport.width + 6 ||
            item.bottom < -6 ||
            item.top > viewport.height + 6
        );

      assert.deepEqual(
        outOfBoundsText,
        [],
        `Page ${pageNumber} contains text positioned outside its A4 page bounds.`
      );

      pageGeometry.push({
        pageNumber,
        widthPt: viewport.width,
        heightPt: viewport.height,
        textItems: textItems.length,
      });
      extractedPages.push(
        normalizeArabicPdfText(textItems.map(item => item.str).join(" "))
      );
    }

    const allText = extractedPages.join(" ");
    assert.match(allText, /TEST-2026-001/);
    assert.match(allText, /FOOTER_TEXT_MARKER/);
    assert.match(allText, /REPEATING_HEADER_MARKER/);
    assert.match(allText, /LIVE_BODY_MARKER/);
    for (const [index, pageText] of extractedPages.entries()) {
      assert.match(
        pageText,
        /REPEATING_HEADER_MARKER/,
        `Repeating header is missing from PDF page ${index + 1}.`
      );
      assert.match(
        pageText,
        /FOOTER_TEXT_MARKER/,
        `Repeating footer is missing from PDF page ${index + 1}.`
      );
    }
    const signatureOccurrences = extractedPages.reduce(
      (count, pageText) =>
        count + (pageText.match(/SIGNATURE_NAME_MARKER/g) ?? []).length,
      0
    );
    assert.equal(
      signatureOccurrences,
      1,
      "The signatory block must remain in its document position and must not repeat on every page."
    );
    assert.ok(
      extractedPages.some(text =>
        /SIGNATURE_NAME_MARKER|SIGNATURE_ROLE_MARKER/.test(text)
      ),
      "The signature text was not preserved in PDF text extraction."
    );

    console.log("Live Document Studio DOM print smoke test passed.");
    console.log(
      JSON.stringify(
        {
          pages: pdf.numPages,
          pageGeometry,
          printCalls: printState.printCalls,
          hasLetterhead: printState.hasLetterhead,
          hasSignature: printState.hasSignature,
          hasFooter: printState.hasFooter,
          hasWatermark: printState.hasWatermark,
          editorInputRemoved: printState.editorInputRemoved,
          printCopyVisible: printState.printCopyVisible,
          extractedTextCharacters: allText.length,
        },
        null,
        2
      )
    );
  } finally {
    await loadingTask.destroy();
  }

  await page.evaluate(() => {
    window.dispatchEvent(new Event("afterprint"));
  });
  assert.equal(
    await page.locator("#wathaeqi-print-root").count(),
    0,
    "The print root was not cleaned up after printing."
  );

  await page.emulateMedia({ media: "screen" });
  await page.getByTestId("print-vector-document-landscape").click();
  await page.waitForFunction(() => window.__wathaeqiPrintCalls === 2, null, {
    timeout: 20_000,
  });

  const landscapeState = await page.evaluate(() => {
    const root = document.getElementById("wathaeqi-print-root");
    const clone = root?.querySelector(".document-studio-vector-root");
    const frame = clone?.querySelector("svg[data-document-frame]");
    const group = frame?.querySelector(
      ":scope > g[data-document-frame-landscape]"
    );
    return {
      printCalls: window.__wathaeqiPrintCalls,
      hasFrame: Boolean(frame),
      frameViewBox: frame?.getAttribute("viewBox"),
      frameTransform: group?.getAttribute("transform"),
    };
  });
  assert.equal(landscapeState.printCalls, 2);
  assert.equal(landscapeState.hasFrame, true);
  assert.equal(landscapeState.frameViewBox, "0 0 1123 794");
  assert.equal(landscapeState.frameTransform, "translate(1123 0) rotate(90)");

  await page.emulateMedia({ media: "print" });
  const landscapePdfBytes = await page.pdf({
    format: "A4",
    printBackground: true,
    preferCSSPageSize: true,
  });
  const landscapeLoadingTask = getDocument({
    data: new Uint8Array(landscapePdfBytes),
    useSystemFonts: true,
  });
  const landscapePdf = await landscapeLoadingTask.promise;
  try {
    assert.ok(
      landscapePdf.numPages >= 2,
      "The live landscape document did not paginate."
    );
    const landscapePages = [];
    const landscapePageGeometry = [];
    for (
      let pageNumber = 1;
      pageNumber <= landscapePdf.numPages;
      pageNumber += 1
    ) {
      const pdfPage = await landscapePdf.getPage(pageNumber);
      const viewport = pdfPage.getViewport({ scale: 1 });
      assert.ok(
        Math.abs(viewport.width - 841.89) < 1.5 &&
          Math.abs(viewport.height - 595.28) < 1.5,
        `Page ${pageNumber} is not A4 landscape: ${viewport.width} x ${viewport.height} pt.`
      );
      const textContent = await pdfPage.getTextContent();
      const textItems = textContent.items.filter(
        item => "str" in item && item.str.trim().length > 0
      );
      const outOfBoundsText = textItems
        .map(item => {
          const x = item.transform[4];
          const y = item.transform[5];
          return {
            text: item.str,
            left: Math.min(x, x + item.width),
            right: Math.max(x, x + item.width),
            bottom: y - item.height * 0.2,
            top: y + item.height * 0.85,
          };
        })
        .filter(
          item =>
            item.left < -6 ||
            item.right > viewport.width + 6 ||
            item.bottom < -6 ||
            item.top > viewport.height + 6
        );
      assert.deepEqual(
        outOfBoundsText,
        [],
        `Landscape page ${pageNumber} contains text outside its A4 page bounds.`
      );

      const operatorList = await pdfPage.getOperatorList();
      const hasVectorFramePath =
        operatorList.fnArray.includes(OPS.constructPath) ||
        operatorList.fnArray.includes(OPS.stroke);
      assert.equal(
        hasVectorFramePath,
        true,
        `Landscape page ${pageNumber} is missing vector frame drawing operations.`
      );

      landscapePageGeometry.push({
        pageNumber,
        widthPt: viewport.width,
        heightPt: viewport.height,
        textItems: textItems.length,
        hasVectorFramePath,
      });
      landscapePages.push(
        normalizeArabicPdfText(textItems.map(item => item.str).join(" "))
      );
    }
    const landscapeText = landscapePages.join(" ");
    assert.match(landscapeText, /TEST-2026-001/);
    assert.match(landscapeText, /LIVE_BODY_MARKER/);
    console.log(
      JSON.stringify(
        {
          landscapePages: landscapePdf.numPages,
          pageWidthPt: 841.89,
          pageHeightPt: 595.28,
          pageGeometry: landscapePageGeometry,
          frameViewBox: landscapeState.frameViewBox,
          frameTransform: landscapeState.frameTransform,
          extractedTextCharacters: landscapeText.length,
        },
        null,
        2
      )
    );
  } finally {
    await landscapeLoadingTask.destroy();
  }

  await page.evaluate(() => {
    window.dispatchEvent(new Event("afterprint"));
  });
  assert.equal(
    await page.locator("#wathaeqi-print-root").count(),
    0,
    "The landscape print root was not cleaned up after printing."
  );

  await page.emulateMedia({ media: "screen" });
  await page.getByTestId("print-vector-document-custom-margins").click();
  await page.waitForFunction(() => window.__wathaeqiPrintCalls === 3, null, {
    timeout: 20_000,
  });

  const customMarginState = await page.evaluate(() => {
    const root = document.getElementById("wathaeqi-print-root");
    const clone = root?.querySelector(".document-studio-vector-root");
    const style = Array.from(document.querySelectorAll("style")).find(
      node =>
        node.textContent?.includes("@page") &&
        node.textContent.includes(".document-studio-vector-root")
    );
    return {
      printCalls: window.__wathaeqiPrintCalls,
      clonePadding: clone instanceof HTMLElement ? clone.style.padding : null,
      pageRule: style?.textContent?.match(/@page\s*\{[^}]+\}/)?.[0] ?? "",
    };
  });
  assert.equal(customMarginState.printCalls, 3);
  assert.equal(customMarginState.clonePadding, "0mm");
  const marginValues = customMarginState.pageRule.match(
    /margin:\s*([\d.]+)mm\s+([\d.]+)mm\s+([\d.]+)mm\s+([\d.]+)mm/
  );
  assert.ok(marginValues, "The custom @page margin rule was not generated.");
  assert.ok(
    Number(marginValues[1]) >= 20,
    "Top margin must reserve the header."
  );
  assert.equal(Number(marginValues[2]), 15);
  assert.ok(
    Number(marginValues[3]) >= 18,
    "Bottom margin must reserve the footer."
  );
  assert.equal(Number(marginValues[4]), 25);

  await page.emulateMedia({ media: "print" });
  const customMarginPdfBytes = await page.pdf({
    format: "A4",
    printBackground: true,
    preferCSSPageSize: true,
  });
  const customMarginLoadingTask = getDocument({
    data: new Uint8Array(customMarginPdfBytes),
    useSystemFonts: true,
  });
  const customMarginPdf = await customMarginLoadingTask.promise;
  try {
    assert.ok(customMarginPdf.numPages >= 2);
    const marginPoints = {
      top: (20 * 72) / 25.4,
      right: (15 * 72) / 25.4,
      bottom: (18 * 72) / 25.4,
      left: (25 * 72) / 25.4,
    };
    const geometry = [];
    for (
      let pageNumber = 1;
      pageNumber <= customMarginPdf.numPages;
      pageNumber += 1
    ) {
      const pdfPage = await customMarginPdf.getPage(pageNumber);
      const viewport = pdfPage.getViewport({ scale: 1 });
      assert.ok(
        Math.abs(viewport.width - 595.28) < 1.5 &&
          Math.abs(viewport.height - 841.89) < 1.5,
        `Custom-margin page ${pageNumber} is not A4 portrait.`
      );
      const textContent = await pdfPage.getTextContent();
      const items = textContent.items.filter(
        item => "str" in item && item.str.trim().length > 0
      );
      // PDF.js exposes zero-width bidi/control markers as text items too;
      // they have no painted extent and must not count as visible page overflow.
      const bounds = items
        .filter(item => item.width > 0)
        .map(item => ({
          left: Math.min(item.transform[4], item.transform[4] + item.width),
          right: Math.max(item.transform[4], item.transform[4] + item.width),
          bottom: item.transform[5] - item.height * 0.2,
          top: item.transform[5] + item.height * 0.85,
        }));
      const tolerance = 8;
      const outsideMargins = bounds.filter(
        item =>
          item.left < marginPoints.left - tolerance ||
          item.right > viewport.width - marginPoints.right + tolerance ||
          item.bottom < marginPoints.bottom - tolerance ||
          item.top > viewport.height - marginPoints.top + tolerance
      );
      assert.deepEqual(
        outsideMargins,
        [],
        `Custom-margin page ${pageNumber} contains text outside its configured printable area.`
      );
      geometry.push({
        pageNumber,
        widthPt: viewport.width,
        heightPt: viewport.height,
        textItems: items.length,
      });
    }
    const extracted = [];
    for (
      let pageNumber = 1;
      pageNumber <= customMarginPdf.numPages;
      pageNumber += 1
    ) {
      const pdfPage = await customMarginPdf.getPage(pageNumber);
      const content = await pdfPage.getTextContent();
      extracted.push(
        normalizeArabicPdfText(
          content.items
            .filter(item => "str" in item)
            .map(item => item.str)
            .join(" ")
        )
      );
    }
    const customMarginText = extracted.join(" ");
    assert.match(customMarginText, /TEST-2026-001/);
    assert.match(customMarginText, /LIVE_BODY_MARKER/);
    console.log(
      "Live custom-margin PDF acceptance passed:",
      JSON.stringify({
        marginsMm: { top: 20, right: 15, bottom: 18, left: 25 },
        previewPadding: customMarginState.clonePadding,
        pages: customMarginPdf.numPages,
        geometry,
        extractedTextCharacters: customMarginText.length,
      })
    );
  } finally {
    await customMarginLoadingTask.destroy();
  }

  await page.evaluate(() => {
    window.dispatchEvent(new Event("afterprint"));
  });
  assert.equal(
    await page.locator("#wathaeqi-print-root").count(),
    0,
    "The custom-margin print root was not cleaned up after printing."
  );
} finally {
  await context.close();
  await browser.close();
}
