import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { createServer } from "vite";
import { resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const port = 4187;
const viewports = [
  { name: "small phone", width: 320, height: 640 },
  { name: "phone", width: 390, height: 844 },
  { name: "tablet portrait", width: 768, height: 1024 },
  { name: "tablet landscape", width: 1024, height: 768 },
  { name: "desktop", width: 1440, height: 900 },
];

function overlaps(a, b) {
  return (
    a.x < b.x + b.width &&
    a.x + a.width > b.x &&
    a.y < b.y + b.height &&
    a.y + a.height > b.y
  );
}

function assertInsideViewport(box, viewport, label) {
  assert.ok(box, `${label} should have a bounding box`);
  assert.ok(box.x >= -1, `${label} should not be clipped on the left`);
  assert.ok(box.y >= -1, `${label} should not be clipped at the top`);
  assert.ok(
    box.x + box.width <= viewport.width + 1,
    `${label} should not be clipped on the right`
  );
  assert.ok(
    box.y + box.height <= viewport.height + 1,
    `${label} should not be clipped at the bottom`
  );
}

async function assertHeaderDoesNotOverlap(
  container,
  titleTestId,
  descriptionTestId,
  label
) {
  const header = container.locator('[data-slot$="header"]').first();
  const title = header.getByTestId(titleTestId);
  const description = header.getByTestId(descriptionTestId);
  const close = header.getByRole("button", { name: "إغلاق النافذة" });
  const [titleBox, descriptionBox, closeBox] = await Promise.all([
    title.boundingBox(),
    description.boundingBox(),
    close.boundingBox(),
  ]);
  assert.ok(
    titleBox && descriptionBox && closeBox,
    `${label} header should be measurable`
  );
  assert.equal(
    overlaps(titleBox, closeBox),
    false,
    `${label} title must not overlap its close button`
  );
  assert.equal(
    overlaps(descriptionBox, closeBox),
    false,
    `${label} description must not overlap its close button`
  );
}

async function testCloseButtonAndGeometry(
  page,
  viewport,
  triggerName,
  contentTestId,
  titleTestId,
  descriptionTestId,
  label
) {
  await page.getByRole("button", { name: triggerName }).click();
  const content = page.getByTestId(contentTestId);
  await content.waitFor({ state: "visible" });
  await page.waitForTimeout(600);
  assertInsideViewport(await content.boundingBox(), viewport, label);
  await assertHeaderDoesNotOverlap(
    content,
    titleTestId,
    descriptionTestId,
    label
  );
  await content.getByRole("button", { name: "إغلاق النافذة" }).click();
  await content.waitFor({ state: "hidden" });
  await page.waitForTimeout(600);
}

const server = await createServer({
  configFile: resolve(root, "scripts/overlay-test.vite.config.ts"),
  server: { host: "127.0.0.1", port, strictPort: true },
  logLevel: "error",
});
let browser;

try {
  await server.listen();
  browser = await chromium.launch({ headless: true, args: ["--no-sandbox"] });

  for (const viewport of viewports) {
    const page = await browser.newPage({
      viewport: { width: viewport.width, height: viewport.height },
    });
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.goto(`http://127.0.0.1:${port}/overlay-test.html`);
    await page
      .getByTestId("header-account-help-trigger")
      .waitFor({ state: "visible" });
    await page.waitForTimeout(100);

    const isMobile = viewport.width < 768;
    const accountTrigger = page.getByTestId("header-account-help-trigger");
    await accountTrigger.click();

    if (isMobile) {
      const sheet = page.getByTestId("header-account-help-sheet");
      await sheet.waitFor({ state: "visible" });
      await page.waitForTimeout(600);
      assertInsideViewport(
        await sheet.boundingBox(),
        viewport,
        `${viewport.name} account sheet`
      );
      assert.equal(
        await sheet.locator('[data-slot="drawer-handle"]').isVisible(),
        true,
        "mobile sheet should show its drag handle"
      );
      assert.equal(
        await page.locator('[data-slot="drawer-overlay"]').isVisible(),
        true,
        "mobile sheet should show a backdrop"
      );

      await sheet.getByRole("button", { name: "إغلاق النافذة" }).click();
      await sheet.waitFor({ state: "hidden" });
      await page.waitForTimeout(600);

      await accountTrigger.click();
      await sheet.waitFor({ state: "visible" });
      await page.keyboard.press("Escape");
      await sheet.waitFor({ state: "hidden" });
      await page.waitForTimeout(600);

      await accountTrigger.click();
      await sheet.waitFor({ state: "visible" });
      await page.waitForTimeout(600);
      const sheetBox = await sheet.boundingBox();
      assert.ok(
        sheetBox,
        "account sheet should be measurable before backdrop test"
      );
      await page.mouse.click(
        Math.min(viewport.width - 8, Math.floor(viewport.width / 2)),
        Math.max(8, Math.floor(sheetBox.y - 12))
      );
      await sheet.waitFor({ state: "hidden" });
      await page.waitForTimeout(600);

      await accountTrigger.click();
      await sheet.waitFor({ state: "visible" });
      await sheet.getByRole("button", { name: "الملف الشخصي" }).click();
      await sheet.waitFor({ state: "hidden" });
      await page.waitForTimeout(600);
    } else {
      const accountDialog = page.getByTestId("header-account-help-dialog");
      await accountDialog.waitFor({ state: "visible" });
      assertInsideViewport(
        await accountDialog.boundingBox(),
        viewport,
        `${viewport.name} account dialog`
      );
      await page.keyboard.press("Escape");
      await accountDialog.waitFor({ state: "hidden" });
      await page.waitForTimeout(300);
    }

    const themeTrigger = page.getByRole("button", { name: "مظهر الواجهة" });
    await themeTrigger.click();
    if (isMobile) {
      const themeSheet = page.getByTestId("header-theme-sheet");
      await themeSheet.waitFor({ state: "visible" });
      await page.waitForTimeout(600);
      await themeSheet.getByRole("button", { name: "الوضع الداكن" }).click();
      await themeSheet.waitFor({ state: "hidden" });
      await page.waitForTimeout(600);
    } else {
      const themeMenu = page
        .locator('[data-slot="dropdown-menu-content"]')
        .last();
      await themeMenu.waitFor({ state: "visible" });
      await page.keyboard.press("Escape");
      await themeMenu.waitFor({ state: "hidden" });
      await page.waitForTimeout(300);
    }

    await testCloseButtonAndGeometry(
      page,
      viewport,
      "فتح نافذة الحوار",
      "overlay-dialog-content",
      "overlay-dialog-title",
      "overlay-dialog-description",
      `${viewport.name} dialog`
    );
    await testCloseButtonAndGeometry(
      page,
      viewport,
      "فتح نافذة التأكيد",
      "overlay-alert-content",
      "overlay-alert-title",
      "overlay-alert-description",
      `${viewport.name} alert dialog`
    );

    await page.getByRole("button", { name: "فتح Bottom Sheet" }).click();
    const sheetContent = page.getByTestId("overlay-sheet-content");
    await sheetContent.waitFor({ state: "visible" });
    await page.waitForTimeout(600);
    assertInsideViewport(
      await sheetContent.boundingBox(),
      viewport,
      `${viewport.name} sheet`
    );
    assert.equal(
      await sheetContent.locator('[data-slot="sheet-handle"]').isVisible(),
      true,
      "bottom sheet should show its handle"
    );
    await assertHeaderDoesNotOverlap(
      sheetContent,
      "overlay-sheet-title",
      "overlay-sheet-description",
      `${viewport.name} sheet`
    );
    await sheetContent.getByRole("button", { name: "إغلاق النافذة" }).click();
    await sheetContent.waitFor({ state: "hidden" });
    await page.waitForTimeout(600);

    const layout = await page.evaluate(() => {
      const selectors = [
        '[data-testid="responsive-studio-tabs"]',
        '[data-testid="responsive-status-tabs"]',
      ];
      return {
        pageOverflows:
          document.documentElement.scrollWidth > window.innerWidth + 1 ||
          document.body.scrollWidth > window.innerWidth + 1,
        bars: selectors.map(selector => {
          const element = document.querySelector(selector);
          return element
            ? {
                scrollWidth: element.scrollWidth,
                clientWidth: element.clientWidth,
              }
            : null;
        }),
      };
    });
    assert.equal(
      layout.pageOverflows,
      false,
      `${viewport.name} page must not introduce horizontal scrolling`
    );
    for (const [index, bar] of layout.bars.entries()) {
      assert.ok(bar, `${viewport.name} tab bar ${index + 1} should render`);
      assert.ok(
        bar.scrollWidth <= bar.clientWidth + 1,
        `${viewport.name} tab bar ${index + 1} must wrap without horizontal scrolling`
      );
    }

    assert.equal(
      await page.getByTestId("responsive-more-actions").isVisible(),
      isMobile,
      `${viewport.name} should show the compact more-actions control only on mobile`
    );
    assert.equal(
      await page.getByRole("button", { name: "بحث سريع" }).isVisible(),
      viewport.width >= 1024,
      `${viewport.name} quick search should be reserved for desktop widths`
    );
    assert.equal(
      await page.getByText("النظام متصل").isVisible(),
      viewport.width >= 1280,
      `${viewport.name} status should not crowd tablet headers`
    );

    const historyToggle = page.getByRole("button", {
      name: "عرض سجل إصدارات الوثيقة",
    });
    await historyToggle.scrollIntoViewIfNeeded();
    assert.equal(await historyToggle.getAttribute("aria-expanded"), "false");
    assert.equal(
      await page.getByTestId("document-version-history-panel").count(),
      0,
      "version history should start collapsed"
    );
    await historyToggle.click();
    const historyPanel = page.getByTestId("document-version-history-panel");
    await historyPanel.waitFor({ state: "visible" });
    assert.equal(
      await page.getByTestId("document-version-row").count(),
      12,
      "all fixture versions should remain available"
    );
    const historyList = page.getByTestId("document-version-history-list");
    const historyScroll = await historyList.evaluate(element => ({
      scrollHeight: element.scrollHeight,
      clientHeight: element.clientHeight,
    }));
    assert.ok(
      historyScroll.scrollHeight > historyScroll.clientHeight,
      `${viewport.name} version history should scroll internally when many versions exist`
    );
    await page.getByRole("button", { name: /^استعادة النسخة 1:/ }).click();
    await page.getByText("تم اختيار النسخة 1").waitFor({ state: "visible" });
    await page
      .getByRole("button", { name: "إخفاء سجل إصدارات الوثيقة" })
      .click();
    await historyPanel.waitFor({ state: "hidden" });

    const recentTitle = page.getByTestId("recent-document-title");
    assert.equal(
      await recentTitle.innerText(),
      "كتاب رسمي بعنوان طويل لاختبار ظهور النص كاملًا دون اختصار حاد على الهاتف والتابلت والكمبيوتر",
      `${viewport.name} recent document title should not be truncated`
    );
    const titleStyle = await recentTitle.evaluate(
      element => getComputedStyle(element).textOverflow
    );
    assert.notEqual(
      titleStyle,
      "ellipsis",
      `${viewport.name} recent document title must not use hard ellipsis truncation`
    );

    await testCloseButtonAndGeometry(
      page,
      viewport,
      "فتح إعداد طباعة الوثيقة",
      "document-studio-print-dialog",
      "document-studio-print-title",
      "document-studio-print-description",
      `${viewport.name} document print settings`
    );

    assert.deepEqual(
      errors,
      [],
      `${viewport.name} should have no uncaught browser errors`
    );
    await page.close();
    console.log(`PASS ${viewport.name} (${viewport.width}×${viewport.height})`);
  }

  console.log("Responsive RTL overlay interaction checks passed.");
} finally {
  await browser?.close();
  await server.close();
}
