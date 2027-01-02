import { describe, expect, it } from "vitest";
import { DEFAULT_PLATFORM_DOCUMENT_SETTINGS } from "@shared/features/platform-settings/platformDocumentSettings";
import {
  getDocumentPageMarginsMm,
  getDocumentPageMarginsPt,
  getDocumentPagePaddingMm,
  getDocumentPagePaddingPt,
  getEffectiveDocumentPageMarginsMm,
  millimetersToPoints,
} from "./documentPageMargins";

describe("document page margins", () => {
  it("converts millimeters to typographic points", () => {
    expect(millimetersToPoints(25.4)).toBe(72);
    expect(millimetersToPoints(12.7)).toBe(36);
  });

  it("uses the four existing document settings as the only page margins", () => {
    const margins = getDocumentPageMarginsPt({
      ...DEFAULT_PLATFORM_DOCUMENT_SETTINGS,
      pageMarginTopMm: 12.7,
      pageMarginRightMm: 25.4,
      pageMarginBottomMm: 5,
      pageMarginLeftMm: 0,
    });
    expect(margins.top).toBe(36);
    expect(margins.right).toBe(72);
    expect(margins.bottom).toBeCloseTo(14.173228346456694, 10);
    expect(margins.left).toBe(0);
  });

  it("falls back to the established document margin defaults", () => {
    expect(getDocumentPageMarginsPt(null)).toEqual({
      top: millimetersToPoints(5),
      right: millimetersToPoints(5),
      bottom: millimetersToPoints(5),
      left: millimetersToPoints(5),
    });
  });

  it("clamps invalid and out-of-range settings safely", () => {
    const margins = getDocumentPageMarginsPt({
      pageMarginTopMm: Number.NaN,
      pageMarginRightMm: -4,
      pageMarginBottomMm: 100,
      pageMarginLeftMm: 8,
    });
    expect(margins.top).toBe(millimetersToPoints(5));
    expect(margins.right).toBe(0);
    // Per-document margins allow up to 60mm so the Word "Wide" preset
    // (2 inch = 50.8mm) survives the round trip.
    expect(margins.bottom).toBe(millimetersToPoints(60));
    expect(margins.left).toBe(millimetersToPoints(8));
  });

  it("keeps the Word Wide preset side margins (50.8mm)", () => {
    const margins = getDocumentPageMarginsMm({
      pageMarginTopMm: 25.4,
      pageMarginRightMm: 50.8,
      pageMarginBottomMm: 25.4,
      pageMarginLeftMm: 50.8,
    });
    expect(margins).toEqual({
      top: 25.4,
      right: 50.8,
      bottom: 25.4,
      left: 50.8,
    });
  });

  it("serializes preview padding in points", () => {
    expect(
      getDocumentPagePaddingPt({
        ...DEFAULT_PLATFORM_DOCUMENT_SETTINGS,
        pageMarginTopMm: 12.7,
        pageMarginRightMm: 25.4,
        pageMarginBottomMm: 5,
        pageMarginLeftMm: 0,
      })
    ).toBe("36.000000pt 72.000000pt 14.173228pt 0.000000pt");
  });

  it("serializes the configured page margins directly in millimeters", () => {
    expect(
      getDocumentPagePaddingMm({
        ...DEFAULT_PLATFORM_DOCUMENT_SETTINGS,
        pageMarginTopMm: 12.7,
        pageMarginRightMm: 25.4,
        pageMarginBottomMm: 5,
        pageMarginLeftMm: 0,
      })
    ).toBe("12.700000mm 25.400000mm 5.000000mm 0.000000mm");
  });

  it("returns the four configured millimeter margins without a unit round trip", () => {
    expect(
      getDocumentPageMarginsMm({
        pageMarginTopMm: 7,
        pageMarginRightMm: 11.5,
        pageMarginBottomMm: 19,
        pageMarginLeftMm: 23.25,
      })
    ).toEqual({ top: 7, right: 11.5, bottom: 19, left: 23.25 });
  });

  it("guarantees a 6 mm frame-to-text clearance with live 5 mm margins", () => {
    const settings = {
      ...DEFAULT_PLATFORM_DOCUMENT_SETTINGS,
      frameStyle: "box" as const,
      framePosition: "text" as const,
      frameOffsetMm: 2,
      frameOffsetTopMm: 2,
      frameOffsetRightMm: 2,
      frameOffsetBottomMm: 2,
      frameOffsetLeftMm: 2,
      pageMarginTopMm: 5,
      pageMarginRightMm: 5,
      pageMarginBottomMm: 5,
      pageMarginLeftMm: 5,
    };
    // Frame inner edge at 3mm from the sheet; text moves to 9mm so the
    // visible gap is exactly the 6mm minimum, like Word page borders.
    expect(getEffectiveDocumentPageMarginsMm(settings)).toEqual({
      top: 9,
      right: 9,
      bottom: 9,
      left: 9,
    });
    expect(getDocumentPagePaddingMm(settings)).toBe(
      "9.000000mm 9.000000mm 9.000000mm 9.000000mm"
    );
  });

  it("keeps configured margins untouched without a frame or with enough clearance", () => {
    const base = {
      ...DEFAULT_PLATFORM_DOCUMENT_SETTINGS,
      frameOffsetMm: 2,
      frameOffsetTopMm: 2,
      frameOffsetRightMm: 2,
      frameOffsetBottomMm: 2,
      frameOffsetLeftMm: 2,
      pageMarginTopMm: 5,
      pageMarginRightMm: 5,
      pageMarginBottomMm: 5,
      pageMarginLeftMm: 5,
    };
    expect(
      getEffectiveDocumentPageMarginsMm({ ...base, frameStyle: "none" })
    ).toEqual({ top: 5, right: 5, bottom: 5, left: 5 });
    expect(
      getEffectiveDocumentPageMarginsMm({
        ...base,
        frameStyle: "box",
        pageMarginTopMm: 25.4,
        pageMarginRightMm: 25.4,
        pageMarginBottomMm: 25.4,
        pageMarginLeftMm: 25.4,
      })
    ).toEqual({ top: 29.4, right: 29.4, bottom: 29.4, left: 29.4 });
    // A partial settings object without a frame style keeps raw margins.
    expect(
      getEffectiveDocumentPageMarginsMm({
        pageMarginTopMm: 7,
        pageMarginRightMm: 11.5,
        pageMarginBottomMm: 19,
        pageMarginLeftMm: 23.25,
      })
    ).toEqual({ top: 7, right: 11.5, bottom: 19, left: 23.25 });
  });

  it("applies the clearance from the paper edge for edge-measured frames", () => {
    const margins = getEffectiveDocumentPageMarginsMm({
      ...DEFAULT_PLATFORM_DOCUMENT_SETTINGS,
      frameStyle: "box",
      framePosition: "edge",
      frameOffsetMm: 2,
      frameOffsetTopMm: 2,
      frameOffsetRightMm: 2,
      frameOffsetBottomMm: 2,
      frameOffsetLeftMm: 2,
      pageMarginTopMm: 5,
      pageMarginRightMm: 5,
      pageMarginBottomMm: 5,
      pageMarginLeftMm: 5,
    });
    // Frame inner edge at 2mm from the sheet edge; text starts 6mm beyond
    // the full stroke (2mm offset + 1pt stroke + 6mm clearance).
    expect(margins.top).toBeCloseTo(2 + 25.4 / 72 + 6, 10);
    expect(margins.left).toBeCloseTo(2 + 25.4 / 72 + 6, 10);
  });
});
