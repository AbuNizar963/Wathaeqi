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

/**
 * Adds the extra leading between the recipient line and the document body.
 * The browser already accounts for the recipient line's own line box; this
 * value supplies only the additional leading implied by the selected spacing.
 */
export function recipientBodySpacingCss(lineSpacing: number): string {
  if (!Number.isFinite(lineSpacing) || lineSpacing < 1) {
    throw new RangeError("يجب أن يكون تباعد الأسطر رقماً لا يقل عن 1.");
  }
  return `${(lineSpacing - 1).toFixed(4)}em`;
}
