import { describe, expect, it } from "vitest";
import { DOCUMENT_LINE_SPACING_OPTIONS } from "@shared/features/platform-settings/platformDocumentSettings";
import {
  documentLineBoxStyle,
  pointsToCssMillimeters,
} from "./documentTypography";

describe("document typography physical sizing", () => {
  it("converts standard point sizes to precise millimetre CSS values", () => {
    expect(pointsToCssMillimeters(12)).toBe("4.2333mm");
    expect(pointsToCssMillimeters(10)).toBe("3.5278mm");
    expect(pointsToCssMillimeters(11.5)).toBe("4.0569mm");
  });

  it.each(DOCUMENT_LINE_SPACING_OPTIONS)(
    "lets successive and multiline blocks own their leading at spacing %s",
    spacing => {
      expect(documentLineBoxStyle(spacing)).toEqual({
        lineHeight: spacing,
        margin: 0,
        whiteSpace: "pre-wrap",
        overflowWrap: "anywhere",
      });
      // Adjacent line boxes already include their leading. A block boundary
      // must not add it again; intentional blank paragraphs are separate boxes.
      expect(documentLineBoxStyle(spacing)).not.toHaveProperty(
        "marginBlockEnd"
      );
    }
  );

  it.each([0, -1, 0.99, Number.NaN, Number.POSITIVE_INFINITY])(
    "rejects invalid line spacing %s",
    value => {
      expect(() => documentLineBoxStyle(value)).toThrow(RangeError);
    }
  );

  it.each([0, -1, Number.NaN, Number.POSITIVE_INFINITY])(
    "rejects invalid font size %s",
    value => expect(() => pointsToCssMillimeters(value)).toThrow(RangeError)
  );
});
