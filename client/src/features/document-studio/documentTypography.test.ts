import { describe, expect, it } from "vitest";
import {
  pointsToCssMillimeters,
  recipientBodySpacingCss,
} from "./documentTypography";

describe("recipient and body section spacing", () => {
  it("uses the selected line-spacing multiplier for the gap after the recipient", () => {
    expect(recipientBodySpacingCss(1)).toBe("1em");
    expect(recipientBodySpacingCss(1.5)).toBe("1.5em");
    expect(recipientBodySpacingCss(2.5)).toBe("2.5em");
  });

  it("rejects invalid line-spacing values", () => {
    expect(() => recipientBodySpacingCss(0)).toThrow(RangeError);
    expect(() => recipientBodySpacingCss(Number.NaN)).toThrow(RangeError);
  });
});

describe("document typography physical sizing", () => {
  it("converts standard point sizes to precise millimetre CSS values", () => {
    expect(pointsToCssMillimeters(12)).toBe("4.2333mm");
    expect(pointsToCssMillimeters(10)).toBe("3.5278mm");
    expect(pointsToCssMillimeters(11.5)).toBe("4.0569mm");
  });

  it("rejects invalid font sizes", () => {
    expect(() => pointsToCssMillimeters(0)).toThrow(RangeError);
    expect(() => pointsToCssMillimeters(Number.NaN)).toThrow(RangeError);
  });
});
