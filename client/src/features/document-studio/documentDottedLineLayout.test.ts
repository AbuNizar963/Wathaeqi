import { describe, expect, it } from "vitest";
import {
  getDottedGuideLetterSpacing,
  isDottedGuideLine,
} from "./documentDottedLineLayout";

describe("document dotted guide layout", () => {
  it("recognizes only long dot-only guide paragraphs", () => {
    expect(isDottedGuideLine(".".repeat(160))).toBe(true);
    expect(isDottedGuideLine("  " + ".".repeat(160) + "  ")).toBe(true);
    expect(isDottedGuideLine(".".repeat(20))).toBe(false);
    expect(isDottedGuideLine("........ نص")).toBe(false);
    expect(isDottedGuideLine("")).toBe(false);
  });

  it("adds only the tracking needed to fill the available line width", () => {
    expect(getDottedGuideLetterSpacing(480, 520, 161)).toBeCloseTo(0.25);
    expect(
      getDottedGuideLetterSpacing(480, 520, 161, 0.1)
    ).toBeCloseTo(0.25);
  });

  it("leaves full, overflowing, and excessively short lines unchanged", () => {
    expect(getDottedGuideLetterSpacing(520, 520, 161)).toBeNull();
    expect(getDottedGuideLetterSpacing(540, 520, 161)).toBeNull();
    expect(getDottedGuideLetterSpacing(300, 520, 80)).toBeNull();
    expect(getDottedGuideLetterSpacing(0, 520, 161)).toBeNull();
  });
});
