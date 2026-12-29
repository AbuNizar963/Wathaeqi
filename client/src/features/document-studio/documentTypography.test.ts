import { describe, expect, it } from "vitest";
import {
  pointsToCssMillimeters,
  recipientBodySpacingCss,
} from "./documentTypography";

describe("document typography physical sizing", () => {
  it("converts standard point sizes to precise millimetre CSS values", () => {
    expect(pointsToCssMillimeters(12)).toBe("4.2333mm");
    expect(pointsToCssMillimeters(10)).toBe("3.5278mm");
    expect(pointsToCssMillimeters(11.5)).toBe("4.0569mm");
  });

  it("converts document line spacing to the recipient-to-body paragraph gap", () => {
    expect(recipientBodySpacingCss(1)).toBe("0.0000em");
    expect(recipientBodySpacingCss(1.15)).toBe("0.1500em");
    expect(recipientBodySpacingCss(2)).toBe("1.0000em");
  });

  it("rejects invalid line spacing", () => {
    expect(() => recipientBodySpacingCss(0)).toThrow(RangeError);
    expect(() => recipientBodySpacingCss(Number.NaN)).toThrow(RangeError);
  });

  it("rejects invalid font sizes", () => {
    expect(() => pointsToCssMillimeters(0)).toThrow(RangeError);
    expect(() => pointsToCssMillimeters(Number.NaN)).toThrow(RangeError);
  });
});
