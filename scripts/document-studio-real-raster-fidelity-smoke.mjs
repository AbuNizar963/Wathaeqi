import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { getDocument, OPS } from "pdfjs-dist/legacy/build/pdf.mjs";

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

  const response = await page.goto(`${baseUrl}?profile=production`, {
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
    // Preserve the settings-driven production padding before applying the
    // deliberately asymmetric pagination stress fixture.
    source.dataset.productionPadding = source.style.padding;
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
    const bottomMargin = Number.parseFloat(style.paddingBottom);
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
      editorWidth: editor.getBoundingClientRect().width / scaleX,
      editorMinHeight: getComputedStyle(editor).minHeight,
      scaleX,
      scaleY,
      margins: {
        top: topMargin,
        right: Number.parseFloat(style.paddingRight),
        bottom: bottomMargin,
        left: Number.parseFloat(style.paddingLeft),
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
      editorWidth:
        editor.getBoundingClientRect().width /
        (source.getBoundingClientRect().width / source.offsetWidth),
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
  assert.equal(desktopLayout.pageHeight, mobileLayout.previewHeight);
  assert.ok(
    Math.abs(desktopLayout.editorWidth - mobileLayout.editorWidth) < 0.1,
    `The physical editor width must be viewport-independent: ${JSON.stringify({ mobile: mobileLayout.editorWidth, desktop: desktopLayout.editorWidth })}`
  );
  assert.equal(desktopLayout.gapCount, mobileLayout.gapCount);
  assert.equal(desktopLayout.lineCount, mobileLayout.lineCount);

  // Exact regression probe for the reported 1,192 / 1,199 consecutive-dot
  // documents. Check every source glyph against the raster and print sheet.
  const dotRasterCases = [];
  // Switch from the asymmetric pagination stress fixture to the exact
  // production page margins before measuring the 1,192 / 1,199 dot cases.
  const productionTypography = await page.evaluate(async () => {
    const source = document.querySelector(".document-a4-preview-page");
    const editor = document.querySelector(".document-page-aware-input");
    if (!source || !editor) {
      throw new Error("The production A4 page or editor is missing.");
    }
    // Restore the exact settings-driven inline padding after the asymmetric
    // pagination stress test. Removing it would expose the CSS fallback
    // (10mm), not the production settings passed to ResponsiveA4Preview.
    const productionPadding = source.dataset.productionPadding;
    if (!productionPadding) {
      throw new Error("The original production page padding was not captured.");
    }
    source.style.padding = productionPadding;
    const loadedAmiriFonts = await document.fonts.load('12pt "Amiri"');
    await document.fonts.ready;
    await new Promise(resolve =>
      requestAnimationFrame(() => requestAnimationFrame(resolve))
    );

    const pageStyle = getComputedStyle(source);
    const editorFontFamily = getComputedStyle(editor).fontFamily;
    const margins = {
      top: Number.parseFloat(pageStyle.paddingTop),
      right: Number.parseFloat(pageStyle.paddingRight),
      bottom: Number.parseFloat(pageStyle.paddingBottom),
      left: Number.parseFloat(pageStyle.paddingLeft),
    };
    const expectedMarginPx = (5 * 96) / 25.4;
    for (const [side, value] of Object.entries(margins)) {
      if (Math.abs(value - expectedMarginPx) > 0.75) {
        throw new Error(
          `Production ${side} margin is ${value}px; expected 5mm (${expectedMarginPx}px).`
        );
      }
    }
    if (!loadedAmiriFonts.length || !editorFontFamily.includes("Amiri")) {
      throw new Error(
        `Production Amiri font is not active: ${JSON.stringify({ loadedFaces: loadedAmiriFonts.length, editorFontFamily })}`
      );
    }
    if (!document.fonts.check('12pt "Amiri"')) {
      throw new Error("The production Amiri font did not finish loading.");
    }

    return {
      editorFontFamily,
      loadedAmiriFaces: loadedAmiriFonts.length,
      margins,
    };
  });
  console.log(
    "Production typography and margins verified:",
    JSON.stringify(productionTypography)
  );
  // prettier-ignore
  for (const count of [1192, 1199]) {
    await editor.click();
    await editor.press("Control+a");
    await page.keyboard.insertText(".".repeat(count));
    await page.waitForFunction(
      expected => {
        const saved = window.__wathaeqiDocumentStudioHarnessContent;
        const paragraph = saved?.content?.[0];
        const text = paragraph?.content?.[0]?.text;
        return (
          typeof text === "string" &&
          text.length === expected &&
          /^\.+$/.test(text)
        );
      },
      count
    );
    await page.waitForTimeout(120);

    const metrics = await page.evaluate(async count => {
      const source = document.querySelector(".document-a4-preview-page");
      const editorElement = document.querySelector(
        ".document-page-aware-input"
      );
      if (!source || !editorElement) {
        throw new Error("Missing dot fixture editor.");
      }
      await document.fonts.ready;

      const pageRect = source.getBoundingClientRect();
      const scaleX = pageRect.width / source.offsetWidth;
      const scaleY = pageRect.height / source.offsetHeight;
      const pageHeight = (source.offsetWidth * 297) / 210;
      const characters = [];
      const lineCounts = new Map();
      const walker = document.createTreeWalker(
        editorElement,
        NodeFilter.SHOW_TEXT
      );
      let index = 0;

      while (walker.nextNode()) {
        const node = walker.currentNode;
        if (!(node instanceof Text) || !node.nodeValue) continue;
        const range = document.createRange();
        for (let offset = 0; offset < node.nodeValue.length; offset += 1) {
          range.setStart(node, offset);
          range.setEnd(node, offset + 1);
          const rect = range.getBoundingClientRect();
          if (rect.width <= 0 || rect.height <= 0) continue;

          const top = (rect.top - pageRect.top) / scaleY;
          const lineKey = (Math.round(top * 2) / 2).toFixed(1);
          lineCounts.set(lineKey, (lineCounts.get(lineKey) ?? 0) + 1);
          characters.push({
            index: index++,
            left: (rect.left - pageRect.left) / scaleX,
            right: (rect.right - pageRect.left) / scaleX,
            top,
            bottom: (rect.bottom - pageRect.top) / scaleY,
          });
        }
        range.detach();
      }

      const { renderA4Pages } = await import(
        "/src/features/document-studio/DocumentStudioPrintDialog.tsx"
      );
      const pages = await renderA4Pages(source);
      const bitmaps = await Promise.all(
        pages.map(async page => {
          const bitmap = await createImageBitmap(
            await fetch(page.src).then(response => response.blob())
          );
          const canvas = document.createElement("canvas");
          canvas.width = bitmap.width;
          canvas.height = bitmap.height;
          const context = canvas.getContext("2d", {
            willReadFrequently: true,
          });
          if (!context) throw new Error("Unable to inspect dot raster.");
          context.drawImage(bitmap, 0, 0);
          return { bitmap, context };
        })
      );

      const missing = [];
      const visibleByPage = new Array(pages.length).fill(0);
      for (const character of characters) {
        const pageIndex = Math.floor((character.top + 0.5) / pageHeight);
        const raster = bitmaps[pageIndex];
        if (!raster) {
          missing.push(character.index);
          continue;
        }

        const ratio = raster.bitmap.width / source.offsetWidth;
        const x1 = Math.max(0, Math.floor(character.left * ratio) - 2);
        const x2 = Math.min(
          raster.bitmap.width,
          Math.ceil(character.right * ratio) + 2
        );
        const localTop = character.top - pageIndex * pageHeight;
        const localBottom = character.bottom - pageIndex * pageHeight;
        const y1 = Math.max(0, Math.floor(localTop * ratio) - 2);
        const y2 = Math.min(
          raster.bitmap.height,
          Math.ceil(localBottom * ratio) + 2
        );
        const pixels = raster.context.getImageData(
          x1,
          y1,
          Math.max(1, x2 - x1),
          Math.max(1, y2 - y1)
        ).data;
        let ink = false;
        for (let pixel = 0; pixel < pixels.length; pixel += 4) {
          if (
            pixels[pixel] < 100 &&
            pixels[pixel + 1] < 100 &&
            pixels[pixel + 2] < 100
          ) {
            ink = true;
            break;
          }
        }
        if (ink) visibleByPage[pageIndex] += 1;
        else missing.push(character.index);
      }

      const lineCharacterCounts = [...lineCounts.entries()]
        .map(([top, characterCount]) => ({
          top: Number(top),
          characterCount,
        }))
        .sort((left, right) => left.top - right.top);
      bitmaps.forEach(({ bitmap }) => bitmap.close());

      const { openPrintWindow } = await import(
        "/src/features/document-library/printSheets.ts"
      );
      window.print = () => {
        window.__wathaeqiPrintInvoked = true;
      };
      await openPrintWindow({
        title: "Exact dot print diagnostic",
        pages,
        options: {
          pagesPerSheet: 1,
          layoutMode: "sequential",
          copiesPerSheet: 2,
          orientation: "portrait",
          marginMm: 0,
          headerText: "",
          footerText: "",
          showPageNumbers: false,
          cutMarginMm: 0,
          showCutMarks: false,
        },
      });

      return {
        characterRects: characters,
        requestedCharacters: count,
        measuredCharacters: characters.length,
        lineCount: lineCharacterCounts.length,
        lineCharacterCounts,
        pageCount: pages.length,
        pageSizes: pages.map(page => [page.width, page.height]),
        pageGapCount: editorElement.querySelectorAll(
          ".document-page-break-gap"
        ).length,
        visibleCharactersByRasterPage: visibleByPage,
        missingCharacterCount: missing.length,
        missingCharacterIndices: missing.slice(0, 40),
        sourceScrollHeight: source.scrollHeight,
        sourceOffsetWidth: source.offsetWidth,
        sourceOffsetHeight: source.offsetHeight,
        editorScrollHeight: editorElement.scrollHeight,
        editorBoundingHeight:
          editorElement.getBoundingClientRect().height / scaleY,
        savedParagraphCount: Array.isArray(
          window.__wathaeqiDocumentStudioHarnessContent?.content
        )
          ? window.__wathaeqiDocumentStudioHarnessContent.content.length
          : 0,
        directChildren: Array.from(source.children).map(child => {
          const rect = child.getBoundingClientRect();
          return {
            tag: child.tagName,
            className:
              typeof child.className === "string" ? child.className : "",
            position: getComputedStyle(child).position,
            top: (rect.top - pageRect.top) / scaleY,
            bottom: (rect.bottom - pageRect.top) / scaleY,
            height: rect.height / scaleY,
          };
        }),
      };
    }, count);

    await page.emulateMedia({ media: "print" });
    const printScreenshot = await page
      .locator("#wathaeqi-print-root")
      .screenshot();
    const printMetrics = await page.evaluate(
      async ({ pngBase64, characterRects }) => {
        const image = new Image();
        image.src = `data:image/png;base64,${pngBase64}`;
        await image.decode();

        const canvas = document.createElement("canvas");
        canvas.width = image.naturalWidth;
        canvas.height = image.naturalHeight;
        const context = canvas.getContext("2d", {
          willReadFrequently: true,
        });
        if (!context) {
          throw new Error("Unable to inspect browser print output.");
        }
        context.drawImage(image, 0, 0);

        const root = document.querySelector("#wathaeqi-print-root");
        if (!root) throw new Error("The live print root disappeared.");
        const rootRect = root.getBoundingClientRect();
        const ratioX = image.naturalWidth / rootRect.width;
        const ratioY = image.naturalHeight / rootRect.height;
        const missing = [];

        for (const character of characterRects) {
          const x1 = Math.max(0, Math.floor(character.left * ratioX) - 2);
          const x2 = Math.min(
            image.naturalWidth,
            Math.ceil(character.right * ratioX) + 2
          );
          const y1 = Math.max(0, Math.floor(character.top * ratioY) - 2);
          const y2 = Math.min(
            image.naturalHeight,
            Math.ceil(character.bottom * ratioY) + 2
          );
          const pixels = context.getImageData(
            x1,
            y1,
            Math.max(1, x2 - x1),
            Math.max(1, y2 - y1)
          ).data;
          let ink = false;

          for (let pixel = 0; pixel < pixels.length; pixel += 4) {
            if (
              pixels[pixel] < 100 &&
              pixels[pixel + 1] < 100 &&
              pixels[pixel + 2] < 100
            ) {
              ink = true;
              break;
            }
          }
          if (!ink) missing.push(character.index);
        }

        return {
          screenshotWidth: image.naturalWidth,
          screenshotHeight: image.naturalHeight,
          rootWidth: rootRect.width,
          rootHeight: rootRect.height,
          visibleCharacters: characterRects.length - missing.length,
          missingCharacterCount: missing.length,
          missingCharacterIndices: missing.slice(0, 40),
        };
      },
      {
        pngBase64: printScreenshot.toString("base64"),
        characterRects: metrics.characterRects,
      }
    );

    const pdfBytes = await page.pdf({
      format: "A4",
      printBackground: true,
      preferCSSPageSize: true,
    });
    assert.equal(
      pdfBytes.subarray(0, 5).toString("ascii"),
      "%PDF-",
      "The production print window did not produce a valid PDF."
    );
    const pdfTask = getDocument({
      data: new Uint8Array(pdfBytes),
      useSystemFonts: true,
    });
    const pdfDocument = await pdfTask.promise;
    let pdfMetrics;
    try {
      assert.equal(
        pdfDocument.numPages,
        1,
        "The single A4 dot fixture must produce exactly one PDF page."
      );
      const pdfPage = await pdfDocument.getPage(1);
      const operatorList = await pdfPage.getOperatorList();
      const imageOperationIndex = operatorList.fnArray.findIndex(
        operation => operation === OPS.paintImageXObject ||
          operation === OPS.paintImageXObjectRepeat
      );
      const imagePaintOperations = operatorList.fnArray.filter(
        operation => operation === OPS.paintImageXObject ||
          operation === OPS.paintImageXObjectRepeat
      ).length;
      const imageObjectId = operatorList.argsArray[imageOperationIndex]?.[0];
      const imageObject = await new Promise((resolve, reject) => {
        try {
          pdfPage.objs.get(imageObjectId, resolve);
        } catch (error) {
          reject(error);
        }
      });
      const imageObjectMetrics = {
        id: imageObjectId,
        width: imageObject?.width,
        height: imageObject?.height,
        kind: imageObject?.kind,
        dataLength: imageObject?.data?.length,
        dataType: imageObject?.data?.constructor?.name,
      };
      assert.ok(
        imagePaintOperations > 0,
        "The generated print PDF must contain the rasterized A4 page image."
      );
      assert.equal(imageObject?.kind, 2, "The PDF page image must use RGB pixels.");
      assert.equal(
        imageObject?.data?.length,
        imageObject.width * imageObject.height * 3,
        "The embedded PDF image must expose a complete RGB pixel buffer."
      );
      const pdfImageData = imageObject.data;
      const pdfImageRatioX = imageObject.width / metrics.sourceOffsetWidth;
      const pdfImageRatioY = imageObject.height / metrics.sourceOffsetHeight;
      const pdfMissingCharacters = [];
      const pdfVisibleByLine = new Map();
      for (const character of metrics.characterRects) {
        const x1 = Math.max(0, Math.floor(character.left * pdfImageRatioX) - 2);
        const x2 = Math.min(
          imageObject.width,
          Math.ceil(character.right * pdfImageRatioX) + 2
        );
        const y1 = Math.max(0, Math.floor(character.top * pdfImageRatioY) - 2);
        const y2 = Math.min(
          imageObject.height,
          Math.ceil(character.bottom * pdfImageRatioY) + 2
        );
        let hasInk = false;
        for (let y = y1; y < y2 && !hasInk; y += 1) {
          for (let x = x1; x < x2; x += 1) {
            const offset = (y * imageObject.width + x) * 3;
            if (
              pdfImageData[offset] < 100 &&
              pdfImageData[offset + 1] < 100 &&
              pdfImageData[offset + 2] < 100
            ) {
              hasInk = true;
              break;
            }
          }
        }
        const lineKey = Math.round(character.top * 2) / 2;
        if (hasInk) pdfVisibleByLine.set(lineKey, (pdfVisibleByLine.get(lineKey) ?? 0) + 1);
        else pdfMissingCharacters.push(character.index);
      }
      const pdfPixelMetrics = {
        checkedCharacters: metrics.characterRects.length,
        visibleCharacters: metrics.characterRects.length - pdfMissingCharacters.length,
        missingCharacterCount: pdfMissingCharacters.length,
        missingCharacterIndices: pdfMissingCharacters.slice(0, 40),
        visibleCharactersByLine: [...pdfVisibleByLine.entries()].map(
          ([top, characterCount]) => ({ top, characterCount })
        ),
      };
      assert.equal(
        pdfPixelMetrics.missingCharacterCount,
        0,
        `Every character must have ink in the embedded PDF image: ${JSON.stringify(pdfPixelMetrics)}`
      );
      pdfMetrics = {
        bytes: pdfBytes.length,
        pages: pdfDocument.numPages,
        pageView: pdfPage.view,
        imagePaintOperations,
        imageObjectMetrics,
        pdfPixelMetrics,
      };
    } finally {
      await pdfTask.destroy();
    }

    await page.evaluate(() =>
      window.dispatchEvent(new Event("afterprint"))
    );
    await page.emulateMedia({ media: "screen" });
    const { characterRects, ...rasterMetrics } = metrics;
    dotRasterCases.push({ ...rasterMetrics, printMetrics, pdfMetrics });
  }

  console.log(
    "Exact 1,192 / 1,199 dot raster diagnostic:",
    JSON.stringify(dotRasterCases)
  );
  assert.ok(
    dotRasterCases.every(
      test =>
        test.measuredCharacters === test.requestedCharacters &&
        test.missingCharacterCount === 0 &&
        test.printMetrics.visibleCharacters === test.requestedCharacters &&
        test.printMetrics.missingCharacterCount === 0 &&
        test.pdfMetrics.pages === 1 &&
        test.pdfMetrics.imagePaintOperations > 0
    ),
    `Every dot typed into the editor must survive raster printing: ${JSON.stringify(dotRasterCases)}`
  );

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
