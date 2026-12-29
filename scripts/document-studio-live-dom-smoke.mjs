import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { getDocument, OPS } from "pdfjs-dist/legacy/build/pdf.mjs";

const baseUrl = process.env.DOCUMENT_STUDIO_TEST_URL ?? "http://127.0.0.1:4174";
const executablePath = process.env.PLAYWRIGHT_EXECUTABLE_PATH;
const browser = await chromium.launch({
  headless: true,
  ...(executablePath ? { executablePath } : {}),
});
const context = await browser.newContext({ serviceWorkers: "block" });

function normalizeArabicPdfText(value) {
  return value
    .normalize("NFKC")
    .replace(/[\u200e\u200f\u202a-\u202e]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

try {
  const paginationProbe = await context.newPage();
  const probeParagraphs = Array.from(
    { length: 60 },
    (_, index) =>
      `<p>TABLE_BODY_MARKER ${index + 1}: فقرة اختبار عربية للطباعة.</p>`
  ).join("");
  await paginationProbe.setContent(`
    <!doctype html>
    <html lang="en">
      <head>
        <meta charset="utf-8" />
        <style>
          @page { size: A4 portrait; margin: 15mm 12mm; }
          html, body { margin: 0; padding: 0; }
          table { width: 100%; border-collapse: collapse; table-layout: fixed; }
          thead { display: table-header-group; }
          tfoot { display: table-footer-group; }
          th, td { padding: 0; border: 0; }
          tbody td { vertical-align: top; }
          p { margin: 0 0 8mm; line-height: 1.5; }
        </style>
      </head>
      <body>
        <table>
          <thead><tr><td>TABLE_REPEAT_HEADER</td></tr></thead>
          <tbody><tr><td>${probeParagraphs}</td></tr></tbody>
          <tfoot><tr><td>TABLE_REPEAT_FOOTER</td></tr></tfoot>
        </table>
      </body>
    </html>
  `);
  const probePdfBytes = await paginationProbe.pdf({
    format: "A4",
    printBackground: true,
    preferCSSPageSize: true,
  });
  const probeLoadingTask = getDocument({
    data: new Uint8Array(probePdfBytes),
    useSystemFonts: true,
  });
  const probePdf = await probeLoadingTask.promise;
  try {
    assert.ok(
      probePdf.numPages >= 3,
      "The table pagination probe must span at least three pages."
    );
    for (let pageNumber = 1; pageNumber <= probePdf.numPages; pageNumber++) {
      const pdfPage = await probePdf.getPage(pageNumber);
      const textContent = await pdfPage.getTextContent();
      const pageText = textContent.items
        .filter(item => "str" in item)
        .map(item => item.str)
        .join(" ");
      assert.match(
        pageText,
        /TABLE_REPEAT_HEADER/,
        `The table header group is missing from page ${pageNumber}.`
      );
      assert.match(
        pageText,
        /TABLE_REPEAT_FOOTER/,
        `The table footer group is missing from page ${pageNumber}.`
      );
    }
    console.log(
      "Table header/footer pagination probe passed:",
      JSON.stringify({ pages: probePdf.numPages })
    );
  } finally {
    await probeLoadingTask.destroy();
    await paginationProbe.close();
  }

  const page = await context.newPage();
  await page.addInitScript(() => {
    window.__wathaeqiPrintCalls = 0;
    window.__wathaeqiPrintRequests = 0;
    window.print = () => {
      window.__wathaeqiPrintCalls += 1;
    };
  });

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

  await page.route("**/slow-document-logo.svg", async route => {
    await new Promise(resolve => setTimeout(resolve, 500));
    await route.fulfill({
      status: 200,
      contentType: "image/svg+xml",
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="120" height="72" viewBox="0 0 120 72"><rect width="120" height="72" fill="#334155"/></svg>',
    });
  });

  await page.evaluate(async () => {
    await import("/src/index.css");
    const harness =
      await import("/src/features/document-studio/DocumentStudioPrintHarness.tsx");
    const container = document.createElement("div");
    container.id = "document-studio-live-print-test";
    document.body.append(container);
    harness.mountDocumentStudioPrintHarness(container);
  });

  await page.getByTestId("document-studio-live-print-harness").waitFor();
  await page.locator(".document-a4-preview-page").waitFor();
  await page.evaluate(() => document.fonts.ready);

  const spacingMeasurements = [];
  for (const spacing of [1, 1.15, 1.5, 2, 2.5, 3, 1, 2]) {
    await page.evaluate(value => {
      window.__wathaeqiDocumentStudioHarnessSetLineSpacing(value);
    }, spacing);
    await page.waitForFunction(value => {
      const body = document.querySelector('[data-testid="document-body-flow"]');
      return Number(body?.getAttribute("data-document-line-spacing")) === value;
    }, spacing);
    await page.evaluate(
      () =>
        new Promise(resolve =>
          requestAnimationFrame(() => requestAnimationFrame(resolve))
        )
    );
    const measured = await page.evaluate(() => {
      const paper = document.querySelector(".document-a4-preview-page");
      const get = selector => {
        const element = paper?.querySelector(selector);
        if (!(element instanceof HTMLElement))
          throw new Error(`Missing spacing fixture: ${selector}`);
        return element;
      };
      const header = get('[data-document-print-section="header"]');
      const metadata = get('[data-testid="document-letterhead-metadata"]');
      const serial = get('[data-testid="document-serial"]');
      const date = get('[data-testid="document-date"]');
      const recipient = get('[data-testid="document-recipient-line"]');
      const firstParagraph = get(".document-editor-input p");
      const signature = get('[data-testid="document-signature-block"]');
      const signatureLine = get('[data-testid="document-signature-block"] p');
      const ratio = element => {
        const style = getComputedStyle(element);
        return (
          Number.parseFloat(style.lineHeight) /
          Number.parseFloat(style.fontSize)
        );
      };
      const scale = paper.getBoundingClientRect().width / paper.offsetWidth;
      const gap = (first, second) =>
        (second.getBoundingClientRect().top -
          first.getBoundingClientRect().bottom) /
        scale;
      return {
        ratios: [
          metadata,
          serial,
          date,
          recipient,
          firstParagraph,
          signature,
          signatureLine,
        ].map(ratio),
        margins: [
          serial,
          date,
          recipient,
          firstParagraph,
          signature,
          signatureLine,
        ].map(element => {
          const style = getComputedStyle(element);
          return {
            tagName: element.tagName.toLowerCase(),
            fontSize: Number.parseFloat(style.fontSize),
            marginTop: Number.parseFloat(style.marginTop),
            marginBottom: Number.parseFloat(style.marginBottom),
          };
        }),
        recipientFontSize: Number.parseFloat(
          getComputedStyle(recipient).fontSize
        ),
        metadataRecipientGap: gap(metadata, recipient),
        recipientBodyGap: gap(recipient, firstParagraph),
        headerHeight: header.offsetHeight,
        headerLineHeight: getComputedStyle(header).lineHeight,
        wrappedBodyHeight:
          firstParagraph.nextElementSibling?.getBoundingClientRect().height /
          scale,
      };
    });
    assert.ok(
      measured.ratios.every(ratio => Math.abs(ratio - spacing) < 0.01),
      `Every section must use spacing ${spacing}: ${JSON.stringify(measured)}`
    );
    assert.ok(
      measured.margins.every(margin => {
        const expectedMarginBottom =
          margin.tagName === "p" ? (spacing - 1) * margin.fontSize : 0;
        return (
          Math.abs(margin.marginTop) < 0.01 &&
          Math.abs(margin.marginBottom - expectedMarginBottom) < 0.2
        );
      }),
      `Paragraph gaps must match spacing ${spacing} without duplicate leading: ${JSON.stringify(measured.margins)}`
    );
    assert.ok(
      Math.abs(measured.metadataRecipientGap) < 1,
      `Metadata/recipient boundary must not add fixed spacing: ${JSON.stringify(measured)}`
    );
    assert.ok(
      Math.abs(
        measured.recipientBodyGap - (spacing - 1) * measured.recipientFontSize
      ) < 0.35,
      `Recipient/body boundary must match the selected paragraph gap without extra leading: ${JSON.stringify(measured)}`
    );
    if (spacingMeasurements.length) {
      assert.equal(
        measured.headerHeight,
        spacingMeasurements[0].headerHeight,
        "Document spacing must never resize the letterhead above the divider."
      );
      assert.equal(
        measured.headerLineHeight,
        spacingMeasurements[0].headerLineHeight
      );
    }
    spacingMeasurements.push({ spacing, ...measured });
  }
  console.log(
    "Document line-spacing DOM acceptance passed:",
    JSON.stringify(spacingMeasurements)
  );

  const sourceBefore = await page.evaluate(() => {
    const source = document.querySelector(".document-a4-preview-page");
    const input = source?.querySelector(".document-editor-input");
    const header = source?.querySelector(
      '[data-document-print-section="header"]'
    );
    if (!(input instanceof HTMLElement) || !(header instanceof HTMLElement)) {
      throw new Error(
        "The live editor input or document header was not rendered."
      );
    }
    const headerStyle = getComputedStyle(header);
    const logoCell = header.querySelector(".document-letterhead__logo-cell");
    if (!logoCell) {
      throw new Error("The production logo cell is missing.");
    }
    return {
      inputDisplay: input.style.display,
      inputVisibility: input.style.visibility,
      pageDirection: getComputedStyle(source).direction,
      headerPaddingTop: headerStyle.paddingTop,
      headerPaddingBottom: headerStyle.paddingBottom,
      headerHeightPx: header.offsetHeight,
      logoCellHeightPx: logoCell.offsetHeight,
    };
  });

  await page.evaluate(() => {
    const header = document.querySelector(
      '[data-document-print-section="header"]'
    );
    if (!header) throw new Error("The repeating header fixture is missing.");
    const logoCell = header.querySelector(".document-letterhead__logo-cell");
    if (!logoCell) throw new Error("The production logo cell is missing.");
    const image = document.createElement("img");
    image.dataset.testid = "delayed-document-logo";
    image.alt = "Delayed logo fixture";
    image.style.width = "120px";
    image.style.height = "120px";
    logoCell.append(image);
  });
  const delayedImageRequest = page.waitForRequest(request =>
    request.url().endsWith("/slow-document-logo.svg")
  );
  const delayedImageResponse = page.waitForResponse(response =>
    response.url().endsWith("/slow-document-logo.svg")
  );
  await page.getByTestId("delayed-document-logo").evaluate(image => {
    image.src = "/slow-document-logo.svg";
  });
  await page.getByTestId("print-vector-document").click();
  await page.waitForFunction(() => window.__wathaeqiPrintRequests === 1, null, {
    timeout: 5_000,
  });
  await delayedImageRequest;
  assert.equal(
    await page.locator("#wathaeqi-print-root").count(),
    0,
    "The print root must not be created before header images finish loading."
  );
  await delayedImageResponse;
  const delayedLogoGeometry = await page.evaluate(() => {
    const header = document.querySelector(
      '[data-document-print-section="header"]'
    );
    const image = document.querySelector(
      '[data-testid="delayed-document-logo"]'
    );
    const logoCell = image?.closest(".document-letterhead__logo-cell");
    if (!header || !image || !logoCell) {
      throw new Error(
        "The delayed logo was not mounted in the production slot."
      );
    }
    return {
      headerHeightPx: header.offsetHeight,
      logoCellHeightPx: logoCell.offsetHeight,
      imageHeightPx: image.getBoundingClientRect().height,
      naturalHeightPx: image.naturalHeight,
      parentClassName: logoCell.className,
    };
  });
  assert.equal(delayedLogoGeometry.naturalHeightPx, 72);
  assert.equal(
    delayedLogoGeometry.parentClassName,
    "document-letterhead__cell document-letterhead__logo-cell"
  );
  assert.ok(
    Math.abs(
      delayedLogoGeometry.headerHeightPx - sourceBefore.headerHeightPx
    ) <= 1,
    `The production logo slot must not add a header row: before=${sourceBefore.headerHeightPx}px after=${delayedLogoGeometry.headerHeightPx}px.`
  );
  assert.equal(
    delayedLogoGeometry.logoCellHeightPx,
    sourceBefore.logoCellHeightPx
  );
  await page.waitForFunction(
    () => {
      const result = document.querySelector(
        '[data-testid="vector-print-result"]'
      )?.textContent;
      return result === "print-invoked" || result?.startsWith("error:");
    },
    null,
    { timeout: 20_000 }
  );
  const firstPrintResult = await page
    .getByTestId("vector-print-result")
    .innerText();
  assert.equal(
    firstPrintResult,
    "print-invoked",
    `Vector print setup failed: ${firstPrintResult}`
  );

  const printState = await page.evaluate(() => {
    const root = document.getElementById("wathaeqi-print-root");
    const clone = root?.querySelector(".document-studio-vector-root");
    const source = document.querySelector(".document-a4-preview-page");
    const sourceInput = source?.querySelector(".document-editor-input");
    const sourceHeader = source?.querySelector(
      '[data-document-print-section="header"]'
    );
    const printCopy = clone?.querySelector(".document-editor-print-copy");
    const repeatedHeader = root?.querySelector(
      '[data-document-print-repeat="header"]'
    );
    const repeatedFooter = root?.querySelector(
      '[data-document-print-repeat="footer"]'
    );
    if (!root || !clone || !(sourceInput instanceof HTMLElement)) {
      throw new Error("The production print clone was not attached correctly.");
    }
    const paginationTable = clone.querySelector(
      ".document-studio-vector-pagination-table"
    );
    const headerGroup = repeatedHeader?.closest("thead");
    const footerGroup = repeatedFooter?.closest("tfoot");
    return {
      printCalls: window.__wathaeqiPrintCalls,
      title: document.title,
      cloneText: root.textContent ?? "",
      hasLetterhead: Boolean(
        root.querySelector('[data-testid="document-letterhead-row"]')
      ),
      hasSignature: Boolean(
        clone.querySelector('[data-testid="document-signature-block"]')
      ),
      hasFooter: Boolean(
        root.querySelector('[data-testid="document-studio-live-footer"]')
      ),
      repeatingSectionsUseTableGroups:
        paginationTable instanceof HTMLTableElement &&
        headerGroup?.parentElement === paginationTable &&
        footerGroup?.parentElement === paginationTable,
      hasWatermark: Boolean(
        clone.querySelector(".document-watermark-layer .page-watermark")
      ),
      editorInputRemoved: !clone.querySelector(".document-editor-input"),
      printCopyVisible:
        printCopy instanceof HTMLElement &&
        getComputedStyle(printCopy).display !== "none" &&
        getComputedStyle(printCopy).visibility !== "hidden",
      sourceInputDisplay: sourceInput.style.display,
      sourceInputVisibility: sourceInput.style.visibility,
      sourcePageDirection: getComputedStyle(source).direction,
      sourceHeaderPaddingTop: sourceHeader
        ? getComputedStyle(sourceHeader).paddingTop
        : null,
      sourceHeaderPaddingBottom: sourceHeader
        ? getComputedStyle(sourceHeader).paddingBottom
        : null,
    };
  });

  assert.equal(printState.printCalls, 1, "The print action was not invoked.");
  assert.equal(printState.hasLetterhead, true);
  assert.equal(printState.hasSignature, true);
  assert.equal(printState.hasFooter, true);
  assert.equal(printState.repeatingSectionsUseTableGroups, true);
  assert.match(printState.cloneText, /REPEATING_HEADER_MARKER/);
  assert.match(printState.cloneText, /FOOTER_TEXT_MARKER/);
  assert.equal(printState.hasWatermark, true);
  assert.equal(printState.editorInputRemoved, true);
  assert.equal(printState.printCopyVisible, true);
  assert.equal(printState.sourceInputDisplay, sourceBefore.inputDisplay);
  assert.equal(printState.sourceInputVisibility, sourceBefore.inputVisibility);
  assert.equal(printState.sourcePageDirection, sourceBefore.pageDirection);
  assert.equal(
    printState.sourceHeaderPaddingTop,
    sourceBefore.headerPaddingTop
  );
  assert.equal(
    printState.sourceHeaderPaddingBottom,
    sourceBefore.headerPaddingBottom
  );
  assert.match(printState.cloneText, /اختبار واجهة استوديو الوثائق/);
  assert.match(printState.cloneText, /TEST-2026-001/);

  const measuredHeader = await page.evaluate(() => {
    const source = document.querySelector(".document-a4-preview-page");
    const header = source?.querySelector(
      '[data-document-print-section="header"]'
    );
    const image = source?.querySelector(
      '[data-testid="delayed-document-logo"]'
    );
    const printStyle = document.querySelector(
      'style[data-wathaeqi-print="true"]'
    );
    const pageMarginMatch = printStyle?.textContent?.match(
      /@page\s*\{[^}]*margin:\s*([\d.]+)mm(?:\s+([\d.]+)mm)?(?:\s+([\d.]+)mm)?(?:\s+([\d.]+)mm)?/
    );
    const pageMarginValues = pageMarginMatch
      ?.slice(1)
      .filter(value => value !== undefined)
      .map(Number);
    if (!header || !image || !printStyle || !pageMarginValues?.length) {
      throw new Error(
        `Unable to measure the final repeating-header fixture: ${JSON.stringify(
          {
            hasHeader: Boolean(header),
            hasLogo: Boolean(image),
            hasPrintStyle: Boolean(printStyle),
            pageRule: pageMarginMatch?.[0] ?? null,
            printStyleStart: printStyle?.textContent?.slice(0, 240) ?? null,
          }
        )}`
      );
    }
    const printHeader = document.querySelector(
      '#wathaeqi-print-root thead [data-document-print-repeat="header"]'
    );
    const printFooter = document.querySelector(
      '#wathaeqi-print-root tfoot [data-document-print-repeat="footer"]'
    );
    if (!printHeader || !printFooter) {
      throw new Error(
        "The repeated table header/footer groups were not created."
      );
    }
    return {
      headerHeightPx: header.offsetHeight,
      paginationHeaderHeightPx: printHeader.offsetHeight,
      paginationFooterHeightPx: printFooter.offsetHeight,
      imageNaturalHeight: image.naturalHeight,
      topMarginMm: pageMarginValues[0],
      bottomMarginMm:
        pageMarginValues.length >= 3
          ? pageMarginValues[2]
          : pageMarginValues[0],
      previewPaddingTopMm:
        (Number.parseFloat(getComputedStyle(source).paddingTop) * 25.4) / 96,
    };
  });
  assert.ok(measuredHeader.imageNaturalHeight > 0);
  assert.ok(
    measuredHeader.topMarginMm >= 0 &&
      measuredHeader.topMarginMm <= measuredHeader.previewPaddingTopMm + 0.5,
    `Invalid repeating-header page margin: ${JSON.stringify(measuredHeader)}`
  );
  const printablePageHeightMm =
    297 - measuredHeader.topMarginMm - measuredHeader.bottomMarginMm;
  const repeatedHeaderHeightMm =
    (measuredHeader.paginationHeaderHeightPx * 25.4) / 96;
  assert.ok(
    repeatedHeaderHeightMm < printablePageHeightMm / 4,
    `The repeating header must fit within one quarter of the printable page: ${JSON.stringify(measuredHeader)}`
  );
  assert.ok(measuredHeader.paginationHeaderHeightPx > 0);
  assert.ok(
    Math.abs(measuredHeader.headerHeightPx - sourceBefore.headerHeightPx) <= 1,
    `Preparing the repeated header must not mutate the source header height: ${JSON.stringify({ sourceBefore, measuredHeader })}`
  );
  assert.ok(measuredHeader.paginationFooterHeightPx > 0);
  console.log(
    "Live header measurements:",
    JSON.stringify(
      {
        sourceHeaderBeforeLogoPx: sourceBefore.headerHeightPx,
        sourceHeaderAfterLogoPx: delayedLogoGeometry.headerHeightPx,
        sourceLogoCellPx: delayedLogoGeometry.logoCellHeightPx,
        loadedLogoNaturalPx: delayedLogoGeometry.naturalHeightPx,
        repeatedHeaderPx: measuredHeader.paginationHeaderHeightPx,
        repeatedHeaderMm: repeatedHeaderHeightMm,
        repeatLimitMm: printablePageHeightMm / 4,
        pageMarginsMm: {
          top: measuredHeader.topMarginMm,
          bottom: measuredHeader.bottomMarginMm,
        },
      },
      null,
      2
    )
  );

  await page.emulateMedia({ media: "print" });
  const repeatedLayout = await page.evaluate(() => {
    const root = document.getElementById("wathaeqi-print-root");
    return ["header", "footer"].map(section => {
      const element = root?.querySelector(
        `[data-document-print-repeat="${section}"]`
      );
      const sourceSection = document.querySelector(
        `[data-document-print-section="${section}"]`
      );
      if (!(element instanceof HTMLElement)) {
        return { section, missing: true };
      }
      const style = getComputedStyle(element);
      const rect = element.getBoundingClientRect();
      const groupElement = element.closest("thead") ?? element.closest("tfoot");
      const groupRow = groupElement?.querySelector(":scope > tr");
      const groupBreakInside = groupElement
        ? getComputedStyle(groupElement).breakInside
        : null;
      const groupRowBreakInside = groupRow
        ? getComputedStyle(groupRow).breakInside
        : null;
      const group = element.closest("thead")
        ? "thead"
        : element.closest("tfoot")
          ? "tfoot"
          : null;
      return {
        section,
        expectedSectionFontFamily: sourceSection
          ? getComputedStyle(sourceSection).fontFamily
          : "",
        position: style.position,
        breakInside: style.breakInside,
        groupDisplay: groupElement
          ? getComputedStyle(groupElement).display
          : null,
        groupBreakInside,
        groupRowBreakInside,
        direction: style.direction,
        fontFamily: style.fontFamily,
        group,
        top: style.top,
        bottom: style.bottom,
        left: style.left,
        width: style.width,
        height: style.height,
        rect: {
          top: rect.top,
          bottom: rect.bottom,
          left: rect.left,
          right: rect.right,
        },
      };
    });
  });
  const printLayout = await page.evaluate(() => {
    const printRoot = document.getElementById("wathaeqi-print-root");
    const table = printRoot?.querySelector(
      ".document-studio-vector-pagination-table"
    );
    const bodyRow = table?.querySelector(":scope > tbody > tr");
    return {
      rootWidth: printRoot?.getBoundingClientRect().width ?? 0,
      tableDisplay: table ? getComputedStyle(table).display : null,
      bodyRowBreakInside: bodyRow
        ? getComputedStyle(bodyRow).breakInside
        : null,
    };
  });
  const firstBodyRowHeight = await page.evaluate(() => {
    const row = document.querySelector(
      ".document-studio-vector-pagination-table > tbody > tr"
    );
    return row?.getBoundingClientRect().height ?? 0;
  });
  console.log("Live first body row height:", firstBodyRowHeight);
  const printRootWidth = printLayout.rootWidth;
  console.log(
    "Live repeated section computed print layout:",
    JSON.stringify({ printRootWidth, repeatedLayout })
  );
  assert.ok(printRootWidth > 0, "Print root must have a measurable page width");
  assert.equal(printLayout.tableDisplay, "table");
  assert.equal(printLayout.bodyRowBreakInside, "avoid");
  for (const section of repeatedLayout) {
    assert.equal(
      section.missing,
      undefined,
      `Repeated ${section.section} must exist`
    );
    assert.equal(
      section.position,
      "static",
      `Repeated ${section.section} must remain in table flow`
    );
    assert.equal(
      section.group,
      section.section === "header" ? "thead" : "tfoot",
      `Repeated ${section.section} must use the matching table group`
    );
    assert.equal(
      section.groupDisplay,
      section.section === "header" ? "table-header-group" : "table-footer-group"
    );
    assert.equal(
      section.groupBreakInside,
      "avoid",
      `Repeated ${section.section} group must remain unbroken for Chromium pagination.`
    );
    assert.equal(
      section.groupRowBreakInside,
      "avoid",
      `Repeated ${section.section} row must remain eligible for repeated pagination.`
    );
    assert.equal(
      section.direction,
      "rtl",
      `Repeated ${section.section} must preserve RTL direction`
    );
    const expectedFont = section.expectedSectionFontFamily
      ?.split(",", 1)[0]
      ?.trim()
      .replace(/^['"]|['"]$/g, "");
    assert.ok(
      expectedFont && section.fontFamily?.includes(expectedFont),
      `Repeated ${section.section} must preserve the document font family: expected=${expectedFont} actual=${section.fontFamily}`
    );
    assert.ok(
      Number.parseFloat(section.width ?? "0") <= printRootWidth + 1,
      `Repeated ${section.section} must not exceed the physical page width`
    );
  }
  const pdfBytes = await page.pdf({
    format: "A4",
    printBackground: true,
    preferCSSPageSize: true,
  });
  const loadingTask = getDocument({
    data: new Uint8Array(pdfBytes),
    useSystemFonts: true,
  });
  const pdf = await loadingTask.promise;
  try {
    assert.ok(pdf.numPages >= 2, "The live document did not paginate.");
    assert.ok(
      pdf.numPages <= 20,
      `The 52-paragraph acceptance fixture expanded to an unreasonable ${pdf.numPages} pages; check split paragraph sizing.`
    );
    const extractedPages = [];
    const pageGeometry = [];
    for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
      const pdfPage = await pdf.getPage(pageNumber);
      const viewport = pdfPage.getViewport({ scale: 1 });
      const textContent = await pdfPage.getTextContent();
      const textItems = textContent.items.filter(
        item => "str" in item && item.str.trim().length > 0
      );

      assert.ok(
        Math.abs(viewport.width - 595.28) < 1.5 &&
          Math.abs(viewport.height - 841.89) < 1.5,
        `Page ${pageNumber} is not A4 portrait: ${viewport.width} x ${viewport.height} pt.`
      );

      const outOfBoundsText = textItems
        .map(item => {
          const x = item.transform[4];
          const y = item.transform[5];
          const left = Math.min(x, x + item.width);
          const right = Math.max(x, x + item.width);
          const bottom = y - item.height * 0.2;
          const top = y + item.height * 0.85;
          return {
            text: item.str,
            left,
            right,
            bottom,
            top,
          };
        })
        .filter(
          item =>
            item.left < -6 ||
            item.right > viewport.width + 6 ||
            item.bottom < -6 ||
            item.top > viewport.height + 6
        );

      assert.deepEqual(
        outOfBoundsText,
        [],
        `Page ${pageNumber} contains text positioned outside its A4 page bounds.`
      );

      pageGeometry.push({
        pageNumber,
        widthPt: viewport.width,
        heightPt: viewport.height,
        textItems: textItems.length,
        repeatedSectionText: textItems
          .filter(item =>
            /REPEATING_HEADER_MARKER|FOOTER_TEXT_MARKER/.test(item.str)
          )
          .map(item => ({
            text: item.str,
            x: item.transform[4],
            y: item.transform[5],
          })),
      });
      extractedPages.push(
        normalizeArabicPdfText(textItems.map(item => item.str).join(" "))
      );
    }

    console.log(
      "Live repeating header/footer PDF coordinates:",
      JSON.stringify(pageGeometry)
    );
    const allText = extractedPages.join(" ");
    assert.ok(
      /TEST-2026-001/.test(allText),
      "The document identifier is missing from the PDF."
    );
    assert.ok(
      /FOOTER_TEXT_MARKER/.test(allText),
      "The footer marker is missing from the PDF."
    );
    assert.ok(
      /REPEATING_HEADER_MARKER/.test(allText),
      "The header marker is missing from the PDF."
    );
    assert.ok(
      /LIVE_BODY_MARKER/.test(allText),
      "The body marker is missing from the PDF."
    );
    const pageMarkers = extractedPages.map((pageText, index) => ({
      page: index + 1,
      header: /REPEATING_HEADER_MARKER/.test(pageText),
      footer: /FOOTER_TEXT_MARKER/.test(pageText),
    }));
    for (const markers of pageMarkers) {
      assert.ok(
        markers.header,
        `Repeating header is missing from PDF page ${markers.page}; extracted page markers: ${JSON.stringify(pageMarkers)}`
      );
      assert.ok(
        markers.footer,
        `Repeating footer is missing from PDF page ${markers.page}; extracted page markers: ${JSON.stringify(pageMarkers)}`
      );
    }
    const signatureOccurrences = extractedPages.reduce(
      (count, pageText) =>
        count + (pageText.match(/SIGNATURE_NAME_MARKER/g) ?? []).length,
      0
    );
    assert.equal(
      signatureOccurrences,
      1,
      "The signatory block must remain in its document position and must not repeat on every page."
    );
    assert.ok(
      extractedPages.some(text =>
        /SIGNATURE_NAME_MARKER|SIGNATURE_ROLE_MARKER/.test(text)
      ),
      "The signature text was not preserved in PDF text extraction."
    );

    console.log("Live Document Studio DOM print smoke test passed.");
    console.log(
      JSON.stringify(
        {
          pages: pdf.numPages,
          pageGeometry,
          printCalls: printState.printCalls,
          hasLetterhead: printState.hasLetterhead,
          hasSignature: printState.hasSignature,
          hasFooter: printState.hasFooter,
          hasWatermark: printState.hasWatermark,
          editorInputRemoved: printState.editorInputRemoved,
          printCopyVisible: printState.printCopyVisible,
          extractedTextCharacters: allText.length,
        },
        null,
        2
      )
    );
  } finally {
    await loadingTask.destroy();
  }

  await page.evaluate(() => {
    window.dispatchEvent(new Event("afterprint"));
  });
  assert.equal(
    await page.locator("#wathaeqi-print-root").count(),
    0,
    "The print root was not cleaned up after printing."
  );

  await page.emulateMedia({ media: "screen" });
  await page.getByTestId("print-vector-document-landscape").click();
  await page.waitForFunction(() => window.__wathaeqiPrintRequests === 2, null, {
    timeout: 5_000,
  });
  try {
    await page.waitForFunction(
      () =>
        window.__wathaeqiPrintCalls === 2 ||
        document
          .querySelector('[data-testid="vector-print-result"]')
          ?.textContent?.startsWith("error:"),
      null,
      { timeout: 20_000 }
    );
  } catch (error) {
    const diagnostic = await page.evaluate(() => ({
      printCalls: window.__wathaeqiPrintCalls,
      printRequests: window.__wathaeqiPrintRequests,
      result: document.querySelector('[data-testid="vector-print-result"]')
        ?.textContent,
      printRootPresent: Boolean(document.getElementById("wathaeqi-print-root")),
      printRootInvoked: document
        .getElementById("wathaeqi-print-root")
        ?.getAttribute("data-print-invoked"),
      fontStatus: document.fonts.status,
      pendingImages: Array.from(document.images)
        .filter(image => !image.complete)
        .map(image => image.currentSrc || image.src),
    }));
    throw new Error(
      [
        "Landscape print did not reach the browser print call:",
        JSON.stringify(diagnostic),
        error instanceof Error ? error.message : String(error),
      ].join(" ")
    );
  }

  const landscapeState = await page.evaluate(() => {
    const root = document.getElementById("wathaeqi-print-root");
    const clone = root?.querySelector(".document-studio-vector-root");
    const frame = clone?.querySelector("svg[data-document-frame]");
    const group = frame?.querySelector(
      ":scope > g[data-document-frame-landscape]"
    );
    const logoCell = clone?.querySelector(".document-letterhead__logo-cell");
    const logoRow = clone?.querySelector(".document-letterhead__row");
    const repeatedHeader = root?.querySelector(
      '[data-document-print-repeat="header"]'
    );
    const printStyle = document.querySelector(
      'style[data-wathaeqi-print="true"]'
    );
    return {
      printCalls: window.__wathaeqiPrintCalls,
      logoCellWidth: logoCell ? getComputedStyle(logoCell).width : null,
      logoRowHeight: logoRow ? getComputedStyle(logoRow).minHeight : null,
      repeatedHeaderHeightPx: repeatedHeader?.offsetHeight ?? null,
      pageRule: printStyle?.textContent?.match(/@page\s*\{[^}]+\}/)?.[0] ?? "",
      result: document.querySelector('[data-testid="vector-print-result"]')
        ?.textContent,
      hasFrame: Boolean(frame),
      frameViewBox: frame?.getAttribute("viewBox"),
      frameTransform: group?.getAttribute("transform"),
    };
  });
  assert.equal(
    landscapeState.result,
    "print-invoked",
    `Landscape vector print failed: ${landscapeState.result}`
  );
  assert.equal(landscapeState.printCalls, 2);
  assert.equal(landscapeState.hasFrame, true);
  assert.equal(
    landscapeState.logoCellWidth,
    "120px",
    "A repeatable landscape header must keep its configured logo size when padding reduction is sufficient."
  );
  assert.equal(landscapeState.logoRowHeight, "120px");
  const landscapePageMarginMatch = landscapeState.pageRule.match(
    /margin:\s*([\d.]+)mm(?:\s+([\d.]+)mm)?(?:\s+([\d.]+)mm)?(?:\s+([\d.]+)mm)?/
  );
  const landscapePageMarginValues = landscapePageMarginMatch
    ?.slice(1)
    .filter(value => value !== undefined)
    .map(Number);
  assert.ok(
    landscapePageMarginValues?.length,
    `The landscape @page margin rule was not generated: ${landscapeState.pageRule}`
  );
  const landscapeRepeatLimitMm =
    (210 -
      landscapePageMarginValues[0] -
      (landscapePageMarginValues.length >= 3
        ? landscapePageMarginValues[2]
        : landscapePageMarginValues[0]) -
      0.5) /
    4;
  const landscapeRepeatedHeaderMm =
    (landscapeState.repeatedHeaderHeightPx * 25.4) / 96;
  assert.ok(
    landscapeRepeatedHeaderMm <= landscapeRepeatLimitMm,
    `The landscape repeated header exceeds its quarter-page limit: ${JSON.stringify({ landscapeState, landscapeRepeatLimitMm, landscapeRepeatedHeaderMm })}`
  );
  assert.equal(landscapeState.frameViewBox, "0 0 1123 794");
  assert.equal(landscapeState.frameTransform, "translate(1123 0) rotate(90)");

  await page.emulateMedia({ media: "print" });
  const landscapePdfBytes = await page.pdf({
    format: "A4",
    printBackground: true,
    preferCSSPageSize: true,
  });
  const landscapeLoadingTask = getDocument({
    data: new Uint8Array(landscapePdfBytes),
    useSystemFonts: true,
  });
  const landscapePdf = await landscapeLoadingTask.promise;
  try {
    assert.ok(
      landscapePdf.numPages >= 2,
      "The live landscape document did not paginate."
    );
    const landscapePages = [];
    const landscapePageGeometry = [];
    for (
      let pageNumber = 1;
      pageNumber <= landscapePdf.numPages;
      pageNumber += 1
    ) {
      const pdfPage = await landscapePdf.getPage(pageNumber);
      const viewport = pdfPage.getViewport({ scale: 1 });
      assert.ok(
        Math.abs(viewport.width - 841.89) < 1.5 &&
          Math.abs(viewport.height - 595.28) < 1.5,
        `Page ${pageNumber} is not A4 landscape: ${viewport.width} x ${viewport.height} pt.`
      );
      const textContent = await pdfPage.getTextContent();
      const textItems = textContent.items.filter(
        item => "str" in item && item.str.trim().length > 0
      );
      const outOfBoundsText = textItems
        .map(item => {
          const x = item.transform[4];
          const y = item.transform[5];
          return {
            text: item.str,
            left: Math.min(x, x + item.width),
            right: Math.max(x, x + item.width),
            bottom: y - item.height * 0.2,
            top: y + item.height * 0.85,
          };
        })
        .filter(
          item =>
            item.left < -6 ||
            item.right > viewport.width + 6 ||
            item.bottom < -6 ||
            item.top > viewport.height + 6
        );
      assert.deepEqual(
        outOfBoundsText,
        [],
        `Landscape page ${pageNumber} contains text outside its A4 page bounds.`
      );

      const operatorList = await pdfPage.getOperatorList();
      const hasVectorFramePath =
        operatorList.fnArray.includes(OPS.constructPath) ||
        operatorList.fnArray.includes(OPS.stroke);
      assert.equal(
        hasVectorFramePath,
        true,
        `Landscape page ${pageNumber} is missing vector frame drawing operations.`
      );

      landscapePageGeometry.push({
        pageNumber,
        widthPt: viewport.width,
        heightPt: viewport.height,
        textItems: textItems.length,
        hasVectorFramePath,
      });
      landscapePages.push(
        normalizeArabicPdfText(textItems.map(item => item.str).join(" "))
      );
    }
    const landscapeText = landscapePages.join(" ");
    assert.match(landscapeText, /TEST-2026-001/);
    assert.match(landscapeText, /LIVE_BODY_MARKER/);

    const landscapePageMarkers = landscapePages.map((pageText, index) => ({
      page: index + 1,
      header: /REPEATING_HEADER_MARKER/.test(pageText),
      footer: /FOOTER_TEXT_MARKER/.test(pageText),
    }));
    for (const markers of landscapePageMarkers) {
      assert.ok(
        markers.header,
        `Repeating header is missing from landscape PDF page ${markers.page}; extracted page markers: ${JSON.stringify(landscapePageMarkers)}`
      );
      assert.ok(
        markers.footer,
        `Repeating footer is missing from landscape PDF page ${markers.page}; extracted page markers: ${JSON.stringify(landscapePageMarkers)}`
      );
    }
    const landscapeSignatureOccurrences = landscapePages.reduce(
      (count, pageText) =>
        count + (pageText.match(/SIGNATURE_NAME_MARKER/g) ?? []).length,
      0
    );
    assert.equal(
      landscapeSignatureOccurrences,
      1,
      "The landscape signatory block must appear exactly once."
    );

    console.log(
      JSON.stringify(
        {
          landscapePages: landscapePdf.numPages,
          pageWidthPt: 841.89,
          pageHeightPt: 595.28,
          pageGeometry: landscapePageGeometry,
          frameViewBox: landscapeState.frameViewBox,
          frameTransform: landscapeState.frameTransform,
          extractedTextCharacters: landscapeText.length,
        },
        null,
        2
      )
    );
  } finally {
    await landscapeLoadingTask.destroy();
  }

  await page.evaluate(() => {
    window.dispatchEvent(new Event("afterprint"));
  });
  assert.equal(
    await page.locator("#wathaeqi-print-root").count(),
    0,
    "The landscape print root was not cleaned up after printing."
  );

  await page.emulateMedia({ media: "screen" });
  await page.getByTestId("print-vector-document-custom-margins").click();
  await page.waitForFunction(() => window.__wathaeqiPrintRequests === 3, null, {
    timeout: 5_000,
  });
  try {
    await page.waitForFunction(
      () =>
        window.__wathaeqiPrintCalls === 3 ||
        document
          .querySelector('[data-testid="vector-print-result"]')
          ?.textContent?.startsWith("error:"),
      null,
      { timeout: 20_000 }
    );
  } catch (error) {
    const diagnostic = await page.evaluate(() => ({
      printCalls: window.__wathaeqiPrintCalls,
      printRequests: window.__wathaeqiPrintRequests,
      result: document.querySelector('[data-testid="vector-print-result"]')
        ?.textContent,
      printRootPresent: Boolean(document.getElementById("wathaeqi-print-root")),
    }));
    throw new Error(
      [
        "Custom-margin print did not reach the browser print call:",
        JSON.stringify(diagnostic),
        error instanceof Error ? error.message : String(error),
      ].join(" ")
    );
  }

  const customMarginState = await page.evaluate(() => {
    const root = document.getElementById("wathaeqi-print-root");
    const clone = root?.querySelector(".document-studio-vector-root");
    const style = Array.from(document.querySelectorAll("style")).find(
      node =>
        node.textContent?.includes("@page") &&
        node.textContent.includes(".document-studio-vector-root")
    );
    return {
      printCalls: window.__wathaeqiPrintCalls,
      result: document.querySelector('[data-testid="vector-print-result"]')
        ?.textContent,
      clonePadding: clone instanceof HTMLElement ? clone.style.padding : null,
      pageRule: style?.textContent?.match(/@page\s*\{[^}]+\}/)?.[0] ?? "",
    };
  });
  assert.equal(
    customMarginState.result,
    "print-invoked",
    `Custom-margin vector print failed before invoking print: ${customMarginState.result}`
  );
  assert.equal(customMarginState.printCalls, 3);
  assert.equal(customMarginState.clonePadding, "0mm");
  const marginValues = customMarginState.pageRule.match(
    /margin:\s*([\d.]+)mm\s+([\d.]+)mm\s+([\d.]+)mm\s+([\d.]+)mm/
  );
  assert.ok(marginValues, "The custom @page margin rule was not generated.");
  assert.ok(
    Number(marginValues[1]) >= 20,
    `Top margin must reserve the requested 20 mm plus the repeated header; actual rule: ${customMarginState.pageRule}`
  );
  assert.equal(Number(marginValues[2]), 15);
  assert.ok(
    Number(marginValues[3]) >= 18,
    "Bottom margin must reserve the footer."
  );
  assert.equal(Number(marginValues[4]), 25);

  await page.emulateMedia({ media: "print" });
  const customMarginPdfBytes = await page.pdf({
    format: "A4",
    printBackground: true,
    preferCSSPageSize: true,
  });
  const customMarginLoadingTask = getDocument({
    data: new Uint8Array(customMarginPdfBytes),
    useSystemFonts: true,
  });
  const customMarginPdf = await customMarginLoadingTask.promise;
  try {
    assert.ok(customMarginPdf.numPages >= 2);
    const marginPoints = {
      top: (20 * 72) / 25.4,
      right: (15 * 72) / 25.4,
      bottom: (18 * 72) / 25.4,
      left: (25 * 72) / 25.4,
    };
    const geometry = [];
    for (
      let pageNumber = 1;
      pageNumber <= customMarginPdf.numPages;
      pageNumber += 1
    ) {
      const pdfPage = await customMarginPdf.getPage(pageNumber);
      const viewport = pdfPage.getViewport({ scale: 1 });
      assert.ok(
        Math.abs(viewport.width - 595.28) < 1.5 &&
          Math.abs(viewport.height - 841.89) < 1.5,
        `Custom-margin page ${pageNumber} is not A4 portrait.`
      );
      const textContent = await pdfPage.getTextContent();
      const items = textContent.items.filter(
        item => "str" in item && item.str.trim().length > 0
      );
      // PDF.js exposes zero-width bidi/control markers as text items too;
      // they have no painted extent and must not count as visible page overflow.
      const bounds = items
        .filter(item => item.width > 0)
        .map(item => ({
          left: Math.min(item.transform[4], item.transform[4] + item.width),
          right: Math.max(item.transform[4], item.transform[4] + item.width),
          bottom: item.transform[5] - item.height * 0.2,
          top: item.transform[5] + item.height * 0.85,
        }));
      const tolerance = 8;
      const outsideMargins = bounds.filter(
        item =>
          item.left < marginPoints.left - tolerance ||
          item.right > viewport.width - marginPoints.right + tolerance ||
          item.bottom < marginPoints.bottom - tolerance ||
          item.top > viewport.height - marginPoints.top + tolerance
      );
      assert.deepEqual(
        outsideMargins,
        [],
        `Custom-margin page ${pageNumber} contains text outside its configured printable area.`
      );
      geometry.push({
        pageNumber,
        widthPt: viewport.width,
        heightPt: viewport.height,
        textItems: items.length,
      });
    }
    const extracted = [];
    for (
      let pageNumber = 1;
      pageNumber <= customMarginPdf.numPages;
      pageNumber += 1
    ) {
      const pdfPage = await customMarginPdf.getPage(pageNumber);
      const content = await pdfPage.getTextContent();
      extracted.push(
        normalizeArabicPdfText(
          content.items
            .filter(item => "str" in item)
            .map(item => item.str)
            .join(" ")
        )
      );
    }
    const customMarginText = extracted.join(" ");
    assert.match(customMarginText, /TEST-2026-001/);
    assert.match(customMarginText, /LIVE_BODY_MARKER/);
    console.log(
      "Live custom-margin PDF acceptance passed:",
      JSON.stringify({
        marginsMm: { top: 20, right: 15, bottom: 18, left: 25 },
        previewPadding: customMarginState.clonePadding,
        pages: customMarginPdf.numPages,
        geometry,
        extractedTextCharacters: customMarginText.length,
      })
    );
  } finally {
    await customMarginLoadingTask.destroy();
  }

  await page.evaluate(() => {
    window.dispatchEvent(new Event("afterprint"));
  });
  assert.equal(
    await page.locator("#wathaeqi-print-root").count(),
    0,
    "The custom-margin print root was not cleaned up after printing."
  );
} finally {
  await context.close();
  await browser.close();
}
