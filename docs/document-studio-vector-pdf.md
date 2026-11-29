# Document Studio vector PDF renderer

## Current state

An experimental browser-native print path now exists in `documentStudioVectorPrint.ts`. It clones the live A4 preview into the shared print root, synchronizes the print-only text twin with its textarea dimensions, removes editor-only controls, waits for fonts and images, and invokes Chromium's native print dialog. The clone overrides the app-wide raster print rules that otherwise absolutely position the A4 root and suppress watermark sheets after the first page. The browser can save that output as a vector PDF with selectable DOM text.

The production print action is still the original raster capture path. The experimental function is deliberately not connected to the print dialog and must not be treated as a finished replacement. A separate Chromium smoke fixture creates a real two-page A4 PDF and uses PDF.js to recover Arabic text after Unicode normalization and RTL glyph-order reconstruction.

The imported-DOCX converter is a separate server-side Chromium pipeline. Its CI integration fixture renders an actual DOCX containing Arabic paragraphs, a table, an embedded PNG, related header/footer parts, and an explicit page break. PDF.js verifies Arabic/table text, image presence in the generated PDF, and header/footer text on both pages. This is a focused single-section fixture, not coverage of section-specific header/footer references, every image format, or complex multi-section pagination.

## Rendering contract

- Use Chromium's paged-media engine and native print pipeline; do not capture each page as a canvas.
- Preserve live DOM text nodes so Arabic shaping, selectable text, and search remain available.
- Apply A4 page size, orientation, and four independent additional print margins through `@page`.
- Existing platform page padding is converted into physical `@page` margins; measured repeating header/footer heights are added to the top/bottom reservation so they do not overlap body text.
- Keep RTL on the document content while the physical page/root coordinate system remains LTR.
- Wait for `document.fonts.ready` and decode every image before invoking print.
- Keep a strict allowlist for any HTML that enters a server-side renderer; never load arbitrary remote resources.
- Keep the existing raster renderer as fallback until the browser-generated PDF passes the acceptance matrix.

## Known layout constraints

The current preview is one tall A4-width element with visual page-break markers. It is not a sequence of physical page elements. The experimental renderer relies on Chromium's natural paged-media fragmentation of that clone; it does not yet perform semantic page composition or compare actual PDF page boundaries with the preview.

The watermark and frame are represented as preview layers spanning the long document. The vector clone removes preview-generated watermark copies after the first and uses fixed print layers so Chromium repeats the first watermark and frame on each printed sheet; the Chromium/PDF.js smoke test checks both pages for the watermark text and vector frame paths. For landscape output, the clone rotates the portrait frame drawing by 90 degrees inside a landscape viewBox instead of stretching the portrait SVG to the wider sheet. The live Chromium harness now checks a framed landscape document, its rotated SVG transform, and A4 landscape page dimensions across five generated pages. It also generates a portrait PDF with explicit 20/15/18/25 mm top/right/bottom/left margins, verifies that preview padding is reset to zero, checks the emitted `@page` rule, and asserts extracted text stays inside the configured printable rectangle on every page. This proves the tested box frame fixture, not exact visual alignment for every frame style or real-world content height. The print dialog can temporarily hide the letterhead and footer. The experimental vector path now clones the live letterhead and page-footer rows into fixed print layers, measures their source heights, and reserves corresponding top/bottom `@page` margins before removing their one-time flow copies. The signatory block keeps its separate `signature` marker and remains in normal document flow exactly once. The live Chromium/PDF.js test asserts that the header and footer markers appear on every generated page while the signatory marker appears exactly once. This validates the current single-section component fixture; the authenticated production route, variable real-world header/footer content, and multi-section pagination still require acceptance testing.

A Vitest server-rendered component contract test now exercises the actual Document Studio editor and its print-only textarea twin, letterhead, watermark, frame, signature, and page footer. It checks that the components emit the expected print classes and section markers. It does not mount the full page in Chromium or validate physical page placement.

A separate live-DOM Chromium acceptance fixture (`scripts/document-studio-live-dom-smoke.mjs`) mounts those production components in a Vite-served test harness, invokes the real `printDocumentStudioVectorDocument` function, and generates portrait and landscape PDFs from the resulting print root. It verifies multi-page portrait pagination (at least two A4 pages), five A4 landscape pages in the current fixture, landscape page dimensions (841.89 × 595.28 pt), the rotated frame viewBox/transform, selectable body/header/signature/footer markers with PDF.js, presence of the letterhead/watermark/signature/footer in the clone, removal of editor controls from the clone, restoration of the original editor's inline styles, and print-root cleanup. This is a browser test of the production component composition and print helper, but it does not authenticate into or mount the complete `DocumentStudioPage` route, exercise its live API data, or cover every rich-content shape. Arabic content is present in the DOM fixture; robust PDF.js assertions use stable Latin markers, while the separate vector smoke fixture covers Arabic text extraction.

Legacy rich content may be represented by HTML strings and the editor's current fallback can show only extracted text. Even where the output text remains selectable, that fallback is not proof of full formatting fidelity. The vector pipeline must preserve supported structured content or clearly report unsupported content rather than silently dropping tables, images, or formatting.

## Acceptance gate

Do not enable the vector renderer or remove the raster path until Chromium browser tests verify:
- a valid PDF file, expected page count, and extracted Arabic text (the isolated Chromium fixture currently passes normalized text recovery);
- a full browser test of the authenticated DocumentStudioPage route with live API-backed documents and page-by-page physical placement (the current component-composition harness is an intermediate acceptance layer);
- correct narrow, normal, and custom per-side margins without stacking preview padding, plus independent landscape geometry and frame alignment for every supported frame style;
- repeating live letterhead and page-footer placement on the authenticated production route, including variable-height settings, while keeping the signature block one-time;
- long paragraphs, headings, structured tables, embedded images, watermark, and every supported frame style;
- cleanup, cancellation, and deterministic fallback on asset/render failures.

The imported-DOCX pipeline has a real Chromium/PDF.js CI check for Arabic paragraphs, table-cell text, an embedded PNG, and repeated header/footer content across a two-page single-section document. Section-specific header/footer references, additional image formats, and complex multi-section pagination remain unverified.
