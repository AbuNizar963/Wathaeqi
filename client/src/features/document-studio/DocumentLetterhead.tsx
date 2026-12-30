import type { PlatformDocumentSettings } from "@shared/features/platform-settings/platformDocumentSettings";
import { normalizePlatformDocumentSettings } from "../platform-settings/normalizePlatformDocumentSettings";
import {
  documentLineBoxStyle,
  documentParagraphStyle,
} from "./documentTypography";

export type DocumentLetterheadProps = {
  logoUrl: string | null;
  dividerColor: string;
  headerSettings?: PlatformDocumentSettings;
  serial?: string;
  date?: string;
};

const HANDWRITTEN_NUMBER_GAP = "\u00a0".repeat(8);

function formatSerialForDisplay(serial: string | undefined): string {
  if (serial === undefined || serial === "") return "";

  const trimmedSerial = serial.trim();
  if (!trimmedSerial) return HANDWRITTEN_NUMBER_GAP;

  return trimmedSerial.replace(
    /\/( +)\//gu,
    (_match, gap: string) => `/${"\u00a0".repeat(Math.max(8, gap.length))}/`
  );
}

/**
 * A4 document header shared by preview, printing and PNG export.
 * Side heading rows and the logo share one three-column line, matching the
 * telegram reference. Signatory text remains below the document body.
 */
export default function DocumentLetterhead({
  logoUrl,
  dividerColor,
  headerSettings,
  serial,
  date,
}: DocumentLetterheadProps) {
  const settings = normalizePlatformDocumentSettings(headerSettings);
  const displayedSerial = formatSerialForDisplay(serial);
  // Keep leading spaces: they are intentional handwriting space in partial dates.
  const visibleDate = date ?? "";
  const showSerial = serial !== undefined && serial !== "";
  const showDate = date !== undefined && date !== "";
  const headerRows = settings.pageHeaderRows.filter(
    row => row.right.trim() || row.left.trim()
  );
  const showLogo = settings.headerShowLogo !== false;
  const logoSize = settings.headerLogoSize;
  const headerDividerBorder =
    settings.headerDividerStyle === "tricolor-stars"
      ? "none"
      : [
          `${settings.headerDividerWidthPt}pt`,
          settings.headerDividerStyle === "double"
            ? "double"
            : settings.headerDividerStyle,
          dividerColor,
        ].join(" ");
  const letterheadGridColumns = [
    "minmax(0, 1fr)",
    showLogo ? `${logoSize}px` : "0px",
    "minmax(0, 1fr)",
  ].join(" ");
  const headerTextStyle = {
    fontFamily: settings.headerFontFamily,
    fontSize: `${settings.headerFontSizePt}pt`,
    fontWeight: settings.headerFontWeight,
    color: settings.headerFontColor,
  };
  const metadataTextStyle = {
    fontFamily: settings.documentFontFamily,
    fontSize: `${settings.documentFontSizePt}pt`,
    fontWeight: settings.documentFontWeight,
    ...documentLineBoxStyle(settings.documentLineSpacing),
    color: settings.documentFontColor,
  };

  return (
    <>
      <header
        className="document-letterhead"
        data-document-print-section="header"
        style={{
          fontFamily: settings.headerFontFamily,
          fontSize: `${settings.headerFontSizePt}pt`,
          fontWeight: settings.headerFontWeight,
          color: settings.headerFontColor,
          lineHeight: 1.4,
          borderBottom: headerDividerBorder,
          paddingTop: `${settings.headerTopPaddingMm}mm`,
          paddingInline: `${settings.headerHorizontalPaddingMm}mm`,
          paddingBottom: `${settings.headerBottomPaddingMm}mm`,
        }}
        dir="rtl"
      >
        <div
          className="document-letterhead__row"
          data-testid="document-letterhead-row"
          style={{
            gridTemplateColumns: letterheadGridColumns,
            minHeight: showLogo ? logoSize : 0,
          }}
        >
          <div
            className="document-letterhead__cell document-letterhead__side document-letterhead__side--right"
            data-testid={
              headerRows.length
                ? "document-custom-header-rows-right"
                : undefined
            }
            dir="rtl"
            style={headerTextStyle}
          >
            {headerRows.map((row, index) => (
              <p
                key={`right-header-${index}`}
                className="document-letterhead__side-line"
                aria-hidden={!row.right.trim() || undefined}
              >
                {row.right.trim() || "\u00a0"}
              </p>
            ))}
          </div>
          <div
            className="document-letterhead__cell document-letterhead__logo-cell"
            data-testid="document-letterhead-logo-cell"
            style={{
              display: showLogo ? "flex" : "none",
              width: logoSize,
              height: logoSize,
            }}
          >
            {showLogo && logoUrl ? (
              <img
                src={logoUrl}
                alt="الشعار الرسمي"
                className="block object-contain"
                width={logoSize}
                height={logoSize}
                style={{ width: logoSize, height: logoSize }}
              />
            ) : null}
          </div>
          <div
            className="document-letterhead__cell document-letterhead__side document-letterhead__side--left"
            data-testid={
              headerRows.length ? "document-custom-header-rows-left" : undefined
            }
            dir="ltr"
            style={headerTextStyle}
          >
            {headerRows.map((row, index) => (
              <p
                key={`left-header-${index}`}
                className="document-letterhead__side-line"
                aria-hidden={!row.left.trim() || undefined}
              >
                {row.left.trim() || "\u00a0"}
              </p>
            ))}
          </div>
        </div>
        {settings.headerDividerStyle === "tricolor-stars" ? (
          <div
            className="document-tricolor-stars-divider"
            aria-label="فاصل أسود وأخضر مع ثلاث نجوم حمراء"
          >
            <span className="document-tricolor-stars-divider__line document-tricolor-stars-divider__line--black" />
            <svg
              className="document-tricolor-stars-divider__stars"
              viewBox="0 0 58 18"
              aria-hidden="true"
              focusable="false"
            >
              <path d="M8.5 1.2 10.4 6l5.8.4-4.4 3.7 1.4 5.6-4.7-3-4.7 3 1.4-5.6L.8 6.4 6.6 6l1.9-4.8Z" />
              <path d="M29 1.2 30.9 6l5.8.4-4.4 3.7 1.4 5.6-4.7-3-4.7 3 1.4-5.6-4.4-3.7 5.8-.4L29 1.2Z" />
              <path d="M49.5 1.2 51.4 6l5.8.4-4.4 3.7 1.4 5.6-4.7-3-4.7 3 1.4-5.6-4.4-3.7 5.8-.4 1.9-4.8Z" />
            </svg>
            <span className="document-tricolor-stars-divider__line document-tricolor-stars-divider__line--green" />
          </div>
        ) : null}
      </header>
      {showSerial || showDate ? (
        <section
          className="document-letterhead-metadata text-right"
          dir="rtl"
          data-testid="document-letterhead-metadata"
          aria-label="بيانات الوثيقة"
          style={metadataTextStyle}
        >
          {showSerial ? (
            <p
              className="whitespace-pre-wrap"
              data-testid="document-serial"
              style={documentParagraphStyle(settings.documentLineSpacing)}
            >
              <strong>الرقم:</strong> {displayedSerial}
            </p>
          ) : null}
          {showDate ? (
            <p
              className="whitespace-pre-wrap"
              data-testid="document-date"
              style={documentParagraphStyle(settings.documentLineSpacing)}
            >
              <strong>التاريخ:</strong> {visibleDate}
            </p>
          ) : null}
        </section>
      ) : null}
    </>
  );
}
