import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";

const browser = await chromium.launch({ headless: true });

function normalizeExtractedPdfText(value) {
  const words = value
    .normalize("NFKC")
    .split(/\s{2,}/)
    .map(word => {
      const compact = word.replace(/\s+/g, "");
      return /[\u0600-\u06ff]/.test(compact)
        ? Array.from(compact).reverse().join("")
        : compact;
    });
  return words.reverse().join(" ");
}

try {
  const page = await browser.newPage();
  await page.setContent(\`
    <!doctype html>
    <html lang="ar" dir="rtl">
      <head>
        <meta charset="utf-8" />
        <style>
          @page { size: A4; margin: 12.7mm; }
          html, body { margin: 0; padding: 0; }
          body {
            color: #111827;
            font-family: Arial, sans-serif;
            direction: rtl;
            font-size: 16pt;
          }
          .document-page {
            min-height: 250mm;
            break-after: page;
            page-break-after: always;
          }
          .document-page:last-child {
            break-after: auto;
            page-break-after: auto;
          }
        </style>
      </head>
      <body>
        <main>
          <section class="document-page">
            <h1>وثائقي اختبار PDF المتجهي</h1>
            <p>هذا نص عربي قابل للتحديد والبحث داخل ملف PDF.</p>
          </section>
          <section class="document-page">
            <h2>الصفحة الثانية</h2>
            <p>اختبار فواصل الصفحات وتدفق المستند.</p>
          </section>
        </main>
      </body>
    </html>
  \`);

  const pdf = await page.pdf({
    format: "A4",
    printBackground: true,
    preferCSSPageSize: true,
  });

  assert.equal(pdf.subarray(0, 5).toString("ascii"), "%PDF-");
  const document = await getDocument({
    data: new Uint8Array(pdf),
    useSystemFonts: true,
  }).promise;

  assert.equal(document.numPages, 2, "Expected exactly two A4 pages.");

  const extracted = [];
  for (let pageNumber = 1; pageNumber <= document.numPages; pageNumber++) {
    const pdfPage = await document.getPage(pageNumber);
    const textContent = await pdfPage.getTextContent();
    extracted.push(textContent.items.map(item => item.str).join(" "));
  }

  const normalizedText = extracted.map(normalizeExtractedPdfText);
  console.log("Normalized PDF page text:", JSON.stringify(normalizedText));

  assert.ok(
    normalizedText[0].includes("وثائقي") &&
      normalizedText[0].includes("المتجهي"),
    "Arabic text was not recoverable from page one."
  );
  assert.ok(
    normalizedText[1].includes("الثانية"),
    "Page-two Arabic text was not recoverable."
  );

  console.log(
    "Vector PDF smoke test passed:",
    JSON.stringify({
      bytes: pdf.length,
      pages: document.numPages,
      extractedText: normalizedText,
    })
  );
} finally {
  await browser.close();
}
