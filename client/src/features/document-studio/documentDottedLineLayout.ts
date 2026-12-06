const MIN_DOTTED_GUIDE_CHARACTERS = 64;
const MAX_DOTTED_GUIDE_EXTRA_LETTER_SPACING_PX = 2;

/** Recognize long dot-only paragraphs used as writable form guides. */
export function isDottedGuideLine(value: string): boolean {
  return /^\\s*\\.{64,}\\s*$/u.test(value);
}

/**
 * Return the per-character spacing needed to extend a dotted guide across
 * its content box. Null means the text already fills the line or would need
 * excessive tracking, so its original typography should remain untouched.
 */
export function getDottedGuideLetterSpacing(
  textWidth: number,
  availableWidth: number,
  characterCount: number,
  baseLetterSpacing = 0
): number | null {
  if (
    !Number.isFinite(textWidth) ||
    !Number.isFinite(availableWidth) ||
    !Number.isFinite(characterCount) ||
    !Number.isFinite(baseLetterSpacing) ||
    textWidth <= 0 ||
    availableWidth <= 0 ||
    characterCount < MIN_DOTTED_GUIDE_CHARACTERS ||
    characterCount <= 1
  ) {
    return null;
  }

  const remainingWidth =
    availableWidth - textWidth - baseLetterSpacing * (characterCount - 1);
  if (remainingWidth <= 0) return null;

  const extraSpacing = remainingWidth / (characterCount - 1);
  if (extraSpacing > MAX_DOTTED_GUIDE_EXTRA_LETTER_SPACING_PX) return null;

  return baseLetterSpacing + extraSpacing;
}
