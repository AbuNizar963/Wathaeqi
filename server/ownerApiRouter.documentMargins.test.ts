import { describe, expect, it } from "vitest";
import { DEFAULT_PLATFORM_DOCUMENT_SETTINGS } from "../shared/features/platform-settings/platformDocumentSettings";
import { ownerApiRouter } from "./ownerApiRouter";

describe("platform document margin API validation", () => {
  const procedure = (ownerApiRouter as any)._def.procedures[
    "platformDocumentSettings.update"
  ];
  const inputSchema = procedure._def.inputs[0];

  it("accepts and preserves decimal margins offered by the settings UI", () => {
    const parsed = inputSchema.parse({
      ...DEFAULT_PLATFORM_DOCUMENT_SETTINGS,
      pageMarginTopMm: 12.7,
      pageMarginRightMm: 15.5,
      pageMarginBottomMm: 18.2,
      pageMarginLeftMm: 25.4,
    });

    expect(parsed).toMatchObject({
      pageMarginTopMm: 12.7,
      pageMarginRightMm: 15.5,
      pageMarginBottomMm: 18.2,
      pageMarginLeftMm: 25.4,
    });
  });

  it("accepts Word-like line spacing values and rejects unsupported values", () => {
    const parsed = inputSchema.parse({
      ...DEFAULT_PLATFORM_DOCUMENT_SETTINGS,
      documentLineSpacing: 1.5,
    });
    expect(parsed.documentLineSpacing).toBe(1.5);

    expect(() =>
      inputSchema.parse({
        ...DEFAULT_PLATFORM_DOCUMENT_SETTINGS,
        documentLineSpacing: 1.3,
      })
    ).toThrow();
  });

  it("continues to reject margins outside the configured range", () => {
    expect(() =>
      inputSchema.parse({
        ...DEFAULT_PLATFORM_DOCUMENT_SETTINGS,
        pageMarginTopMm: 35.1,
      })
    ).toThrow();
  });
});
