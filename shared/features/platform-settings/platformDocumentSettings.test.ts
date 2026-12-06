import { describe, expect, it } from "vitest";
import {
  DEFAULT_PAGE_MARGIN_MM,
  DEFAULT_PLATFORM_DOCUMENT_SETTINGS,
} from "./platformDocumentSettings";

describe("default document page margins", () => {
  it("uses the same 5 mm margin on all four sides", () => {
    expect(DEFAULT_PAGE_MARGIN_MM).toBe(5);
    expect([
      DEFAULT_PLATFORM_DOCUMENT_SETTINGS.pageMarginTopMm,
      DEFAULT_PLATFORM_DOCUMENT_SETTINGS.pageMarginRightMm,
      DEFAULT_PLATFORM_DOCUMENT_SETTINGS.pageMarginBottomMm,
      DEFAULT_PLATFORM_DOCUMENT_SETTINGS.pageMarginLeftMm,
    ]).toEqual([5, 5, 5, 5]);
  });
});
