import { useId, type CSSProperties } from "react";
import {
  getWordDocumentFrameStyle,
  type DocumentFrameStyle,
  type WordDocumentFrameStyle,
} from "@shared/features/platform-settings/platformDocumentSettings";

type DocumentFrameDecorationProps = {
  frameStyle: DocumentFrameStyle;
  frameColor: string;
  frameWidthPt: number;
  pageHeightPx?: number;
  pageMarginsMm?: { top: number; right: number; bottom: number; left: number };
  className?: string;
};

const A4_FRAME_WIDTH = 794;
const A4_FRAME_HEIGHT = 1123;

function PageBorder({
  style,
  color,
  strokeWidth,
  insets,
}: {
  style: WordDocumentFrameStyle;
  color: string;
  strokeWidth: number;
  insets: { top: number; right: number; bottom: number; left: number };
}) {
  const pageWidth = A4_FRAME_WIDTH;
  const pageHeight = A4_FRAME_HEIGHT;
  const x = insets.left;
  const y = insets.top;
  const width = Math.max(1, pageWidth - insets.left - insets.right);
  const height = Math.max(1, pageHeight - insets.top - insets.bottom);
  if (style === "none") return null;

  if (style === "shadow") {
    return (
      <>
        <rect
          x={x + 11}
          y={y + 11}
          width={Math.max(1, width - 11)}
          height={Math.max(1, height - 11)}
          fill="none"
          stroke="#64748b"
          strokeOpacity="0.75"
          strokeWidth={strokeWidth}
        />
        <rect
          x={x}
          y={y}
          width={width}
          height={height}
          fill="none"
          stroke={color}
          strokeWidth={strokeWidth}
        />
      </>
    );
  }

  if (style === "three-dimensional") {
    return (
      <>
        <rect
          x={x}
          y={y}
          width={width}
          height={height}
          fill="none"
          stroke="#475569"
          strokeWidth={strokeWidth}
        />
        <path
          d={`M${x + 8} ${y + height - 8}V${y + 8}H${x + width - 8}`}
          fill="none"
          stroke="#ffffff"
          strokeOpacity="0.9"
          strokeWidth={Math.max(0.8, strokeWidth * 0.8)}
        />
        <path
          d={`M${x + width - 8} ${y + 8}V${y + height - 8}H${x + 8}`}
          fill="none"
          stroke={color}
          strokeWidth={Math.max(0.8, strokeWidth * 0.8)}
        />
      </>
    );
  }

  if (style === "double") {
    return (
      <>
        <rect
          x={x}
          y={y}
          width={width}
          height={height}
          fill="none"
          stroke={color}
          strokeWidth={strokeWidth}
        />
        <rect
          x={x + 11}
          y={y + 11}
          width={Math.max(1, width - 22)}
          height={Math.max(1, height - 22)}
          fill="none"
          stroke={color}
          strokeOpacity="0.82"
          strokeWidth={Math.max(0.7, strokeWidth * 0.75)}
        />
      </>
    );
  }

  return (
    <rect
      x={x}
      y={y}
      width={width}
      height={height}
      fill="none"
      stroke={color}
      strokeWidth={strokeWidth}
    />
  );
}

export default function DocumentFrameDecoration({
  frameStyle,
  frameColor,
  frameWidthPt,
  pageHeightPx = A4_FRAME_HEIGHT,
  pageMarginsMm = { top: 5, right: 5, bottom: 5, left: 5 },
  className = "",
}: DocumentFrameDecorationProps) {
  const patternId = `document-page-border-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const selectedStyle = getWordDocumentFrameStyle(frameStyle);

  if (selectedStyle === "none") return null;

  const svgHeight =
    Math.ceil(Math.max(A4_FRAME_HEIGHT, pageHeightPx) / A4_FRAME_HEIGHT) *
    A4_FRAME_HEIGHT;
  // Keep the border outside the editable text box. Preserve the user's
  // configured text margins and reserve a 2 mm visual clearance to the frame.
  const pageUnitsPerMm = A4_FRAME_WIDTH / 210;
  const clearanceMm = 2;
  const insets = {
    top: Math.max(0, pageMarginsMm.top - clearanceMm) * pageUnitsPerMm,
    right: Math.max(0, pageMarginsMm.right - clearanceMm) * pageUnitsPerMm,
    bottom: Math.max(0, pageMarginsMm.bottom - clearanceMm) * pageUnitsPerMm,
    left: Math.max(0, pageMarginsMm.left - clearanceMm) * pageUnitsPerMm,
  };
  const strokeWidth = Math.max(0.9, Math.min(5, frameWidthPt * 1.333));
  const style: CSSProperties = {
    position: "absolute",
    inset: 0,
    width: "100%",
    height: "100%",
    overflow: "hidden",
    pointerEvents: "none",
    zIndex: 2,
  };

  return (
    <svg
      aria-hidden="true"
      focusable="false"
      data-document-frame={selectedStyle}
      className={className}
      viewBox={`0 0 ${A4_FRAME_WIDTH} ${svgHeight}`}
      preserveAspectRatio="none"
      style={style}
    >
      <defs>
        <pattern
          id={patternId}
          x="0"
          y="0"
          width={A4_FRAME_WIDTH}
          height={A4_FRAME_HEIGHT}
          patternUnits="userSpaceOnUse"
          patternContentUnits="userSpaceOnUse"
        >
          <PageBorder
            style={selectedStyle}
            color={frameColor}
            strokeWidth={strokeWidth}
            insets={insets}
          />
        </pattern>
      </defs>
      <rect width="100%" height="100%" fill={`url(#${patternId})`} />
    </svg>
  );
}
