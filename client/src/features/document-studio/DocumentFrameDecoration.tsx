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

export type DocumentFrameInsets = {
  top: number;
  right: number;
  bottom: number;
  left: number;
};

/**
 * A portrait SVG rotated clockwise becomes a landscape page. Map the physical
 * landscape sides back to the portrait source axes before rotating its border.
 */
export function mapLandscapeFrameInsetsToPortrait(
  insets: DocumentFrameInsets
): DocumentFrameInsets {
  return {
    top: insets.right,
    right: insets.bottom,
    bottom: insets.left,
    left: insets.top,
  };
}

/** Rebuild the border using landscape-side offsets before rotation. */
export function prepareDocumentFrameForLandscape(frame: SVGSVGElement): void {
  const rawInsets = frame
    .getAttribute("data-document-frame-insets")
    ?.split(",")
    .map(Number);
  if (
    !rawInsets ||
    rawInsets.length !== 4 ||
    rawInsets.some(value => !Number.isFinite(value))
  ) {
    return;
  }

  const [top, right, bottom, left] = rawInsets;
  const insets = mapLandscapeFrameInsetsToPortrait({
    top: top!,
    right: right!,
    bottom: bottom!,
    left: left!,
  });
  const x = insets.left;
  const y = insets.top;
  const width = Math.max(1, A4_FRAME_WIDTH - insets.left - insets.right);
  const height = Math.max(1, A4_FRAME_HEIGHT - insets.top - insets.bottom);
  const style = frame.getAttribute("data-document-frame");
  const pattern = frame.querySelector("defs pattern");
  if (!pattern) return;

  const rectangles = Array.from(
    pattern.querySelectorAll<SVGRectElement>(":scope > rect")
  );
  const setRect = (
    rect: SVGRectElement,
    rectX: number,
    rectY: number,
    rectWidth: number,
    rectHeight: number
  ) => {
    rect.setAttribute("x", String(rectX));
    rect.setAttribute("y", String(rectY));
    rect.setAttribute("width", String(Math.max(1, rectWidth)));
    rect.setAttribute("height", String(Math.max(1, rectHeight)));
  };

  if (style === "shadow" && rectangles.length >= 2) {
    setRect(rectangles[0]!, x + 11, y + 11, width - 11, height - 11);
    setRect(rectangles[1]!, x, y, width, height);
    return;
  }
  if (style === "double" && rectangles.length >= 2) {
    setRect(rectangles[0]!, x, y, width, height);
    setRect(rectangles[1]!, x + 11, y + 11, width - 22, height - 22);
    return;
  }
  if (style === "three-dimensional" && rectangles.length >= 1) {
    setRect(rectangles[0]!, x, y, width, height);
    const paths = Array.from(pattern.querySelectorAll(":scope > path"));
    if (paths[0]) {
      paths[0].setAttribute(
        "d",
        `M${x + 8} ${y + height - 8}V${y + 8}H${x + width - 8}`
      );
    }
    if (paths[1]) {
      paths[1].setAttribute(
        "d",
        `M${x + width - 8} ${y + 8}V${y + height - 8}H${x + 8}`
      );
    }
    return;
  }
  if (rectangles[0]) setRect(rectangles[0], x, y, width, height);
}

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
  const patternId = `document-page-border-${useId().replace(
    /[^a-zA-Z0-9_-]/g,
    ""
  )}`;
  const selectedStyle = getWordDocumentFrameStyle(frameStyle);

  if (selectedStyle === "none") return null;

  const safePageHeightPx =
    Number.isFinite(pageHeightPx) && pageHeightPx > 0
      ? pageHeightPx
      : A4_FRAME_HEIGHT;
  const svgHeight =
    Math.ceil(Math.max(A4_FRAME_HEIGHT, safePageHeightPx) / A4_FRAME_HEIGHT) *
    A4_FRAME_HEIGHT;
  // Match Word: measure the border either from the paper edge or from the
  // text area. Text-relative placement keeps a positive gap before the text.
  const pageUnitsPerMm = A4_FRAME_WIDTH / 210;
  const safeTextMargin = (value: number | undefined) =>
    typeof value === "number" && Number.isFinite(value)
      ? Math.max(0, value)
      : 5;
  const fallbackOffsetMm = Number.isFinite(frameOffsetMm)
    ? Math.min(35, Math.max(0, frameOffsetMm))
    : 2;
  const safeOffset = (value: number | undefined) =>
    typeof value === "number" && Number.isFinite(value)
      ? Math.min(35, Math.max(0, value))
      : fallbackOffsetMm;
  const safeFrameWidthPt =
    Number.isFinite(frameWidthPt) && frameWidthPt > 0 ? frameWidthPt : 1;
  const strokeWidth = Math.max(0.9, Math.min(5, safeFrameWidthPt * 1.333));
  const halfStroke = strokeWidth / 2;
  const insetFor = (textMarginMm: number, offsetMm: number) => {
    const offsetPx = offsetMm * pageUnitsPerMm;
    // The visible gap is measured to the inner edge of the stroke:
    // centerline inset minus half a stroke puts that edge exactly
    // `offsetMm` away from the text area (or from the sheet edge).
    const centerlineInset =
      framePosition === "edge"
        ? offsetPx + halfStroke
        : (textMarginMm - offsetMm) * pageUnitsPerMm - halfStroke;
    // Keep the full stroke inside the physical page, even when the requested
    // edge offset is zero or the text margin is smaller than the stroke.
    return Math.max(halfStroke, centerlineInset);
  };
  const insets = {
    top: insetFor(
      safeTextMargin(pageMarginsMm.top),
      safeOffset(frameOffsetsMm?.top)
    ),
    right: insetFor(
      safeTextMargin(pageMarginsMm.right),
      safeOffset(frameOffsetsMm?.right)
    ),
    bottom: insetFor(
      safeTextMargin(pageMarginsMm.bottom),
      safeOffset(frameOffsetsMm?.bottom)
    ),
    left: insetFor(
      safeTextMargin(pageMarginsMm.left),
      safeOffset(frameOffsetsMm?.left)
    ),
  };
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
      data-document-frame-insets={[
        insets.top,
        insets.right,
        insets.bottom,
        insets.left,
      ].join(",")}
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
