import assert from "node:assert/strict";
import { chromium } from "playwright-core";

const baseUrl = process.env.DOCUMENT_STUDIO_TEST_URL ?? "http://127.0.0.1:4174";
const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({ serviceWorkers: "block" });

try {
  const page = await context.newPage();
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

  const result = await page.evaluate(async () => {
    await import("/src/index.css");
    const { renderA4Pages } =
      await import("/src/features/document-studio/DocumentStudioPrintDialog.tsx");
    const { showDocumentEditorPrintCopies } =
      await import("/src/features/document-studio/documentEditorPrintLayout.ts");
    const fixture = document.createElement("main");
    fixture.style.cssText = [
      "position:relative",
      "width:794px",
      "height:1123px",
      "box-sizing:border-box",
      "padding:80px",
      "background:#ffffff",
      "color:#111111",
      "font:24px sans-serif",
    ].join(";");
    fixture.innerHTML = [
      '<h1 style="margin:0 0 32px">RASTER_PRINT_CAPTURE_MARKER</h1>',
      '<div data-testid="capture-color-probe" style="position:absolute;left:80px;top:160px;width:180px;height:120px;background:#e11d48"></div>',
      '<div data-testid="capture-color-probe" style="position:absolute;left:80px;top:500px;width:180px;height:120px;background:#16a34a"></div>',
      '<div data-testid="capture-color-probe" style="position:absolute;left:80px;top:900px;width:180px;height:120px;background:#2563eb"></div>',
      '<p style="position:absolute;left:300px;top:520px">Arabic print capture اختبار الطباعة</p>',
    ].join("");
    document.body.append(fixture);

    // Exercise the native textarea capture path used by Arabic dotted-line
    // forms. PDF preparation must keep the same control visible and suppress
    // only the caret, placeholder, and legacy print-only div.
    const editor = document.createElement("div");
    const input = document.createElement("textarea");
    const copy = document.createElement("div");
    editor.style.cssText = "position:absolute;left:-10000px;top:0;width:794px";
    input.className = "document-editor-input";
    input.value = Array.from(
      { length: 24 },
      () =>
        "........................................................................"
    ).join("\\n");
    input.placeholder = "اكتب هنا";
    input.style.cssText = [
      "display:block",
      "width:680px",
      "height:820px",
      "box-sizing:border-box",
      "padding:12px",
      "border:0",
      "font-family:serif",
      "font-size:16px",
      "font-weight:600",
      "line-height:2",
      "letter-spacing:0.2px",
      "text-align:right",
      "direction:rtl",
      "white-space:pre-wrap",
    ].join(";");
    copy.className = "document-editor-copy document-editor-print-copy";
    copy.textContent = input.value;
    editor.append(input, copy);
    document.body.append(editor);

    const original = {
      display: getComputedStyle(input).display,
      caretColor: input.style.caretColor,
      placeholder: input.placeholder,
      copyDisplay: getComputedStyle(copy).display,
      typography: [
        "fontFamily",
        "fontSize",
        "fontWeight",
        "lineHeight",
        "letterSpacing",
        "textAlign",
        "direction",
        "paddingTop",
        "paddingRight",
        "paddingBottom",
        "paddingLeft",
      ].map(property => getComputedStyle(input)[property]),
    };
    const restorePrintCopy = showDocumentEditorPrintCopies(editor);
    const during = {
      display: getComputedStyle(input).display,
      caretColor: input.style.caretColor,
      placeholder: input.placeholder,
      copyDisplay: getComputedStyle(copy).display,
      typography: [
        "fontFamily",
        "fontSize",
        "fontWeight",
        "lineHeight",
        "letterSpacing",
        "textAlign",
        "direction",
        "paddingTop",
        "paddingRight",
        "paddingBottom",
        "paddingLeft",
      ].map(property => getComputedStyle(input)[property]),
    };
    const typographyMatches =
      JSON.stringify(original.typography) ===
      JSON.stringify(during.typography);
    const lastLineFits = input.scrollHeight <= input.clientHeight + 1;
    const nativeTextareaRemainsVisible = during.display !== "none";
    const legacyPrintCopyIsHidden = during.copyDisplay === "none";
    restorePrintCopy();
    const restored =
      input.style.caretColor === original.caretColor &&
      input.placeholder === original.placeholder &&
      getComputedStyle(copy).display === original.copyDisplay;
    editor.remove();

    editor.remove();

    const pages = await renderA4Pages(fixture);
    try {
      const first = pages[0];
      if (!first) throw new Error("Raster renderer returned no page.");
      const bitmap = await createImageBitmap(
        await (await fetch(first.src)).blob()
      );
      const canvas = document.createElement("canvas");
      canvas.width = bitmap.width;
      canvas.height = bitmap.height;
      const context = canvas.getContext("2d");
      if (!context) throw new Error("Unable to inspect raster output.");
      context.drawImage(bitmap, 0, 0);
      const probes = Array.from(
        fixture.querySelectorAll('[data-testid="capture-color-probe"]')
      );
      const probePixels = probes.map(probe => {
        const rect = probe.getBoundingClientRect();
        const fixtureRect = fixture.getBoundingClientRect();
        const x = Math.round(
          ((rect.left - fixtureRect.left + rect.width / 2) / 794) * bitmap.width
        );
        const y = Math.round(
          ((rect.top - fixtureRect.top + rect.height / 2) / 1123) *
            bitmap.height
        );
        return Array.from(context.getImageData(x, y, 1, 1).data);
      });
      return {
        pageCount: pages.length,
        typographyMatches,
        lastLineFits,
        nativeTextareaRemainsVisible,
        legacyPrintCopyIsHidden,
        restored,
        width: bitmap.width,
        height: bitmap.height,
        probePixels,
      };
    } finally {
      pages.forEach(page => URL.revokeObjectURL(page.src));
      fixture.remove();
    }
  });

  assert.equal(result.pageCount, 1, "The A4 fixture must produce one page.");
  assert.equal(
    result.typographyMatches,
    true,
    "Native textarea typography must remain unchanged during capture."
  );
  assert.equal(
    result.lastLineFits,
    true,
    "The final dotted line must remain inside the native textarea."
  );
  assert.equal(
    result.nativeTextareaRemainsVisible,
    true,
    "The original textarea must remain the rendered source for PDF capture."
  );
  assert.equal(
    result.legacyPrintCopyIsHidden,
    true,
    "The legacy div print copy must not replace the native textarea."
  );
  assert.equal(
    result.restored,
    true,
    "Caret, placeholder, and fallback visibility must be restored after capture."
  );
  assert.ok(
    result.width <= 3_100 &&
      result.height <= 4_400 &&
      result.width * result.height <= 12_000_000,
    `Raster page exceeds the mobile-safe print budget: ${JSON.stringify(result)}`
  );
  assert.equal(result.probePixels.length, 3);
  for (const [index, pixel] of result.probePixels.entries()) {
    const valid = [
      pixel[0] > 180 && pixel[1] < 80 && pixel[2] < 120,
      pixel[0] < 80 && pixel[1] > 130 && pixel[2] < 100,
      pixel[0] < 80 && pixel[1] < 120 && pixel[2] > 150,
    ][index];
    assert.ok(
      valid,
      `Raster capture has a blank/corrupted region at probe ${index}: ${JSON.stringify(result)}`
    );
  }
  console.log(
    "Live Document Studio mobile-safe raster print capture passed:",
    JSON.stringify(result)
  );
} finally {
  await context.close();
  await browser.close();
}
