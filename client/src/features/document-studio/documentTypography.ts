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
 * One document rhythm: each line owns its complete, unitless line-height;
 * successive metadata, recipient, body and signature blocks add no margins.
 * A deliberate empty paragraph contributes one full line box instead. Do not
 * add (spacing - 1)em at block boundaries: the adjacent line boxes already
 * include that leading. Wrapping and explicit newlines use the same rhythm.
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
