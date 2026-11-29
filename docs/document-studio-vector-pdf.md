# Document Studio vector PDF renderer

## Current state

An experimental browser-native print path exists in `client/src/features/document-studio/documentStudioVectorPrint.ts`. It clones the live A4 preview into the shared print root, synchronizes the print-only text twin with its textarea dimensions, removes editor-only controls, waits for fonts and images, and invokes Chromium's native print pipeline. The clone overrides app-wide raster print rules that otherwise position the A4 root absolutely and suppress watermark copies after the first page.

The production print action remains the existing raster capture path. The experimental function is not connected to the production print dialog and is not a replacement. The live Chromium/PDF.js acceptance harness now passes its tested portrait, landscape, and custom-margin cases on the current branch. Portrait PDF: 9 A4 pages; landscape PDF: 14 A4-landscape pages. PDF.js confirms searchable/extractable text and repeated header/footer markers, and confirms that the frame is a vector path on every tested landscape page. The custom-margin run passes with top/right/bottom/left margins of 20/15/18/25 mm and produces 9 portrait pages.

The delayed-image fixture now matches the production letterhead structure: the image is inside `.document-letterhead__logo-cell` (120×120 px), not an extra row in the header. The previous fixture structure artificially increased header height and caused a valid padding-capacity failure. Landscape acceptance also checks the conditional compaction contract: when reducing vertical header padding is sufficient to fit Chromium's repeated-header limit, the 120 px logo remains unchanged; the test verifies the measured repeated header fits within the computed quarter-page limit. The renderer may compact the cloned logo to 48 px only if the required height reduction exceeds available vertical padding.

A native HTML table-group approach (`<thead>` / `<tfoot>`) was exercised against the production-component harness but did not reliably repeat the header in that fixture; it is not integrated. Do not weaken the per-page PDF.js assertions to make that experiment appear to pass.

The imported-DOCX converter is a separate server-side Chromium pipeline. Its CI integration fixture renders an actual DOCX containing Arabic paragraphs, a table, an embedded PNG, related header/footer parts, and an explicit page break. PDF.js verifies Arabic/table text, image presence, and header/footer text on both pages. This focused single-section fixture does not cover section-specific header/footer references, every image format, or complex multi-section pagination.

## Rendering contract

- Use Chromium's paged-media engine and native print pipeline; do not capture each page as a canvas.
- Preserve live DOM text nodes so Arabic shaping, selectable text, and search remain available.
- Apply A4 page size, orientation, and four independent additional print margins through `@page`.
- Convert existing platform page padding into physical `@page` margins and reserve measured repeating-header/footer heights. Before shrinking the cloned logo, reduce header vertical padding only as much as needed; compact the logo only when available padding cannot satisfy the repeated-header bound.
- Keep RTL on document content while the physical page/root coordinate system remains LTR.
- Wait for `document.fonts.ready` and decode every image before invoking print.
- Keep a strict allowlist for any HTML that enters a server-side renderer; never load arbitrary remote resources.
- Keep the existing raster renderer as fallback; this experimental path is not connected to the production print action.

## Known layout constraints

The current preview is one tall A4-width element with visual page-break markers, not a sequence of physical page elements. The experimental renderer relies on Chromium's natural paged-media fragmentation; it does not yet perform semantic page composition or compare every actual PDF page boundary with the preview.

The watermark and frame are represented as preview layers spanning the long document. The vector clone removes preview-generated watermark copies after the first and uses fixed print layers intended to repeat on each printed sheet. For landscape output, it rotates the portrait frame drawing by 90 degrees inside a landscape viewBox instead of stretching the portrait SVG. The smoke test verifies frame paths, PDF geometry, repeated text markers, text extraction, and the tested margin values; it does not establish pixel-perfect visual equivalence for every frame style or every document shape.

The Vitest server-rendered component contract test exercises the actual Document Studio editor and print-only textarea twin, letterhead, watermark, frame, signature, and page footer. It checks component markers and unsupported-content detection, but it does not mount the full page in Chromium or validate physical page placement.

The live-DOM Chromium fixture (`scripts/document-studio-live-dom-smoke.mjs`) mounts production components in a Vite-served harness and invokes the real `printDocumentStudioVectorDocument` function. It does not authenticate into or mount the complete `DocumentStudioPage` route, exercise live API data, cover every rich-content shape, or prove cancellation behavior in an authenticated session. The live smoke result is an acceptance result for this controlled component harness, not for all production documents.

Legacy rich content may be represented by HTML strings and the editor's fallback can show only extracted text. Selectable output text is not proof of full formatting fidelity. The vector pipeline must preserve supported structured content or clearly report unsupported content rather than silently dropping tables, images, or formatting.

## Acceptance gate

Do not enable the vector renderer or remove the raster path until the following are verified at the appropriate production level:

- a valid PDF file, expected page count, and extracted Arabic text;
- a full browser test of the authenticated `DocumentStudioPage` route with live API-backed documents and page-by-page physical placement (the component-composition harness is an intermediate acceptance layer and its tested paths currently pass);
- narrow, normal, and custom per-side margins without stacking preview padding, plus independent landscape geometry and frame alignment for every supported frame style;
- repeating live letterhead and page-footer placement on the authenticated production route, including variable-height settings, while keeping the signature block one-time;
- long paragraphs, headings, structured tables, embedded images, watermark, and every supported frame style;
- cleanup, cancellation, and deterministic fallback on asset/render failures.

The imported-DOCX pipeline has a real Chromium/PDF.js CI check for Arabic paragraphs, table-cell text, an embedded PNG, and repeated header/footer content across a two-page single-section document. Section-specific header/footer references, additional image formats, and complex multi-section pagination remain unverified.
