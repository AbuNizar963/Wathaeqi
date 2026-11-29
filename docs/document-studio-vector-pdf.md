# Document Studio vector PDF renderer

## Current state

An experimental browser-native print path exists in `client/src/features/document-studio/documentStudioVectorPrint.ts`. It clones the live A4 preview into the shared print root, synchronizes the print-only text twin with its textarea dimensions, removes editor-only controls, waits for fonts and images, and invokes Chromium's native print dialog. The clone overrides app-wide raster print rules that otherwise position the A4 root absolutely and suppress watermark copies after the first page.

The production print action remains the existing raster capture path. The experimental function is not connected to the production print dialog and is not a replacement. The current live Chromium/PDF.js acceptance run generates five portrait pages and confirms the header marker on pages 1–4 and the footer marker on pages 2–5; the footer is absent from page 1 and the header is absent from page 5. This is a blocking acceptance failure; PDF generation and passing unit tests do not establish correct pagination.

A native HTML table-group approach (`<thead>` / `<tfoot>`) was also exercised against the production-component harness. In the tested fixture, it did not reliably repeat the header across pages, so it was discarded and is not integrated. Do not weaken the per-page PDF.js assertions to make this experiment appear to pass.

The imported-DOCX converter is a separate server-side Chromium pipeline. Its CI integration fixture renders an actual DOCX containing Arabic paragraphs, a table, an embedded PNG, related header/footer parts, and an explicit page break. PDF.js verifies Arabic/table text, image presence, and header/footer text on both pages. This focused single-section fixture does not cover section-specific header/footer references, every image format, or complex multi-section pagination.

## Rendering contract

- Use Chromium's paged-media engine and native print pipeline; do not capture each page as a canvas.
- Preserve live DOM text nodes so Arabic shaping, selectable text, and search remain available.
- Apply A4 page size, orientation, and four independent additional print margins through `@page`.
- Existing platform page padding is converted into physical `@page` margins; the current implementation also reserves measured repeating-header/footer heights. This is an intended safeguard, not proof of successful repeat placement: the live PDF currently misses the footer on page 1 and the header on page 5.
- Keep RTL on the document content while the physical page/root coordinate system remains LTR.
- Wait for `document.fonts.ready` and decode every image before invoking print.
- Keep a strict allowlist for any HTML that enters a server-side renderer; never load arbitrary remote resources.
- Keep the existing raster renderer as fallback until the browser-generated PDF passes the acceptance matrix.

## Known layout constraints

The current preview is one tall A4-width element with visual page-break markers. It is not a sequence of physical page elements. The experimental renderer relies on Chromium's natural paged-media fragmentation; it does not yet perform semantic page composition or compare actual PDF page boundaries with the preview.

The watermark and frame are represented as preview layers spanning the long document. The vector clone removes preview-generated watermark copies after the first and uses fixed print layers intended to repeat on each printed sheet. For landscape output, it rotates the portrait frame drawing by 90 degrees inside a landscape viewBox instead of stretching the portrait SVG. A diagnostic variant placed the fixed sections at `top: 0` / `bottom: 0` and emitted both markers on all five portrait pages, but the header marker's PDF text baseline was around 561 pt on an 842 pt page, inside the reserved body area rather than the physical top margin; that variant was discarded. The accepted candidate therefore remains the negative-margin placement, whose live PDF still misses page-edge repeats. The current run stops at the missing footer on portrait page 1, before landscape, custom-margin, signature-placement, and print-root-cleanup PDF assertions run; those are not accepted as passing on this worktree.

A Vitest server-rendered component contract test exercises the actual Document Studio editor and print-only textarea twin, letterhead, watermark, frame, signature, and page footer. It checks component markers and unsupported-content detection, but it does not mount the full page in Chromium or validate physical page placement.

The live-DOM Chromium fixture (`scripts/document-studio-live-dom-smoke.mjs`) mounts production components in a Vite-served test harness and invokes the real `printDocumentStudioVectorDocument` function. It does not authenticate into or mount the complete `DocumentStudioPage` route, exercise live API data, or cover every rich-content shape. On the current worktree, it confirms that Chromium can produce a five-page portrait PDF, then PDF.js reports marker presence as `header: true, footer: false` on page 1; pages 2–4 contain both markers; page 5 contains only the footer. The test stops at the first missing per-page marker. The current run therefore does not validate the authenticated production route or establish successful header/footer repetition, landscape output, custom margins, cancellation, or print-root cleanup in the resulting PDF.

Legacy rich content may be represented by HTML strings and the editor's current fallback can show only extracted text. Even where output text remains selectable, that fallback is not proof of full formatting fidelity. The vector pipeline must preserve supported structured content or clearly report unsupported content rather than silently dropping tables, images, or formatting.

## Acceptance gate

Do not enable the vector renderer or remove the raster path until Chromium browser tests verify:

- a valid PDF file, expected page count, and extracted Arabic text;
- a full browser test of the authenticated `DocumentStudioPage` route with live API-backed documents and page-by-page physical placement (the current component-composition harness is an intermediate acceptance layer);
- correct narrow, normal, and custom per-side margins without stacking preview padding, plus independent landscape geometry and frame alignment for every supported frame style;
- repeating live letterhead and page-footer placement on the authenticated production route, including variable-height settings, while keeping the signature block one-time;
- long paragraphs, headings, structured tables, embedded images, watermark, and every supported frame style;
- cleanup, cancellation, and deterministic fallback on asset/render failures.

The imported-DOCX pipeline has a real Chromium/PDF.js CI check for Arabic paragraphs, table-cell text, an embedded PNG, and repeated header/footer content across a two-page single-section document. Section-specific header/footer references, additional image formats, and complex multi-section pagination remain unverified.
