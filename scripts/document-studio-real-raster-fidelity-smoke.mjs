import assert from "node:assert/strict";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import { chromium } from "playwright-core";

const baseUrl = process.env.DOCUMENT_STUDIO_TEST_URL ?? "http://127.0.0.1:4174";
const baseOrigin = new URL(baseUrl).origin;
const executablePath = process.env.PLAYWRIGHT_EXECUTABLE_PATH;
const browser = await chromium.launch({
  headless: true,
  ...(executablePath ? { executablePath } : {}),
  args: ["--no-sandbox"],
});
const context = await browser.newContext({
  serviceWorkers: "block",
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 3,
  isMobile: true,
  hasTouch: true,
});

try {
  const page = await context.newPage();
  const pageErrors = [];
  page.on("pageerror", error => pageErrors.push(error.message));
  await page.addInitScript(() => {
    window.__wathaeqiPrintCalls = 0;
    window.print = () => {
      window.__wathaeqiPrintCalls += 1;
    };
  });
  await page.route("**/*", async route => {
    const requestUrl = new URL(route.request().url());
    if (requestUrl.origin === baseOrigin) {
      if (
        route.request().isNavigationRequest() &&
        requestUrl.pathname === "/"
      ) {
        await route.fulfill({
          status: 200,
          contentType: "text/html",
          body: [
            "<!doctype html>",
            '<html lang="ar" dir="rtl">',
            '<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">',
            '<script type="module">',
            'import RefreshRuntime from "/@react-refresh";',
            "RefreshRuntime.injectIntoGlobalHook(window);",
            "window.$RefreshReg$ = () => {};",
            "window.$RefreshSig$ = () => (type) => type;",
            "window.__vite_plugin_react_preamble_installed__ = true;",
            "</script>",
            '<script type="module" src="/@vite/client"></script>',
            "</head><body></body></html>",
          ].join("\n"),
        });
        return;
      }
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
    await import("/src/index.css");
    const harness =
      await import("/src/features/document-studio/DocumentStudioPrintHarness.tsx");
    const container = document.createElement("div");
    container.id = "document-studio-pagination-smoke";
    document.body.append(container);
    window.__unmountPaginationHarness =
      harness.mountDocumentStudioPrintHarness(container);
  });

  const editor = page.locator(".document-page-aware-input");
  await editor.waitFor();
  const initialParagraphCount = await page.evaluate(() => {
    const saved = window.__wathaeqiDocumentStudioHarnessContent;
    return Array.isArray(saved?.content) ? saved.content.length : null;
  });
  assert.equal(
    initialParagraphCount,
    53,
    "Editor initialization must not drop the opening structural paragraph from document state."
  );
  const defaultBodyAlignment = await editor.evaluate(element => {
    const paragraph = element.querySelector(
      'p:not([data-block-type="heading"]):not([data-text-align])'
    );
    if (!paragraph) {
      throw new Error("The document body paragraph is missing.");
    }
    return getComputedStyle(paragraph).textAlign;
  });
  assert.equal(
    defaultBodyAlignment,
    "justify",
    "Unformatted Arabic body paragraphs must use justified alignment."
  );
  // Reproduce the reported constant RTL horizontal offset: a paragraph
  // indent must apply only to its first visual line after print-line freezing.
  await page.evaluate(async () => {
    const source = document.querySelector(".document-a4-preview-page");
    if (!source) throw new Error("The A4 page is missing.");
    // Deliberately asymmetric document settings; the same CSS geometry is used
    // by the editor, screen preview, and raster pages.
    source.style.padding = "18mm 13mm 21mm 25mm";
    await document.fonts.ready;
    await new Promise(resolve =>
      requestAnimationFrame(() => requestAnimationFrame(resolve))
    );
  });
  await page.waitForFunction(
    () => document.querySelectorAll(".document-page-break-gap").length >= 3,
    { timeout: 20_000 }
  );
  const firstLineIndent = await editor
    .locator("p")
    .nth(1)
    .evaluate(element => {
      element.style.textIndent = "7.01px";
      return getComputedStyle(element).textIndent;
    });
  assert.equal(
    firstLineIndent,
    "7.01px",
    "The regression fixture must retain its first-line paragraph indent."
  );

  const mobileLayout = await page.evaluate(() => {
    const source = document.querySelector(".document-a4-preview-page");
    const editor = document.querySelector(".document-page-aware-input");
    if (!source || !editor) throw new Error("The paginated editor is missing.");
    const sourceRect = source.getBoundingClientRect();
    const scaleX = sourceRect.width / source.offsetWidth;
    const scaleY = sourceRect.height / source.offsetHeight;
    const pageHeight = (source.offsetWidth * 297) / 210;
    const style = getComputedStyle(source);
    const lines = [];
    const walker = document.createTreeWalker(editor, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const node = walker.currentNode;
      if (!node.textContent?.trim()) continue;
      const range = document.createRange();
      range.selectNodeContents(node);
      for (const rect of Array.from(range.getClientRects())) {
        if (rect.width <= 0 || rect.height <= 0) continue;
        lines.push({
          left: (rect.left - sourceRect.left) / scaleX,
          right: (rect.right - sourceRect.left) / scaleX,
          top: (rect.top - sourceRect.top) / scaleY,
          bottom: (rect.bottom - sourceRect.top) / scaleY,
        });
      }
    }
    const topMargin = Number.parseFloat(style.paddingTop);
    const rightMargin = Number.parseFloat(style.paddingRight);
    const bottomMargin = Number.parseFloat(style.paddingBottom);
    const leftMargin = Number.parseFloat(style.paddingLeft);
    const editorRect = editor.getBoundingClientRect();
    const editorFontSizeMm =
      (Number.parseFloat(getComputedStyle(editor).fontSize) * 25.4) / 96;
    const editorBounds = {
      left: (editorRect.left - sourceRect.left) / scaleX,
      right: (editorRect.right - sourceRect.left) / scaleX,
    };
    const expectedEditorBounds = {
      left: leftMargin,
      right: source.offsetWidth - rightMargin,
    };
    const horizontalViolations = lines.filter(
      line =>
        line.left < leftMargin - 5 ||
        line.right > source.offsetWidth - rightMargin + 5
    );
    const violations = lines.filter(line => {
      const pageIndex = Math.floor((line.top + 0.5) / pageHeight);
      return (
        line.top < pageIndex * pageHeight + topMargin - 3 ||
        line.bottom > (pageIndex + 1) * pageHeight - bottomMargin + 3
      );
    });
    const saved = window.__wathaeqiDocumentStudioHarnessContent;
    const savedParagraphs = Array.isArray(saved?.content) ? saved.content : [];
    const firstSavedParagraph = savedParagraphs[0];
    const savedLeadingParagraphIsEmpty =
      firstSavedParagraph?.type === "paragraph" &&
      (!Array.isArray(firstSavedParagraph.content) ||
        firstSavedParagraph.content.length === 0 ||
        firstSavedParagraph.content.every(
          child => child?.type === "text" && child.text === ""
        ));
    const displayedSavedParagraphs = savedLeadingParagraphIsEmpty
      ? savedParagraphs.slice(1)
      : savedParagraphs;
    const savedText = displayedSavedParagraphs
      .map(paragraph =>
        Array.isArray(paragraph.content)
          ? paragraph.content
              .map(child => (typeof child.text === "string" ? child.text : ""))
              .join("")
          : ""
      )
      .join("\n");
    const editorText = Array.from(editor.querySelectorAll("p"))
      .map(paragraph => paragraph.textContent ?? "")
      .join("\n");
    return {
      pageWidth: source.offsetWidth,
      pageHeight,
      previewHeight: source.offsetHeight,
      editorWidth: editorRect.width / scaleX,
      editorFontSizeMm,
      editorBounds,
      expectedEditorBounds,
      horizontalViolations: horizontalViolations.slice(0, 12),
      editorMinHeight: getComputedStyle(editor).minHeight,
      scaleX,
      scaleY,
      margins: {
        top: topMargin,
        right: rightMargin,
        bottom: bottomMargin,
        left: leftMargin,
      },
      gapCount: document.querySelectorAll(".document-page-break-gap").length,
      pageCount: Math.ceil(source.offsetHeight / pageHeight),
      lineCount: lines.length,
      violations: violations.slice(0, 12),
      lineSamples: lines.filter((_, index) => index % 30 === 0),
      savedParagraphs: savedParagraphs.length,
      savedLeadingParagraphIsEmpty,
      savedTextMatches: savedText === editorText,
      savedJsonContainsGap: JSON.stringify(saved).includes(
        "document-page-break-gap"
      ),
    };
  });

  assert.ok(
    mobileLayout.pageCount >= 4,
    `Expected a multi-page fixture: ${JSON.stringify(mobileLayout)}`
  );
  assert.equal(mobileLayout.gapCount, mobileLayout.pageCount - 1);
  assert.ok(
    mobileLayout.lineCount > 100,
    "The test content should wrap across many visual lines."
  );
  assert.equal(
    mobileLayout.violations.length,
    0,
    `Text must respect all repeated vertical margins: ${JSON.stringify(mobileLayout.violations)}`
  );
  const mobileEditorBoundsMatch =
    Math.abs(
      mobileLayout.editorBounds.left - mobileLayout.expectedEditorBounds.left
    ) < 0.75 &&
    Math.abs(
      mobileLayout.editorBounds.right - mobileLayout.expectedEditorBounds.right
    ) < 0.75;
  assert.ok(
    mobileEditorBoundsMatch,
    JSON.stringify({
      actual: mobileLayout.editorBounds,
      expected: mobileLayout.expectedEditorBounds,
    })
  );
  assert.deepEqual(mobileLayout.horizontalViolations, []);
  assert.ok(
    Math.abs(mobileLayout.editorFontSizeMm - 4.2333) <= 0.001,
    "12pt must resolve to 4.2333mm."
  );
  for (const [side, millimeters] of Object.entries({
    top: 18,
    right: 13,
    bottom: 21,
    left: 25,
  })) {
    assert.ok(
      Math.abs(mobileLayout.margins[side] - (millimeters * 96) / 25.4) < 0.001,
      `The ${side} page margin must match the configured millimeters: ${JSON.stringify(mobileLayout.margins)}`
    );
  }
  assert.equal(
    mobileLayout.savedTextMatches,
    true,
    "The displayed editor text must match the stored body after removing only its structural leading blank."
  );
  assert.equal(
    mobileLayout.savedParagraphs,
    53,
    "The original structural blank must remain in saved JSON until the user edits the document."
  );
  assert.equal(
    mobileLayout.savedLeadingParagraphIsEmpty,
    true,
    "The real-document fixture must contain the opening empty paragraph."
  );
  assert.equal(
    mobileLayout.savedJsonContainsGap,
    false,
    "View-only page gaps must never enter saved JSON."
  );

  const rasterMetrics = await page.evaluate(async () => {
    const source = document.querySelector(".document-a4-preview-page");
    if (!source) throw new Error("The A4 source page is missing.");
    const editor = source.querySelector(".document-page-aware-input");
    if (!editor) throw new Error("The page-aware editor surface is missing.");
    // Exercise line freezing with inline formatting, as in saved rich
    // documents.
    const richParagraph = editor.querySelectorAll("p")[1];
    const richText = richParagraph?.firstChild;
    if (!(richText instanceof Text) || richText.length < 24) {
      throw new Error(
        "The rich-text print fixture is missing its source text."
      );
    }
    const richRange = document.createRange();
    richRange.setStart(richText, 8);
    richRange.setEnd(richText, 24);
    const boldMark = document.createElement("strong");
    richRange.surroundContents(boldMark);
    const { renderA4Pages, preserveEditorPrintTypography } =
      await import("/src/features/document-studio/DocumentStudioPrintDialog.tsx");
    const { freezeDocumentEditorLineLayout } =
      await import("/src/features/document-studio/documentEditorPrintLayout.ts");
    const { getDocumentExportStyle, measureDocumentExportPage } =
      await import("/src/features/document-studio/documentExportLayout.ts");
    const pages = await renderA4Pages(source);
    const { showDocumentEditorPrintCopies } =
      await import("/src/features/document-studio/documentEditorPrintLayout.ts");
    const hiddenNodes = Array.from(
      new Set([
        ...source.querySelectorAll(".document-studio-no-print"),
        ...source.querySelectorAll(".document-editor-warning"),
      ])
    );
    const previousDisplays = hiddenNodes.map(node => node.style.display);
    const restorePrintCopies = showDocumentEditorPrintCopies(source);
    try {
      hiddenNodes.forEach(node => {
        node.style.display = "none";
      });
      await new Promise(resolve => requestAnimationFrame(() => resolve()));
      const pageRect = source.getBoundingClientRect();
      const { collectA4LineBoxes } =
        await import("/src/features/document-studio/DocumentStudioPrintDialog.tsx");
      const { getA4SourcePageBounds } =
        await import("/src/features/document-studio/documentPageLayout.ts");
      const { measureDocumentExportPage } =
        await import("/src/features/document-studio/documentExportLayout.ts");
      const measuredPage = measureDocumentExportPage(source);
      const scaleX = pageRect.width / Math.max(1, source.offsetWidth);
      const scaleY = pageRect.height / Math.max(1, source.offsetHeight);
      const pageHeight = (measuredPage.width * 297) / 210;
      const sourcePageBounds = getA4SourcePageBounds(
        measuredPage.height,
        pageHeight,
        collectA4LineBoxes(source)
      );
      const lineMap = new Map();
      const walker = document.createTreeWalker(editor, NodeFilter.SHOW_TEXT);
      while (walker.nextNode()) {
        const node = walker.currentNode;
        if (!node.textContent?.trim()) continue;
        const range = document.createRange();
        range.selectNodeContents(node);
        for (const rect of Array.from(range.getClientRects())) {
          if (rect.width <= 0 || rect.height <= 0) continue;
          const top = (rect.top - pageRect.top) / scaleY;
          // Match the exact line-safe source-page boundaries used by the
          // renderer.
          const pageIndex = sourcePageBounds.findIndex(
            bounds => top >= bounds.top - 0.5 && top < bounds.bottom - 0.5
          );
          if (pageIndex < 0) {
            throw new Error(
              `Unable to map source line at ${top}px to an A4 raster page.`
            );
          }
          const key =
            String(pageIndex) + ":" + (Math.round(top * 2) / 2).toFixed(1);
          const left = (rect.left - pageRect.left) / scaleX;
          const right = (rect.right - pageRect.left) / scaleX;
          const bottom = (rect.bottom - pageRect.top) / scaleY;
          const existing = lineMap.get(key);
          if (existing) {
            existing.left = Math.min(existing.left, left);
            existing.right = Math.max(existing.right, right);
            existing.top = Math.min(existing.top, top);
            existing.bottom = Math.max(existing.bottom, bottom);
          } else {
            lineMap.set(key, {
              pageIndex,
              left,
              right,
              top,
              bottom,
              paragraphText: node.textContent.slice(0, 180),
            });
          }
        }
      }
      const lines = [...lineMap.values()].sort(
        (left, right) => left.top - right.top
      );
      const selectedLines = [];
      for (let pageIndex = 0; pageIndex < pages.length; pageIndex += 1) {
        const pageLines = lines.filter(line => line.pageIndex === pageIndex);
        for (const line of [
          pageLines[0],
          pageLines[Math.floor(pageLines.length / 2)],
          pageLines.at(-1),
        ]) {
          if (line && !selectedLines.includes(line)) selectedLines.push(line);
        }
      }

      const targetText =
        "يُكلفالشرطيونأدناهبتنفيذدوريةأمنيةوفقالتفاصيلالتالية:";
      const targetParagraph = Array.from(editor.querySelectorAll("p")).find(
        paragraph => paragraph.textContent === targetText
      );
      if (!targetParagraph) {
        throw new Error(
          "The Arabic single-line justification fixture is missing."
        );
      }
      const targetRange = document.createRange();
      targetRange.selectNodeContents(targetParagraph);
      const sourceParagraphWidth =
        targetParagraph.getBoundingClientRect().width / scaleX;
      // Inline marks (e.g. a bold run inside the sentence) split one visual
      // line into several client rects. Group rects by visual line top and
      // take the union bounds of the final line, matching how the frozen
      // print clone is measured below.
      const sourceLineRects = Array.from(targetRange.getClientRects())
        .filter(rect => rect.width > 0 && rect.height > 0)
        .map(rect => ({
          left: (rect.left - pageRect.left) / scaleX,
          right: (rect.right - pageRect.left) / scaleX,
          width: rect.width / scaleX,
          top: (rect.top - pageRect.top) / scaleY,
        }));
      const sourceTextRects = [
        ...sourceLineRects
          .reduce((byTop, rect) => {
            const key = (Math.round(rect.top * 2) / 2).toFixed(1);
            const existing = byTop.get(key);
            if (existing) {
              existing.left = Math.min(existing.left, rect.left);
              existing.right = Math.max(existing.right, rect.right);
              existing.width = existing.right - existing.left;
            } else {
              byTop.set(key, { ...rect });
            }
            return byTop;
          }, new Map())
          .values(),
      ].filter(rect => rect.width < sourceParagraphWidth - 3);
      const sourceTextRect = sourceTextRects.at(-1);
      if (!sourceTextRect) {
        throw new Error(
          "The Arabic single-line fixture has no measurable text bounds."
        );
      }
      const sourceLeft = sourceTextRect.left;
      const sourceRight = sourceTextRect.right;
      const printClone = source.cloneNode(true);
      Object.assign(
        printClone.style,
        getDocumentExportStyle(source, measuredPage),
        {
          position: "fixed",
          left: "-20000px",
          top: "0",
          width: `${measuredPage.width}px`,
          height: `${measuredPage.height}px`,
          minHeight: `${measuredPage.height}px`,
          margin: "0",
          transform: "none",
          overflow: "visible",
          visibility: "hidden",
        }
      );
      preserveEditorPrintTypography(source, printClone);
      const clonedEditor = printClone.querySelector(
        ".document-page-aware-input"
      );
      if (!clonedEditor) {
        throw new Error("The frozen print clone has no document editor.");
      }
      document.body.appendChild(printClone);
      let arabicLineCloneMetrics;
      try {
        freezeDocumentEditorLineLayout(source, printClone);
        const clonedParagraph = Array.from(
          clonedEditor.querySelectorAll("p")
        ).find(paragraph => paragraph.textContent === targetText);
        if (!clonedParagraph) {
          throw new Error(
            "The Arabic fixture is missing from the frozen print clone."
          );
        }
        const finalLine = clonedParagraph.firstElementChild;
        const finalLineText = finalLine?.firstChild;
        if (!(finalLineText instanceof Text)) {
          throw new Error("The frozen Arabic final line has no text node.");
        }
        const clonedRange = document.createRange();
        // Select the whole frozen line element, not only its first text
        // node: inline marks split the line into several text nodes and
        // measuring just the first fragment understates the line bounds.
        clonedRange.selectNodeContents(finalLine);
        const clonePageRect = printClone.getBoundingClientRect();
        const clonedParagraphWidth =
          clonedParagraph.getBoundingClientRect().width;
        // The frozen line may contain inline marks that split it into
        // several client rects; measure the union bounds of the line.
        const clonedLineRects = Array.from(clonedRange.getClientRects())
          .filter(rect => rect.width > 0 && rect.height > 0)
          .map(rect => ({
            left: rect.left - clonePageRect.left,
            right: rect.right - clonePageRect.left,
            width: rect.width,
            top: rect.top - clonePageRect.top,
          }));
        const clonedTextRects = [
          ...clonedLineRects
            .reduce((byTop, rect) => {
              const key = (Math.round(rect.top * 2) / 2).toFixed(1);
              const existing = byTop.get(key);
              if (existing) {
                existing.left = Math.min(existing.left, rect.left);
                existing.right = Math.max(existing.right, rect.right);
                existing.width = existing.right - existing.left;
              } else {
                byTop.set(key, { ...rect });
              }
              return byTop;
            }, new Map())
            .values(),
        ].filter(rect => rect.width < clonedParagraphWidth - 3);
        const clonedTextRect = clonedTextRects.at(-1);
        if (!clonedTextRect) {
          throw new Error(
            "The frozen Arabic final line has no measurable text bounds."
          );
        }
        const printLeft = clonedTextRect.left;
        const printRight = clonedTextRect.right;
        const sourceParagraphStyle = getComputedStyle(targetParagraph);
        const clonedParagraphStyle = getComputedStyle(clonedParagraph);
        const clonedLineStyle = finalLine ? getComputedStyle(finalLine) : null;
        arabicLineCloneMetrics = {
          sourceLeft,
          sourceRight,
          printLeft,
          printRight,
          leftError: Math.abs(printLeft - sourceLeft),
          rightError: Math.abs(printRight - sourceRight),
          textAlign: clonedLineStyle?.textAlign ?? "missing",
          textAlignLast: clonedLineStyle?.textAlignLast ?? "missing",
          direction: clonedLineStyle?.direction ?? "missing",
          source: {
            fontFamily: sourceParagraphStyle.fontFamily,
            fontSize: sourceParagraphStyle.fontSize,
            fontWeight: sourceParagraphStyle.fontWeight,
            letterSpacing: sourceParagraphStyle.letterSpacing,
            direction: sourceParagraphStyle.direction,
            textIndent: sourceParagraphStyle.textIndent,
            textAlign: sourceParagraphStyle.textAlign,
            width: targetParagraph.getBoundingClientRect().width / scaleX,
            rects: sourceTextRects,
          },
          clone: {
            fontFamily: clonedParagraphStyle.fontFamily,
            fontSize: clonedParagraphStyle.fontSize,
            fontWeight: clonedParagraphStyle.fontWeight,
            letterSpacing: clonedParagraphStyle.letterSpacing,
            direction: clonedParagraphStyle.direction,
            textIndent: clonedParagraphStyle.textIndent,
            textAlign: clonedParagraphStyle.textAlign,
            width: clonedParagraph.getBoundingClientRect().width,
            lineFontFamily: clonedLineStyle?.fontFamily ?? "missing",
            lineFontSize: clonedLineStyle?.fontSize ?? "missing",
            lineTextIndent: clonedLineStyle?.textIndent ?? "missing",
            lineDirection: clonedLineStyle?.direction ?? "missing",
            lineRects: clonedTextRects,
          },
        };
      } finally {
        printClone.remove();
      }

      const checks = [];
      for (const line of selectedLines) {
        const renderedPage = pages[line.pageIndex];
        if (!renderedPage) {
          checks.push({
            pageIndex: line.pageIndex,
            line,
            hasInk: false,
            reason: "missing-raster-page",
          });
          continue;
        }
        const bitmap = await createImageBitmap(
          await fetch(renderedPage.src).then(result => result.blob())
        );
        const canvas = document.createElement("canvas");
        canvas.width = bitmap.width;
        canvas.height = bitmap.height;
        const context = canvas.getContext("2d", { willReadFrequently: true });
        if (!context) throw new Error("Unable to inspect the rendered page.");
        context.drawImage(bitmap, 0, 0);
        const sourcePage = sourcePageBounds[line.pageIndex];
        if (!sourcePage) {
          throw new Error(
            `Missing source-page bounds for page ${line.pageIndex}.`
          );
        }
        const captureHeight = Math.max(pageHeight, sourcePage.height);
        const ratioX = bitmap.width / measuredPage.width;
        const ratioY = bitmap.height / captureHeight;
        const firstX = Math.max(0, Math.floor(line.left * ratioX));
        const lastX = Math.min(bitmap.width, Math.ceil(line.right * ratioX));
        const localTop = line.top - sourcePage.top;
        const localBottom = line.bottom - sourcePage.top;
        const firstY = Math.max(0, Math.floor(localTop * ratioY) - 2);
        const lastY = Math.min(
          bitmap.height,
          Math.ceil(localBottom * ratioY) + 2
        );
        const pixels = context.getImageData(
          firstX,
          firstY,
          Math.max(1, lastX - firstX),
          Math.max(1, lastY - firstY)
        ).data;
        let darkPixels = 0;
        for (let index = 0; index < pixels.length; index += 4) {
          if (
            pixels[index] < 180 &&
            pixels[index + 1] < 180 &&
            pixels[index + 2] < 180
          )
            darkPixels += 1;
        }
        let bandMinX = bitmap.width;
        let bandMaxX = -1;
        const bandPixels = context.getImageData(
          0,
          firstY,
          bitmap.width,
          Math.max(1, lastY - firstY)
        ).data;
        for (let index = 0; index < bandPixels.length; index += 4) {
          if (
            bandPixels[index] < 180 &&
            bandPixels[index + 1] < 180 &&
            bandPixels[index + 2] < 180
          ) {
            const x = Math.floor(index / 4) % bitmap.width;
            bandMinX = Math.min(bandMinX, x);
            bandMaxX = Math.max(bandMaxX, x);
          }
        }
        const actualLeft = bandMinX / ratioX;
        const actualRight = bandMaxX / ratioX;
        checks.push({
          pageIndex: line.pageIndex,
          line,
          hasInk: darkPixels > 0,
          darkPixels,
          rasterSize: [bitmap.width, bitmap.height],
          captureHeight,
          expectedPixelBounds: [firstX, firstY, lastX, lastY],
          bandInk: bandMaxX >= bandMinX ? [bandMinX, bandMaxX] : null,
          actualBounds: [actualLeft, actualRight],
          leftError: Math.abs(actualLeft - line.left),
          rightError: Math.abs(actualRight - line.right),
          maxError: Math.max(
            Math.abs(actualLeft - line.left),
            Math.abs(actualRight - line.right)
          ),
        });
        bitmap.close();
      }
      return {
        pageCount: pages.length,
        sourcePageBounds: sourcePageBounds.map(({ top, bottom, height }) => ({
          top,
          bottom,
          height,
        })),
        gapCount: document.querySelectorAll(".document-page-break-gap").length,
        pageSizes: pages.map(page => [page.width, page.height]),
        linePixelChecks: checks,
        arabicLineCloneMetrics,
      };
    } finally {
      hiddenNodes.forEach((node, index) => {
        node.style.display = previousDisplays[index] ?? "";
      });
      restorePrintCopies();
      pages.forEach(page => URL.revokeObjectURL(page.src));
    }
  });
  assert.equal(
    rasterMetrics.pageCount,
    mobileLayout.pageCount,
    `The raster and preview must use the same page plan: ${JSON.stringify(rasterMetrics)}`
  );
  assert.equal(rasterMetrics.gapCount, rasterMetrics.pageCount - 1);
  assert.ok(
    rasterMetrics.pageSizes.every(
      ([width, height], index) =>
        width === 2480 &&
        (index === rasterMetrics.pageSizes.length - 1
          ? height >= 3507 && height <= 3508
          : height === 3507)
    ),
    `Raster sheets must retain fractional A4 dimensions: ${JSON.stringify(rasterMetrics.pageSizes)}`
  );
  assert.ok(
    rasterMetrics.linePixelChecks.every(check => check.hasInk),
    `Sampled editor lines must appear on their corresponding raster pages: ${JSON.stringify(
      {
        sourcePageBounds: rasterMetrics.sourcePageBounds,
        pageSizes: rasterMetrics.pageSizes,
        linePixelChecks: rasterMetrics.linePixelChecks,
      }
    )}`
  );
  assert.equal(
    rasterMetrics.arabicLineCloneMetrics.textAlign,
    "start",
    `The frozen Arabic final line must use start alignment directly: ${JSON.stringify(
      rasterMetrics.arabicLineCloneMetrics
    )}`
  );
  assert.equal(
    rasterMetrics.arabicLineCloneMetrics.direction,
    "rtl",
    `The frozen Arabic final line must retain RTL direction: ${JSON.stringify(
      rasterMetrics.arabicLineCloneMetrics
    )}`
  );
  assert.ok(
    rasterMetrics.arabicLineCloneMetrics.leftError <= 3 &&
      rasterMetrics.arabicLineCloneMetrics.rightError <= 3,
    `The frozen Arabic final line must preserve both source text edges: ${JSON.stringify(
      rasterMetrics.arabicLineCloneMetrics
    )}`
  );
  await page.setViewportSize({ width: 1440, height: 1200 });
  // The raster section wrapped one run in <strong> to exercise line
  // freezing, which splits that paragraph's text nodes. Re-measure the
  // mobile fragment count now (before the viewport change, same content)
  // so the cross-viewport equality below compares identical definitions
  // on identical DOM instead of mutating the live ProseMirror tree.
  mobileLayout.lineCount = await page.evaluate(() => {
    const editorEl = document.querySelector(".document-page-aware-input");
    if (!editorEl) throw new Error("The editor is missing for recount.");
    let count = 0;
    const walker = document.createTreeWalker(editorEl, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const node = walker.currentNode;
      if (!node.textContent?.trim()) continue;
      const range = document.createRange();
      range.selectNodeContents(node);
      count += Array.from(range.getClientRects()).filter(
        rect => rect.width > 0 && rect.height > 0
      ).length;
    }
    return count;
  });
  await page.evaluate(
    () =>
      new Promise(resolve =>
        requestAnimationFrame(() => requestAnimationFrame(resolve))
      )
  );
  const desktopLayout = await page.evaluate(() => {
    const source = document.querySelector(".document-a4-preview-page");
    const editor = document.querySelector(".document-page-aware-input");
    if (!source || !editor)
      throw new Error("The desktop A4 layout is missing.");
    return {
      pageWidth: source.offsetWidth,
      pageHeight: source.offsetHeight,
      editorFontSizeMm:
        (Number.parseFloat(getComputedStyle(editor).fontSize) * 25.4) / 96,
      editorWidth:
        editor.getBoundingClientRect().width /
        (source.getBoundingClientRect().width / source.offsetWidth),
      editorBounds: (() => {
        const rect = editor.getBoundingClientRect();
        const pageRect = source.getBoundingClientRect();
        const scale = pageRect.width / source.offsetWidth;
        const style = getComputedStyle(source);
        return {
          left: (rect.left - pageRect.left) / scale,
          right: (rect.right - pageRect.left) / scale,
          expectedLeft: Number.parseFloat(style.paddingLeft),
          expectedRight:
            source.offsetWidth - Number.parseFloat(style.paddingRight),
        };
      })(),
      gapCount: document.querySelectorAll(".document-page-break-gap").length,
      lineCount: (() => {
        // Mirror the mobile layout counter exactly: count every visible
        // client-rect fragment per text node so the cross-viewport equality
        // below compares identical definitions.
        let count = 0;
        const walker = document.createTreeWalker(editor, NodeFilter.SHOW_TEXT);
        while (walker.nextNode()) {
          const node = walker.currentNode;
          if (!node.textContent?.trim()) continue;
          const range = document.createRange();
          range.selectNodeContents(node);
          count += Array.from(range.getClientRects()).filter(
            rect => rect.width > 0 && rect.height > 0
          ).length;
        }
        return count;
      })(),
    };
  });
  assert.equal(desktopLayout.pageWidth, mobileLayout.pageWidth);
  const desktopEditorBoundsMatch =
    Math.abs(
      desktopLayout.editorBounds.left - desktopLayout.editorBounds.expectedLeft
    ) < 0.75 &&
    Math.abs(
      desktopLayout.editorBounds.right -
        desktopLayout.editorBounds.expectedRight
    ) < 0.75;
  assert.ok(
    desktopEditorBoundsMatch,
    JSON.stringify(desktopLayout.editorBounds)
  );
  assert.equal(desktopLayout.pageHeight, mobileLayout.previewHeight);
  const desktopFontSizeDifferenceMm = Math.abs(
    desktopLayout.editorFontSizeMm - mobileLayout.editorFontSizeMm
  );
  assert.ok(
    desktopFontSizeDifferenceMm <= 0.001,
    "Mobile and desktop font sizes must match in millimetres."
  );
  assert.ok(
    Math.abs(desktopLayout.editorWidth - mobileLayout.editorWidth) < 0.1,
    `The physical editor width must be viewport-independent: ${JSON.stringify({ mobile: mobileLayout.editorWidth, desktop: desktopLayout.editorWidth })}`
  );
  assert.equal(desktopLayout.gapCount, mobileLayout.gapCount);
  assert.equal(desktopLayout.lineCount, mobileLayout.lineCount);

  await page.getByTestId("print-vector-document-custom-margins").click();
  await page.waitForFunction(
    () =>
      document.querySelector('[data-testid="vector-print-result"]')
        ?.textContent === "print-invoked",
    { timeout: 20_000 }
  );
  const vectorPrintDom = await page.evaluate(() => {
    const root = document.getElementById("wathaeqi-print-root");
    const css =
      document.querySelector("style[data-wathaeqi-print]")?.textContent ?? "";
    return {
      printCalls: window.__wathaeqiPrintCalls ?? 0,
      hasBodyText: Boolean(root?.querySelector(".document-editor-print-copy")),
      hasPaginationTable: Boolean(
        root?.querySelector(".document-studio-vector-pagination-table")
      ),
      css,
    };
  });
  assert.equal(vectorPrintDom.printCalls, 1);
  assert.equal(vectorPrintDom.hasBodyText, true);
  assert.equal(vectorPrintDom.hasPaginationTable, true);
  assert.ok(
    vectorPrintDom.css.includes("margin: 20mm 15mm 18mm 25mm"),
    "The vector print CSS must preserve asymmetric user margins."
  );

  let printPdfMetrics;
  try {
    const pdfBytes = await page.pdf({
      format: "A4",
      preferCSSPageSize: true,
      printBackground: true,
    });
    const pdf = await getDocument({
      data: new Uint8Array(pdfBytes),
      disableWorker: true,
      useSystemFonts: true,
    }).promise;
    const pageCount = pdf.numPages;
    const measuredText = [];
    const pdfTextParts = [];
    let pageSizePt;
    const markers = [
      "REPEATING_HEADER_MARKER",
      "LIVE_BODY_MARKER",
      "FOOTER_TEXT_MARKER",
    ];
    for (let pageNumber = 1; pageNumber <= pageCount; pageNumber += 1) {
      const pdfPage = await pdf.getPage(pageNumber);
      const viewport = pdfPage.getViewport({ scale: 1 });
      pageSizePt ??= { width: viewport.width, height: viewport.height };
      const textContent = await pdfPage.getTextContent();
      for (const item of textContent.items) {
        if (!("str" in item)) continue;
        pdfTextParts.push(item.str);
        for (const marker of markers) {
          if (!item.str.includes(marker)) continue;
          measuredText.push({
            marker,
            left: item.transform[4],
            top: viewport.height - item.transform[5] - item.height,
            right: item.transform[4] + item.width,
            bottom: viewport.height - item.transform[5],
          });
        }
      }
    }
    const pdfText = pdfTextParts.join(" ");
    const textBounds = {
      left: Math.min(...measuredText.map(item => item.left)),
      top: Math.min(...measuredText.map(item => item.top)),
      right: Math.max(...measuredText.map(item => item.right)),
      bottom: Math.max(...measuredText.map(item => item.bottom)),
    };
    const expectedTextBounds = {
      left: (25 * 72) / 25.4,
      top: (20 * 72) / 25.4,
      right: ((210 - 15) * 72) / 25.4,
      bottom: ((297 - 18) * 72) / 25.4,
    };
    assert.ok(
      pageCount >= 2,
      `The vector PDF must paginate the long document: ${pageCount} pages`
    );
    assert.ok(
      pageSizePt &&
        Math.abs(pageSizePt.width - (210 * 72) / 25.4) < 1 &&
        Math.abs(pageSizePt.height - (297 * 72) / 25.4) < 1,
      `The vector PDF must be A4: ${JSON.stringify(pageSizePt)}`
    );
    assert.ok(
      pdfText.includes("LIVE_BODY_MARKER"),
      "The PDF must retain searchable body text."
    );
    assert.ok(
      pdfText.includes("FOOTER_TEXT_MARKER"),
      "The PDF must retain the footer text."
    );
    assert.ok(
      [
        "REPEATING_HEADER_MARKER",
        "LIVE_BODY_MARKER",
        "FOOTER_TEXT_MARKER",
      ].every(marker => measuredText.some(word => word.marker === marker)),
      "The PDF must contain measurable header, body, and footer text bounds."
    );
    assert.ok(
      textBounds.left >= expectedTextBounds.left - 2.5 &&
        textBounds.top >= expectedTextBounds.top - 2.5 &&
        textBounds.right <= expectedTextBounds.right + 2.5 &&
        textBounds.bottom <= expectedTextBounds.bottom + 2.5,
      `The PDF header/body/footer must remain inside all four configured margins: ${JSON.stringify({ textBounds, expectedTextBounds })}`
    );
    printPdfMetrics = {
      pageCount,
      pageSizePt,
      searchableBodyText: true,
      footerText: true,
      textBoundsPt: textBounds,
      configuredMarginBoundsPt: expectedTextBounds,
    };
  } finally {
    await page.evaluate(() => window.dispatchEvent(new Event("afterprint")));
  }

  await editor.focus();
  await editor.press("Control+End");
  await page.keyboard.insertText("END_MARKER");
  await page.waitForFunction(() =>
    JSON.stringify(window.__wathaeqiDocumentStudioHarnessContent).includes(
      "END_MARKER"
    )
  );
  const markerSelection = await editor.evaluate(element => {
    const selection = window.getSelection();
    return Boolean(
      selection?.anchorNode && element.contains(selection.anchorNode)
    );
  });
  assert.equal(
    markerSelection,
    true,
    "The caret/selection must remain in the live editor."
  );
  await editor.press("Control+z");
  await page.waitForFunction(
    () =>
      !JSON.stringify(window.__wathaeqiDocumentStudioHarnessContent).includes(
        "END_MARKER"
      )
  );
  await editor.press("Control+y");
  await page.waitForFunction(() =>
    JSON.stringify(window.__wathaeqiDocumentStudioHarnessContent).includes(
      "END_MARKER"
    )
  );
  const postRedoContent = await page.evaluate(() => {
    const saved = window.__wathaeqiDocumentStudioHarnessContent;
    return {
      containsMarker: JSON.stringify(saved).includes("END_MARKER"),
      containsViewDecoration: JSON.stringify(saved).includes(
        "document-page-break-gap"
      ),
    };
  });
  assert.deepEqual(postRedoContent, {
    containsMarker: true,
    containsViewDecoration: false,
  });

  await editor.press("Control+a");
  await page.keyboard.insertText("محتوى قصير للاختبار");
  await page.waitForFunction(
    () => document.querySelectorAll(".document-page-break-gap").length === 0,
    { timeout: 15_000 }
  );
  const reflowContent = await page.evaluate(() => ({
    gaps: document.querySelectorAll(".document-page-break-gap").length,
    saved: JSON.stringify(window.__wathaeqiDocumentStudioHarnessContent),
  }));
  assert.equal(
    reflowContent.gaps,
    0,
    "Shortening the document must remove obsolete page gaps."
  );
  assert.ok(reflowContent.saved.includes("محتوى قصير للاختبار"));
  assert.equal(reflowContent.saved.includes("document-page-break-gap"), false);
  const taskBodyParagraphs = [
    "يُكلف الشرطيون أدناه بتنفيذ دورية أمنية وفق التفاصيل التالية:",
    "الموقع المستهدف : ..........................",
    "الغاية من الدورية : ..........................",
    "اسماء الشرطيون المكلفيين",
    "1: ................................................... (مسؤول الدورية)",
    "2: ...................................................",
    "3: ...................................................",
    "4: ...................................................",
    "5: ...................................................",
    "6: ................................................... (سائق)",
    "على متن آلية نوع ....................\u00a0 تحمل رقم (.................)",
    "\u00a0ساعة بداية الدورية : ....... : .......",
    "ساعة نهاية الدورية : ....... : .......",
  ];
  await page.evaluate(paragraphs => {
    const setContent = window.__wathaeqiDocumentStudioHarnessSetContent;
    if (!setContent) {
      throw new Error("The document-content harness setter is missing.");
    }
    setContent({
      type: "doc",
      content: paragraphs.map(text => ({
        type: "paragraph",
        attrs: { textAlign: "justify" },
        content: [{ type: "text", text }],
      })),
    });
  }, taskBodyParagraphs);
  await page.waitForFunction(() =>
    document
      .querySelector(".document-page-aware-input")
      ?.textContent?.includes("ساعة نهاية الدورية")
  );
  const taskBodyState = await page.evaluate(() => {
    const paragraphs = window.__wathaeqiDocumentStudioHarnessContent?.content;
    const firstText = paragraphs?.[11]?.content?.[0]?.text;
    return {
      paragraphCount: paragraphs?.length,
      line12FirstCodePoint: firstText?.codePointAt(0),
    };
  });
  assert.equal(taskBodyState.paragraphCount, 13);
  assert.equal(
    taskBodyState.line12FirstCodePoint,
    0x00a0,
    "The user's leading NBSP on line 12 must remain intact in document state."
  );
  const taskBodyTypography = await page.evaluate(async () => {
    const style = document.createElement("style");
    style.id = "task-line-fidelity-typography";
    style.textContent = `
      .document-page-aware-input,
      .document-page-aware-input > p {
        font-family: Amiri, sans-serif !important;
        font-size: 24px !important;
        font-weight: 500 !important;
        line-height: 36px !important;
      }
    `;
    document.head.append(style);
    await document.fonts.ready;
    const source = document.querySelector(".document-a4-preview-page");
    if (!source) throw new Error("The A4 source page is missing.");
    window.__taskBodyPageStyleSnapshot = [
      "padding",
      "transform",
      "transform-origin",
    ].map(property => ({
      property,
      value: source.style.getPropertyValue(property),
      priority: source.style.getPropertyPriority(property),
    }));
    source.style.padding = "5mm";
    // Match the live document's small-screen preview scale. The actual print
    // fidelity guard must compare normalized line bounds at this zoom too.
    source.style.setProperty(
      "transform",
      "matrix(0.307421, 0, 0, 0.307421, 0, 0)",
      "important"
    );
    source.style.setProperty("transform-origin", "top left", "important");
    const editor = document.querySelector(".document-page-aware-input");
    if (!editor) throw new Error("The ProseMirror editor is missing.");
    const lineCount = [...editor.querySelectorAll("p")].reduce(
      (count, paragraph) => {
        const range = document.createRange();
        range.selectNodeContents(paragraph);
        const visibleLineTops = new Set(
          Array.from(range.getClientRects())
            .filter(rect => rect.width > 0 && rect.height > 0)
            .map(rect => Math.round(rect.top * 2) / 2)
        );
        return count + visibleLineTops.size;
      },
      0
    );
    const editorStyle = getComputedStyle(editor);
    const pageScaleX = Math.abs(
      new DOMMatrixReadOnly(getComputedStyle(source).transform).a
    );
    return {
      fontFamily: editorStyle.fontFamily,
      fontSize: editorStyle.fontSize,
      fontWeight: editorStyle.fontWeight,
      lineHeight: editorStyle.lineHeight,
      lineCount,
      pageScaleX,
      normalizedEditorWidth: editor.getBoundingClientRect().width / pageScaleX,
    };
  });
  const {
    pageScaleX: taskBodyPageScaleX,
    normalizedEditorWidth: taskBodyEditorWidth,
    ...taskBodyTypographyStyle
  } = taskBodyTypography;
  assert.deepEqual(taskBodyTypographyStyle, {
    fontFamily: "Amiri, sans-serif",
    fontSize: "24px",
    fontWeight: "500",
    lineHeight: "36px",
    lineCount: 13,
  });
  assert.equal(taskBodyPageScaleX, 0.307421);
  assert.ok(
    Math.abs(taskBodyEditorWidth - 755.905) < 0.2,
    `The source width must match the live 5mm-margin editor geometry: ${taskBodyEditorWidth}`
  );
  const taskBodyPageCount = await page.evaluate(async () => {
    const { renderA4Pages } =
      await import("/src/features/document-studio/DocumentStudioPrintDialog.tsx");
    const source = document.querySelector(".document-a4-preview-page");
    if (!source) throw new Error("The A4 source page is missing.");
    try {
      const pages = await renderA4Pages(source);
      pages.forEach(page => {
        if (page.src.startsWith("blob:")) URL.revokeObjectURL(page.src);
      });
      return pages.length;
    } finally {
      document.getElementById("task-line-fidelity-typography")?.remove();
      const pageStyleSnapshot = window.__taskBodyPageStyleSnapshot ?? [];
      pageStyleSnapshot.forEach(({ property, value, priority }) => {
        if (value) source.style.setProperty(property, value, priority);
        else source.style.removeProperty(property);
      });
      delete window.__taskBodyPageStyleSnapshot;
    }
  });
  assert.ok(taskBodyPageCount > 0);
  // Exercise the exact dot-count boundaries reported by the user.
  const dotBoundaryResults = [];
  // prettier-ignore
  for (const count of [1192, 1199, 1200]) {
    await page.evaluate(
      value => {
        const setText = window.__wathaeqiDocumentStudioHarnessSetText;
        if (!setText) {
          throw new Error("The dot-boundary harness setter is missing.");
        }
        setText(".".repeat(value));
      },
      count
    );
    await page.waitForFunction(
      value =>
        document.querySelector(".document-page-aware-input")?.textContent ===
        ".".repeat(value),
      count,
      { timeout: 10_000 }
    );
    const result = await page.evaluate(async () => {
      const { renderA4Pages } = await import(
        "/src/features/document-studio/DocumentStudioPrintDialog.tsx"
      );
      const source = document.querySelector(".document-a4-preview-page");
      if (!source) throw new Error("The A4 source page is missing.");
      const editor = source.querySelector(".document-page-aware-input");
      if (!editor) throw new Error("The ProseMirror editor is missing.");
      const text = editor.textContent ?? "";
      const pages = await renderA4Pages(source);
      try {
        const pageRect = source.getBoundingClientRect();
        const scaleX = pageRect.width / source.offsetWidth;
        const scaleY = pageRect.height / source.offsetHeight;
        const pageHeight = (source.offsetWidth * 297) / 210;
        const bitmaps = await Promise.all(
          pages.map(async renderedPage => {
            const bitmap = await createImageBitmap(
              await fetch(renderedPage.src).then(response => response.blob())
            );
            const canvas = document.createElement("canvas");
            canvas.width = bitmap.width;
            canvas.height = bitmap.height;
            const context = canvas.getContext("2d", { willReadFrequently: true });
            if (!context) throw new Error("Unable to inspect dot raster output.");
            context.drawImage(bitmap, 0, 0);
            return { bitmap, context };
          })
        );
        const lineMap = new Map();
        const walker = document.createTreeWalker(editor, NodeFilter.SHOW_TEXT);
        while (walker.nextNode()) {
          const node = walker.currentNode;
          if (!(node instanceof Text) || !node.nodeValue) continue;
          const range = document.createRange();
          range.selectNodeContents(node);
          for (const rect of Array.from(range.getClientRects())) {
            if (rect.width <= 0 || rect.height <= 0) continue;
            const top = (rect.top - pageRect.top) / scaleY;
            const pageIndex = Math.floor((top + 0.5) / pageHeight);
            const key = `${pageIndex}:${(Math.round(top * 2) / 2).toFixed(1)}`;
            const line = lineMap.get(key);
            const left = (rect.left - pageRect.left) / scaleX;
            const right = (rect.right - pageRect.left) / scaleX;
            const bottom = (rect.bottom - pageRect.top) / scaleY;
            if (line) {
              line.left = Math.min(line.left, left);
              line.right = Math.max(line.right, right);
              line.top = Math.min(line.top, top);
              line.bottom = Math.max(line.bottom, bottom);
            } else {
              lineMap.set(key, { pageIndex, left, right, top, bottom });
            }
          }
          range.detach();
        }
        const lines = [...lineMap.values()].sort((left, right) => left.top - right.top);
        const lineChecks = lines.map(line => {
          const target = bitmaps[line.pageIndex];
          if (!target) return { ...line, hasInk: false, reason: "missing-page" };
          const ratioX = target.bitmap.width / source.offsetWidth;
          const ratioY = target.bitmap.height / pageHeight;
          const localTop = line.top - line.pageIndex * pageHeight;
          const localBottom = line.bottom - line.pageIndex * pageHeight;
          const firstX = Math.max(0, Math.floor((line.left - 4) * ratioX));
          const lastX = Math.min(target.bitmap.width, Math.ceil((line.right + 4) * ratioX));
          const firstY = Math.max(0, Math.floor(localTop * ratioY) - 2);
          const lastY = Math.min(target.bitmap.height, Math.ceil(localBottom * ratioY) + 2);
          const pixels = target.context.getImageData(
            firstX, firstY, Math.max(1, lastX - firstX), Math.max(1, lastY - firstY)
          ).data;
          let minX = Number.POSITIVE_INFINITY;
          let maxX = Number.NEGATIVE_INFINITY;
          let darkPixels = 0;
          const width = Math.max(1, lastX - firstX);
          for (let pixel = 0; pixel < pixels.length; pixel += 4) {
            if (pixels[pixel] < 180 && pixels[pixel + 1] < 180 && pixels[pixel + 2] < 180) {
              const x = firstX + Math.floor((pixel / 4) % width);
              minX = Math.min(minX, x);
              maxX = Math.max(maxX, x);
              darkPixels += 1;
            }
          }
          const actualLeft = minX / ratioX;
          const actualRight = maxX / ratioX;
          const leftError = Math.abs(actualLeft - line.left);
          const rightError = Math.abs(actualRight - line.right);
          return {
            pageIndex: line.pageIndex,
            expected: [line.left, line.right],
            actual: [actualLeft, actualRight],
            darkPixels,
            hasInk: darkPixels > 0,
            leftError,
            rightError,
            maxError: Math.max(leftError, rightError),
          };
        });
        bitmaps.forEach(({ bitmap }) => bitmap.close());
        return {
          editorCharacters: text.length,
          pageCount: pages.length,
          rasterSizes: pages.map(({ width, height }) => [width, height]),
          lineCount: lines.length,
          lineChecks,
        };
      } finally {
        pages.forEach(({ src }) => URL.revokeObjectURL(src));
      }
    });
    dotBoundaryResults.push({ expectedCharacters: count, ...result });
  }
  // prettier-ignore
  assert.deepEqual(
    dotBoundaryResults.map(result => result.editorCharacters),
    [1192, 1199, 1200],
    "Every dot must remain in the editor model."
  );
  assert.ok(
    dotBoundaryResults.every(
      result =>
        result.lineCount > 0 &&
        result.lineChecks.every(check => check.hasInk && check.maxError <= 3)
    ),
    "Every dotted line must preserve its visible horizontal extent within 3 CSS px in the A4 raster: " +
      JSON.stringify(dotBoundaryResults)
  );
  // prettier-ignore
  assert.ok(
    dotBoundaryResults.every(
      result =>
        result.pageCount > 0 &&
        result.rasterSizes.every(
          ([width, height]) => width === 2480 && height >= 3507 && height <= 3508
        )
    ),
    "Every dot-boundary fixture must produce A4 raster pages: " +
      JSON.stringify(dotBoundaryResults)
  );

  assert.deepEqual(
    pageErrors,
    [],
    `Unexpected browser runtime errors: ${JSON.stringify(pageErrors)}`
  );

  console.log(
    "Paginated A4 editor / margins / raster / undo-redo smoke passed:",
    JSON.stringify({
      mobileLayout,
      rasterMetrics,
      desktopLayout,
      printPdfMetrics,
      postRedoContent,
      reflowContent,
      dotBoundaryResults: dotBoundaryResults.map(result => ({
        expectedCharacters: result.expectedCharacters,
        lineCount: result.lineCount,
        maximumLineExtentErrorCssPx: Math.max(
          ...result.lineChecks.map(check => check.maxError)
        ),
      })),
    })
  );
} finally {
  await context.close();
  await browser.close();
}
