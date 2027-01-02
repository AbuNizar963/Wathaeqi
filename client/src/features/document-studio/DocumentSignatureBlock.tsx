import type { PlatformDocumentSettings } from "@shared/features/platform-settings/platformDocumentSettings";
import { normalizePlatformDocumentSettings } from "../platform-settings/normalizePlatformDocumentSettings";
import {
  documentLineBoxStyle,
  documentParagraphStyle,
} from "./documentTypography";

export type DocumentSignatureBlockProps = {
  organizationName: string;
  unitName: string;
  chiefRank: string;
  chiefName: string;
  settings?: PlatformDocumentSettings;
  signerLine?: string;
  roleLine?: string;
};

function isUnitRoleLine(value: string): boolean {
  return /^(?:رئيس|مدير|قائد)(?:\s|$)/u.test(value.trim());
}

function isRankLine(value: string): boolean {
  return /^(?:المقدم|مقدّم|مقدم|العقيد|عقيد|العميد|عميد|الرائد|رائد|النقيب|نقيب|الملازم|ملازم|اللواء|لواء|مساعد)(?:\s|$)/u.test(
    value.trim()
  );
}

/**
 * Renders the signatory first and the organizational role second.
 * Per-document signer/role overrides (when non-empty after trimming) take
 * precedence; otherwise the platform letterhead settings are used, with the
 * legacy-field normalizer guarding against a reversed printed order.
 */
export default function DocumentSignatureBlock({
  settings,
  signerLine,
  roleLine,
}: DocumentSignatureBlockProps) {
  const normalizedSettings = normalizePlatformDocumentSettings(settings);
  const customSignerLine = (signerLine ?? "").trim();
  const customRoleLine = (roleLine ?? "").trim();
  const settingsSignerLine = [
    normalizedSettings.headerTitle.trim(),
    normalizedSettings.headerSubtitle.trim(),
  ]
    .filter(Boolean)
    .join(" ");
  const settingsRoleLine = [
    normalizedSettings.headerChiefRank.trim(),
    normalizedSettings.headerChiefName.trim(),
  ]
    .filter(Boolean)
    .join(" ");
  const firstLine = customSignerLine || settingsSignerLine;
  const secondLine = customRoleLine || settingsRoleLine;
  const reversedLegacyOrder =
    !customSignerLine &&
    !customRoleLine &&
    isUnitRoleLine(firstLine) &&
    isRankLine(secondLine);
  const lines = reversedLegacyOrder
    ? [secondLine, firstLine]
    : [firstLine, secondLine];
  const visibleLines = lines.filter(value => value.trim().length > 0);

  if (visibleLines.length === 0) return null;

  return (
    <footer
      className="document-signature-block text-center"
      style={{
        ...documentLineBoxStyle(normalizedSettings.documentLineSpacing),
        width: "min(48%, 320px)",
        marginRight: "auto",
        marginLeft: 0,
        fontFamily: normalizedSettings.signatureFontFamily,
        fontSize: `${normalizedSettings.signatureFontSizePt}pt`,
        fontWeight: normalizedSettings.signatureFontWeight,
        color: normalizedSettings.signatureFontColor,
      }}
      dir="rtl"
      data-testid="document-signature-block"
      data-document-print-section="signature"
    >
      {visibleLines.map((line, index) => (
        <p
          key={index}
          className="whitespace-pre-wrap"
          style={documentParagraphStyle(normalizedSettings.documentLineSpacing)}
        >
          {line}
        </p>
      ))}
    </footer>
  );
}
