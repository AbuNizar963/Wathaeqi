import { describe, expect, it } from "vitest";
import { DOCUMENT_LINE_SPACING_OPTIONS } from "@shared/features/platform-settings/platformDocumentSettings";
import {
  documentLineBoxStyle,
  documentParagraphStyle,
  pointsToCssMillimeters,
} from "./documentTypography";

describe("document typography physical sizing", () => {
  it("converts standard point sizes to precise millimetre CSS values", () => {
    expect(pointsToCssMillimeters(12)).toBe("4.2333mm");
    expect(pointsToCssMillimeters(10)).toBe("3.5278mm");
    expect(pointsToCssMillimeters(11.5)).toBe("4.0569mm");
  });

  it.each(DOCUMENT_LINE_SPACING_OPTIONS)(
    "applies spacing %s within lines and between semantic paragraphs",
    spacing => {
      expect(documentLineBoxStyle(spacing)).toEqual({
        lineHeight: spacing,
        margin: 0,
        whiteSpace: "pre-wrap",
        overflowWrap: "anywhere",
        "--document-paragraph-gap": `${Number((spacing - 1).toFixed(4))}em`,
      });
      expect(documentParagraphStyle(spacing)).toMatchObject({
        ...documentLineBoxStyle(spacing),
        marginBlockEnd: `${Number((spacing - 1).toFixed(4))}em`,
      });
      expect(documentParagraphStyle(spacing, 1.18).marginBlockEnd).toBe(
        `${Number(((spacing - 1) / 1.18).toFixed(4))}em`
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
    "rejects invalid paragraph font-size scale %s",
    value =>
      expect(() => documentParagraphStyle(1.15, value)).toThrow(RangeError)
  );

  it.each([0, -1, Number.NaN, Number.POSITIVE_INFINITY])(
    "rejects invalid font size %s",
    value => expect(() => pointsToCssMillimeters(value)).toThrow(RangeError)
  );
});
