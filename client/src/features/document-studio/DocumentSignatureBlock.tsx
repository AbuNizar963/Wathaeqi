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
 * Renders the signatory first and the organizational role second, using the
 * legacy-field normalizer so stored settings cannot reverse the printed order.
 */
export default function DocumentSignatureBlock({
  settings,
}: DocumentSignatureBlockProps) {
  const normalizedSettings = normalizePlatformDocumentSettings(settings);
  const firstLine = [
    normalizedSettings.headerTitle.trim(),
    normalizedSettings.headerSubtitle.trim(),
  ]
    .filter(Boolean)
    .join(" ");
  const secondLine = [
    normalizedSettings.headerChiefRank.trim(),
    normalizedSettings.headerChiefName.trim(),
  ]
    .filter(Boolean)
    .join(" ");
  const reversedLegacyOrder =
    isUnitRoleLine(firstLine) && isRankLine(secondLine);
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
