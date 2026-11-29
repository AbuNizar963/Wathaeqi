# Document Studio vector PDF renderer

## Current state

An experimental browser-native print path now exists in `documentStudioVectorPrint.ts`. It clones the live A4 preview into the shared print root, synchronizes the print-only text twin with its textarea dimensions, removes editor-only controls, waits for fonts and images, and invokes Chromium's native print dialog. The clone overrides the app-wide raster print rules that otherwise absolutely position the A4 root and suppress watermark sheets after the first page. The browser can save that output as a vector PDF with selectable DOM text.

The production print action is still the original raster capture path. The experimental function is deliberately not connected to the print dialog and must not be treated as a finished replacement. A separate Chromium smoke fixture creates a real two-page A4 PDF and uses PDF.js to recover Arabic text after Unicode normalization and RTL glyph-order reconstruction.

The imported-DOCX converter is a separate server-side Chromium pipeline. Its CI integration fixture renders an actual DOCX containing Arabic paragraphs, a table, an embedded PNG, related header/footer parts, and an explicit page break. PDF.js verifies Arabic/table text, image presence in the generated PDF, and header/footer text on both pages. This is a focused fixture, not coverage of every image format, section configuration, or complex multi-section document.

## Rendering contract

- Use Chromium's paged-media engine and native print pipeline; do not capture each page as a canvas.
- Preserve live DOM text nodes so Arabic shaping, selectable text, and search remain available.
- Apply A4 page size, orientation, and four independent additional print margins through `@page`.
- Existing platform page padding is retained from the preview clone by default.
- Keep RTL on the document content while the physical page/root coordinate system remains LTR.
- Wait for `document.fonts.ready` and decode every image before invoking print.
- Keep a strict allowlist for any HTML that enters a server-side renderer; never load arbitrary remote resources.
- Keep the existing raster renderer as fallback until the browser-generated PDF passes the acceptance matrix.

## Known layout constraints

The current preview is one tall A4-width element with visual page-break markers. It is not a sequence of physical page elements. The experimental renderer relies on Chromium's natural paged-media fragmentation of that clone; it does not yet perform semantic page composition or compare actual PDF page boundaries with the preview.

The watermark and frame are represented as preview layers spanning the long document. The vector clone removes preview-generated watermark copies after the first and uses fixed print layers so Chromium repeats the first watermark and frame on each printed sheet; the Chromium/PDF.js smoke test checks both pages for the watermark text and vector frame paths. This does not yet prove exact visual alignment for every frame style or real-world content height. The print dialog can temporarily hide the letterhead and footer. The signature now has its own `signature` print-section marker rather than sharing the `footer` marker, so future repeating page-footer composition cannot accidentally treat the signatory block as a repeating footer. The current renderer still does not repeat the letterhead or add a true repeating footer; those require dedicated page templates.

A Vitest server-rendered component contract test now exercises the actual Document Studio editor and its print-only textarea twin, letterhead, watermark, frame, signature, and page footer. It checks that the components emit the expected print classes and section markers. It does not mount the full page in Chromium or validate physical page placement.

Legacy rich content may be represented by HTML strings and the editor's current fallback can show only extracted text. Even where the output text remains selectable, that fallback is not proof of full formatting fidelity. The vector pipeline must preserve supported structured content or clearly report unsupported content rather than silently dropping tables, images, or formatting.

## Acceptance gate

Do not enable the vector renderer or remove the raster path until Chromium browser tests verify:
- a valid PDF file, expected page count, and extracted Arabic text (the isolated Chromium fixture currently passes normalized text recovery);
- a full browser test of the running Document Studio page and editor DOM, including physical page placement;
- correct narrow, normal, and custom per-side margins, plus independent landscape geometry;
- repeating live letterhead and page-footer placement without repeating the signature block;
- long paragraphs, headings, structured tables, embedded images, watermark, and every supported frame style;
- cleanup, cancellation, and deterministic fallback on asset/render failures.

The imported-DOCX pipeline has a real Chromium/PDF.js CI check for Arabic paragraphs and table-cell text. Extend that separate coverage to embedded images, section headers/footers, and multi-page pagination before declaring DOCX fidelity complete.
