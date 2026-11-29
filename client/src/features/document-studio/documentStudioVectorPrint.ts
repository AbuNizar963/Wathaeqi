export type DocumentStudioPrintOrientation = "portrait" | "landscape";

export type DocumentStudioPrintMargins = {
  top: number;
  right: number;
  bottom: number;
  left: number;
};

export type DocumentStudioVectorPrintOptions = {
  orientation?: DocumentStudioPrintOrientation;
  margins?: Partial<DocumentStudioPrintMargins>;
};

export const DEFAULT_DOCUMENT_STUDIO_PRINT_MARGINS: DocumentStudioPrintMargins =
  {
    top: 25.4,
    right: 25.4,
    bottom: 25.4,
    left: 25.4,
  };

const MAX_PRINT_MARGIN_MM = 35;

function normalizeMargin(value: number | undefined, fallback: number): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return fallback;
  return Math.min(MAX_PRINT_MARGIN_MM, Math.max(0, value));
}

/**
 * Build the page geometry and safe flow rules for Chromium's native paged-media
 * renderer. This keeps text and supported DOM content vector-based; it does
 * not rasterize the document or attempt to split a tall preview screenshot.
 *
 * Header/footer repetition is intentionally handled by dedicated page
 * templates in the renderer, not inferred from arbitrary elements in the
 * current editor DOM.
 */
export function buildDocumentStudioVectorPrintCss(
  options: DocumentStudioVectorPrintOptions = {}
): string {
  const orientation = options.orientation ?? "portrait";
  const margins = {
    top: normalizeMargin(
      options.margins?.top,
      DEFAULT_DOCUMENT_STUDIO_PRINT_MARGINS.top
    ),
    right: normalizeMargin(
      options.margins?.right,
      DEFAULT_DOCUMENT_STUDIO_PRINT_MARGINS.right
    ),
    bottom: normalizeMargin(
      options.margins?.bottom,
      DEFAULT_DOCUMENT_STUDIO_PRINT_MARGINS.bottom
    ),
    left: normalizeMargin(
      options.margins?.left,
      DEFAULT_DOCUMENT_STUDIO_PRINT_MARGINS.left
    ),
  };

  return `
    @page {
      size: A4 ${orientation};
      margin: ${margins.top}mm ${margins.right}mm ${margins.bottom}mm ${margins.left}mm;
    }

    html,
    body {
      width: auto !important;
      min-width: 0 !important;
      max-width: none !important;
      min-height: 0 !important;
      margin: 0 !important;
      padding: 0 !important;
      overflow: visible !important;
      background: #fff !important;
      color: #0f172a !important;
      direction: ltr !important;
    }

    .document-studio-vector-root {
      display: block !important;
      width: auto !important;
      min-width: 0 !important;
      max-width: none !important;
      margin: 0 !important;
      padding: 0 !important;
      overflow: visible !important;
      background: #fff !important;
      color: #0f172a !important;
      direction: rtl;
      font-family: "Amiri", "IBM Plex Sans Arabic", "Cairo", serif;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }

    .document-studio-vector-root *,
    .document-studio-vector-root *::before,
    .document-studio-vector-root *::after {
      box-sizing: border-box;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }

    .document-studio-vector-root img,
    .document-studio-vector-root svg {
      max-width: 100%;
    }

    .document-studio-vector-root img {
      break-inside: avoid;
      page-break-inside: avoid;
    }

    .document-studio-vector-root table {
      width: 100%;
      border-collapse: collapse;
      break-inside: auto;
      page-break-inside: auto;
    }

    .document-studio-vector-root tr,
    .document-studio-vector-root figure,
    .document-studio-vector-root blockquote,
    .document-studio-vector-root .document-signature-block {
      break-inside: avoid;
      page-break-inside: avoid;
    }

    .document-studio-vector-root h1,
    .document-studio-vector-root h2,
    .document-studio-vector-root h3 {
      break-after: avoid;
      page-break-after: avoid;
    }

    .document-studio-vector-root .document-studio-no-print,
    .document-studio-vector-root .document-editor-input,
    .document-studio-vector-root .document-editor-warning {
      display: none !important;
    }

    @media screen {
      .document-studio-vector-root {
        width: 210mm;
        min-height: 297mm;
        margin-inline: auto;
      }
    }
  `;
}
