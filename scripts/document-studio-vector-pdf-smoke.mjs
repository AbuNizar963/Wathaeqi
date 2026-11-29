import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";

const browser = await chromium.launch({ headless: true });

function normalizeExtractedPdfText(value) {
  const words = value
    .normalize("NFKC")
    .split(/\\s{2,}/)
    .map(word => {
      const compact = word.replace(/\\s+/g, "");
      return /[\\u0600-\\u06ff]/.test(compact)
        ? Array.from(compact).reverse().join("")
        : compact;
    });
  return words.reverse().join(" ");
}

try {
  const page = await browser.newPage();
  const html = [
    "<!doctype html>",
    '<html lang="ar" dir="rtl">',
    "<head>",
    '<meta charset="utf-8" />',
    "<style>",
    "@page { size: A4; margin: 12.7mm; }",
    "html, body { margin: 0; padding: 0; }",
    "body { color: #111827; font-family: Arial, sans-serif; direction: rtl; font-size: 12pt; }",
    ".document-page { position: relative; box-sizing: border-box; min-height: 250mm; break-after: page; page-break-after: always; overflow: hidden; }",
    ".document-page:last-child { break-after: auto; page-break-after: auto; }",
    ".document-letterhead { border-bottom: 1px solid #334155; padding-bottom: 4mm; margin-bottom: 8mm; }",
    ".document-watermark { position: absolute; inset: 40mm 0 auto; text-align: center; color: #e2e8f0; font-size: 28pt; z-index: -1; }",
    ".document-frame { position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; }",
    "table { width: 100%; border-collapse: collapse; margin: 6mm 0; }",
    "th, td { border: 1px solid #64748b; padding: 3mm; }",
    ".document-signature-block { margin-top: 12mm; break-inside: avoid; }",
    ".document-footer { margin-top: 10mm; border-top: 1px solid #94a3b8; padding-top: 3mm; }",
    ".document-editor-input, .document-studio-no-print { display: none !important; }",
    ".document-editor-print-copy { display: block !important; visibility: visible !important; white-space: pre-wrap; }",
    "</style>",
    "</head>",
    "<body>",
    '<main class="document-studio-vector-root">',
    ...[1, 2].flatMap(index => [
      '<section class="document-page">',
      '<svg class="document-frame" viewBox="0 0 794 1123" aria-hidden="true"><rect x="8" y="8" width="778" height="1107" fill="none" stroke="#64748b" stroke-width="2"/></svg>',
      '<div class="document-watermark" aria-hidden="true">علامة مائية وثائقي</div>',
      '<header class="document-letterhead"><strong>الجهة الرسمية — الترويسة</strong><span> رقم الوثيقة ١٢٣</span></header>',
      `<h1>الصفحة رقم ${index}</h1>`,
      index === 1
        ? "<p>هذا نص عربي قابل للتحديد والبحث داخل ملف PDF.</p>"
        : "<p>اختبار فواصل الصفحات وتدفق المستند باللغة العربية.</p>",
      '<table><thead><tr><th>الحقل</th><th>القيمة</th></tr></thead><tbody><tr><td>رقم الصفحة</td><td>' + index + '</td></tr><tr><td>الحالة</td><td>مكتمل</td></tr></tbody></table>',
      '<svg role="img" aria-label="رسم توضيحي متجهي" viewBox="0 0 80 24" width="80" height="24"><rect x="1" y="1" width="78" height="22" fill="none" stroke="#0f172a"/><path d="M5 12h70" stroke="#0f172a"/></svg>',
      '<div class="document-signature-block"><strong>التوقيع:</strong> المدير المختص</div>',
      '<footer class="document-footer">تذييل الوثيقة — صفحة ' + index + '</footer>',
      '<textarea class="document-editor-input">نص التحرير غير المطبوع</textarea>',
      '<div class="document-editor-print-copy" aria-hidden="true" style="display:none">نسخة النص المطبوعة</div>',
      '<div class="document-studio-no-print">عنصر واجهة لا يطبع</div>',
      "</section>",
    ]),
    "</main>",
    "</body>",
    "</html>",
  ].join("\\n");

  await page.setContent(html);
  const fixture = await page.evaluate(() => ({
    pages: document.querySelectorAll(".document-page").length,
    tables: document.querySelectorAll(".document-page table").length,
    frames: document.querySelectorAll(".document-page .document-frame").length,
    watermarks: document.querySelectorAll(".document-page .document-watermark").length,
    signatures: document.querySelectorAll(".document-page .document-signature-block").length,
    editorInputs: [...document.querySelectorAll(".document-editor-input")].every(
      element => getComputedStyle(element).display === "none"
    ),
    printCopies: [...document.querySelectorAll(".document-editor-print-copy")].every(
      element => getComputedStyle(element).display !== "none"
    ),
    noPrintControls: [...document.querySelectorAll(".document-studio-no-print")].every(
      element => getComputedStyle(element).display === "none"
    ),
  }));
  assert.deepEqual(fixture, {
    pages: 2,
    tables: 2,
    frames: 2,
    watermarks: 2,
    signatures: 2,
    editorInputs: true,
    printCopies: true,
    noPrintControls: true,
  });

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
    normalizedText[0].includes("الصفحة") &&
      normalizedText[0].includes("١") &&
      normalizedText[0].includes("التوقيع"),
    "Page one Arabic content, table, or signature text was not recoverable."
  );
  assert.ok(
    normalizedText[1].includes("الصفحة") &&
      normalizedText[1].includes("٢") &&
      normalizedText[1].includes("التذييل"),
    "Page-two Arabic content or footer text was not recoverable."
  );

  console.log(
    "Vector PDF fixture smoke test passed:",
    JSON.stringify({
      bytes: pdf.length,
      pages: document.numPages,
      fixture,
      extractedText: normalizedText,
    })
  );
} finally {
  await browser.close();
}
