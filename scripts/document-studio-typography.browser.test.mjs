import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";

const baseUrl = process.env.DOCUMENT_STUDIO_TEST_URL ?? "http://127.0.0.1:4174";
const origin = new URL(baseUrl).origin;
const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({
  viewport: { width: 1440, height: 1000 },
  serviceWorkers: "block",
});
const errors = [];

try {
  const page = await context.newPage();
  page.on("pageerror", error => errors.push(error.message));
  await page.addInitScript(() => {
    window.print = () => {};
  });
  await page.route("**/*", async route => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) {
      await route.abort();
      return;
    }
    if (route.request().isNavigationRequest() && url.pathname === "/") {
      await route.fulfill({
        contentType: "text/html",
        body: `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><script type="module">import RefreshRuntime from '/@react-refresh'; RefreshRuntime.injectIntoGlobalHook(window); window.$RefreshReg$=()=>{}; window.$RefreshSig$=()=>type=>type; window.__vite_plugin_react_preamble_installed__=true;</script></head><body></body></html>`,
      });
      return;
    }
    await route.continue();
  });
  await page.goto(baseUrl);
  await page.evaluate(async () => {
    await import("/src/index.css");
    const harness =
      await import("/src/features/document-studio/DocumentStudioPrintHarness.tsx");
    const root = document.createElement("div");
    document.body.append(root);
    harness.mountDocumentStudioPrintHarness(root);
  });
  await page.locator(".document-editor-input p").first().waitFor();
  await page.evaluate(() => document.fonts.ready);
  await page.evaluate(() => {
    const paragraph = text => ({
      type: "paragraph",
      content: [{ type: "text", text }],
    });
    window.__wathaeqiDocumentStudioHarnessSetContent({
      type: "doc",
      content: [
        {
          type: "heading",
          attrs: { level: 2 },
          content: [{ type: "text", text: "RICH_HEADING عنوان" }],
        },
        {
          type: "paragraph",
          attrs: { lineHeight: "loose" },
          content: [
            {
              type: "text",
              text: "RICH_BOLD نص عريض",
              marks: [{ type: "bold" }],
            },
            { type: "hardBreak" },
            { type: "text", text: "RICH_SECOND_LINE سطر ثانٍ" },
          ],
        },
        { type: "paragraph" },
        {
          type: "bulletList",
          content: [
            {
              type: "listItem",
              content: [paragraph("RICH_LIST_ONE عنصر أول")],
            },
            {
              type: "listItem",
              content: [paragraph("RICH_LIST_TWO عنصر ثانٍ")],
            },
          ],
        },
        {
          type: "orderedList",
          attrs: { start: 3 },
          content: [
            {
              type: "listItem",
              content: [paragraph("RICH_ORDERED_THREE عنصر ثالث")],
            },
          ],
        },
        paragraph("RICH_LAST آخر فقرة"),
      ],
    });
  });
  await page.locator('[data-document-structured-content="true"]').waitFor();
  await page.evaluate(() => {
    document.querySelector('[data-testid="document-serial"]').textContent =
      "SERIAL_MULTILINE\n" + "S".repeat(150);
    document.querySelector('[data-testid="document-date"]').textContent =
      "DATE_MULTILINE\nDATE_SECOND_LINE";
    document.querySelector(
      '[data-testid="document-recipient-line"]'
    ).textContent = "RECIPIENT_MULTILINE\n" + "إلى الجهة المستلمة ".repeat(12);
    document.querySelector(
      '[data-testid="document-signature-block"] p'
    ).textContent =
      "SIGNATURE_MULTILINE\nاسم تجريبي طويل يلتف ضمن مساحة التوقيع";
  });

  const measure = rootSelector =>
    page.evaluate(selector => {
      const root = document.querySelector(selector);
      const get = value => root.querySelector(value);
      const metrics = element => {
        const style = getComputedStyle(element);
        const rect = element.getBoundingClientRect();
        const font = Number.parseFloat(style.fontSize);
        const isHeading = element.classList.contains(
          "document-paragraph-heading"
        );
        return {
          font,
          gapFont: isHeading
            ? Number.parseFloat(
                getComputedStyle(element.parentElement).fontSize
              )
            : font,
          leading: Number.parseFloat(style.lineHeight),
          height: rect.height,
          marginTop: style.marginTop,
          marginBottom: style.marginBottom,
          isParagraph: element.matches("p, h1, h2, h3, h4, h5, h6"),
          isHeading,
        };
      };
      const serial = get('[data-testid="document-serial"]');
      const date = get('[data-testid="document-date"]');
      const recipient = get('[data-testid="document-recipient-line"]');
      const rich = get('[data-document-structured-content="true"]');
      const signature = get('[data-testid="document-signature-block"]');
      const richCopies = [
        ...root.querySelectorAll('[data-document-structured-content="true"]'),
      ];
      const richParagraphs = [
        ...root.querySelectorAll(
          '[data-document-structured-content="true"] :is(p,h1,h2,h3,h4,h5,h6)'
        ),
      ];
      const richHeadingIndex = richParagraphs.findIndex(element =>
        element.classList.contains("document-paragraph-heading")
      );
      const richHeading = richParagraphs[richHeadingIndex];
      const paragraphAfterHeading = richParagraphs[richHeadingIndex + 1];
      if (!richHeading || !paragraphAfterHeading) {
        throw new Error(
          "The rich heading and following paragraph are required."
        );
      }
      const gap = (first, second) =>
        second.getBoundingClientRect().top -
        first.getBoundingClientRect().bottom;
      return {
        serial: metrics(serial),
        date: metrics(date),
        recipient: metrics(recipient),
        headingToParagraphGap: gap(richHeading, paragraphAfterHeading),
        headingGapFont: metrics(richHeading).gapFont,
        richLast: metrics(richParagraphs.at(-1)),
        lines: [
          serial,
          date,
          recipient,
          ...root.querySelectorAll(
            '[data-document-structured-content="true"] :is(p,h2,ul,ol,li), [data-testid="document-signature-block"] p'
          ),
        ].map(metrics),
        headerHeight: get(".document-letterhead").getBoundingClientRect()
          .height,
        gaps: [
          gap(serial, date),
          gap(date, recipient),
          gap(recipient, rich),
          gap(richParagraphs.at(-1), signature),
        ],
        marked: Boolean(get("[data-document-structured-content] strong")),
        orderedStart: get("ol")?.start,
        listCount: root.querySelectorAll("li").length,
        richCopies: richCopies.length,
      };
    }, rootSelector);

  let headerHeight;
  for (const spacing of [1, 1.15, 1.5, 2, 2.5, 3]) {
    await page.evaluate(
      value => window.__wathaeqiDocumentStudioHarnessSetLineSpacing(value),
      spacing
    );
    await page.waitForFunction(
      value =>
        document.querySelector('[data-testid="document-body-flow"]').dataset
          .documentLineSpacing === String(value),
      spacing
    );
    await page.evaluate(
      () =>
        new Promise(resolve =>
          requestAnimationFrame(() => requestAnimationFrame(resolve))
        )
    );
    const preview = await measure(".document-a4-preview-page");
    headerHeight ??= preview.headerHeight;
    assert.ok(
      Math.abs(preview.headerHeight - headerHeight) < 0.1,
      "The header must remain independent."
    );
    assert.ok(
      preview.serial.height > preview.serial.leading * 2,
      "Long metadata must wrap."
    );
    assert.ok(
      preview.date.height >= preview.date.leading * 2 - 0.1,
      "Explicit metadata newlines must remain."
    );
    assert.ok(
      preview.recipient.height >= preview.recipient.leading * 3 - 0.1,
      "Recipients must support multiline wrapping."
    );
    await page.getByTestId("print-vector-document").click();
    await page.waitForFunction(
      () =>
        document.querySelector('[data-testid="vector-print-result"]')
          .textContent === "print-invoked"
    );
    const print = await measure("#wathaeqi-print-root");
    for (const state of [preview, print]) {
      for (const line of state.lines) {
        assert.ok(
          Math.abs(line.leading / line.font - spacing) < 0.001,
          `Wrong selected spacing ${spacing}: ${JSON.stringify(line)}`
        );
        assert.equal(line.marginTop, "0px");
        if (line.isParagraph) {
          const expectedParagraphGap = (spacing - 1) * line.gapFont;
          assert.ok(
            Math.abs(
              Number.parseFloat(line.marginBottom) - expectedParagraphGap
            ) < 0.2,
            `Wrong paragraph gap at ${spacing}: ${JSON.stringify(line)}`
          );
        }
      }
      assert.ok(
        state.gaps.every((gap, index) => {
          const previous = [
            state.serial,
            state.date,
            state.recipient,
            state.richLast,
          ][index];
          return Math.abs(gap - (spacing - 1) * previous.font) < 0.35;
        }),
        `Selected spacing must appear between document blocks at ${spacing}: ${JSON.stringify(state.gaps)}`
      );
      assert.ok(
        Math.abs(
          state.headingToParagraphGap - (spacing - 1) * state.headingGapFont
        ) < 0.35,
        `The title-to-first-paragraph gap must match the regular paragraph gap at ${spacing}: ${JSON.stringify({ headingGap: state.headingToParagraphGap, headingGapFont: state.headingGapFont })}`
      );
      assert.equal(state.marked, true);
      assert.equal(state.orderedStart, 3);
      assert.equal(state.listCount, 3);
    }
    assert.equal(
      print.richCopies,
      6,
      "PDF splitting must retain semantic blocks."
    );
    const bytes = await page.pdf({
      format: "A4",
      printBackground: true,
      preferCSSPageSize: true,
    });
    const loading = getDocument({
      data: new Uint8Array(bytes),
      useSystemFonts: true,
    });
    try {
      const pdf = await loading.promise;
      const items = [];
      for (let number = 1; number <= pdf.numPages; number += 1) {
        items.push(
          ...(await (await pdf.getPage(number)).getTextContent()).items.filter(
            item => "str" in item
          )
        );
      }
      const text = items.map(item => item.str).join(" ");
      for (const marker of [
        "SERIAL_MULTILINE",
        "DATE_MULTILINE",
        "RECIPIENT_MULTILINE",
        "SIGNATURE_MULTILINE",
        "RICH_BOLD",
        "RICH_LAST",
      ]) {
        assert.ok(
          text.includes(marker),
          `PDF must retain selectable marker ${marker} at ${spacing}.`
        );
      }
      const baselineDistance = (first, second) =>
        Math.abs(
          items.find(item => item.str.includes(first)).transform[5] -
            items.find(item => item.str.includes(second)).transform[5]
        );
      assert.ok(
        Math.abs(
          baselineDistance("DATE_MULTILINE", "DATE_SECOND_LINE") -
            baselineDistance("RICH_BOLD", "RICH_SECOND_LINE")
        ) < 1,
        `Metadata and body must share the same PDF baseline rhythm at ${spacing}; metadata=${baselineDistance("DATE_MULTILINE", "DATE_SECOND_LINE")}, body=${baselineDistance("RICH_BOLD", "RICH_SECOND_LINE")}.`
      );
    } finally {
      await loading.destroy();
    }
    await page.evaluate(() => window.dispatchEvent(new Event("afterprint")));
    console.log(
      `PASS multiline/rich typography and selectable PDF at spacing ${spacing}`
    );
  }
  assert.deepEqual(errors, []);
} finally {
  await context.close();
  await browser.close();
}
