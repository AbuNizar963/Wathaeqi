/**
 * Convert the platform's point-based font setting to a physical CSS size.
 *
 * Four decimal places retain sub-hundredth-millimetre precision while avoiding
 * browser-dependent rounding from a mix of pt, px, and mm declarations.
 */
/**
 * Keep the recipient-to-body separation tied to the configured document
 * line-spacing multiplier, rather than a fixed utility margin.
 */
export function recipientBodySpacingCss(lineSpacing: number): string {
  if (!Number.isFinite(lineSpacing) || lineSpacing <= 0) {
    throw new RangeError("يجب أن يكون تباعد الأسطر أكبر من صفر.");
  }
  return `${lineSpacing}em`;
}

export function pointsToCssMillimeters(points: number): string {
  if (!Number.isFinite(points) || points <= 0) {
    throw new RangeError("يجب أن يكون حجم الخط بالنقاط أكبر من صفر.");
  }
  return `${((points * 25.4) / 72).toFixed(4)}mm`;
}
