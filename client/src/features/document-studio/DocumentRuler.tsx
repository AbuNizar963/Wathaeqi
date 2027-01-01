import type { CSSProperties } from "react";
import type { PlatformDocumentSettings } from "@shared/features/platform-settings/platformDocumentSettings";
import { getPageDimensionsMm } from "./documentPageSetup";

type DocumentRulerProps = {
  settings: Pick<
    PlatformDocumentSettings,
    | "pageMarginTopMm"
    | "pageMarginRightMm"
    | "pageMarginBottomMm"
    | "pageMarginLeftMm"
    | "pageSetup"
  >;
  /** Native page width in CSS pixels (96dpi). */
  pageWidthPx: number;
  /** Native page height in CSS pixels (96dpi). */
  pageHeightPx: number;
};

/**
 * Word-style rulers. They are purely visual aids rendered outside the
 * printable page clone, so they never enter print/PDF output. Tick marks
 * are generated from the real page size and margins.
 */
export default function DocumentRuler({
  settings,
  pageWidthPx,
  pageHeightPx,
}: DocumentRulerProps) {
  const { widthMm } = getPageDimensionsMm(settings.pageSetup);
  const rightMm = settings.pageMarginRightMm;
  const leftMm = settings.pageMarginLeftMm;
  const topMm = settings.pageMarginTopMm;
  const bottomMm = settings.pageMarginBottomMm;

  const horizontalTicks: { mm: number; major: boolean }[] = [];
  for (let mm = 0; mm <= Math.floor(widthMm); mm += 5) {
    horizontalTicks.push({ mm, major: mm % 10 === 0 });
  }
  const verticalTicks: { mm: number; major: boolean }[] = [];
  const heightMm = getPageDimensionsMm(settings.pageSetup).heightMm;
  for (let mm = 0; mm <= Math.floor(heightMm); mm += 10) {
    verticalTicks.push({ mm, major: mm % 50 === 0 });
  }

  const mmToPxX = (mm: number) => (mm / widthMm) * pageWidthPx;
  const mmToPxY = (mm: number) => (mm / heightMm) * pageHeightPx;

  const rulerStyle: CSSProperties = {
    position: "relative",
    flexShrink: 0,
    background: "var(--muted)",
    color: "var(--muted-foreground)",
    overflow: "hidden",
    userSelect: "none",
  };

  return (
    <div
      className="document-ruler document-studio-no-print"
      dir="ltr"
      aria-hidden="true"
      data-testid="document-ruler"
    >
      <div
        className="document-ruler-corner"
        style={{ ...rulerStyle, width: 24, height: 24 }}
      />
      <div
        className="document-ruler-horizontal"
        style={{ ...rulerStyle, height: 24, flex: 1 }}
      >
        <div
          className="document-ruler-margin document-ruler-margin--right"
          style={{
            position: "absolute",
            top: 0,
            bottom: 0,
            left: 0,
            width: mmToPxX(rightMm),
            background: "color-mix(in srgb, var(--border) 65%, transparent)",
            borderRight: "1px solid var(--border)",
          }}
        />
        <div
          className="document-ruler-margin document-ruler-margin--left"
          style={{
            position: "absolute",
            top: 0,
            bottom: 0,
            right: 0,
            width: mmToPxX(leftMm),
            background: "color-mix(in srgb, var(--border) 65%, transparent)",
            borderLeft: "1px solid var(--border)",
          }}
        />
        {horizontalTicks.map(tick => (
          <span
            key={`h-${tick.mm}`}
            className="document-ruler-tick"
            style={{
              position: "absolute",
              bottom: 0,
              left: mmToPxX(tick.mm),
              width: 1,
              height: tick.major ? 10 : 6,
              background: "currentColor",
              opacity: tick.major ? 0.9 : 0.5,
            }}
          >
            {tick.major ? (
              <span
                style={{
                  position: "absolute",
                  bottom: 12,
                  left: 2,
                  fontSize: 8,
                  lineHeight: 1,
                }}
              >
                {tick.mm}
              </span>
            ) : null}
          </span>
        ))}
      </div>
      <div
        className="document-ruler-vertical"
        style={{ ...rulerStyle, width: 24 }}
      >
        <div
          className="document-ruler-margin document-ruler-margin--top"
          style={{
            position: "absolute",
            left: 0,
            right: 0,
            top: 0,
            height: mmToPxY(topMm),
            background: "color-mix(in srgb, var(--border) 65%, transparent)",
            borderBottom: "1px solid var(--border)",
          }}
        />
        <div
          className="document-ruler-margin document-ruler-margin--bottom"
          style={{
            position: "absolute",
            left: 0,
            right: 0,
            bottom: 0,
            height: mmToPxY(bottomMm),
            background: "color-mix(in srgb, var(--border) 65%, transparent)",
            borderTop: "1px solid var(--border)",
          }}
        />
        {verticalTicks.map(tick => (
          <span
            key={`v-${tick.mm}`}
            className="document-ruler-tick"
            style={{
              position: "absolute",
              left: 0,
              top: mmToPxY(tick.mm),
              height: 1,
              width: tick.major ? 10 : 6,
              background: "currentColor",
              opacity: tick.major ? 0.9 : 0.5,
            }}
          />
        ))}
      </div>
    </div>
  );
}
