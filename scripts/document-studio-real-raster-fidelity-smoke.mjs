import assert from "node:assert/strict";
import { chromium } from "playwright-core";

const baseUrl = process.env.DOCUMENT_STUDIO_TEST_URL ?? "http://127.0.0.1:4174";
const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({
  serviceWorkers: "block",
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 1,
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
  // Reproduce the user's one-page dotted-line form before the longer
  // pagination fixture. Compare the visible A4 preview against the actual
  // raster page that is embedded in the PDF print document.
  const dottedLineFixture = Array.from(
    { length: 22 },
    () => "............................................................"
  ).join("\n");
  await input.fill(dottedLineFixture);
  await page.evaluate(async () => {
    await document.fonts.ready;
    await new Promise(resolve =>
      requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
    );
  });

  const previewPageImage = await page
    .locator(".document-a4-preview-page")
    .screenshot({ animations: "disabled" });
  const onePageParity = await page.evaluate(async previewPng => {
    const source = document.querySelector(".document-a4-preview-page");
    if (!source) throw new Error("The A4 preview is missing.");
    const { renderA4Pages } =
      await import(
        "/src/features/document-studio/DocumentStudioPrintDialog.tsx"
      );
    const pages = await renderA4Pages(source);
    try {
      if (pages.length === 0) {
        throw new Error("The raster renderer returned no A4 pages.");
      }

      const [previewBitmap, printBitmap] = await Promise.all([
        createImageBitmap(
          await fetch(`data:image/png;base64,${previewPng}`).then(response =>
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

      const readBands = (bitmap, isPreview) => {
        context.clearRect(0, 0, width, height);
        if (isPreview) {
          const firstPageHeight = (bitmap.width * 297) / 210;
          context.drawImage(
            bitmap,
            0,
            0,
            bitmap.width,
            firstPageHeight,
            0,
            0,
            width,
            height
          );
        } else {
          context.drawImage(bitmap, 0, 0, width, height);
        }

        const pixels = context.getImageData(0, 0, width, height).data;
        const counts = new Array(height).fill(0);
        const firstRow = Math.floor(height * 0.2);
        const lastRow = Math.floor(height * 0.84);
        const firstColumn = Math.floor(width * 0.04);
        const lastColumn = Math.floor(width * 0.96);

        for (let y = firstRow; y < lastRow; y += 1) {
          for (let x = firstColumn; x < lastColumn; x += 1) {
            const offset = (y * width + x) * 4;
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
        for (let y = firstRow; y < lastRow; y += 1) {
          if (counts[y] >= 30) {
            if (first < 0) first = y;
            last = y;
          } else if (first >= 0 && y - last > 2) {
            bands.push({
              top: first,
              bottom: last,
              center: (first + last) / 2,
            });
            first = -1;
          }
        }
        if (first >= 0) {
          bands.push({
            top: first,
            bottom: last,
            center: (first + last) / 2,
          });
        }
        return bands;
      };

      const previewBands = readBands(previewBitmap, true);
      const printBands = readBands(printBitmap, false);
      previewBitmap.close();
      printBitmap.close();
      const deltas =
        previewBands.length === printBands.length
          ? previewBands.map((band, index) =>
              Math.abs(band.center - printBands[index].center)
            )
          : [];
      const editor = source.querySelector(".document-editor-input");
      const copy = source.querySelector(".document-editor-print-copy");
      const editorStyle = editor ? getComputedStyle(editor) : null;
      const copyStyle = copy ? getComputedStyle(copy) : null;
      return {
        pageCount: pages.length,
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
        maxBandDelta: deltas.reduce(
          (maximum, delta) => Math.max(maximum, delta),
          0
        ),
        sourceHeight: source.scrollHeight,
        a4PageHeight: (source.offsetWidth * 297) / 210,
        editorTextLength: editor?.value.length ?? 0,
        printCopyTextLength: copy?.textContent?.length ?? 0,
      };
    } finally {
      pages.forEach(page => URL.revokeObjectURL(page.src));
    }
  }, previewPageImage.toString("base64"));

  assert.ok(
    onePageParity.pageCount >= 1,
    `The dotted-line reproduction must produce an A4 page: ${JSON.stringify(onePageParity)}`
  );
  assert.ok(
    onePageParity.printBands.length > 0,
    `The first PDF raster page must contain visible text: ${JSON.stringify(onePageParity)}`
  );
  console.log(
    "A4 preview/page raster band diagnostic (the native editor-vs-copy comparison below is the gating parity check):",
    JSON.stringify(onePageParity)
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

  const sourceMetrics = await page.evaluate(() => {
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

  const editorImage = await input.screenshot({ animations: "disabled" });
  await page.evaluate(async () => {
    const source = document.querySelector(".document-a4-preview-page");
    const editor = source?.querySelector(".document-editor-input");
    if (!source || !editor)
      throw new Error("The real editor source disappeared.");
    const { showDocumentEditorPrintCopies } =
      await import("/src/features/document-studio/documentEditorPrintLayout.ts");
    const restore = showDocumentEditorPrintCopies(source);
    const previousDisplay = editor.style.display;
    editor.style.display = "none";
    window.__restoreRasterPrintCopy = () => {
      editor.style.display = previousDisplay;
      restore();
    };
    await new Promise(resolve =>
      requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
    );
  });

  const printCopy = page.locator(".document-editor-print-copy");
  await printCopy.waitFor({ state: "visible" });
  const copyImage = await printCopy.screenshot({ animations: "disabled" });
  const comparison = await page.evaluate(
    async ({ editorPng, copyPng }) => {
      const decode = async base64 =>
        createImageBitmap(
          await fetch(`data:image/png;base64,${base64}`).then(response =>
            response.blob()
          )
        );
      const [editorBitmap, copyBitmap] = await Promise.all([
        decode(editorPng),
        decode(copyPng),
      ]);
      if (
        editorBitmap.width !== copyBitmap.width ||
        editorBitmap.height !== copyBitmap.height
      ) {
        return {
          dimensionsMatch: false,
          editor: [editorBitmap.width, editorBitmap.height],
          copy: [copyBitmap.width, copyBitmap.height],
          differingRatio: 1,
        };
      }

      const canvas = document.createElement("canvas");
      canvas.width = editorBitmap.width;
      canvas.height = editorBitmap.height;
      const context = canvas.getContext("2d", { willReadFrequently: true });
      if (!context)
        throw new Error("Unable to compare editor and print pixels.");
      context.drawImage(editorBitmap, 0, 0);
      const editorPixels = context.getImageData(
        0,
        0,
        canvas.width,
        canvas.height
      ).data;
      context.clearRect(0, 0, canvas.width, canvas.height);
      context.drawImage(copyBitmap, 0, 0);
      const copyPixels = context.getImageData(
        0,
        0,
        canvas.width,
        canvas.height
      ).data;
      let differingPixels = 0;
      let sampledPixels = 0;
      for (let y = 0; y < canvas.height; y += 1) {
        for (let x = 0; x < canvas.width; x += 1) {
          const offset = (y * canvas.width + x) * 4;
          const difference = Math.max(
            Math.abs(editorPixels[offset] - copyPixels[offset]),
            Math.abs(editorPixels[offset + 1] - copyPixels[offset + 1]),
            Math.abs(editorPixels[offset + 2] - copyPixels[offset + 2]),
            Math.abs(editorPixels[offset + 3] - copyPixels[offset + 3])
          );
          if (difference > 48) differingPixels += 1;
          sampledPixels += 1;
        }
      }

      // A global pixel ratio can hide a missing or displaced dotted text line:
      // each line occupies only a small fraction of the page. Compare the
      // horizontal ink bands independently so every visual line is accounted
      // for and its baseline cannot drift while the overall ratio still passes.
      const findInkBands = pixels => {
        const rowCounts = new Array(canvas.height).fill(0);
        const firstColumn = Math.floor(canvas.width * 0.02);
        const lastColumn = Math.ceil(canvas.width * 0.98);
        for (let y = 0; y < canvas.height; y += 1) {
          for (let x = firstColumn; x < lastColumn; x += 1) {
            const offset = (y * canvas.width + x) * 4;
            if (
              pixels[offset + 3] > 0 &&
              pixels[offset] < 175 &&
              pixels[offset + 1] < 175 &&
              pixels[offset + 2] < 175
            ) {
              rowCounts[y] += 1;
            }
          }
        }

        const minimumInkPixels = Math.max(3, Math.floor(canvas.width * 0.002));
        const bands = [];
        let start = -1;
        let lastInkRow = -1;
        for (let y = 0; y < rowCounts.length; y += 1) {
          if (rowCounts[y] >= minimumInkPixels) {
            if (start < 0) start = y;
            lastInkRow = y;
          } else if (start >= 0 && y - lastInkRow > 2) {
            bands.push({
              top: start,
              bottom: lastInkRow,
              center: (start + lastInkRow) / 2,
            });
            start = -1;
          }
        }
        if (start >= 0) {
          bands.push({
            top: start,
            bottom: lastInkRow,
            center: (start + lastInkRow) / 2,
          });
        }
        return bands;
      };

      const editorLineBands = findInkBands(editorPixels);
      const printLineBands = findInkBands(copyPixels);
      const lineBandDifferences =
        editorLineBands.length === printLineBands.length
          ? editorLineBands.map((band, index) => ({
              index,
              editorCenter: band.center,
              printCenter: printLineBands[index].center,
              delta: Math.abs(band.center - printLineBands[index].center),
            }))
          : [];

      editorBitmap.close();
      copyBitmap.close();
      return {
        dimensionsMatch: true,
        editor: [canvas.width, canvas.height],
        copy: [canvas.width, canvas.height],
        differingRatio: differingPixels / sampledPixels,
        editorLineBands,
        printLineBands,
        lineBandCountMatches: editorLineBands.length === printLineBands.length,
        maxLineBandDelta: lineBandDifferences.reduce(
          (maximum, band) => Math.max(maximum, band.delta),
          0
        ),
        lineBandDifferences,
      };
    },
    {
      editorPng: editorImage.toString("base64"),
      copyPng: copyImage.toString("base64"),
    }
  );

  const printMetrics = await page.evaluate(() => {
    const source = document.querySelector(".document-a4-preview-page");
    const editor = source?.querySelector(".document-editor-input");
    const copy = source?.querySelector(".document-editor-print-copy");
    const signature = source?.querySelector(".document-signature-block");
    if (!source || !editor || !copy || !signature) {
      throw new Error("The print twin or signature is missing.");
    }
    const signatureTop =
      signature.getBoundingClientRect().top -
      source.getBoundingClientRect().top;
    return {
      copyWidth: copy.getBoundingClientRect().width,
      copyHeight: copy.getBoundingClientRect().height,
      copyOffsetHeight: copy.offsetHeight,
      copyScrollHeight: copy.scrollHeight,
      copyTextLength: copy.textContent?.length ?? 0,
      signatureTop,
      pagePadding: getComputedStyle(source).padding,
    };
  });

  assert.equal(
    comparison.dimensionsMatch,
    true,
    `The editor and print twin boxes differ: ${JSON.stringify(comparison)}`
  );
  assert.equal(
    comparison.lineBandCountMatches,
    true,
    `The editable textarea and PDF print twin render a different number of visible text lines: ${JSON.stringify(comparison)}`
  );
  assert.ok(
    comparison.maxLineBandDelta <= 1.5,
    `The editable textarea and PDF print twin shift one or more text lines vertically: ${JSON.stringify(comparison)}`
  );
  assert.ok(
    comparison.differingRatio < 0.02,
    `Arabic editor and print-copy pixels diverge: ${JSON.stringify(comparison)}`
  );
  assert.equal(
    printMetrics.copyTextLength,
    sourceMetrics.textLength,
    "The print twin must contain the complete editable text."
  );
  assert.ok(
    Math.abs(printMetrics.copyWidth - sourceMetrics.editorWidth) <= 1,
    "The print twin width must match the real textarea width."
  );
  assert.ok(
    Math.abs(printMetrics.signatureTop - sourceMetrics.signatureTop) <= 1,
    `Replacing the textarea with the print twin must not move the signature: ${JSON.stringify({ source: sourceMetrics, print: printMetrics })}`
  );
  assert.ok(
    printMetrics.copyScrollHeight <= sourceMetrics.editorScrollHeight + 1,
    "The print twin must not wrap the real Arabic text into extra hidden lines."
  );

  await page.evaluate(() => {
    window.__restoreRasterPrintCopy?.();
  });

  const capture = await page.evaluate(async () => {
    const source = document.querySelector(".document-a4-preview-page");
    if (!source) throw new Error("The real A4 page is missing.");
    const { renderA4Pages } =
      await import(
        "/src/features/document-studio/DocumentStudioPrintDialog.tsx"
      );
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
  // prettier-ignore -- keep the browser-side raster diagnostic readable as authored.
  const dottedLineAcceptance = await page.evaluate(async () => {
    const source = document.querySelector(".document-a4-preview-page");
    const editor = source?.querySelector(".document-editor-input");
    if (!source || !editor) {
      throw new Error("The dotted-line acceptance editor is missing.");
    }

    const lineCount = 22;
    const lineText = ".".repeat(145);
    const fixture = Array.from(
      { length: lineCount },
      () => lineText
    ).join("\n");
    const setTextareaValue = Object.getOwnPropertyDescriptor(
      HTMLTextAreaElement.prototype,
      "value"
    )?.set;
    if (!setTextareaValue) {
      throw new Error("Unable to update the dotted-line fixture.");
    }
    setTextareaValue.call(editor, fixture);
    editor.dispatchEvent(new Event("input", { bubbles: true }));
    editor.dispatchEvent(new Event("change", { bubbles: true }));
    await new Promise(resolve =>
      requestAnimationFrame(() => requestAnimationFrame(resolve))
    );

    const { renderA4Pages } =
      await import(
        "/src/features/document-studio/DocumentStudioPrintDialog.tsx"
      );
    const pages = await renderA4Pages(source);
    try {
      if (pages.length !== 1) {
        return { pageCount: pages.length, lineCount, lineWidths: [] };
      }
      const bitmap = await createImageBitmap(
        await fetch(pages[0].src).then(response => response.blob())
      );
      const canvas = document.createElement("canvas");
      canvas.width = bitmap.width;
      canvas.height = bitmap.height;
      const context = canvas.getContext("2d", { willReadFrequently: true });
      if (!context) {
        throw new Error("Unable to inspect dotted-line raster output.");
      }
      context.drawImage(bitmap, 0, 0);

      const sourceRect = source.getBoundingClientRect();
      const editorRect = editor.getBoundingClientRect();
      const sourceScaleX = sourceRect.width / source.offsetWidth;
      const sourceScaleY = sourceRect.height / source.offsetHeight;
      const scale = bitmap.width / source.offsetWidth;
      const left = Math.max(
        0,
        Math.floor(
          ((editorRect.left - sourceRect.left) / sourceScaleX) * scale
        )
      );
      const right = Math.min(
        canvas.width,
        Math.ceil(
          ((editorRect.right - sourceRect.left) / sourceScaleX) * scale
        )
      );
      const top = Math.max(
        0,
        Math.floor(
          ((editorRect.top - sourceRect.top) / sourceScaleY) * scale
        )
      );
      const bottom = Math.min(
        canvas.height,
        Math.ceil(
          ((editorRect.bottom - sourceRect.top) / sourceScaleY) * scale
        )
      );
      const regionWidth = right - left;
      const regionHeight = bottom - top;
      const pixels = context.getImageData(left, top, regionWidth, regionHeight);
      const rowCounts = new Array(regionHeight).fill(0);

      for (let y = 0; y < regionHeight; y += 1) {
        for (let x = 0; x < regionWidth; x += 1) {
          const offset = (y * regionWidth + x) * 4;
          if (
            pixels.data[offset + 3] > 0 &&
            pixels.data[offset] < 150 &&
            pixels.data[offset + 1] < 150 &&
            pixels.data[offset + 2] < 150
          ) {
            rowCounts[y] += 1;
          }
        }
      }

      const minimumInk = Math.max(8, Math.floor(regionWidth * 0.015));
      const bands = [];
      let start = -1;
      let lastInk = -1;
      for (let y = 0; y < rowCounts.length; y += 1) {
        if (rowCounts[y] >= minimumInk) {
          if (start < 0) start = y;
          lastInk = y;
        } else if (
          start >= 0 &&
          y - lastInk > Math.max(2, Math.round(2 * scale))
        ) {
          bands.push({ top: start, bottom: lastInk });
          start = -1;
        }
      }
      if (start >= 0) bands.push({ top: start, bottom: lastInk });

      const lineWidths = bands
        .map(band => {
          let minX = regionWidth;
          let maxX = -1;
          for (let y = band.top; y <= band.bottom; y += 1) {
            for (let x = 0; x < regionWidth; x += 1) {
              const offset = (y * regionWidth + x) * 4;
              if (
                pixels.data[offset + 3] > 0 &&
                pixels.data[offset] < 150 &&
                pixels.data[offset + 1] < 150 &&
                pixels.data[offset + 2] < 150
              ) {
                minX = Math.min(minX, x);
                maxX = Math.max(maxX, x);
              }
            }
          }
          return maxX >= minX ? maxX - minX + 1 : 0;
        })
        .filter(width => width > 0);

      bitmap.close();
      const sortedPrecedingWidths = lineWidths
        .slice(0, -1)
        .sort((leftWidth, rightWidth) => leftWidth - rightWidth);
      const middleIndex = Math.floor((sortedPrecedingWidths.length - 1) / 2);
      return {
        pageCount: pages.length,
        expectedLineCount: lineCount,
        detectedLineCount: lineWidths.length,
        lineWidths,
        lastLineWidth: lineWidths.at(-1) ?? 0,
        precedingMedianWidth: sortedPrecedingWidths[middleIndex] ?? 0,
      };
    } finally {
      pages.forEach(page => URL.revokeObjectURL(page.src));
    }
  });

  assert.equal(
    dottedLineAcceptance.pageCount,
    1,
    `The dotted-line fixture must fit on one A4 page: ${JSON.stringify(dottedLineAcceptance)}`
  );
  assert.equal(
    dottedLineAcceptance.detectedLineCount,
    dottedLineAcceptance.expectedLineCount,
    `The final raster PDF image must preserve every dotted line: ${JSON.stringify(dottedLineAcceptance)}`
  );
  assert.ok(
    dottedLineAcceptance.lastLineWidth >=
      dottedLineAcceptance.precedingMedianWidth * 0.97,
    `The final dotted line is shorter than the preceding lines in the actual A4 raster output: ${JSON.stringify(dottedLineAcceptance)}`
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
    JSON.stringify({ sourceMetrics, printMetrics, comparison, capture })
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
