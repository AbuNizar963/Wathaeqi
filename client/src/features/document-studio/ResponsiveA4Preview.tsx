import { useEffect, useRef, useState, type ReactNode } from "react";
import type { PlatformDocumentSettings } from "@shared/features/platform-settings/platformDocumentSettings";
import DocumentFrameDecoration from "./DocumentFrameDecoration";
import {
  A4_PREVIEW_PAGE_HEIGHT,
  A4_PREVIEW_WIDTH,
  getDocumentPageBreakOffsets,
  getDocumentPreviewPageHeight,
} from "./documentPageLayout";

type ResponsiveA4PreviewProps = {
  children: ReactNode;
  pageRef?: { current: HTMLDivElement | null };
  settings?: PlatformDocumentSettings;
};

export function DocumentPageBreakMarkers({
  pageHeight,
  scale,
}: {
  pageHeight: number;
  scale: number;
}) {
  return getDocumentPageBreakOffsets(pageHeight, scale).map((top, index) => (
    <div
      key={`a4-page-break-${index + 1}`}
      aria-hidden="true"
      className="document-a4-page-break-marker"
      style={{
        left: "50%",
        top,
        width: A4_PREVIEW_WIDTH * scale,
      }}
    >
      <span className="document-a4-page-break-marker__label">
        بداية الصفحة {index + 2}
      </span>
    </div>
  ));
}

/**
 * Keeps the document at its native A4 layout width and scales only the
 * on-screen presentation to the available viewport. Print styles can still
 * use the untransformed physical page dimensions.
 */
export default function ResponsiveA4Preview({
  children,
  pageRef,
  settings,
}: ResponsiveA4PreviewProps) {
  const viewportRef = useRef<HTMLDivElement>(null);
  const internalPageRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef<number | null>(null);
  const [layout, setLayout] = useState({
    scale: 1,
    height: A4_PREVIEW_PAGE_HEIGHT,
    pageHeight: A4_PREVIEW_PAGE_HEIGHT,
  });
  useEffect(() => {
    const viewport = viewportRef.current;
    const page = internalPageRef.current;
    if (!viewport || !page) return;

    if (pageRef) pageRef.current = page;

    let measuredLayout = {
      scale: 1,
      height: A4_PREVIEW_PAGE_HEIGHT,
      pageHeight: A4_PREVIEW_PAGE_HEIGHT,
    };
    const measureLayout = () => {
      const availableWidth = viewport.clientWidth;
      if (availableWidth <= 0) return;

      const scale = Math.min(1, availableWidth / A4_PREVIEW_WIDTH);
      // Measure the content without the previous calculated minimum height.
      // Otherwise a long document can never shrink after its text is shortened:
      // scrollHeight keeps including the old page-height floor.
      const previousMinHeight = page.style.minHeight;
      const decorations = Array.from(
        page.querySelectorAll<HTMLElement | SVGElement>(
          ".document-watermark-layer, svg[data-document-frame]"
        )
      );
      const previousDecorationDisplays = decorations.map(
        decoration => decoration.style.display
      );
      let contentHeight = 0;
      try {
        page.style.minHeight = "0";
        // Decorative layers use page-sized SVG viewBoxes. Hide them only while
        // measuring so an old frame height cannot keep the content area tall.
        decorations.forEach(decoration => {
          decoration.style.display = "none";
        });
        contentHeight = Math.max(page.scrollHeight, page.offsetHeight);
      } finally {
        page.style.minHeight = previousMinHeight;
        decorations.forEach((decoration, index) => {
          decoration.style.display = previousDecorationDisplays[index] ?? "";
        });
      }
      const pageHeight = getDocumentPreviewPageHeight(contentHeight);
      const nextLayout = {
        scale,
        height: Math.ceil(pageHeight * scale),
        pageHeight,
      };
      if (
        nextLayout.scale !== measuredLayout.scale ||
        nextLayout.height !== measuredLayout.height ||
        nextLayout.pageHeight !== measuredLayout.pageHeight
      ) {
        measuredLayout = nextLayout;
        setLayout(nextLayout);
      }
    };
    const updateLayout = () => {
      if (frameRef.current !== null) return;
      frameRef.current = requestAnimationFrame(() => {
        frameRef.current = null;
        measureLayout();
      });
    };

    updateLayout();
    const observer = new ResizeObserver(updateLayout);
    observer.observe(viewport);
    for (const child of Array.from(page.children)) {
      if (
        child.matches(".document-watermark-layer, svg[data-document-frame]")
      ) {
        continue;
      }
      observer.observe(child);
    }

    return () => {
      observer.disconnect();
      if (frameRef.current !== null) {
        cancelAnimationFrame(frameRef.current);
        frameRef.current = null;
      }
      if (pageRef?.current === page) pageRef.current = null;
    };
  }, [pageRef]);

  const pagePadding = [
    `${settings?.pageMarginTopMm ?? 10}mm`,
    `${settings?.pageMarginRightMm ?? 10}mm`,
    `${settings?.pageMarginBottomMm ?? 10}mm`,
    `${settings?.pageMarginLeftMm ?? 10}mm`,
  ].join(" ");
  return (
    <div
      ref={viewportRef}
      className="document-paper-viewport document-a4-preview-viewport"
      style={{
        position: "relative",
        width: "100%",
        height: layout.height,
        overflow: "hidden",
        touchAction: "pan-y",
      }}
    >
      <div
        ref={internalPageRef}
        className="document-a4-page document-a4-preview-page"
        style={{
          width: A4_PREVIEW_WIDTH,
          minWidth: A4_PREVIEW_WIDTH,
          maxWidth: "none",
          minHeight: layout.pageHeight,
          position: "absolute",
          left: "50%",
          transform: `translateX(-50%) scale(${layout.scale})`,
          transformOrigin: "top center",
          padding: pagePadding,
          boxSizing: "border-box",
          backgroundImage: "none",
          border: "none",
          boxShadow: "none",
        }}
      >
        <DocumentFrameDecoration
          frameStyle={settings?.frameStyle ?? "none"}
          frameColor={settings?.frameColor ?? "#000000"}
          frameWidthPt={settings?.frameWidthPt ?? 1}
          pageHeightPx={layout.pageHeight}
        />
        {children}
      </div>
      <DocumentPageBreakMarkers
        pageHeight={layout.pageHeight}
        scale={layout.scale}
      />
    </div>
  );
}
