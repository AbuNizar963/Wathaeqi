import { describe, expect, it } from "vitest";
import {
  decodeOfficialDocumentStorageContent,
  encodeOfficialDocumentStorageContent,
} from "./documentStudio";
import {
  DEFAULT_PLATFORM_DOCUMENT_SETTINGS,
  DOCUMENT_FONT_FAMILIES,
  DOCUMENT_LINE_SPACING_OPTIONS,
  type DocumentTypographySettings,
} from "./features/platform-settings/platformDocumentSettings";

describe("Document Studio Arabic typography", () => {
  it("uses Cairo as the default font in all document sections", () => {
    expect(DEFAULT_PLATFORM_DOCUMENT_SETTINGS.documentFontFamily).toBe("Cairo");
    expect(DEFAULT_PLATFORM_DOCUMENT_SETTINGS.recipientFontFamily).toBe(
      "Cairo"
    );
    expect(DEFAULT_PLATFORM_DOCUMENT_SETTINGS.signatureFontFamily).toBe(
      "Cairo"
    );
    expect(DEFAULT_PLATFORM_DOCUMENT_SETTINGS.headerFontFamily).toBe("Cairo");
  });

  it("offers the bundled Arabic families for Naskh, Ruqah, and modern text", () => {
    expect(DOCUMENT_FONT_FAMILIES).toEqual(
      expect.arrayContaining([
        "Cairo",
        "Amiri",
        "Aref Ruqaa",
        "IBM Plex Sans Arabic",
        "Noto Naskh Arabic",
      ])
    );
  });

  it.each(DOCUMENT_LINE_SPACING_OPTIONS)(
    "persists spacing %s and independent header/signature typography in the document snapshot",
    spacing => {
      const typography: DocumentTypographySettings = {
        documentFontFamily: "Cairo",
        documentFontSizePt: 12,
        documentFontWeight: 400,
        documentLineSpacing: spacing,
        documentFontColor: "#0f172a",
        recipientFontFamily: "IBM Plex Sans Arabic",
        recipientFontSizePt: 13,
        recipientFontWeight: 600,
        recipientFontColor: "#123456",
        signatureFontFamily: "Aref Ruqaa",
        signatureFontSizePt: 18,
        signatureFontWeight: 700,
        signatureFontColor: "#234567",
        headerFontFamily: "Amiri",
        headerFontSizePt: 14,
        headerFontWeight: 600,
        headerFontColor: "#345678",
      };
      const document = {
        content: { type: "doc", content: [{ type: "paragraph" }] },
        organizationId: "org-1",
        templateFieldsSnapshot: [],
        subject: "موضوع",
        fieldValues: {},
        serialNumber: 0,
        serialCode: "",
        documentDate: "2026-12-22T00:00:00.000Z",
        status: "draft" as const,
        file: null,
        templateId: null,
        templateRevision: null,
        documentTypography: typography,
        issuedAt: null,
        archivedAt: null,
      };

      const restored = decodeOfficialDocumentStorageContent(
        encodeOfficialDocumentStorageContent(document),
        "2026-12-22T00:00:00.000Z"
      );

      expect(restored.documentTypography).toEqual(typography);
    }
  );
});
