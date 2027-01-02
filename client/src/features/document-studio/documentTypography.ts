/** Word-style font size ladder (pt) offered by the toolbar size control. */
export const DOCUMENT_FONT_SIZES_PT = [
  8, 9, 10, 11, 12, 14, 16, 18, 20, 24, 28, 32, 36, 40, 48, 54, 60, 72,
] as const;

/**
 * Fonts offered by the editor toolbar. `bundled` families ship with the app
 * (@font-face in index.css) so they render identically in preview, print and
 * PNG export on every device. System families (Arial/Tahoma/…) depend on the
 * viewer's installed fonts and are offered for Word fidelity.
 */
export const DOCUMENT_EDITOR_FONTS = [
  { value: "Cairo", label: "Cairo — الافتراضي", bundled: true },
  {
    value: "IBM Plex Sans Arabic",
    label: "IBM Plex Sans Arabic",
    bundled: true,
  },
  { value: "Amiri", label: "Amiri — خط النسخ", bundled: true },
  {
    value: "Noto Naskh Arabic",
    label: "Noto Naskh Arabic — نسخ حديث",
    bundled: true,
  },
  { value: "Aref Ruqaa", label: "Aref Ruqaa — خط الرقعة", bundled: true },
  { value: "Arial", label: "Arial", bundled: false },
  { value: "Tahoma", label: "Tahoma", bundled: false },
  { value: "Traditional Arabic", label: "Traditional Arabic", bundled: false },
  { value: "Times New Roman", label: "Times New Roman", bundled: false },
] as const;

export type DocumentEditorFont =
  (typeof DOCUMENT_EDITOR_FONTS)[number]["value"];

export function isDocumentEditorFont(
  value: string
): value is DocumentEditorFont {
  return DOCUMENT_EDITOR_FONTS.some(font => font.value === value);
}

/**
 * Convert the platform's point-based font setting to a physical CSS size.
 *
 * Four decimal places retain sub-hundredth-millimetre precision while avoiding
 * browser-dependent rounding from a mix of pt, px, and mm declarations.
 */
export function pointsToCssMillimeters(points: number): string {
  if (!Number.isFinite(points) || points <= 0) {
    throw new RangeError("يجب أن يكون حجم الخط بالنقاط أكبر من صفر.");
  }
  return `${((points * 25.4) / 72).toFixed(4)}mm`;
}

function validateLineSpacing(lineSpacing: number): void {
  if (!Number.isFinite(lineSpacing) || lineSpacing < 1) {
    throw new RangeError("يجب أن يكون تباعد الأسطر رقماً لا يقل عن 1.");
  }
}

/**
 * The shared document rhythm. The custom property is deliberately defined
 * here, rather than independently by the editor, so every descendant and
 * print clone inherits the same paragraph gap as the line-height.
 *
 * This style is used only below the letterhead divider; the letterhead keeps
 * its own typography and is intentionally independent of document spacing.
 */
export function documentLineBoxStyle(lineSpacing: number) {
  validateLineSpacing(lineSpacing);
  return {
    lineHeight: lineSpacing,
    margin: 0,
    whiteSpace: "pre-wrap" as const,
    overflowWrap: "anywhere" as const,
    "--document-paragraph-gap": `${Number((lineSpacing - 1).toFixed(4))}em`,
  };
}

/** Apply the selected rhythm without scaling the gap with a larger heading. */
export function documentParagraphStyle(lineSpacing: number, fontSizeScale = 1) {
  validateLineSpacing(lineSpacing);
  if (!Number.isFinite(fontSizeScale) || fontSizeScale <= 0) {
    throw new RangeError("يجب أن يكون مقياس حجم الخط أكبر من صفر.");
  }
  return {
    ...documentLineBoxStyle(lineSpacing),
    marginBlockEnd: `${Number(((lineSpacing - 1) / fontSizeScale).toFixed(4))}em`,
  };
}
