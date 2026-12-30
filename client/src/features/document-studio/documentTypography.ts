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
 * One document rhythm: each line owns its unitless line-height, and the same
 * setting also controls the visible gap between separate semantic paragraphs.
 * A deliberate empty paragraph still contributes one complete line box.
 * Wrapping and explicit newlines use the same rhythm.
 * This intentionally does not apply to the letterhead above the divider.
 */
export function documentLineBoxStyle(lineSpacing: number) {
  validateLineSpacing(lineSpacing);
  return {
    lineHeight: lineSpacing,
    margin: 0,
    whiteSpace: "pre-wrap" as const,
    overflowWrap: "anywhere" as const,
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
