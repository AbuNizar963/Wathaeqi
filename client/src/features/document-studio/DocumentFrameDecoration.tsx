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
  framePosition?: "edge" | "text";
  frameOffsetMm?: number;
  frameOffsetsMm?: { top: number; right: number; bottom: number; left: number };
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
  framePosition = "text",
  frameOffsetMm = 2,
  frameOffsetsMm,
  className = "",
}: DocumentFrameDecorationProps) {
  const patternId = `document-page-border-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const selectedStyle = getWordDocumentFrameStyle(frameStyle);

  if (selectedStyle === "none") return null;

  const svgHeight =
    Math.ceil(Math.max(A4_FRAME_HEIGHT, pageHeightPx) / A4_FRAME_HEIGHT) *
    A4_FRAME_HEIGHT;
  // Match Word: measure the border either from the paper edge or from the
  // text area. Text-relative placement keeps a positive gap before the text.
  const pageUnitsPerMm = A4_FRAME_WIDTH / 210;
  const fallbackOffsetMm = Number.isFinite(frameOffsetMm)
    ? Math.min(35, Math.max(0, frameOffsetMm))
    : 2;
  const safeOffset = (value: number | undefined) =>
    typeof value === "number" && Number.isFinite(value)
      ? Math.min(35, Math.max(0, value))
      : fallbackOffsetMm;
  const insetFor = (textMarginMm: number, offsetMm: number) =>
    (framePosition === "edge"
      ? offsetMm
      : Math.max(0, textMarginMm - offsetMm)) * pageUnitsPerMm;
  const insets = {
    top: insetFor(pageMarginsMm.top, safeOffset(frameOffsetsMm?.top)),
    right: insetFor(pageMarginsMm.right, safeOffset(frameOffsetsMm?.right)),
    bottom: insetFor(pageMarginsMm.bottom, safeOffset(frameOffsetsMm?.bottom)),
    left: insetFor(pageMarginsMm.left, safeOffset(frameOffsetsMm?.left)),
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
