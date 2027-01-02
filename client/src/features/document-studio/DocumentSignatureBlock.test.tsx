import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  DEFAULT_PLATFORM_DOCUMENT_SETTINGS,
  DOCUMENT_LINE_SPACING_OPTIONS,
  type PlatformDocumentSettings,
} from "@shared/features/platform-settings/platformDocumentSettings";
import DocumentSignatureBlock from "./DocumentSignatureBlock";

function render(settings: PlatformDocumentSettings): string {
  return renderToStaticMarkup(
    <DocumentSignatureBlock
      organizationName="قسم شرطة الشهباء"
      unitName="وحدة افتراضية"
      chiefRank="رتبة افتراضية"
      chiefName="مسؤول افتراضي"
      settings={settings}
    />
  );
}

function renderWithOverrides(
  settings: PlatformDocumentSettings,
  overrides: { signerLine?: string; roleLine?: string }
): string {
  return renderToStaticMarkup(
    <DocumentSignatureBlock
      organizationName="قسم شرطة الشهباء"
      unitName="وحدة افتراضية"
      chiefRank="رتبة افتراضية"
      chiefName="مسؤول افتراضي"
      settings={settings}
      signerLine={overrides.signerLine}
      roleLine={overrides.roleLine}
    />
  );
}

describe("DocumentSignatureBlock", () => {
  it("renders the signer name above the organizational role", () => {
    const markup = render({
      ...DEFAULT_PLATFORM_DOCUMENT_SETTINGS,
      headerTitle: "المقدم",
      headerSubtitle: "غسان صالح كنو",
      headerChiefRank: "رئيس قسم شرطة",
      headerChiefName: "الشهباء",
    });
    const signerIndex = markup.indexOf("المقدم غسان صالح كنو");
    const roleIndex = markup.indexOf("رئيس قسم شرطة الشهباء");

    expect(signerIndex).toBeGreaterThan(-1);
    expect(roleIndex).toBeGreaterThan(signerIndex);
    expect(markup).toContain('data-testid="document-signature-block"');
    expect(markup).toContain("width:min(48%, 320px)");
    expect(markup).toContain("margin-right:auto");
    expect(markup.match(/<p /g)).toHaveLength(2);
  });

  it("uses the approved two-line defaults", () => {
    const markup = render(DEFAULT_PLATFORM_DOCUMENT_SETTINGS);
    const signerIndex = markup.indexOf("المقدم غسان صالح كنو");
    const roleIndex = markup.indexOf("رئيس قسم شرطة الشهباء");

    expect(signerIndex).toBeGreaterThan(-1);
    expect(roleIndex).toBeGreaterThan(signerIndex);
    expect(markup.match(/<p /g)).toHaveLength(2);
  });

  it("corrects saved role and signer fields that are reversed", () => {
    const markup = render({
      ...DEFAULT_PLATFORM_DOCUMENT_SETTINGS,
      headerTitle: "رئيس قسم شرطة",
      headerSubtitle: "الشهباء",
      headerChiefRank: "المقدم",
      headerChiefName: "غسان صالح كنو",
    });
    const signerIndex = markup.indexOf("المقدم غسان صالح كنو");
    const roleIndex = markup.indexOf("رئيس قسم شرطة الشهباء");

    expect(signerIndex).toBeGreaterThan(-1);
    expect(roleIndex).toBeGreaterThan(signerIndex);
    expect(markup.match(/<p /g)).toHaveLength(2);
  });

  it("keeps custom signer and role values as two centered lines", () => {
    const markup = render({
      ...DEFAULT_PLATFORM_DOCUMENT_SETTINGS,
      headerTitle: "عميد",
      headerSubtitle: "اسم المسؤول",
      headerChiefRank: "رئيس",
      headerChiefName: "الوحدة",
    });

    expect(markup).toContain("عميد اسم المسؤول");
    expect(markup).toContain("رئيس الوحدة");
    expect(markup.match(/<p /g)).toHaveLength(2);
    expect(markup).toContain("text-center");
  });

  it.each(DOCUMENT_LINE_SPACING_OPTIONS)(
    "uses selected spacing %s within and between signature paragraphs",
    spacing => {
      const markup = render({
        ...DEFAULT_PLATFORM_DOCUMENT_SETTINGS,
        documentLineSpacing: spacing,
        headerTitle: "اسم المسؤول\nسطر ثانٍ طويل يلتف ضمن مساحة التوقيع",
        headerSubtitle: "",
        signatureFontFamily: "Aref Ruqaa",
        signatureFontSizePt: 18,
        signatureFontWeight: 700,
        signatureFontColor: "#234567",
      });
      expect(markup).toContain(
        "اسم المسؤول\nسطر ثانٍ طويل يلتف ضمن مساحة التوقيع"
      );
      expect(
        markup.match(
          new RegExp(
            `line-height:${spacing};margin:0;white-space:pre-wrap;overflow-wrap:anywhere`,
            "g"
          )
        )
      ).toHaveLength(3);
      expect(markup).toContain(
        "font-family:Aref Ruqaa;font-size:18pt;font-weight:700;color:#234567"
      );
      expect(markup).toContain(
        `margin-block-end:${Number((spacing - 1).toFixed(4))}em`
      );
      expect(markup).not.toContain("mt-8");
      expect(markup).not.toContain("space-y-");
      expect(markup).not.toContain("leading-[1.7]");
    }
  );

  it("prefers per-document signer and role over the platform settings", () => {
    const markup = renderWithOverrides(DEFAULT_PLATFORM_DOCUMENT_SETTINGS, {
      signerLine: "عميد سارة أحمد",
      roleLine: "مدير إدارة الشؤون العامة",
    });
    const signerIndex = markup.indexOf("عميد سارة أحمد");
    const roleIndex = markup.indexOf("مدير إدارة الشؤون العامة");

    expect(signerIndex).toBeGreaterThan(-1);
    expect(roleIndex).toBeGreaterThan(signerIndex);
    expect(markup).not.toContain("المقدم غسان صالح كنو");
    expect(markup).not.toContain("رئيس قسم شرطة الشهباء");
    expect(markup.match(/<p /g)).toHaveLength(2);
  });

  it("falls back per line when only one override is provided", () => {
    const markup = renderWithOverrides(DEFAULT_PLATFORM_DOCUMENT_SETTINGS, {
      signerLine: "عميد سارة أحمد",
    });

    expect(markup).toContain("عميد سارة أحمد");
    expect(markup).toContain("رئيس قسم شرطة الشهباء");
    expect(markup).not.toContain("المقدم غسان صالح كنو");
  });

  it("ignores whitespace-only overrides and keeps the defaults", () => {
    const markup = renderWithOverrides(DEFAULT_PLATFORM_DOCUMENT_SETTINGS, {
      signerLine: "   ",
      roleLine: "",
    });

    expect(markup).toContain("المقدم غسان صالح كنو");
    expect(markup).toContain("رئيس قسم شرطة الشهباء");
  });
});
