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
    JSON.stringify({ sourceMetrics, printMetrics, comparison, capture })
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
