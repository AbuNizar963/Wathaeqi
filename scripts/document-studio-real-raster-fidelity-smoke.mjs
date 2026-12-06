import assert from "node:assert/strict";
import { chromium } from "playwright-core";

const baseUrl = process.env.DOCUMENT_STUDIO_TEST_URL ?? "http://127.0.0.1:4174";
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
  await page.route("**/*", async route => {
    const requestUrl = new URL(route.request().url());
    if (requestUrl.hostname === "127.0.0.1" && requestUrl.port === "4174") {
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
        line.left < leftMargin - 3 ||
        line.right > source.offsetWidth - rightMargin + 3
    );
    const violations = lines.filter(line => {
      const pageIndex = Math.floor((line.top + 0.5) / pageHeight);
      return (
        line.top < pageIndex * pageHeight + topMargin - 3 ||
        line.bottom > (pageIndex + 1) * pageHeight - bottomMargin + 3
      );
    });
    const saved = window.__wathaeqiDocumentStudioHarnessContent;
    const savedText = saved?.content
      ?.map(paragraph =>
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
      savedParagraphs: Array.isArray(saved?.content) ? saved.content.length : 0,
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
    `The configured 12pt font must resolve to 4.2333mm: ${
      mobileLayout.editorFontSizeMm
    }`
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
    "The saved document text must match the editor text."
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
    const { renderA4Pages } =
      await import("/src/features/document-studio/DocumentStudioPrintDialog.tsx");
    const pages = await renderA4Pages(source);
    try {
      const pageHeight = (source.offsetWidth * 297) / 210;
      const pageRect = source.getBoundingClientRect();
      const scaleX = pageRect.width / source.offsetWidth;
      const scaleY = pageRect.height / source.offsetHeight;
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
          const pageIndex = Math.floor((top + 0.5) / pageHeight);
          const key = `${pageIndex}:${(Math.round(top * 2) / 2).toFixed(1)}`;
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
        const ratioX = bitmap.width / source.offsetWidth;
        const ratioY = bitmap.height / pageHeight;
        const firstX = Math.max(0, Math.floor(line.left * ratioX));
        const lastX = Math.min(bitmap.width, Math.ceil(line.right * ratioX));
        const localTop = line.top - line.pageIndex * pageHeight;
        const localBottom = line.bottom - line.pageIndex * pageHeight;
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
        checks.push({
          pageIndex: line.pageIndex,
          line,
          hasInk: darkPixels > 0,
          darkPixels,
          bandInk: bandMaxX >= bandMinX ? [bandMinX, bandMaxX] : null,
        });
        bitmap.close();
      }
      return {
        pageCount: pages.length,
        gapCount: document.querySelectorAll(".document-page-break-gap").length,
        pageSizes: pages.map(page => [page.width, page.height]),
        linePixelChecks: checks,
      };
    } finally {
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
    `Sampled editor lines must appear on their corresponding raster pages: ${JSON.stringify(rasterMetrics.linePixelChecks)}`
  );
  await page.setViewportSize({ width: 1440, height: 1200 });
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
  assert.ok(
    Math.abs(
      desktopLayout.editorFontSizeMm - mobileLayout.editorFontSizeMm
    ) <= 0.001,
    [
      "The editor font size must remain physically identical on mobile and desktop:",
      JSON.stringify({
        mobile: mobileLayout.editorFontSizeMm,
        desktop: desktopLayout.editorFontSizeMm,
      }),
    ].join(" ")
  );
  assert.ok(
    Math.abs(desktopLayout.editorWidth - mobileLayout.editorWidth) < 0.1,
    `The physical editor width must be viewport-independent: ${JSON.stringify({ mobile: mobileLayout.editorWidth, desktop: desktopLayout.editorWidth })}`
  );
  assert.equal(desktopLayout.gapCount, mobileLayout.gapCount);
  assert.equal(desktopLayout.lineCount, mobileLayout.lineCount);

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
        let visibleDots = 0;
        const missingDots = [];
        const walker = document.createTreeWalker(editor, NodeFilter.SHOW_TEXT);
        while (walker.nextNode()) {
          const node = walker.currentNode;
          if (!(node instanceof Text) || !node.nodeValue) continue;
          const range = document.createRange();
          for (let offset = 0; offset < node.nodeValue.length; offset += 1) {
            if (node.nodeValue[offset] !== ".") continue;
            range.setStart(node, offset);
            range.setEnd(node, offset + 1);
            const rect = range.getBoundingClientRect();
            const top = (rect.top - pageRect.top) / scaleY;
            const pageIndex = Math.floor((top + 0.5) / pageHeight);
            const target = bitmaps[pageIndex];
            if (!target || rect.width <= 0 || rect.height <= 0) {
              missingDots.push(offset);
              continue;
            }
            const ratioX = target.bitmap.width / source.offsetWidth;
            const ratioY = target.bitmap.height / pageHeight;
            const firstX = Math.max(0, Math.floor(((rect.left - pageRect.left) / scaleX) * ratioX) - 1);
            const lastX = Math.min(target.bitmap.width, Math.ceil(((rect.right - pageRect.left) / scaleX) * ratioX) + 1);
            const localTop = top - pageIndex * pageHeight;
            const localBottom = (rect.bottom - pageRect.top) / scaleY - pageIndex * pageHeight;
            const firstY = Math.max(0, Math.floor(localTop * ratioY) - 1);
            const lastY = Math.min(target.bitmap.height, Math.ceil(localBottom * ratioY) + 1);
            const pixels = target.context.getImageData(
              firstX, firstY, Math.max(1, lastX - firstX), Math.max(1, lastY - firstY)
            ).data;
            let hasInk = false;
            for (let pixel = 0; pixel < pixels.length; pixel += 4) {
              if (pixels[pixel] < 180 && pixels[pixel + 1] < 180 && pixels[pixel + 2] < 180) {
                hasInk = true;
                break;
              }
            }
            if (hasInk) visibleDots += 1;
            else missingDots.push(offset);
          }
          range.detach();
        }
        bitmaps.forEach(({ bitmap }) => bitmap.close());
        return {
          editorCharacters: text.length,
          pageCount: pages.length,
          rasterSizes: pages.map(({ width, height }) => [width, height]),
          visibleDots,
          missingDotCount: missingDots.length,
          missingDotSamples: missingDots.slice(0, 20),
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
        result.visibleDots === result.expectedCharacters &&
        result.missingDotCount === 0
    ),
    "Every source dot must produce visible ink in the corresponding A4 raster output: " +
      JSON.stringify(dotBoundaryResults)
  );
  // prettier-ignore
  assert.ok(
    dotBoundaryResults.every(
      result =>
        result.pageCount > 0 &&
        result.rasterSizes.every(
          ([width, height]) => width === 2480 && height === 3507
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
      postRedoContent,
      reflowContent,
    })
  );
} finally {
  await context.close();
  await browser.close();
}
