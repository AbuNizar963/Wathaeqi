import assert from "node:assert/strict";
import { resolve } from "node:path";
import { chromium } from "playwright-core";
import { createServer } from "vite";
import tailwindcss from "@tailwindcss/vite";

const root = resolve(import.meta.dirname, "..");
const port = 4193;
const viewports = [
  { width: 320, height: 640 },
  { width: 390, height: 844 },
  { width: 768, height: 1024 },
  { width: 1440, height: 900 },
];
const html = `<!doctype html><html lang="ar" dir="rtl"><head><meta name="viewport" content="width=device-width,initial-scale=1" /></head><body style="margin:0;background:#0b101d"><div id="root"></div><script type="module" src="/@vite/client"></script><script type="module" src="/@fs/${resolve(root, "scripts/fixtures/responsive-a4-preview.tsx")}"></script></body></html>`;
const server = await createServer({
  configFile: false,
  root: resolve(root, "client"),
  esbuild: { jsx: "automatic" },
  plugins: [
    tailwindcss(),
    {
      name: "responsive-a4-preview-test-fixture",
      configureServer(server) {
        server.middlewares.use(
          "/responsive-a4-test.html",
          (_request, response) => {
            response.setHeader("Content-Type", "text/html");
            response.end(html);
          }
        );
      },
    },
  ],
  resolve: {
    alias: {
      "@": resolve(root, "client/src"),
      "@shared": resolve(root, "shared"),
    },
  },
  server: { host: "127.0.0.1", port, strictPort: true, fs: { allow: [root] } },
  logLevel: "error",
});
let browser;

async function geometry(page) {
  return page.evaluate(() => {
    const preview = document.querySelector(".document-a4-preview-viewport");
    const paper = document.querySelector(".document-a4-preview-page");
    const scrollport = document.querySelector(
      ".document-a4-preview-scrollport"
    );
    const canvas = document.querySelector(".document-a4-preview-canvas");
    const bounds = paper.getBoundingClientRect();
    return {
      documentWidth: document.documentElement.scrollWidth,
      viewportWidth: window.innerWidth,
      previewWidth: preview.getBoundingClientRect().width,
      previewBorderRadius: getComputedStyle(preview).borderRadius,
      paperWidth: bounds.width,
      paperHeight: bounds.height,
      nativeWidth: paper.offsetWidth,
      nativeHeight: paper.offsetHeight,
      scrollWidth: scrollport.scrollWidth,
      clientWidth: scrollport.clientWidth,
      canvasHeight: canvas.offsetHeight,
      cloneHasControls: !!paper.cloneNode(true).querySelector("button, output"),
    };
  });
}

try {
  await server.listen();
  browser = await chromium.launch({ headless: true, args: ["--no-sandbox"] });
  for (const viewport of viewports) {
    const page = await browser.newPage({ viewport });
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.goto(`http://127.0.0.1:${port}/responsive-a4-test.html`);
    await page
      .getByRole("button", { name: "تكبير المعاينة", exact: true })
      .waitFor();
    await page.waitForTimeout(300);
    const fit = await geometry(page);
    assert.ok(
      fit.documentWidth <= fit.viewportWidth,
      "fit must not overflow document"
    );
    assert.equal(
      fit.previewBorderRadius,
      "0px",
      "controlled A4 preview keeps square paper corners"
    );
    assert.ok(
      fit.paperWidth <= fit.clientWidth + 1,
      "A4 should fit available width"
    );
    assert.ok(
      Math.abs(fit.nativeWidth - 793.7) < 1,
      "native A4 must remain 210mm"
    );
    assert.equal(
      fit.cloneHasControls,
      false,
      "export clone excludes preview chrome"
    );
    const targets = await page
      .locator(
        ".document-a4-preview-toolbar button, .document-edit-actions > button"
      )
      .evaluateAll(buttons =>
        buttons.map(button => {
          const box = button.getBoundingClientRect();
          return { width: box.width, height: box.height };
        })
      );
    assert.ok(
      targets.every(box => box.width >= 44 && box.height >= 44),
      "all action targets must be at least 44px"
    );
    const formWidths = await page
      .locator(".document-edit-section select, .document-edit-section input")
      .evaluateAll(fields =>
        fields.map(field => ({
          width: field.getBoundingClientRect().width,
          parent: field.parentElement.getBoundingClientRect().width,
        }))
      );
    assert.ok(
      formWidths.every(field => field.width <= field.parent + 1),
      "form fields fit narrow columns"
    );
    const saveColor = await page
      .locator(".document-edit-save")
      .evaluate(button => getComputedStyle(button).backgroundColor);
    assert.equal(
      saveColor,
      // Light theme --primary (#0f766e). The button now follows the active
      // theme instead of the previously hardcoded dark fill (#2dd4bf).
      "rgb(15, 118, 110)",
      "save uses the theme primary fill"
    );
    const colorValue = await page
      .locator(".document-edit-color-value")
      .evaluate(element => {
        const swatch = element.querySelector('input[type="color"]');
        const output = element.querySelector("output");
        return {
          swatchWidth: swatch.getBoundingClientRect().width,
          valueHeight: output.getBoundingClientRect().height,
          lineHeight: Number.parseFloat(getComputedStyle(output).lineHeight),
          nowrap: getComputedStyle(output).whiteSpace,
        };
      });
    assert.equal(
      colorValue.swatchWidth,
      44,
      "color swatch keeps a fixed touch-sized width"
    );
    assert.equal(
      colorValue.nowrap,
      "nowrap",
      "hex color values must not stack vertically"
    );
    assert.ok(
      colorValue.valueHeight <= colorValue.lineHeight + 1,
      "hex color values stay on one line"
    );

    await page
      .getByRole("button", { name: "تكبير المعاينة", exact: true })
      .click();
    await page.waitForTimeout(100);
    const zoomed = await geometry(page);
    assert.ok(
      zoomed.paperWidth > fit.paperWidth,
      "plus enlarges screen presentation"
    );
    assert.equal(
      zoomed.nativeWidth,
      fit.nativeWidth,
      "zoom never reflows native page width"
    );
    assert.ok(
      zoomed.scrollWidth > zoomed.clientWidth,
      "zoom overflow belongs to local scrollport"
    );
    assert.ok(
      zoomed.documentWidth <= zoomed.viewportWidth,
      "zoom cannot overflow the document"
    );
    await page.locator(".document-a4-preview-scrollport").evaluate(element => {
      element.scrollLeft = -10000;
    });
    assert.ok(
      (await page
        .locator(".document-a4-preview-scrollport")
        .evaluate(element => Math.abs(element.scrollLeft))) > 0,
      "zoomed page can be panned in RTL"
    );
    await page
      .getByRole("button", { name: "تصغير المعاينة", exact: true })
      .click();
    await page.waitForTimeout(100);
    assert.ok(
      Math.abs((await geometry(page)).paperWidth - fit.paperWidth) < 1,
      "minus returns to fit"
    );

    await page
      .getByRole("button", { name: "تبديل طول الوثيقة", exact: true })
      .click();
    await page.waitForTimeout(150);
    const long = await geometry(page);
    assert.ok(long.nativeHeight >= 3100, "long document retains every page");
    assert.ok(
      long.canvasHeight >= long.paperHeight,
      "scaled canvas reserves the entire long document height"
    );
    assert.equal(
      await page.locator(".document-a4-page-break-marker").count(),
      2,
      "long document shows page breaks outside page DOM"
    );
    await page
      .getByRole("button", { name: "تبديل طول الوثيقة", exact: true })
      .click();
    await page.waitForTimeout(150);
    assert.ok(
      (await geometry(page)).nativeHeight < long.nativeHeight,
      "shortening content shrinks the page floor"
    );

    await page.evaluate(() => {
      window.__a4Page = document.querySelector(".document-a4-preview-page");
      document.body.style.overflow = "auto";
    });
    const fullscreen = page.getByRole("button", {
      name: "ملء الشاشة",
      exact: true,
    });
    await fullscreen.scrollIntoViewIfNeeded();
    const savedScroll = await page.evaluate(() => window.scrollY);
    await fullscreen.click();
    const dialog = page.getByRole("dialog", {
      name: "معاينة الوثيقة بملء الشاشة",
      exact: true,
    });
    await dialog.waitFor();
    await page.waitForTimeout(150);
    const overlay = await dialog.boundingBox();
    assert.ok(
      overlay.x >= -1 && overlay.y >= -1,
      "fullscreen starts inside visual viewport"
    );
    assert.ok(
      Math.abs(overlay.width - viewport.width) <= 1 &&
        Math.abs(overlay.height - viewport.height) <= 1,
      "fullscreen fills mobile-safe viewport"
    );
    assert.equal(
      await dialog.evaluate(
        element => getComputedStyle(element).backgroundColor
      ),
      // Light theme --background (#f4f7f6). Fullscreen now follows the
      // active theme instead of the previously hardcoded dark fill.
      "rgb(244, 247, 246)",
      "fullscreen uses the theme background, never transparent"
    );
    await page.setViewportSize({
      width: viewport.width + 36,
      height: viewport.height - 40,
    });
    await page.waitForTimeout(100);
    const resized = await dialog.boundingBox();
    assert.ok(
      Math.abs(resized.width - viewport.width - 36) <= 1,
      "fullscreen follows viewport changes"
    );
    await page.setViewportSize(viewport);
    await page.waitForTimeout(100);
    assert.equal(
      await page.evaluate(
        () =>
          window.__a4Page ===
          document.querySelector(".document-a4-preview-page")
      ),
      true,
      "fullscreen keeps editor DOM mounted"
    );
    assert.equal(
      await page.evaluate(() => document.body.style.overflow),
      "hidden",
      "background is scroll locked"
    );
    assert.equal(
      await page
        .getByRole("button", { name: "تبديل طول الوثيقة", exact: true })
        .evaluate(button => button.closest("[inert]") !== null),
      true,
      "background controls are inert"
    );
    await page.keyboard.press("Tab");
    assert.equal(
      await page.evaluate(() =>
        document
          .querySelector('[role="dialog"]')
          .contains(document.activeElement)
      ),
      true,
      "tab focus stays in fullscreen"
    );
    await page.keyboard.press("Escape");
    await dialog.waitFor({ state: "hidden" });
    assert.equal(
      await page.evaluate(() => document.body.style.overflow),
      "auto",
      "closing restores prior body styles"
    );
    assert.ok(
      Math.abs((await page.evaluate(() => window.scrollY)) - savedScroll) <= 1,
      `closing restores page scroll position (saved=${savedScroll}, actual=${await page.evaluate(() => window.scrollY)})`
    );
    assert.equal(
      await fullscreen.evaluate(button => document.activeElement === button),
      true,
      "closing restores trigger focus"
    );
    await fullscreen.click();
    await dialog
      .getByRole("button", { name: "إنهاء ملء الشاشة", exact: true })
      .click();
    await dialog.waitFor({ state: "hidden" });

    await page
      .getByRole("button", { name: "تبديل أدوات التحكم", exact: true })
      .click();
    assert.equal(
      await page.locator(".document-a4-preview-toolbar").count(),
      0,
      "default consumers have no chrome"
    );
    assert.ok((await geometry(page)).documentWidth <= viewport.width);
    await page
      .getByRole("button", { name: "تبديل أدوات التحكم", exact: true })
      .click();
    await page.emulateMedia({ media: "print" });
    assert.equal(
      await page.locator(".document-a4-preview-toolbar").isVisible(),
      false,
      "print hides presentation controls"
    );
    assert.equal(
      await page
        .locator(".document-a4-preview-page")
        .evaluate(paper => getComputedStyle(paper).transform),
      "none",
      "printing removes screen scale"
    );
    assert.equal(
      await page
        .locator(".document-a4-preview-scrollport")
        .evaluate(element => getComputedStyle(element).overflow),
      "visible",
      "printing cannot crop the paper"
    );
    await page.emulateMedia({ media: "screen" });
    await fullscreen.click();
    await dialog.waitFor();
    // Simulate navigation/unmount while fullscreen, not a normal close click.
    await page.evaluate(() => {
      Array.from(document.querySelectorAll("button"))
        .find(button => button.textContent === "تبديل المعاينة")
        .click();
    });
    await page
      .locator(".document-a4-preview-viewport")
      .waitFor({ state: "detached" });
    assert.equal(
      await page.evaluate(() => document.body.style.overflow),
      "auto",
      "unmount also restores the body scroll lock"
    );
    assert.equal(
      await page.locator("[inert]").count(),
      0,
      "unmount restores background interactivity"
    );
    assert.deepEqual(errors, [], "preview should have no runtime errors");
    console.log(
      `PASS responsive A4 ${viewport.width}×${viewport.height}: fit, zoom, RTL pan, multi-page, fullscreen, print`
    );
    await page.close();
  }
} finally {
  await browser?.close();
  await server.close();
}
