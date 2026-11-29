# Document Studio vector PDF renderer

## Current state

An experimental browser-native print path now exists in `documentStudioVectorPrint.ts`. It clones the live A4 preview into the shared print root, synchronizes the print-only text twin with its textarea dimensions, removes editor-only controls, waits for fonts and images, and invokes Chromium's native print dialog. The clone overrides the app-wide raster print rules that otherwise absolutely position the A4 root and suppress watermark sheets after the first page. The browser can save that output as a vector PDF with selectable DOM text.

The production print action is still the original raster capture path. The experimental function is deliberately not connected to the print dialog and must not be treated as a finished replacement. A separate Chromium smoke fixture creates a real two-page A4 PDF and uses PDF.js to recover Arabic text after Unicode normalization and RTL glyph-order reconstruction.

The imported-DOCX converter is a separate server-side Chromium pipeline. Its CI integration fixture now renders an actual DOCX containing Arabic paragraphs and a table, then uses PDF.js to verify that the Arabic text and table-cell content survive in the generated PDF. This does not yet cover embedded images, section headers/footers, or multi-page DOCX pagination.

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

The watermark and frame are represented as preview layers spanning the long document. The vector clone now restores the full-height watermark/frame layers and keeps later watermark sheets visible, overriding the single-sheet raster print rules. Their actual per-page appearance and alignment still must be checked in a generated PDF. The print dialog can temporarily hide the letterhead and footer, but the signature is itself marked as a footer section. Therefore the current renderer does not yet repeat the letterhead or add a true repeating footer. Repeating those sections requires separating the signature from page-footer semantics and composing dedicated page templates.

Legacy rich content may be represented by HTML strings and the editor's current fallback can show only extracted text. Even where the output text remains selectable, that fallback is not proof of full formatting fidelity. The vector pipeline must preserve supported structured content or clearly report unsupported content rather than silently dropping tables, images, or formatting.

## Acceptance gate

Do not enable the vector renderer or remove the raster path until Chromium browser tests verify:
- a valid PDF file and expected page count (the isolated Chromium fixture currently passes this check);
- extracted Arabic text, order, and selectable/searchable content (the isolated fixture passes normalized text recovery; the live Document Studio DOM is not yet under this acceptance test);
- correct narrow, normal, and custom per-side margins;
- multi-page header/footer, watermark, and frame placement;
- long paragraphs, headings, tables, images, and signature blocks;
- cleanup, cancellation, and deterministic fallback on asset/render failures.

The imported-DOCX pipeline has a real Chromium/PDF.js CI check for Arabic paragraphs and table-cell text. Extend that separate coverage to embedded images, section headers/footers, and multi-page pagination before declaring DOCX fidelity complete.
