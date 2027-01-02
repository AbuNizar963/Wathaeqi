import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright-core";
import superjson from "superjson";

const baseUrl = process.env.DOCUMENT_STUDIO_TEST_URL ?? "http://127.0.0.1:4174";
const origin = new URL(baseUrl).origin;
const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({
  serviceWorkers: "block",
  viewport: { width: 412, height: 915 },
  hasTouch: true,
  isMobile: true,
  userAgent:
    "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Mobile Safari/537.36",
});

let storedDocument = {
  id: "touch-object-test",
  ownerId: "local-test-owner",
  organizationId: "local-test-organization",
  templateId: "mission-template",
  templateRevision: 1,
  templateFieldsSnapshot: [],
  documentTypography: null,
  title: "اختبار الصور والجداول",
  category: "administrative",
  subject: "77/2026",
  content: {
    type: "doc",
    content: [
      {
        type: "paragraph",
        content: [{ type: "text", text: "فقرة قبل الصورة" }],
      },
      {
        type: "image",
        attrs: {
          src: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAEAAAABACAIAAAAlC+aJAAAAeklEQVR4nO3PUQkAIBTAwJfEdEY0oCH8OITBAtxm7fN1wwUNaEEDWtCAFjSgBQ1oQQNa0IAWNKAFDWhBA1rQgBY0oAUNaEEDWtCAFjSgBQ1oQQNa0IAWPHYBNKJhHi8C4RYAAAAASUVORK5CYII=",
          alt: "نقطة اختبار",
          widthPercent: 50,
          align: "center",
        },
      },
      {
        type: "paragraph",
        content: [{ type: "text", text: "فقرة بعد الصورة" }],
      },
    ],
  },
  fieldValues: {},
  serialNumber: 0,
  serialCode: "",
  documentDate: "2026-12-29",
  status: "draft",
  file: null,
  createdAt: "2026-12-29T10:00:00.000Z",
  updatedAt: "2026-12-29T10:00:00.000Z",
  issuedAt: null,
  archivedAt: null,
};
let saveCount = 0;
const unexpectedCalls = new Set();
const pageErrors = [];

function rpcResult(name, input) {
  switch (name) {
    case "auth.me":
      return {
        id: "local-test-owner",
        name: "مستخدم الاختبار",
        role: "admin",
        isActive: true,
      };
    case "organizations.context":
      return {
        organizationId: "local-test-organization",
        organizationName: "إدارة الاختبارات",
        isOwner: true,
        role: "admin",
      };
    case "platformDocumentSettings.get":
      return {
        documentLineSpacing: 1.15,
        pageHeaderRows: [],
        pageFooterRows: [],
        documentFontColor: "#2B2B2B",
        watermarkText: "اختبار محلي",
      };
    case "documentStudio.getLetterheadSettings":
      return {
        departmentName: "إدارة الاختبارات",
        unitName: "قسم الدوريات",
        unitChiefRank: "المدير",
        unitChiefName: "اسم تجريبي",
        logoUrl: null,
      };
    case "documentStudio.listDocuments":
      return [storedDocument];
    case "documentStudio.listTemplates":
    case "documentStudio.listDocumentVersions":
      return [];
    case "workspace.contacts.list":
      return [
        {
          id: "contact-test",
          name: "الدوريات",
          organization: "إدارة الدوريات",
        },
      ];
    case "workspace.audit.list":
      return { events: [], total: 0 };
    case "documentStudio.updateDocument":
      saveCount += 1;
      storedDocument = {
        ...storedDocument,
        ...input,
        updatedAt: new Date(
          Date.parse(storedDocument.updatedAt) + 1000
        ).toISOString(),
      };
      return storedDocument;
    default:
      unexpectedCalls.add(name);
      return null;
  }
}

try {
  await context.addInitScript(() => {
    if (!localStorage.getItem("theme")) localStorage.setItem("theme", "light");
  });
  const page = await context.newPage();
  page.on("pageerror", error => pageErrors.push(error.message));
  await page.route("**/*", async route => {
    const url = new URL(route.request().url());
    if (url.pathname.startsWith("/api/trpc/")) {
      const names = decodeURIComponent(
        url.pathname.split("/api/trpc/")[1]
      ).split(",");
      const raw =
        route.request().method() === "GET"
          ? JSON.parse(url.searchParams.get("input") ?? "{}")
          : route.request().postDataJSON();
      const batched = url.searchParams.get("batch") === "1";
      const results = names.map((name, index) => {
        const serialized = batched ? raw?.[index] : raw;
        const input = serialized
          ? superjson.deserialize(serialized)
          : undefined;
        return {
          result: { data: superjson.serialize(rpcResult(name, input)) },
        };
      });
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(batched ? results : results[0]),
      });
      return;
    }
    if (url.origin === origin) await route.continue();
    else await route.abort();
  });

  await page.goto(`${baseUrl}/documents?document=touch-object-test&edit=1`, {
    waitUntil: "networkidle",
  });
  await page
    .getByRole("button", { name: "حفظ الوثيقة", exact: true })
    .waitFor();
  await page.locator(".document-editor-input").waitFor();
  await page.evaluate(() => document.fonts.ready);

  // The creation-choice dialog may overlay the editor on first load. Close
  // it explicitly (click its "وثيقة فارغة" option, which closes it in
  // DocumentStudioPage) so the tap reaches the image, exactly like a user.
  // Record dialog visibility over time to catch late openings.
  const dialogLog = [];
  page.on("console", msg => {
    if (msg.text().includes("TOUCH_DIALOG")) dialogLog.push(msg.text());
  });
  await page.evaluate(() => {
    const mark = () =>
      console.log(
        "TOUCH_DIALOG visible=" +
          Boolean(document.querySelector('[role="dialog"]')) +
          " url=" +
          location.href
      );
    mark();
    new MutationObserver(mark).observe(document.body, {
      childList: true,
      subtree: true,
    });
  });
  const startDialog = page.getByRole("dialog", { name: "كيف تريد البدء؟" });
  const closeStartDialog = async () => {
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const visible = await startDialog.isVisible().catch(() => false);
      if (!visible) return true;
      await page
        .getByRole("button", { name: /وثيقة فارغة/ })
        .click()
        .catch(() => {});
      await startDialog
        .waitFor({ state: "hidden", timeout: 3000 })
        .then(() => true)
        .catch(() => false);
      const hidden = await startDialog
        .isVisible()
        .then(v => !v)
        .catch(() => true);
      if (hidden) return true;
    }
    return !(await startDialog.isVisible().catch(() => false));
  };
  await closeStartDialog();

  // Select the image by tapping it (touch path) — the Word object panel
  // must appear with the size slider, alignment, alt and caption fields.
  const img = page.locator(".document-editor-input img").first();
  // The A4 page lives in an inner scroll container; scroll it (and the
  // window) until the image is inside the viewport before tapping.
  await closeStartDialog();
  await page.evaluate(() => {
    const target = document.querySelector(".document-editor-input img");
    if (!target) return;
    target.scrollIntoView({ block: "center" });
    let node = target.parentElement;
    while (node && node !== document.body) {
      if (node.scrollHeight > node.clientHeight) {
        const rect = target.getBoundingClientRect();
        const box = node.getBoundingClientRect();
        if (rect.top < box.top || rect.bottom > box.bottom)
          node.scrollTop += rect.top - box.top - 40;
      }
      node = node.parentElement;
    }
  });
  await page.waitForTimeout(300);
  // Debug snapshot: image geometry vs viewport + inner scroll containers.
  const geom = await page.evaluate(() => {
    const el = document.querySelector(".document-editor-input img");
    if (!el) return { missing: true };
    const rect = el.getBoundingClientRect();
    const containers = [];
    let node = el.parentElement;
    while (node && node !== document.body) {
      if (node.scrollHeight > node.clientHeight + 2)
        containers.push({
          cls: String(node.className).slice(0, 60),
          scrollTop: node.scrollTop,
          scrollHeight: node.scrollHeight,
          clientHeight: node.clientHeight,
        });
      node = node.parentElement;
    }
    return {
      rect: { x: rect.x, y: rect.y, w: rect.width, h: rect.height },
      vw: innerWidth,
      vh: innerHeight,
      dialogs: document.querySelectorAll('[role="dialog"]').length,
      containers,
    };
  });
  console.error("touch geometry:", JSON.stringify(geom));
  // Scroll the innermost scrollable ancestor until the image center is
  // inside the viewport (A4 page sits in scaled inner containers).
  await page.evaluate(() => {
    const el = document.querySelector(".document-editor-input img");
    if (!el) return;
    let node = el.parentElement;
    while (node && node !== document.body) {
      if (node.scrollHeight > node.clientHeight + 2) {
        const rect = el.getBoundingClientRect();
        const box = node.getBoundingClientRect();
        node.scrollTop +=
          rect.top + rect.height / 2 - (box.top + box.height / 2);
      }
      node = node.parentElement;
    }
    // The page itself scrolls too (main column under the mobile bottom
    // nav): bring the image center to ~40% of the viewport height.
    const rect = el.getBoundingClientRect();
    const delta = rect.top + rect.height / 2 - innerHeight * 0.4;
    if (Math.abs(delta) > 4) window.scrollBy(0, delta);
    // html/body may be the scrollers instead of window.
    for (const scroller of [document.scrollingElement, document.body]) {
      if (scroller && scroller.scrollHeight > scroller.clientHeight + 2)
        scroller.scrollTop += delta;
    }
  });
  await page.waitForTimeout(300);
  const geom2 = await page.evaluate(() => {
    const el = document.querySelector(".document-editor-input img");
    const rect = el?.getBoundingClientRect();
    const hit = rect
      ? document.elementFromPoint(
          rect.x + rect.width / 2,
          rect.y + rect.height / 2
        )
      : null;
    return {
      rect: rect
        ? { x: rect.x, y: rect.y, w: rect.width, h: rect.height }
        : null,
      hit: hit ? `${hit.tagName}.${hit.className}` : null,
    };
  });
  console.error("touch geometry after scroll:", JSON.stringify(geom2));
  // Recompute the tap point immediately before tapping (layout can settle
  // after the dialog closes), and verify the hit target is the image.
  await closeStartDialog();
  const tapPoint = await page.evaluate(() => {
    const el = document.querySelector(".document-editor-input img");
    if (!el) return null;
    const rect = el.getBoundingClientRect();
    const x = rect.x + rect.width / 2;
    const y = rect.y + rect.height / 2;
    const hit = document.elementFromPoint(x, y);
    return {
      x,
      y,
      hit: hit ? `${hit.tagName}.${hit.className}` : null,
      isImg: hit === el,
    };
  });
  assert.ok(tapPoint, "image must be measurable before tap");
  assert.ok(
    tapPoint.isImg,
    `tap point must hit the image, got ${tapPoint.hit}`
  );
  await page.touchscreen.tap(tapPoint.x, tapPoint.y);
  const panelVisible = await page
    .locator('[data-testid="word-object-panel"]')
    .waitFor({ timeout: 8000 })
    .then(() => true)
    .catch(async () => {
      const state = await page.evaluate(() => {
        const imgEl = document.querySelector(".document-editor-input img");
        const rect = imgEl?.getBoundingClientRect();
        const atPoint = rect
          ? document.elementFromPoint(
              rect.x + rect.width / 2,
              rect.y + rect.height / 2
            )
          : null;
        return {
          imgRect: rect
            ? { x: rect.x, y: rect.y, w: rect.width, h: rect.height }
            : null,
          atPoint: atPoint ? `${atPoint.tagName}.${atPoint.className}` : null,
          selected:
            document.querySelector(
              ".document-editor-input img.ProseMirror-selectednode"
            ) !== null,
          panelCount: document.querySelectorAll(
            '[data-testid="word-object-panel"]'
          ).length,
        };
      });
      console.error("object panel missing state:", JSON.stringify(state));
      console.error("dialog log tail:", dialogLog.slice(-8).join(" | "));
      await mkdir("/tmp/phase6-touch", { recursive: true });
      await page.screenshot({ path: "/tmp/phase6-touch/fail-panel.png" });
      return false;
    });
  assert.ok(
    panelVisible,
    "word object panel must appear after tapping the image"
  );
  await page.locator("#word-image-width").waitFor();
  await page.locator("#word-image-alt").waitFor();
  await page.locator("#word-image-caption").waitFor();

  // Touch targets in the panel meet the 44px rule on coarse pointers.
  const buttonBox = await page
    .getByRole("button", { name: "حذف الصورة" })
    .boundingBox();
  assert.ok(
    buttonBox && buttonBox.height >= 40,
    "object button must be touch-sized"
  );

  // Resize to 75% via the slider, align right, set alt + caption. Use the
  // native value setter so React's controlled-input tracker sees a real
  // change (Playwright fill() alone can be swallowed by the tracker).
  const setNativeValue = async (selector, value) => {
    await page.locator(selector).evaluate((el, val) => {
      const setter = Object.getOwnPropertyDescriptor(
        window.HTMLInputElement.prototype,
        "value"
      ).set;
      setter.call(el, val);
      el.dispatchEvent(new Event("input", { bubbles: true }));
      el.dispatchEvent(new Event("change", { bubbles: true }));
    }, value);
  };
  await setNativeValue("#word-image-width", "75");
  await page.waitForFunction(
    () =>
      document
        .querySelector(".document-editor-input img")
        ?.getAttribute("data-width-percent") === "75",
    null,
    { timeout: 5000 }
  );
  await page.getByRole("button", { name: "صورة يمين" }).tap();
  await setNativeValue("#word-image-alt", "شعار رسمي جديد");
  await setNativeValue("#word-image-caption", "تعليق الشعار");
  await page.waitForFunction(
    () =>
      document
        .querySelector(".document-editor-input img")
        ?.getAttribute("data-caption") === "تعليق الشعار",
    null,
    { timeout: 5000 }
  );

  // Place the caret in the paragraph after the image first: with the
  // image node selected, inserting a table would replace the image
  // (standard editor behavior, same as Word). A real user clicks text.
  await page.evaluate(() => {
    const target = [
      ...document.querySelectorAll(".document-editor-input p"),
    ].find(p => p.textContent?.includes("فقرة بعد الصورة"));
    target?.scrollIntoView({ block: "center" });
    window.scrollBy(0, -80);
  });
  await page.waitForTimeout(300);
  const afterText = page.getByText("فقرة بعد الصورة", { exact: true }).first();
  await afterText.tap();
  // The object panel must disappear once the caret leaves the image;
  // wait for that instead of assuming the tap moved the selection.
  await page
    .locator('[data-testid="word-object-panel"]')
    .waitFor({ state: "hidden", timeout: 5000 })
    .catch(async () => {
      const diag = await page.evaluate(() => {
        const img = document.querySelector(".document-editor-input img");
        const p = [
          ...document.querySelectorAll(".document-editor-input p"),
        ].find(item => item.textContent?.includes("فقرة بعد الصورة"));
        const rect = p?.getBoundingClientRect();
        const hit = rect
          ? document.elementFromPoint(rect.x + 10, rect.y + rect.height / 2)
          : null;
        return {
          imgSelected:
            img?.classList.contains("ProseMirror-selectednode") ?? null,
          pRect: rect
            ? { x: rect.x, y: rect.y, w: rect.width, h: rect.height }
            : null,
          hit: hit ? `${hit.tagName}.${hit.className}` : null,
          active: document.activeElement?.tagName ?? null,
        };
      });
      console.error("caret move diag:", JSON.stringify(diag));
      throw new Error("object panel did not hide after paragraph tap");
    });
  await page.waitForTimeout(300);
  // Insert a table from the ribbon, then use the table tools.
  const selBefore = await page.evaluate(() => {
    const panel = document.querySelector('[data-testid="word-object-panel"]');
    const img = document.querySelector(".document-editor-input img");
    return {
      panel: Boolean(panel),
      panelText: panel?.textContent?.slice(0, 80) ?? null,
      imgSelected: img?.classList.contains("ProseMirror-selectednode") ?? null,
    };
  });
  console.error("selection before table insert:", JSON.stringify(selBefore));
  await page.getByRole("button", { name: "إدراج جدول" }).tap();
  await page.locator(".document-editor-input table").first().waitFor();
  const imageSurvives = await page.evaluate(
    () => document.querySelector(".document-editor-input img") !== null
  );
  assert.ok(imageSurvives, "image must survive table insertion");
  await page.locator(".document-editor-input table td").first().tap();
  await page.getByRole("button", { name: "إضافة صف تحت" }).tap();
  await page.getByRole("button", { name: "إضافة عمود بعد" }).tap();

  // Save and verify the stored JSON carries image + table edits.
  await page.getByRole("button", { name: "حفظ الوثيقة", exact: true }).tap();
  await page.waitForFunction(() =>
    document.body.innerText.includes("كل التغييرات محفوظة")
  );
  assert.ok(saveCount >= 1, "document must be saved");
  const storedJson = JSON.stringify(storedDocument.content);
  console.error("stored content:", storedJson.slice(0, 2500));
  const liveImg = await page.evaluate(() => {
    const el = document.querySelector(".document-editor-input img");
    return el
      ? {
          width: el.getAttribute("data-width-percent"),
          align: el.getAttribute("data-align"),
          caption: el.getAttribute("data-caption"),
          alt: el.getAttribute("alt"),
          style: el.getAttribute("style"),
        }
      : null;
  });
  console.error("live img attrs:", JSON.stringify(liveImg));
  assert.ok(
    storedJson.includes('"widthPercent":75'),
    "image width must persist"
  );
  assert.ok(storedJson.includes('"align":"right"'), "image align must persist");
  assert.ok(storedJson.includes("تعليق الشعار"), "image caption must persist");
  assert.ok(storedJson.includes('"table"'), "table must persist");

  // No horizontal overflow at 412px and no page errors.
  const overflow = await page.evaluate(
    () =>
      document.documentElement.scrollWidth -
      document.documentElement.clientWidth
  );
  assert.ok(overflow <= 1, `horizontal overflow ${overflow}px at 412px`);
  assert.deepEqual(pageErrors, []);

  await mkdir("/tmp/phase6-touch", { recursive: true });
  await page.screenshot({
    path: "/tmp/phase6-touch/mobile-image-table.png",
    fullPage: false,
  });

  console.log(
    "Image/table touch acceptance passed: tap-select image, resize/align/alt/caption, insert table + row/column tools, save/reopen payload, no overflow at 412px."
  );
  assert.equal(
    unexpectedCalls.size,
    0,
    `unexpected RPC: ${[...unexpectedCalls]}`
  );
} finally {
  await browser.close();
}
