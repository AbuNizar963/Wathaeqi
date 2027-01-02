import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright-core";
import superjson from "superjson";

const baseUrl = process.env.DOCUMENT_STUDIO_TEST_URL ?? "http://127.0.0.1:4174";
const origin = new URL(baseUrl).origin;
const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({
  serviceWorkers: "block",
  viewport: { width: 390, height: 844 },
});
const contentLines = [
  "أمر مهمة",
  "الجهة: إدارة الدوريات",
  "تفاصيل الدورية: جولة تفقدية ضمن القطاع المحدد",
  ...Array.from(
    { length: 6 },
    (_, index) => `الشرطي ${index + 1}: اسم تجريبي ${index + 1}`
  ),
  "الآلية: سيارة الدورية رقم 123",
  "ساعة البداية: 08:00",
  "ساعة النهاية: 16:00",
];
let storedDocument = {
  id: "mission-order-test",
  ownerId: "local-test-owner",
  organizationId: "local-test-organization",
  templateId: "mission-template",
  templateRevision: 1,
  templateFieldsSnapshot: contentLines.slice(2).map((label, index) => ({
    key: `mission_${index}`,
    label: label.split(":")[0],
    type: "text",
    required: false,
  })),
  documentTypography: null,
  title: "أمر مهمة",
  category: "administrative",
  subject: "123/2026",
  content: {
    type: "doc",
    content: contentLines.map(text => ({
      type: "paragraph",
      content: [{ type: "text", text }],
    })),
  },
  fieldValues: { document_recipient_line: "إلى إدارة الدوريات" },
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
    if (!localStorage.getItem("theme")) {
      localStorage.setItem("theme", "dark");
    }
  });
  const page = await context.newPage();
  page.on("pageerror", error => pageErrors.push(error.message));
  await page.route("**/*", async route => {
    const url = new URL(route.request().url());
    if (url.pathname.startsWith("/api/trpc/")) {
      assert.equal(url.origin, origin, "Test RPC must stay local.");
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

  const editUrl = `${baseUrl}/documents?document=mission-order-test&edit=1`;
  await page.goto(editUrl, { waitUntil: "networkidle" });
  await page
    .getByRole("button", { name: "حفظ الوثيقة", exact: true })
    .waitFor();
  await page.locator(".document-editor-input").waitFor();
  await page.evaluate(() => document.fonts.ready);
  assert.equal(
    await page
      .locator("html")
      .evaluate(node => node.classList.contains("dark")),
    true
  );
  assert.equal(
    await page
      .getByRole("button", { name: "حذف الوثيقة", exact: true })
      .isVisible(),
    false
  );

  const customization = page.getByRole("switch", {
    name: "تخصيص التنسيق",
  });
  await customization.waitFor();
  assert.equal(await page.locator("#document-line-spacing").count(), 0);
  await customization.click();
  await page.locator("#document-line-spacing").selectOption("2");
  await page
    .getByRole("button", { name: "رمادي داكن #2B2B2B", exact: true })
    .click();
  assert.ok(
    (await page.locator("output").allTextContents()).includes("#2B2B2B")
  );
  await page.getByRole("button", { name: "حفظ الوثيقة", exact: true }).click();
  await page.waitForFunction(() =>
    document.body.innerText.includes("كل التغييرات محفوظة")
  );
  assert.equal(saveCount, 1);
  assert.equal(storedDocument.documentTypography.documentLineSpacing, 2);
  assert.equal(
    storedDocument.documentTypography.documentFontColor.toUpperCase(),
    "#2B2B2B"
  );
  assert.ok(JSON.stringify(storedDocument.content).includes("الشرطي 6"));
  await page.reload({ waitUntil: "networkidle" });
  assert.equal(await page.locator("#document-line-spacing").inputValue(), "2");

  const themeCases = [
    { preference: "light", systemColor: "light", isDark: false },
    { preference: "dark", systemColor: "light", isDark: true },
    { preference: "system", systemColor: "light", isDark: false },
    { preference: "system", systemColor: "dark", isDark: true },
  ];
  const viewportWidths = [
    320, 360, 390, 430, 768, 1024, 1280, 1440, 1920, 2560,
  ];

  for (const themeCase of themeCases) {
    await page.emulateMedia({ colorScheme: themeCase.systemColor });
    await page.evaluate(preference => {
      window.localStorage.setItem("theme", preference);
    }, themeCase.preference);
    await page.reload({ waitUntil: "networkidle" });
    await page.waitForFunction(
      isDark => document.documentElement.classList.contains("dark") === isDark,
      themeCase.isDark
    );

    for (const width of viewportWidths) {
      await page.setViewportSize({ width, height: 900 });
      await page.waitForTimeout(100);
      const layout = await page.evaluate(() => {
        const workspace = document.querySelector(
          ".document-studio-workspace-grid"
        );
        const editor = workspace?.querySelector(".document-studio-editor-main");
        return {
          width: window.innerWidth,
          scrollWidth: document.documentElement.scrollWidth,
          bodyWidth: document.body.scrollWidth,
          workspaceWidth: workspace?.getBoundingClientRect().width ?? 0,
          editorWidth: editor?.getBoundingClientRect().width ?? 0,
          fields: Array.from(
            document.querySelectorAll(
              ".document-edit-section input:not([type=date]), .document-edit-section select"
            )
          ).map(node => ({
            left: node.getBoundingClientRect().left,
            right: node.getBoundingClientRect().right,
          })),
        };
      });
      assert.ok(
        layout.scrollWidth <= width + 1 && layout.bodyWidth <= width + 1,
        `Horizontal overflow at ${width}px in ${themeCase.preference}/${themeCase.systemColor}: ${JSON.stringify(layout)}`
      );
      assert.ok(
        layout.fields.every(
          field => field.left >= -1 && field.right <= width + 1
        ),
        `A form field extends outside ${width}px in ${themeCase.preference}/${themeCase.systemColor}.`
      );
      if (width >= 1025) {
        assert.ok(
          layout.editorWidth >= layout.workspaceWidth - 1,
          `A single-document editor must use the full workspace at ${width}px in ${themeCase.preference}/${themeCase.systemColor}: ${JSON.stringify(layout)}`
        );
      }
    }
  }
  await page.setViewportSize({ width: 390, height: 844 });
  const paper = page.locator(".document-a4-preview-page");
  assert.equal(
    await paper.locator("button, [role=switch]").count(),
    0,
    "Editor controls must stay outside the printable A4 content."
  );
  const recipientGap = await paper.evaluate(node => {
    const recipient = node.querySelector(
      '[data-testid="document-recipient-line"]'
    );
    const paragraph = node.querySelector(".document-editor-input p");
    const scale = node.getBoundingClientRect().width / node.offsetWidth;
    const lineSpacing = Number(
      node
        .querySelector('[data-testid="document-body-flow"]')
        .getAttribute("data-document-line-spacing")
    );
    const recipientFontSize = Number.parseFloat(
      getComputedStyle(recipient).fontSize
    );
    return (
      (paragraph.getBoundingClientRect().top -
        recipient.getBoundingClientRect().bottom) /
        scale -
      (lineSpacing - 1) * recipientFontSize
    );
  });
  assert.ok(
    Math.abs(recipientGap) < 1,
    `The recipient/body gap must match the selected paragraph spacing without an extra toolbar gap (difference: ${recipientGap.toFixed(2)} CSS px).`
  );
  assert.equal(
    await page
      .locator(".document-edit-color-value output")
      .evaluate(node => getComputedStyle(node).whiteSpace),
    "nowrap"
  );
  for (const line of contentLines)
    assert.ok(
      (await paper.innerText()).includes(line),
      `Missing mission content: ${line}`
    );
  // Word toolbar must visibly respond: alignment, lists, font size, color,
  // undo/redo and clear-formatting all change the live editor DOM.
  const firstBodyParagraph = page
    .locator(".document-editor-input p")
    .filter({ hasText: contentLines[0] })
    .first();
  await firstBodyParagraph.click();
  await page.keyboard.press("Home");
  // ProseMirror reports the caret on selection update; give it a beat so
  // the toolbar targets the clicked paragraph before formatting.
  await page.waitForTimeout(500);
  await page.getByRole("button", { name: "توسيط", exact: true }).click();
  await page.waitForTimeout(500);
  assert.equal(
    await firstBodyParagraph.evaluate(node => getComputedStyle(node).textAlign),
    "center",
    "Center alignment button must center the active paragraph."
  );
  await page
    .getByRole("button", { name: "محاذاة لليمين", exact: true })
    .click();
  assert.equal(
    await firstBodyParagraph.evaluate(node => getComputedStyle(node).textAlign),
    "right",
    "Right alignment button must right-align the active paragraph."
  );
  await page.getByRole("button", { name: "قائمة نقطية", exact: true }).click();
  assert.equal(
    await firstBodyParagraph.evaluate(node =>
      node.getAttribute("data-list-kind")
    ),
    "bullet",
    "Bullet list button must mark the active paragraph as a list item."
  );
  await page.getByRole("button", { name: "قائمة مرقمة", exact: true }).click();
  assert.equal(
    await firstBodyParagraph.evaluate(node =>
      node.getAttribute("data-list-kind")
    ),
    "ordered",
    "Numbered list button must mark the active paragraph as numbered."
  );
  await page.locator("#word-font-size-select").selectOption("20");
  assert.equal(
    await firstBodyParagraph.evaluate(node =>
      node.getAttribute("data-font-size-pt")
    ),
    "20",
    "Font size control must set the paragraph font size."
  );
  await page
    .getByRole("button", { name: "لون أحمر داكن", exact: true })
    .click();
  assert.equal(
    await firstBodyParagraph.evaluate(node => {
      const style = getComputedStyle(node).color;
      return style === "rgb(127, 29, 29)" ? "rgb(127, 29, 29)" : style;
    }),
    "rgb(127, 29, 29)",
    "Quick color button must color the active paragraph."
  );
  await page
    .getByRole("button", { name: "إزالة تنسيق الفقرة", exact: true })
    .click();
  assert.equal(
    await firstBodyParagraph.evaluate(node =>
      node.getAttribute("data-list-kind")
    ),
    null,
    "Clear paragraph formatting must remove list and font overrides."
  );
  // Each toolbar format is its own history step, so a single undo must
  // restore exactly the formatting that clear-paragraph just removed.
  await page.getByRole("button", { name: "تراجع", exact: true }).click();
  await page.waitForTimeout(600);
  assert.equal(
    await firstBodyParagraph.evaluate(node =>
      node.getAttribute("data-list-kind")
    ),
    "ordered",
    "Undo must restore the cleared paragraph formatting."
  );
  // Per-document signer fields must override the platform signature live,
  // and clearing them must fall back to the platform default.
  const signatureBlock = page.locator(
    '[data-testid="document-signature-block"]'
  );
  const defaultSignatureText = await signatureBlock.innerText();
  await page.locator("#document-signer-rank").fill("عميد");
  await page.locator("#document-signer-name").fill("سارة أحمد");
  await page.locator("#document-signer-role").fill("مدير إدارة الشؤون");
  await page.waitForTimeout(400);
  const customSignatureText = await signatureBlock.innerText();
  assert.ok(
    customSignatureText.includes("عميد سارة أحمد"),
    `Custom signer name must appear in the signature block: ${customSignatureText}`
  );
  assert.ok(
    customSignatureText.includes("مدير إدارة الشؤون"),
    `Custom signer role must appear in the signature block: ${customSignatureText}`
  );
  assert.ok(
    customSignatureText.indexOf("عميد سارة أحمد") <
      customSignatureText.indexOf("مدير إدارة الشؤون"),
    "Signer name must render above the signer role."
  );
  await page.locator("#document-signer-rank").fill("");
  await page.locator("#document-signer-name").fill("");
  await page.locator("#document-signer-role").fill("");
  await page.waitForTimeout(400);
  assert.equal(
    await signatureBlock.innerText(),
    defaultSignatureText,
    "Clearing signer fields must restore the platform default signature."
  );
  await page
    .getByRole("button", { name: "معاينة الوثيقة", exact: true })
    .click();
  await page.locator('[data-testid="document-preview-actions"]').waitFor();
  assert.equal(
    await page
      .locator(".document-edit-actions")
      .evaluate(node => getComputedStyle(node).display),
    "none",
    "Preview mode must hide the edit-only header actions."
  );
  assert.equal(
    await page
      .locator(".document-edit-sections")
      .evaluate(node => getComputedStyle(node).display),
    "none",
    "Preview mode must hide the edit-only form sections."
  );
  assert.equal(
    await page
      .getByRole("button", { name: "حفظ الوثيقة", exact: true })
      .isVisible(),
    false
  );
  assert.equal(
    await page.locator('[data-testid="document-preview-actions"]').isVisible(),
    true,
    "Preview actions below the document must stay visible."
  );
  await page
    .getByRole("button", { name: "تكبير المعاينة", exact: true })
    .click();
  const zoomedWidth = await page.evaluate(
    () => document.documentElement.scrollWidth
  );
  assert.ok(
    zoomedWidth <= 391,
    "Zoom must scroll inside the preview, not widen the document."
  );
  await page
    .getByRole("button", { name: "تصغير المعاينة", exact: true })
    .click();
  await page
    .getByRole("button", { name: "ملء الشاشة", exact: true })
    .last()
    .click();
  await page.keyboard.press("Escape");
  assert.equal(
    await page
      .getByRole("button", { name: "إنهاء ملء الشاشة", exact: true })
      .count(),
    0
  );
  assert.equal(
    pageErrors.length,
    0,
    `Browser errors: ${pageErrors.join("; ")}`
  );
  assert.deepEqual(
    [...unexpectedCalls],
    [],
    "Every RPC used by the screen must have an explicit local fixture."
  );
  const artifactDirectory = process.env.DOCUMENT_STUDIO_ARTIFACT_DIR;
  if (artifactDirectory) {
    await mkdir(artifactDirectory, { recursive: true });
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
    await page.locator(".document-edit-actions").scrollIntoViewIfNeeded();
    await page.screenshot({
      path: `${artifactDirectory}/mission-order-mobile-dark.png`,
      fullPage: true,
    });
    await page.screenshot({
      path: `${artifactDirectory}/mission-order-mobile-screen.png`,
    });
  }
  console.log(
    "Document editor browser acceptance passed: light/dark/system themes (including both system colors), ten viewport widths (320–2560px), full-width desktop editor, no horizontal overflow, customization, live color, save/reopen, complete mission content, zoom and fullscreen."
  );
} finally {
  await context.close();
  await browser.close();
}
