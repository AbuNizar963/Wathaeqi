import { describe, expect, it } from "vitest";
import { pointsToCssMillimeters } from "./documentTypography";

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
