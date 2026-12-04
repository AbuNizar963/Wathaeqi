import assert from "node:assert/strict";
import { chromium } from "playwright-core";

const baseUrl = process.env.DOCUMENT_STUDIO_TEST_URL ?? "http://127.0.0.1:4174";
const browser = await chromium.launch({
  headless: true,
  ...(process.env.PLAYWRIGHT_EXECUTABLE_PATH
    ? { executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH }
    : {}),
});
const context = await browser.newContext({
  serviceWorkers: "block",
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 3,
  isMobile: true,
  hasTouch: true,
  userAgent:
    "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Mobile Safari/537.36",
});
let page;

try {
  page = await context.newPage();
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
    container.id = "document-studio-raster-fidelity-harness";
    document.body.append(container);
    window.__unmountRasterHarness =
      harness.mountDocumentStudioPrintHarness(container);
  });

  await page.locator(".document-a4-preview-page").waitFor();
  const input = page.locator(".document-editor-input");
  await input.waitFor();
  const asyncHydrationMetrics = await page.evaluate(async () => {
    const { mountDocumentEditorResizeHarness } =
      await import("/src/features/document-studio/DocumentEditorResizeHarness.tsx");
    const viewport = document.createElement("div");
    Object.assign(viewport.style, {
      width: "390px",
      height: "1px",
      overflow: "hidden",
      position: "absolute",
      left: "-10000px",
      top: "0",
    });
    const page = document.createElement("div");
    page.className = "document-a4-preview-page";
    Object.assign(page.style, {
      width: "794px",
      minWidth: "794px",
      maxWidth: "794px",
      height: "1123px",
      padding: "10mm",
      transform: `scale(${390 / 794})`,
      transformOrigin: "top left",
    });
    viewport.append(page);
    document.body.append(viewport);
    const probe = mountDocumentEditorResizeHarness(page);
    const waitForLayout = () =>
      new Promise(resolve =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
      );
    await waitForLayout();
    await document.fonts.ready;
    await waitForLayout();
    const textarea = page.querySelector(".document-editor-input");
    if (!textarea) throw new Error("The async hydration probe did not mount.");
    // Match the production editor's initial minimum height before API hydration.
    textarea.style.height = "570px";
    const before = {
      offsetHeight: textarea.offsetHeight,
      scrollHeight: textarea.scrollHeight,
    };

    probe.setContent({ type: "legacy-text", text: ".".repeat(3102) });
    await waitForLayout();
    const afterHydration = {
      offsetHeight: textarea.offsetHeight,
      scrollHeight: textarea.scrollHeight,
    };
    const mobile = {
      offsetWidth: textarea.offsetWidth,
      offsetHeight: textarea.offsetHeight,
      scrollHeight: textarea.scrollHeight,
      rectWidth: textarea.getBoundingClientRect().width,
      textSizeAdjust:
        getComputedStyle(textarea).getPropertyValue("text-size-adjust"),
      webkitTextSizeAdjust: getComputedStyle(textarea).getPropertyValue(
        "-webkit-text-size-adjust"
      ),
      devicePixelRatio: window.devicePixelRatio,
    };

    page.style.transform = "scale(1)";
    await waitForLayout();
    const desktop = {
      offsetWidth: textarea.offsetWidth,
      offsetHeight: textarea.offsetHeight,
      scrollHeight: textarea.scrollHeight,
      rectWidth: textarea.getBoundingClientRect().width,
    };
    probe.unmount();
    viewport.remove();
    return { before, afterHydration, mobile, desktop };
  });
  assert.ok(
    asyncHydrationMetrics.afterHydration.offsetHeight >=
      asyncHydrationMetrics.afterHydration.scrollHeight - 1,
    `The editor height must be recalculated after asynchronously loaded text arrives: ${JSON.stringify(asyncHydrationMetrics)}`
  );
  assert.ok(
    asyncHydrationMetrics.afterHydration.scrollHeight >
      asyncHydrationMetrics.before.offsetHeight,
    `The delayed-content fixture must exceed the editor's initial height: ${JSON.stringify(asyncHydrationMetrics)}`
  );
  assert.equal(
    asyncHydrationMetrics.mobile.offsetWidth,
    asyncHydrationMetrics.desktop.offsetWidth,
    `The A4 editing width must not depend on phone or desktop viewport scaling: ${JSON.stringify(asyncHydrationMetrics)}`
  );
  assert.equal(
    asyncHydrationMetrics.mobile.scrollHeight,
    asyncHydrationMetrics.desktop.scrollHeight,
    `The same document must wrap identically at mobile and desktop scale: ${JSON.stringify(asyncHydrationMetrics)}`
  );
  assert.ok(
    asyncHydrationMetrics.mobile.textSizeAdjust === "100%" ||
      asyncHydrationMetrics.mobile.webkitTextSizeAdjust === "100%",
    `Mobile text autosizing must be disabled inside the A4 editor: ${JSON.stringify(asyncHydrationMetrics)}`
  );
  assert.notEqual(
    asyncHydrationMetrics.mobile.rectWidth,
    asyncHydrationMetrics.desktop.rectWidth,
    `The mobile view must visually scale the A4 page without changing its internal layout: ${JSON.stringify(asyncHydrationMetrics)}`
  );
  console.log(
    "Async content hydration/mobile A4 layout acceptance:",
    JSON.stringify(asyncHydrationMetrics)
  );
  // Reproduce the live draft's unbroken 3,129-dot line with its A4 width,
  // Amiri typography, and compact margins. Compare the visible preview with
  // the actual raster page embedded in the PDF print document.
  const dottedLineOriginalStyles = await input.evaluate(element => {
    const page = element.closest(".document-a4-preview-page");
    const editorShell = element.closest(".document-plain-editor");
    const header = page?.querySelector(".document-letterhead");
    const signature = page?.querySelector(".document-signature-block");
    const footer = page?.querySelector(
      '[data-testid="document-studio-live-footer"]'
    );
    if (!page || !editorShell || !header || !signature || !footer) {
      throw new Error(
        "The production-shaped dotted-line fixture is incomplete."
      );
    }
    return {
      input: element.style.cssText,
      padding: page.style.padding,
      editorShell: editorShell.style.cssText,
      header: header.style.cssText,
      signature: signature.style.cssText,
      footer: footer.style.cssText,
    };
  });
  const dottedLineFixture = ".".repeat(3129);
  await input.fill(dottedLineFixture);
  await input.evaluate(element => {
    element.blur();
    element.style.fontFamily = "Amiri, serif";
    element.style.fontSize = "16px";
    element.style.lineHeight = "32px";
    const page = element.closest(".document-a4-preview-page");
    const editorShell = element.closest(".document-plain-editor");
    const header = page?.querySelector(".document-letterhead");
    const signature = page?.querySelector(".document-signature-block");
    const footer = page?.querySelector(
      '[data-testid="document-studio-live-footer"]'
    );
    if (!page || !editorShell || !header || !signature || !footer) {
      throw new Error(
        "The production-shaped dotted-line fixture is incomplete."
      );
    }
    page.style.padding = "5mm";
    editorShell.style.border = "0";
    editorShell.style.borderRadius = "0";
    header.style.height = "100px";
    header.style.maxHeight = "100px";
    header.style.overflow = "hidden";
    signature.style.height = "58px";
    signature.style.overflow = "hidden";
    footer.style.height = "48px";
    footer.style.overflow = "hidden";
  });
  await page.evaluate(async () => {
    await document.fonts.ready;
    await new Promise(resolve =>
      requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
    );
  });

  const previewPageHeight = await page
    .locator(".document-a4-preview-page")
    .evaluate(element => Math.ceil(element.getBoundingClientRect().height));
  await page.setViewportSize({
    width: 390,
    height: Math.max(844, previewPageHeight + 100),
  });
  const dottedInputImage = await input.screenshot({ animations: "disabled" });
  const previewPageImage = await page
    .locator(".document-a4-preview-page")
    .screenshot({ animations: "disabled" });
  // prettier-ignore
  const onePageParity = await page.evaluate(
    async ({ previewPng, inputPng }) => {
    const source = document.querySelector(".document-a4-preview-page");
    if (!source) throw new Error("The A4 preview is missing.");
    const { renderA4Pages } =
      await import("/src/features/document-studio/DocumentStudioPrintDialog.tsx");
    const pages = await renderA4Pages(source);
    try {
      if (pages.length === 0) {
        throw new Error("The raster renderer returned no A4 pages.");
      }

      const [previewBitmap, inputBitmap, printBitmap] = await Promise.all([
        createImageBitmap(
          await fetch(`data:image/png;base64,${previewPng}`).then(response =>
            response.blob()
          )
        ),
        createImageBitmap(
          await fetch(`data:image/png;base64,${inputPng}`).then(response =>
            response.blob()
          )
        ),
        createImageBitmap(
          await fetch(pages[0].src).then(response => response.blob())
        ),
      ]);
      const width = 794;
      const height = 1123;
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const context = canvas.getContext("2d", { willReadFrequently: true });
      if (!context) {
        throw new Error("Unable to compare preview and PDF page pixels.");
      }

      const editor = source.querySelector(".document-editor-input");
      if (!editor) throw new Error("The dotted-line editor disappeared.");
      const sourceRect = source.getBoundingClientRect();
      const editorRect = editor.getBoundingClientRect();
      const sourceScaleX = sourceRect.width / source.offsetWidth;
      const sourceScaleY = sourceRect.height / source.offsetHeight;
      const rasterScale = printBitmap.width / source.offsetWidth;
      const cropX = ((editorRect.left - sourceRect.left) / sourceScaleX) * rasterScale;
      const cropY = ((editorRect.top - sourceRect.top) / sourceScaleY) * rasterScale;
      const cropWidth = editor.offsetWidth * rasterScale;
      const cropHeight = editor.offsetHeight * rasterScale;
      const editorCanvas = document.createElement("canvas");
      editorCanvas.width = inputBitmap.width;
      editorCanvas.height = inputBitmap.height;
      const editorContext = editorCanvas.getContext("2d", {
        willReadFrequently: true,
      });
      if (!editorContext) {
        throw new Error("Unable to compare the actual PDF editor crop.");
      }
      editorContext.drawImage(
        printBitmap,
        cropX,
        cropY,
        cropWidth,
        cropHeight,
        0,
        0,
        editorCanvas.width,
        editorCanvas.height
      );
      const printEditorPixels = editorContext.getImageData(
        0,
        0,
        editorCanvas.width,
        editorCanvas.height
      ).data;
      const sourceEditorCanvas = document.createElement("canvas");
      sourceEditorCanvas.width = inputBitmap.width;
      sourceEditorCanvas.height = inputBitmap.height;
      const sourceEditorContext = sourceEditorCanvas.getContext("2d", {
        willReadFrequently: true,
      });
      if (!sourceEditorContext) {
        throw new Error("Unable to inspect the editor screenshot.");
      }
      sourceEditorContext.drawImage(inputBitmap, 0, 0);
      const sourceEditorPixels = sourceEditorContext.getImageData(
        0,
        0,
        sourceEditorCanvas.width,
        sourceEditorCanvas.height
      ).data;
      const readLineWidths = pixels => {
        const counts = new Array(inputBitmap.height).fill(0);
        for (let y = 0; y < inputBitmap.height; y += 1) {
          for (let x = 0; x < inputBitmap.width; x += 1) {
            const offset = (y * inputBitmap.width + x) * 4;
            if (
              pixels[offset + 3] > 0 &&
              pixels[offset] < 150 &&
              pixels[offset + 1] < 150 &&
              pixels[offset + 2] < 150
            ) {
              counts[y] += 1;
            }
          }
        }
        const bands = [];
        let first = -1;
        let last = -1;
        for (let y = 0; y < counts.length; y += 1) {
          if (counts[y] >= 2) {
            if (first < 0) first = y;
            last = y;
          } else if (first >= 0 && y - last > 2) {
            bands.push({ top: first, bottom: last });
            first = -1;
          }
        }
        if (first >= 0) bands.push({ top: first, bottom: last });
        return bands.map(band => {
          let minX = inputBitmap.width;
          let maxX = -1;
          for (let y = band.top; y <= band.bottom; y += 1) {
            for (let x = 0; x < inputBitmap.width; x += 1) {
              const offset = (y * inputBitmap.width + x) * 4;
              if (
                pixels[offset + 3] > 0 &&
                pixels[offset] < 150 &&
                pixels[offset + 1] < 150 &&
                pixels[offset + 2] < 150
              ) {
                minX = Math.min(minX, x);
                maxX = Math.max(maxX, x);
              }
            }
          }
          return maxX >= minX ? maxX - minX + 1 : 0;
        });
      };
      const sourceLineWidths = readLineWidths(sourceEditorPixels);
      const rasterLineWidths = readLineWidths(printEditorPixels);
      const editorRoi = {
        left: ((editorRect.left - sourceRect.left) / sourceRect.width) * width,
        right: ((editorRect.right - sourceRect.left) / sourceRect.width) * width,
        top: ((editorRect.top - sourceRect.top) / sourceRect.height) * height,
        bottom:
          ((editorRect.bottom - sourceRect.top) / sourceRect.height) * height,
      };
      const readBands = (bitmap, isPreview) => {
        context.clearRect(0, 0, width, height);
        context.drawImage(bitmap, 0, 0, bitmap.width, bitmap.height, 0, 0, width, height);

        const pixels = context.getImageData(0, 0, width, height).data;
        const counts = new Array(height).fill(0);
        const firstRow = Math.max(0, Math.floor(editorRoi.top));
        const lastRow = Math.min(height, Math.ceil(editorRoi.bottom));
        const firstColumn = Math.max(
          Math.floor(width * 0.7),
          Math.floor(editorRoi.left)
        );
        const lastColumn = Math.min(width, Math.ceil(editorRoi.right));

        for (let y = firstRow; y < lastRow; y += 1) {
          for (let x = firstColumn; x < lastColumn; x += 1) {
            const offset = (y * width + x) * 4;
            if (
              pixels[offset + 3] > 0 &&
              pixels[offset] < (isPreview ? 220 : 180) &&
              pixels[offset + 1] < (isPreview ? 220 : 180) &&
              pixels[offset + 2] < (isPreview ? 220 : 180)
            ) {
              counts[y] += 1;
            }
          }
        }

        const bands = [];
        let first = -1;
        let last = -1;
        for (let y = firstRow; y < lastRow; y += 1) {
          if (counts[y] >= (isPreview ? 40 : 3)) {
            if (first < 0) first = y;
            last = y;
          } else if (first >= 0 && y - last > 2) {
            bands.push({
              top: first,
              bottom: last,
              center: (first + last) / 2,
              height: last - first + 1,
            });
            first = -1;
          }
        }
        if (first >= 0) {
          bands.push({
            top: first,
            bottom: last,
            center: (first + last) / 2,
            height: last - first + 1,
          });
        }
        return bands.map(band => {
          let minX = lastColumn;
          let maxX = firstColumn - 1;
          for (let y = band.top; y <= band.bottom; y += 1) {
            for (let x = firstColumn; x < lastColumn; x += 1) {
              const offset = (y * width + x) * 4;
              if (
                pixels[offset + 3] > 0 &&
                pixels[offset] < (isPreview ? 220 : 180) &&
                pixels[offset + 1] < (isPreview ? 220 : 180) &&
                pixels[offset + 2] < (isPreview ? 220 : 180)
              ) {
                minX = Math.min(minX, x);
                maxX = Math.max(maxX, x);
              }
            }
          }
          return {
            xStart: minX,
            xEnd: maxX,
            top: band.top,
            bottom: band.bottom,
            center: band.center,
            height: band.height,
          };
        });
      };

      const previewBands = readBands(previewBitmap, true);
      const printBands = readBands(printBitmap, false);
      previewBitmap.close();
      inputBitmap.close();
      printBitmap.close();
      const lineGeometry =
        previewBands.length === printBands.length
          ? previewBands.map((band, index) => {
              const print = printBands[index];
              return {
                index: index + 1,
                preview: band,
                print,
                xStartDelta: Math.abs(band.xStart - print.xStart),
                xEndDelta: Math.abs(band.xEnd - print.xEnd),
                yDelta: Math.abs(band.center - print.center),
                heightDelta: Math.abs(band.height - print.height),
              };
            })
          : [];
      const copy = source.querySelector(".document-editor-print-copy");
      const editorStyle = editor ? getComputedStyle(editor) : null;
      const copyStyle = copy ? getComputedStyle(copy) : null;
      return {
        pageCount: pages.length,
        sourceLineWidths,
        rasterLineWidths,
        editorBox: editor
          ? {
              offsetWidth: editor.offsetWidth,
              offsetHeight: editor.offsetHeight,
              scrollWidth: editor.scrollWidth,
              scrollHeight: editor.scrollHeight,
              clientWidth: editor.clientWidth,
              clientHeight: editor.clientHeight,
              whiteSpace: editorStyle?.whiteSpace,
              overflowWrap: editorStyle?.overflowWrap,
              lineHeight: editorStyle?.lineHeight,
              font: editorStyle?.font,
              padding: editorStyle?.padding,
            }
          : null,
        copyBox: copy
          ? {
              offsetWidth: copy.offsetWidth,
              offsetHeight: copy.offsetHeight,
              scrollWidth: copy.scrollWidth,
              scrollHeight: copy.scrollHeight,
              whiteSpace: copyStyle?.whiteSpace,
              overflowWrap: copyStyle?.overflowWrap,
              lineHeight: copyStyle?.lineHeight,
              font: copyStyle?.font,
              padding: copyStyle?.padding,
            }
          : null,
        previewBands,
        printBands,
        bandsMatch: previewBands.length === printBands.length,
        lineGeometry,
        maxXStartDelta: Math.max(0, ...lineGeometry.map(line => line.xStartDelta)),
        maxXEndDelta: Math.max(0, ...lineGeometry.map(line => line.xEndDelta)),
        maxYDelta: Math.max(0, ...lineGeometry.map(line => line.yDelta)),
        maxHeightDelta: Math.max(0, ...lineGeometry.map(line => line.heightDelta)),
        decorationsRestored: Array.from(
          source.querySelectorAll<HTMLElement | SVGElement>(
            ".document-watermark-layer, svg[data-document-frame]"
          )
        ).every(decoration => decoration.style.display !== "none"),
        sourceHeight: source.scrollHeight,
        a4PageHeight: (source.offsetWidth * 297) / 210,
        editorTextLength: editor?.value.length ?? 0,
        printCopyTextLength: copy?.textContent?.length ?? 0,
      };
    } finally {
      pages.forEach(page => URL.revokeObjectURL(page.src));
    }
    },
    {
      previewPng: previewPageImage.toString("base64"),
      inputPng: dottedInputImage.toString("base64"),
    }
  );

  assert.equal(
    onePageParity.pageCount,
    1,
    `The live 3,129-dot fixture must render exactly one A4 page: ${JSON.stringify(onePageParity)}`
  );
  assert.ok(
    onePageParity.sourceHeight <= onePageParity.a4PageHeight + 2,
    `The preview must release obsolete page height after content is shortened: ${JSON.stringify(onePageParity)}`
  );
  const expectedDottedRows = Math.ceil(
    onePageParity.editorBox.scrollHeight /
      Number.parseFloat(onePageParity.editorBox.lineHeight)
  );
  assert.ok(
    expectedDottedRows >= 15 &&
      onePageParity.previewBands.length === expectedDottedRows &&
      onePageParity.printBands.length === expectedDottedRows,
    `Preview and final raster must contain every soft-wrapped row of the live 3,129-dot fixture: ${JSON.stringify(onePageParity)}`
  );
  assert.ok(
    onePageParity.maxXStartDelta <= 8 &&
      onePageParity.maxXEndDelta <= 8 &&
      onePageParity.maxYDelta <= 3 &&
      onePageParity.maxHeightDelta <= 3,
    `Preview/raster line geometry exceeds the justified A4 tolerance: ${JSON.stringify(onePageParity)}`
  );
  assert.equal(
    onePageParity.decorationsRestored,
    true,
    `Page decorations must be restored after raster measurement: ${JSON.stringify(onePageParity)}`
  );
  console.log(
    "A4 visible-preview/final-raster line geometry acceptance:",
    JSON.stringify(onePageParity)
  );

  await input.evaluate((element, original) => {
    const page = element.closest(".document-a4-preview-page");
    const editorShell = element.closest(".document-plain-editor");
    const header = page?.querySelector(".document-letterhead");
    const signature = page?.querySelector(".document-signature-block");
    const footer = page?.querySelector(
      '[data-testid="document-studio-live-footer"]'
    );
    if (!page || !editorShell || !header || !signature || !footer) {
      throw new Error(
        "The production-shaped dotted-line fixture is incomplete."
      );
    }
    element.style.cssText = original.input;
    page.style.padding = original.padding;
    editorShell.style.cssText = original.editorShell;
    header.style.cssText = original.header;
    signature.style.cssText = original.signature;
    footer.style.cssText = original.footer;
  }, dottedLineOriginalStyles);
  await page.evaluate(
    () =>
      new Promise(resolve =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
      )
  );

  const fixtureText = Array.from({ length: 26 }, (_, index) => {
    if (index % 4 === 3) {
      return `................................................................ السطر الختامي رقم ${index + 1}`;
    }
    return `فقرة عربية فعلية رقم ${index + 1}: بموجب التعليمات الإدارية المعتمدة، يرجى اتخاذ الإجراءات اللازمة وإبلاغ الجهة المختصة بنتيجة التنفيذ ضمن المدة المحددة.`;
  }).join("\n");
  await input.fill(fixtureText);
  await page.evaluate(async () => {
    await document.fonts.ready;
    await new Promise(resolve =>
      requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
    );
  });

  const sourceMetrics = await page.evaluate(async () => {
    const source = document.querySelector(".document-a4-preview-page");
    const editor = source?.querySelector(".document-editor-input");
    const signature = source?.querySelector(".document-signature-block");
    if (!source || !editor || !signature) {
      throw new Error(
        "The real Document Studio editor/signature fixture is incomplete."
      );
    }

    // Exercise four different stored page margins, not just the default 10mm.
    source.style.padding = "18mm 13mm 21mm 25mm";
    // Let the editor's ResizeObserver recalculate the textarea height after
    // the page content width changes; measure only the settled preview layout.
    await new Promise(resolve =>
      requestAnimationFrame(() => requestAnimationFrame(resolve))
    );
    const style = getComputedStyle(source);
    const signatureRect = signature.getBoundingClientRect();
    return {
      pageWidth: source.offsetWidth,
      pageHeight: source.scrollHeight,
      paddingTop: style.paddingTop,
      paddingRight: style.paddingRight,
      paddingBottom: style.paddingBottom,
      paddingLeft: style.paddingLeft,
      editorWidth: editor.getBoundingClientRect().width,
      editorHeight: editor.getBoundingClientRect().height,
      editorOffsetHeight: editor.offsetHeight,
      editorScrollHeight: editor.scrollHeight,
      signatureTop: signatureRect.top - source.getBoundingClientRect().top,
      textLength: editor.value.length,
    };
  });

  const readResponsiveLayoutMetrics = () =>
    page.evaluate(() => {
      const source = document.querySelector(".document-a4-preview-page");
      const editor = source?.querySelector(".document-editor-input");
      const signature = source?.querySelector(".document-signature-block");
      if (!source || !editor || !signature) {
        throw new Error("The responsive A4 layout fixture is incomplete.");
      }
      const sourceRect = source.getBoundingClientRect();
      const signatureRect = signature.getBoundingClientRect();
      const scaleY = sourceRect.height / source.offsetHeight;
      return {
        pageWidth: source.offsetWidth,
        pageCssWidth: Number.parseFloat(getComputedStyle(source).width),
        pageHeight: source.scrollHeight,
        pageScrollWidth: source.scrollWidth,
        pagePadding: getComputedStyle(source).padding,
        editorWidth: editor.offsetWidth,
        editorHeight: editor.offsetHeight,
        editorMinHeight: getComputedStyle(editor).minHeight,
        editorScrollHeight: editor.scrollHeight,
        editorScrollWidth: editor.scrollWidth,
        editorClientWidth: editor.clientWidth,
        editorTypography: {
          fontFamily: getComputedStyle(editor).fontFamily,
          fontSize: getComputedStyle(editor).fontSize,
          fontWeight: getComputedStyle(editor).fontWeight,
          letterSpacing: getComputedStyle(editor).letterSpacing,
          lineHeight: getComputedStyle(editor).lineHeight,
          padding: getComputedStyle(editor).padding,
          whiteSpace: getComputedStyle(editor).whiteSpace,
          overflowWrap: getComputedStyle(editor).overflowWrap,
        },
        signatureTop:
          (signatureRect.top - sourceRect.top) / Math.max(scaleY, 0.01),
      };
    });
  const waitForResponsiveLayout = () =>
    page.evaluate(
      () =>
        new Promise(resolve =>
          requestAnimationFrame(() =>
            requestAnimationFrame(() => resolve(undefined))
          )
        )
    );
  await page.setViewportSize({ width: 1440, height: 1800 });
  await waitForResponsiveLayout();
  const desktopLayoutMetrics = await readResponsiveLayoutMetrics();
  await page.setViewportSize({
    width: 390,
    height: Math.max(844, sourceMetrics.pageHeight + 100),
  });
  await waitForResponsiveLayout();
  const mobileLayoutMetrics = await readResponsiveLayoutMetrics();
  assert.equal(
    mobileLayoutMetrics.pageWidth,
    desktopLayoutMetrics.pageWidth,
    `The physical A4 width must match across viewports: ${JSON.stringify({ mobileLayoutMetrics, desktopLayoutMetrics })}`
  );
  assert.equal(
    mobileLayoutMetrics.editorWidth,
    desktopLayoutMetrics.editorWidth,
    `The document text column must have the same physical width across viewports: ${JSON.stringify({ mobileLayoutMetrics, desktopLayoutMetrics })}`
  );
  assert.equal(
    mobileLayoutMetrics.editorScrollHeight,
    desktopLayoutMetrics.editorScrollHeight,
    `Arabic text must wrap to the same number of lines across viewports: ${JSON.stringify({ mobileLayoutMetrics, desktopLayoutMetrics })}`
  );
  assert.ok(
    Math.abs(
      mobileLayoutMetrics.signatureTop - desktopLayoutMetrics.signatureTop
    ) <= 1,
    `The final signature/line position must stay fixed across viewports: ${JSON.stringify({ mobileLayoutMetrics, desktopLayoutMetrics })}`
  );
  console.log(
    "A4 mobile/desktop text-wrap invariance acceptance:",
    JSON.stringify({ mobileLayoutMetrics, desktopLayoutMetrics })
  );

  const shortDocumentFixture =
    "نص قصير داخل صفحة A4\nالسطر الختامي قبل التوقيع";
  await input.fill(shortDocumentFixture);
  await waitForResponsiveLayout();
  const shortMobileLayoutMetrics = await readResponsiveLayoutMetrics();
  await page.setViewportSize({ width: 1440, height: 1800 });
  await waitForResponsiveLayout();
  const shortDesktopLayoutMetrics = await readResponsiveLayoutMetrics();
  assert.equal(
    shortMobileLayoutMetrics.editorMinHeight,
    "570px",
    `Short A4 content must retain the same physical editor floor on mobile: ${JSON.stringify(shortMobileLayoutMetrics)}`
  );
  assert.equal(
    shortMobileLayoutMetrics.editorHeight,
    shortDesktopLayoutMetrics.editorHeight,
    `Short-document editor height must not depend on viewport size: ${JSON.stringify({ shortMobileLayoutMetrics, shortDesktopLayoutMetrics })}`
  );
  assert.ok(
    Math.abs(
      shortMobileLayoutMetrics.signatureTop -
        shortDesktopLayoutMetrics.signatureTop
    ) <= 1,
    `The signature must not shift inside A4 for short documents on mobile: ${JSON.stringify({ shortMobileLayoutMetrics, shortDesktopLayoutMetrics })}`
  );
  console.log(
    "A4 short-document editor/signature invariance acceptance:",
    JSON.stringify({ shortMobileLayoutMetrics, shortDesktopLayoutMetrics })
  );

  await page.setViewportSize({ width: 390, height: 844 });
  await waitForResponsiveLayout();
  const screenA4Metrics = await readResponsiveLayoutMetrics();
  await page.emulateMedia({ media: "print" });
  const printA4Metrics = await readResponsiveLayoutMetrics();
  assert.deepEqual(
    {
      pageWidth: printA4Metrics.pageWidth,
      pageCssWidth: printA4Metrics.pageCssWidth,
      pagePadding: printA4Metrics.pagePadding,
      editorWidth: printA4Metrics.editorWidth,
      editorHeight: printA4Metrics.editorHeight,
      editorMinHeight: printA4Metrics.editorMinHeight,
      editorScrollHeight: printA4Metrics.editorScrollHeight,
      editorTypography: printA4Metrics.editorTypography,
    },
    {
      pageWidth: screenA4Metrics.pageWidth,
      pageCssWidth: screenA4Metrics.pageCssWidth,
      pagePadding: screenA4Metrics.pagePadding,
      editorWidth: screenA4Metrics.editorWidth,
      editorHeight: screenA4Metrics.editorHeight,
      editorMinHeight: screenA4Metrics.editorMinHeight,
      editorScrollHeight: screenA4Metrics.editorScrollHeight,
      editorTypography: screenA4Metrics.editorTypography,
    },
    "A4 width, margins, text-column width, and typography must stay identical in screen and print media."
  );
  assert.ok(
    Math.abs(screenA4Metrics.pageCssWidth - (210 * 96) / 25.4) <= 0.1,
    `The document page CSS width must match physical A4 width: ${JSON.stringify(screenA4Metrics)}`
  );
  assert.ok(
    printA4Metrics.pageScrollWidth <= printA4Metrics.pageWidth + 1 &&
      printA4Metrics.editorScrollWidth <= printA4Metrics.editorClientWidth + 1,
    `The A4 page and text field must not overflow horizontally in print: ${JSON.stringify(printA4Metrics)}`
  );
  assert.ok(
    Math.abs(printA4Metrics.signatureTop - screenA4Metrics.signatureTop) <= 1,
    `The signature must keep its A4 position in print media: ${JSON.stringify({ screenA4Metrics, printA4Metrics })}`
  );
  await page.emulateMedia({ media: "screen" });

  const readonlyPreviewState = await page.evaluate(() => {
    const source = document.querySelector(".document-a4-preview-page");
    const editor = source?.querySelector(".document-editor-input");
    const copy = source?.querySelector(".document-editor-print-copy");
    if (
      !(editor instanceof HTMLTextAreaElement) ||
      !(copy instanceof HTMLElement)
    ) {
      throw new Error("The read-only preview fidelity fixture is incomplete.");
    }
    const original = {
      editorDisplay: editor.style.display,
      copyClassName: copy.className,
      copyDisplay: copy.style.display,
    };
    editor.style.display = "none";
    copy.classList.remove("document-editor-print-copy");
    copy.style.display = "block";
    return original;
  });
  const readReadonlyPreviewMetrics = () =>
    page.evaluate(() => {
      const source = document.querySelector(".document-a4-preview-page");
      const copy = source?.querySelector(".document-editor-copy");
      const signature = source?.querySelector(".document-signature-block");
      if (
        !(copy instanceof HTMLElement) ||
        !(signature instanceof HTMLElement) ||
        !source
      ) {
        throw new Error(
          "The read-only preview fidelity fixture is incomplete."
        );
      }
      const pageRect = source.getBoundingClientRect();
      const signatureRect = signature.getBoundingClientRect();
      const style = getComputedStyle(copy);
      const pageStyle = getComputedStyle(source);
      return {
        pageWidth: source.offsetWidth,
        pageCssWidth: Number.parseFloat(pageStyle.width),
        pageScrollWidth: source.scrollWidth,
        pagePadding: pageStyle.padding,
        copyWidth: copy.offsetWidth,
        copyHeight: copy.offsetHeight,
        copyMinHeight: style.minHeight,
        copyScrollHeight: copy.scrollHeight,
        copyScrollWidth: copy.scrollWidth,
        copyClientWidth: copy.clientWidth,
        typography: {
          fontFamily: style.fontFamily,
          fontSize: style.fontSize,
          fontWeight: style.fontWeight,
          letterSpacing: style.letterSpacing,
          lineHeight: style.lineHeight,
          padding: style.padding,
          whiteSpace: style.whiteSpace,
          overflowWrap: style.overflowWrap,
        },
        signatureTop:
          (signatureRect.top - pageRect.top) /
          Math.max(pageRect.height / source.offsetHeight, 0.01),
      };
    });
  const readonlyScreenMetrics = await readReadonlyPreviewMetrics();
  await page.emulateMedia({ media: "print" });
  const readonlyPrintMetrics = await readReadonlyPreviewMetrics();
  assert.equal(
    readonlyScreenMetrics.copyMinHeight,
    "570px",
    `Read-only document preview must keep its A4 content floor: ${JSON.stringify(readonlyScreenMetrics)}`
  );
  assert.deepEqual(
    {
      pageWidth: readonlyPrintMetrics.pageWidth,
      pageCssWidth: readonlyPrintMetrics.pageCssWidth,
      pagePadding: readonlyPrintMetrics.pagePadding,
      copyWidth: readonlyPrintMetrics.copyWidth,
      copyHeight: readonlyPrintMetrics.copyHeight,
      copyMinHeight: readonlyPrintMetrics.copyMinHeight,
      copyScrollHeight: readonlyPrintMetrics.copyScrollHeight,
      typography: readonlyPrintMetrics.typography,
    },
    {
      pageWidth: readonlyScreenMetrics.pageWidth,
      pageCssWidth: readonlyScreenMetrics.pageCssWidth,
      pagePadding: readonlyScreenMetrics.pagePadding,
      copyWidth: readonlyScreenMetrics.copyWidth,
      copyHeight: readonlyScreenMetrics.copyHeight,
      copyMinHeight: readonlyScreenMetrics.copyMinHeight,
      copyScrollHeight: readonlyScreenMetrics.copyScrollHeight,
      typography: readonlyScreenMetrics.typography,
    },
    "Read-only A4 preview geometry and typography must be identical on screen and in print media."
  );
  assert.ok(
    readonlyPrintMetrics.pageScrollWidth <=
      readonlyPrintMetrics.pageWidth + 1 &&
      readonlyPrintMetrics.copyScrollWidth <=
        readonlyPrintMetrics.copyClientWidth + 1,
    `Read-only A4 content must not overflow horizontally in print: ${JSON.stringify(readonlyPrintMetrics)}`
  );
  assert.ok(
    Math.abs(
      readonlyPrintMetrics.signatureTop - readonlyScreenMetrics.signatureTop
    ) <= 1,
    `Read-only preview signature must retain its position in print: ${JSON.stringify({ readonlyScreenMetrics, readonlyPrintMetrics })}`
  );
  await page.emulateMedia({ media: "screen" });
  const readonlyRasterMetrics = await page.evaluate(async () => {
    const source = document.querySelector(".document-a4-preview-page");
    if (!source) throw new Error("The read-only A4 source page is missing.");
    const { renderA4Pages } =
      await import("/src/features/document-studio/DocumentStudioPrintDialog.tsx");
    const pages = await renderA4Pages(source);
    try {
      const firstPage = pages[0];
      if (!firstPage) throw new Error("No read-only print page was rendered.");
      const bitmap = await createImageBitmap(
        await (await fetch(firstPage.src)).blob()
      );
      const metrics = {
        pageCount: pages.length,
        width: bitmap.width,
        height: bitmap.height,
      };
      bitmap.close();
      return metrics;
    } finally {
      pages.forEach(renderedPage => URL.revokeObjectURL(renderedPage.src));
    }
  });
  assert.equal(
    readonlyRasterMetrics.width,
    2480,
    `Read-only print raster must use fractional A4 width rather than 794px rounding: ${JSON.stringify(readonlyRasterMetrics)}`
  );
  assert.equal(
    readonlyRasterMetrics.height,
    3507,
    `Read-only print raster must preserve fractional A4 height: ${JSON.stringify(readonlyRasterMetrics)}`
  );
  assert.ok(
    readonlyRasterMetrics.pageCount > 1,
    `The long read-only document must preserve all print pages: ${JSON.stringify(readonlyRasterMetrics)}`
  );
  console.log(
    "Read-only fractional A4 print raster acceptance:",
    JSON.stringify(readonlyRasterMetrics)
  );
  await page.evaluate(original => {
    const source = document.querySelector(".document-a4-preview-page");
    const editor = source?.querySelector(".document-editor-input");
    const copy = source?.querySelector(".document-editor-copy");
    if (
      !(editor instanceof HTMLTextAreaElement) ||
      !(copy instanceof HTMLElement)
    ) {
      throw new Error("The read-only preview fidelity fixture is incomplete.");
    }
    editor.style.display = original.editorDisplay;
    copy.className = original.copyClassName;
    copy.style.display = original.copyDisplay;
  }, readonlyPreviewState);
  console.log(
    "A4 read-only preview/print signature parity acceptance:",
    JSON.stringify({ readonlyScreenMetrics, readonlyPrintMetrics })
  );
  await input.fill(fixtureText);
  await page.setViewportSize({ width: 390, height: 844 });
  await waitForResponsiveLayout();

  const nativeCaptureState = await page.evaluate(async () => {
    const source = document.querySelector(".document-a4-preview-page");
    const editor = source?.querySelector(".document-editor-input");
    const copy = source?.querySelector(".document-editor-print-copy");
    const signature = source?.querySelector(".document-signature-block");
    if (!source || !editor || !copy || !signature) {
      throw new Error(
        "The editor, print-only substitute, or signature is missing."
      );
    }

    const before = {
      inputDisplay: editor.style.display,
      inputCaretColor: editor.style.caretColor,
      inputPlaceholder: editor.placeholder,
      copyDisplay: copy.style.display,
      value: editor.value,
      signatureTop:
        signature.getBoundingClientRect().top -
        source.getBoundingClientRect().top,
    };
    const { showDocumentEditorPrintCopies } =
      await import("/src/features/document-studio/documentEditorPrintLayout.ts");
    const restore = showDocumentEditorPrintCopies(source);
    const during = {
      inputDisplay: editor.style.display,
      inputCaretColor: editor.style.caretColor,
      inputPlaceholder: editor.placeholder,
      copyDisplay: copy.style.display,
      value: editor.value,
    };
    restore();
    const after = {
      inputDisplay: editor.style.display,
      inputCaretColor: editor.style.caretColor,
      inputPlaceholder: editor.placeholder,
      copyDisplay: copy.style.display,
      value: editor.value,
      signatureTop:
        signature.getBoundingClientRect().top -
        source.getBoundingClientRect().top,
    };
    return { before, during, after };
  });

  assert.equal(
    nativeCaptureState.during.inputDisplay,
    nativeCaptureState.before.inputDisplay,
    "PDF preparation must keep the original textarea rendered."
  );
  assert.equal(
    nativeCaptureState.during.inputCaretColor,
    "transparent",
    "The editor caret must be hidden only during capture."
  );
  assert.equal(
    nativeCaptureState.during.inputPlaceholder,
    "",
    "The editor placeholder must not leak into the PDF."
  );
  assert.equal(
    nativeCaptureState.during.copyDisplay,
    "none",
    "The layout-div substitute must not be used for PDF rendering."
  );
  assert.deepEqual(
    nativeCaptureState.after,
    nativeCaptureState.before,
    "PDF preparation must restore all editor state and leave the signature in place."
  );

  const capture = await page.evaluate(async () => {
    const source = document.querySelector(".document-a4-preview-page");
    if (!source) throw new Error("The real A4 page is missing.");
    const { renderA4Pages } =
      await import("/src/features/document-studio/DocumentStudioPrintDialog.tsx");
    const pages = await renderA4Pages(source);
    try {
      const outputs = [];
      for (const page of pages) {
        const bitmap = await createImageBitmap(
          await fetch(page.src).then(response => response.blob())
        );
        const canvas = document.createElement("canvas");
        canvas.width = bitmap.width;
        canvas.height = bitmap.height;
        const context = canvas.getContext("2d");
        if (!context)
          throw new Error("Unable to inspect the captured A4 page.");
        context.drawImage(bitmap, 0, 0);
        let nonWhiteSamples = 0;
        for (let y = 0; y < canvas.height; y += 12) {
          for (let x = 0; x < canvas.width; x += 12) {
            const pixel = context.getImageData(x, y, 1, 1).data;
            if (pixel[0] < 245 || pixel[1] < 245 || pixel[2] < 245) {
              nonWhiteSamples += 1;
            }
          }
        }
        outputs.push({
          width: bitmap.width,
          height: bitmap.height,
          nonWhiteSamples,
        });
        bitmap.close();
      }
      return { pageCount: pages.length, pages: outputs };
    } finally {
      pages.forEach(page => URL.revokeObjectURL(page.src));
    }
  });

  assert.ok(
    capture.pageCount >= 2,
    `The long real document should span multiple A4 pages: ${JSON.stringify(capture)}`
  );
  for (const [index, output] of capture.pages.entries()) {
    assert.ok(
      output.width <= 3_100 &&
        output.height <= 4_400 &&
        output.width * output.height <= 12_000_000,
      `Captured page ${index + 1} exceeds the mobile-safe raster budget.`
    );
    assert.ok(
      output.nonWhiteSamples > 20,
      `Captured page ${index + 1} is fully blank or contains no printable content: ${JSON.stringify(output)}`
    );
  }

  console.log(
    "Real Document Studio Arabic raster fidelity acceptance passed:",
    JSON.stringify({ sourceMetrics, nativeCaptureState, capture })
  );
  const a4BoundaryCapture = await page.evaluate(async () => {
    const { renderA4Pages } =
      await import("/src/features/document-studio/DocumentStudioPrintDialog.tsx");
    const pageWidth = (210 * 96) / 25.4;
    const pageHeight = (pageWidth * 297) / 210;
    const source = document.createElement("div");
    source.className = "document-a4-page document-a4-preview-page";
    Object.assign(source.style, {
      boxSizing: "border-box",
      position: "relative",
      width: `${pageWidth}px`,
      minWidth: `${pageWidth}px`,
      maxWidth: "none",
      height: `${pageHeight}px`,
      minHeight: `${pageHeight}px`,
      padding: "0",
      margin: "0",
      overflow: "visible",
      background: "#ffffff",
      color: "#000000",
      direction: "ltr",
      transform: "none",
    });

    const editor = document.createElement("textarea");
    editor.className = "document-editor-input";
    editor.value = "PAGE_EDGE_LAST_LINE_MARKER\nFOLLOWING_LINE_MARKER";
    Object.assign(editor.style, {
      position: "absolute",
      left: "12px",
      top: `${pageHeight - 8}px`,
      width: "700px",
      height: "64px",
      boxSizing: "border-box",
      margin: "0",
      padding: "0",
      border: "0",
      resize: "none",
      fontFamily: "Arial, sans-serif",
      fontSize: "16px",
      lineHeight: "32px",
      whiteSpace: "pre-wrap",
      overflowWrap: "anywhere",
      color: "#000000",
      background: "transparent",
    });
    const copy = document.createElement("div");
    copy.className = "document-editor-print-copy";
    copy.textContent = editor.value;
    source.append(editor, copy);
    document.body.append(source);

    let pages = [];
    try {
      await document.fonts.ready;
      pages = await renderA4Pages(source);
      const bitmaps = await Promise.all(
        pages.map(async page =>
          createImageBitmap(
            await fetch(page.src).then(response => response.blob())
          )
        )
      );
      const darkPixelsInCssRect = (bitmap, top, bottom) => {
        const canvas = document.createElement("canvas");
        canvas.width = bitmap.width;
        canvas.height = bitmap.height;
        const context = canvas.getContext("2d", { willReadFrequently: true });
        if (!context) throw new Error("Unable to inspect the A4 edge capture.");
        context.drawImage(bitmap, 0, 0);
        const pixels = context.getImageData(
          0,
          0,
          bitmap.width,
          bitmap.height
        ).data;
        const scale = bitmap.height / pageHeight;
        const firstY = Math.max(0, Math.floor(top * scale));
        const lastY = Math.min(bitmap.height, Math.ceil(bottom * scale));
        const lastX = Math.min(bitmap.width, Math.ceil(320 * scale));
        let count = 0;
        for (let y = firstY; y < lastY; y += 1) {
          for (let x = 0; x < lastX; x += 1) {
            const offset = (y * bitmap.width + x) * 4;
            if (
              pixels[offset + 3] > 0 &&
              pixels[offset] < 180 &&
              pixels[offset + 1] < 180 &&
              pixels[offset + 2] < 180
            ) {
              count += 1;
            }
          }
        }
        return count;
      };
      const result = {
        pageCount: pages.length,
        firstPageTailDarkPixels: darkPixelsInCssRect(
          bitmaps[0],
          pageHeight - 32,
          pageHeight
        ),
        secondPageTopDarkPixels: darkPixelsInCssRect(bitmaps[1], 0, 64),
        pageSizes: bitmaps.map(bitmap => [bitmap.width, bitmap.height]),
      };
      bitmaps.forEach(bitmap => bitmap.close());
      return result;
    } finally {
      pages.forEach(page => URL.revokeObjectURL(page.src));
      source.remove();
    }
  });
  assert.equal(
    a4BoundaryCapture.pageCount,
    2,
    `A line crossing the A4 edge must continue on a second page: ${JSON.stringify(a4BoundaryCapture)}`
  );
  assert.equal(
    a4BoundaryCapture.firstPageTailDarkPixels,
    0,
    `The crossing line must not be partially duplicated at the bottom of the first page: ${JSON.stringify(a4BoundaryCapture)}`
  );
  assert.ok(
    a4BoundaryCapture.secondPageTopDarkPixels > 10,
    `The moved line must remain visible at the top of the next page: ${JSON.stringify(a4BoundaryCapture)}`
  );
  console.log(
    "A4 page-edge line preservation acceptance passed:",
    JSON.stringify(a4BoundaryCapture)
  );
  await page.emulateMedia({ media: "print" });
  const printSurface = await page.evaluate(async () => {
    const { openPrintWindow } =
      await import("/src/features/document-library/printSheets.ts");
    const canvas = document.createElement("canvas");
    canvas.width = 794;
    canvas.height = 1123;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Unable to build the A4 print fixture.");
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.fillStyle = "#111111";
    context.font = "24px sans-serif";
    context.fillText("PRINT_WINDOW_A4_GEOMETRY_MARKER", 80, 180);
    context.fillRect(80, 1020, 620, 2);

    let snapshot = null;
    const originalPrint = window.print;
    window.print = () => {
      const root = document.getElementById("wathaeqi-print-root");
      const sheet = root?.querySelector(".sheet");
      const image = sheet?.querySelector("img");
      const grid = sheet?.querySelector(".grid");
      const cell = sheet?.querySelector(".cell");
      if (!root || !sheet || !image || !grid || !cell) {
        throw new Error("The final A4 print surface is incomplete.");
      }
      const rect = element => {
        const value = element.getBoundingClientRect();
        return {
          x: value.x,
          y: value.y,
          width: value.width,
          height: value.height,
          right: value.right,
          bottom: value.bottom,
        };
      };
      snapshot = {
        mediaMatches: matchMedia("print").matches,
        sheet: rect(sheet),
        grid: rect(grid),
        cell: rect(cell),
        image: rect(image),
        imageNatural: [image.naturalWidth, image.naturalHeight],
        imageObjectFit: getComputedStyle(image).objectFit,
      };
    };

    try {
      await openPrintWindow({
        title: "A4 print surface acceptance",
        pages: [
          {
            src: canvas.toDataURL("image/png"),
            width: canvas.width,
            height: canvas.height,
          },
        ],
        options: {
          pagesPerSheet: 1,
          layoutMode: "sequential",
          copiesPerSheet: 1,
          orientation: "portrait",
          marginMm: 0,
          headerText: "",
          footerText: "",
          showPageNumbers: false,
          cutMarginMm: 0,
          showCutMarks: false,
        },
      });
      return snapshot;
    } finally {
      window.print = originalPrint;
      window.dispatchEvent(new Event("afterprint"));
    }
  });
  const expectedA4Width = (210 * 96) / 25.4;
  const expectedA4Height = (297 * 96) / 25.4;
  assert.ok(
    printSurface?.mediaMatches,
    `The print stylesheet must be active during the final print call: ${JSON.stringify(printSurface)}`
  );
  for (const [name, rect] of [
    ["sheet", printSurface.sheet],
    ["grid", printSurface.grid],
    ["cell", printSurface.cell],
    ["image", printSurface.image],
  ]) {
    assert.ok(
      Math.abs(rect.width - expectedA4Width) <= 1.5 &&
        Math.abs(rect.height - expectedA4Height) <= 1.5,
      `The final ${name} does not occupy the exact A4 print area: ${JSON.stringify({ name, rect, expectedA4Width, expectedA4Height, printSurface })}`
    );
  }
  assert.ok(
    Math.abs(printSurface.image.x - printSurface.sheet.x) <= 1 &&
      Math.abs(printSurface.image.y - printSurface.sheet.y) <= 1 &&
      Math.abs(printSurface.image.right - printSurface.sheet.right) <= 1 &&
      Math.abs(printSurface.image.bottom - printSurface.sheet.bottom) <= 1,
    `The final print image is offset or scaled inside the A4 sheet: ${JSON.stringify(printSurface)}`
  );
  assert.deepEqual(printSurface.imageNatural, [794, 1123]);
  assert.equal(printSurface.imageObjectFit, "fill");
  console.log(
    "Final A4 print-window geometry acceptance passed:",
    JSON.stringify(printSurface)
  );
} finally {
  if (page)
    await page
      .evaluate(() => {
        window.__restoreRasterPrintCopy?.();
        window.__unmountRasterHarness?.();
      })
      .catch(() => undefined);
  await context.close();
  await browser.close();
}
