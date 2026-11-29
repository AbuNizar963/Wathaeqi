# Document Studio vector PDF renderer

## Current state

The production print action still uses the existing raster capture path. The vector CSS module is an isolated foundation and is not wired into the user interface.

## Rendering contract

- Use Chromium's paged-media engine and `page.pdf()` or the browser's native print pipeline; do not capture each page as a canvas.
- Preserve live DOM text nodes so Arabic shaping, selectable text, and search remain available in the PDF.
- Apply A4 page size, orientation, and four independent margins through `@page`.
- Keep RTL on the document content while the physical page/root coordinate system remains LTR.
- Wait for `document.fonts.ready` and decode every image before PDF generation.
- Keep a strict allowlist for any HTML that enters a server-side renderer; never load arbitrary remote resources.
- Keep the existing raster renderer as fallback until the browser-generated PDF passes the acceptance matrix.

## Known layout constraints

The current preview is one tall A4-width element with visual page-break markers. It is not a sequence of physical page elements. The watermark and frame are also currently represented as continuous preview layers. The print dialog can temporarily hide the letterhead and footer, but the signature is itself marked as a footer section. Therefore these elements cannot simply be cloned into fixed repeating page headers/footers without first separating their semantics.

Legacy rich content may be represented by HTML strings and the editor's current fallback can show only extracted text. The vector pipeline must preserve supported structured content or clearly report unsupported content rather than silently dropping tables, images, or formatting.

## Acceptance gate

Do not enable the vector renderer or remove the raster path until Chromium browser tests verify:
- a valid PDF file and expected page count;
- extracted Arabic text, order, and selectable/searchable content;
- correct narrow, normal, and custom per-side margins;
- multi-page header/footer, watermark, and frame placement;
- long paragraphs, headings, tables, images, and signature blocks;
- cleanup, cancellation, and deterministic fallback on asset/render failures.
