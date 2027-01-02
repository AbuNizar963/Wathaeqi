import { useEffect, useRef, useState, type ReactNode } from "react";
import { Maximize2, Minimize2, Minus, Plus, Scan } from "lucide-react";
import type { PlatformDocumentSettings } from "@shared/features/platform-settings/platformDocumentSettings";
import DocumentFrameDecoration from "./DocumentFrameDecoration";
import { getDocumentPagePaddingMm } from "./documentPageMargins";
import {
  A4_PREVIEW_PAGE_HEIGHT,
  A4_PREVIEW_WIDTH,
  getDocumentPageBreakOffsets,
  getDocumentPreviewPageHeight,
} from "./documentPageLayout";
import "./responsiveA4Preview.css";
import "./wordEditor.css";
import DocumentRuler from "./DocumentRuler";
import DocumentRulerInteractive, {
  type RulerIndentKind,
  type RulerMarginSide,
  type RulerTabStop,
} from "./DocumentRulerInteractive";
import { getPagePreviewSizePx } from "./documentPageSetup";
import { normalizeDocumentPageSetup } from "@/features/platform-settings/normalizePlatformDocumentSettings";

type ResponsiveA4PreviewProps = {
  children: ReactNode;
  pageRef?: { current: HTMLDivElement | null };
  settings?: PlatformDocumentSettings;
  /** Editor-only presentation controls; other preview consumers stay unchanged. */
  showControls?: boolean;
  /** Word-style ruler/grid aids (screen only, never printed). */
  showRuler?: boolean;
  showGrid?: boolean;
  /** Interactive Word ruler wiring (editing surface only). */
  rulerInteractive?: boolean;
  onRulerMarginChange?: (side: RulerMarginSide, valueMm: number) => void;
  rulerTabStops?: readonly RulerTabStop[];
  onRulerTabStopsChange?: (stops: RulerTabStop[]) => void;
  rulerIndentsMm?: {
    firstLineMm: number;
    hangingMm: number;
    leftMm: number;
    rightMm: number;
  } | null;
  onRulerIndentChange?: (kind: RulerIndentKind, valueMm: number) => void;
};

const MAX_ZOOM = 3;
const ZOOM_STEP = 0.25;

/** Screen geometry only: the page itself always retains its native A4 width. */
export function getResponsiveA4PreviewLayout(
  availableWidth: number,
  contentHeight: number,
  zoom = 1
) {
  const width = Number.isFinite(availableWidth)
    ? Math.max(1, availableWidth)
    : A4_PREVIEW_WIDTH;
  const fitScale = Math.min(1, width / A4_PREVIEW_WIDTH);
  const safeZoom = Number.isFinite(zoom)
    ? Math.min(MAX_ZOOM, Math.max(1, zoom))
    : 1;
  const scale = fitScale * safeZoom;
  const pageHeight = getDocumentPreviewPageHeight(contentHeight);
  return {
    fitScale,
    scale,
    pageHeight,
    width: Math.ceil(A4_PREVIEW_WIDTH * scale),
    height: Math.ceil(pageHeight * scale),
  };
}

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
 * on-screen presentation. Controls, scrollbars and page-break markers live
 * outside pageRef so none can enter a print/export clone.
 */
export default function ResponsiveA4Preview({
  children,
  pageRef,
  settings,
  showControls = false,
  showRuler,
  showGrid,
  rulerInteractive = false,
  onRulerMarginChange,
  rulerTabStops,
  onRulerTabStopsChange,
  rulerIndentsMm,
  onRulerIndentChange,
}: ResponsiveA4PreviewProps) {
  const previewRef = useRef<HTMLDivElement>(null);
  const viewportRef = useRef<HTMLDivElement>(null);
  const internalPageRef = useRef<HTMLDivElement>(null);
  const fullscreenButtonRef = useRef<HTMLButtonElement>(null);
  const frameRef = useRef<number | null>(null);
  const [zoom, setZoom] = useState(1);
  const [fullscreen, setFullscreen] = useState(false);
  const isFullscreen = showControls && fullscreen;
  const [layout, setLayout] = useState({
    fitScale: 1,
    pageHeight: A4_PREVIEW_PAGE_HEIGHT,
  });
  const scale = layout.fitScale * (showControls ? zoom : 1);
  const scaledWidth = Math.ceil(A4_PREVIEW_WIDTH * scale);
  const scaledHeight = Math.ceil(layout.pageHeight * scale);

  useEffect(() => {
    const viewport = viewportRef.current;
    const page = internalPageRef.current;
    if (!viewport || !page) return;

    if (pageRef) pageRef.current = page;
    let disposed = false;

    const measureLayout = () => {
      const availableWidth = viewport.clientWidth;
      if (availableWidth <= 0) return;

      // Temporarily remove the previous page-height floor, otherwise a long
      // document can never shrink after its text is shortened.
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
      const next = getResponsiveA4PreviewLayout(availableWidth, contentHeight);
      setLayout(previous =>
        previous.fitScale === next.fitScale &&
        previous.pageHeight === next.pageHeight
          ? previous
          : { fitScale: next.fitScale, pageHeight: next.pageHeight }
      );
    };
    const updateLayout = () => {
      if (disposed || frameRef.current !== null) return;
      frameRef.current = requestAnimationFrame(() => {
        frameRef.current = null;
        measureLayout();
      });
    };

    updateLayout();
    const observer = new ResizeObserver(updateLayout);
    observer.observe(viewport);
    const observeContent = () => {
      for (const child of Array.from(page.children)) {
        if (
          child.matches(".document-watermark-layer, svg[data-document-frame]")
        ) {
          continue;
        }
        observer.observe(child);
      }
    };
    observeContent();
    // Observe text/child changes, not our temporary measurement styles.
    const mutationObserver = new MutationObserver(() => {
      observeContent();
      updateLayout();
    });
    mutationObserver.observe(page, {
      childList: true,
      characterData: true,
      subtree: true,
    });
    window.addEventListener("resize", updateLayout);
    document.fonts?.ready.then(updateLayout);

    return () => {
      disposed = true;
      observer.disconnect();
      mutationObserver.disconnect();
      window.removeEventListener("resize", updateLayout);
      if (frameRef.current !== null) {
        cancelAnimationFrame(frameRef.current);
        frameRef.current = null;
      }
      if (pageRef?.current === page) pageRef.current = null;
    };
  }, [pageRef]);

  useEffect(() => {
    if (!isFullscreen) return;
    const preview = previewRef.current;
    if (!preview) return;
    const previousFocus = document.activeElement as HTMLElement | null;
    const scrollX = window.scrollX;
    const scrollY = window.scrollY;
    const body = document.body;
    const bodyProperties = ["overflow", "position", "top", "left", "width"];
    const previousStyles = bodyProperties.map(property => [
      property,
      body.style.getPropertyValue(property),
      body.style.getPropertyPriority(property),
    ]);
    const previousRootOverflow = document.documentElement.style.overflow;
    // Fixed-body locking also prevents background rubber-band scrolling on iOS.
    Object.assign(body.style, {
      overflow: "hidden",
      position: "fixed",
      top: `-${scrollY}px`,
      left: `-${scrollX}px`,
      width: "100%",
    });
    document.documentElement.style.overflow = "hidden";

    // Keep the same editor DOM mounted while making everything outside the
    // fullscreen surface unavailable to keyboard and assistive-technology users.
    const outside: { element: HTMLElement; inert: boolean }[] = [];
    let branch: HTMLElement = preview;
    while (branch.parentElement) {
      for (const sibling of Array.from(branch.parentElement.children)) {
        if (sibling !== branch && sibling instanceof HTMLElement) {
          outside.push({ element: sibling, inert: sibling.inert });
          sibling.inert = true;
        }
      }
      branch = branch.parentElement;
      if (branch === body) break;
    }
    fullscreenButtonRef.current?.focus({ preventScroll: true });

    const getFocusable = () =>
      Array.from(
        preview.querySelectorAll<HTMLElement>(
          'button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [contenteditable="true"], [tabindex]:not([tabindex="-1"])'
        )
      ).filter(
        element => element.tabIndex >= 0 && element.getClientRects().length > 0
      );
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        setFullscreen(false);
      }
      if (event.key !== "Tab") return;
      const focusable = getFocusable();
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (!first || !last) {
        event.preventDefault();
        preview.focus();
      } else if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", onKeyDown, true);
    return () => {
      document.removeEventListener("keydown", onKeyDown, true);
      outside.forEach(({ element, inert }) => {
        element.inert = inert;
      });
      previousStyles.forEach(([property, value, priority]) => {
        if (value) body.style.setProperty(property!, value, priority);
        else body.style.removeProperty(property!);
      });
      document.documentElement.style.overflow = previousRootOverflow;
      window.scrollTo({ left: scrollX, top: scrollY, behavior: "instant" });
      if (previousFocus?.isConnected)
        previousFocus.focus({ preventScroll: true });
    };
  }, [isFullscreen]);

  const resetZoom = () => {
    setZoom(1);
    viewportRef.current?.scrollTo({ left: 0, top: 0 });
  };
  const pagePadding = getDocumentPagePaddingMm(settings);
  // The frame is drawn at its configured absolute position from the raw
  // margins; only the text padding grows (see getDocumentPagePaddingMm)
  // until the frame-to-text clearance is wide enough, like Word.
  const legacyFrameOffset = settings?.frameOffsetMm ?? 2;
  const pageSetup = normalizeDocumentPageSetup(settings?.pageSetup);
  const previewSize = getPagePreviewSizePx(pageSetup);
  const rulerVisible = showRuler ?? pageSetup.showRuler;
  const gridVisible = showGrid ?? pageSetup.showGrid;
  return (
    <div
      ref={previewRef}
      className={`document-paper-viewport document-a4-preview-viewport${showControls ? " document-a4-preview--controlled" : ""}${isFullscreen ? " document-a4-preview--fullscreen" : ""}`}
      role={isFullscreen ? "dialog" : undefined}
      aria-modal={isFullscreen ? true : undefined}
      aria-label={isFullscreen ? "معاينة الوثيقة بملء الشاشة" : undefined}
      tabIndex={isFullscreen ? -1 : undefined}
    >
      {showControls ? (
        <div
          className="document-a4-preview-toolbar document-studio-no-print"
          dir="rtl"
        >
          <span className="document-a4-preview-title">معاينة A4</span>
          <div
            className="document-a4-preview-zoom"
            role="group"
            aria-label="مستوى تكبير المعاينة"
          >
            <button
              type="button"
              aria-label="تصغير المعاينة"
              title="تصغير المعاينة"
              onClick={() => setZoom(value => Math.max(1, value - ZOOM_STEP))}
              disabled={zoom <= 1}
            >
              <Minus aria-hidden="true" />
            </button>
            <output
              className="document-a4-preview-scale"
              aria-live="polite"
              aria-label="نسبة تكبير المعاينة"
              dir="ltr"
            >
              {Math.round(scale * 100)}%
            </output>
            <button
              type="button"
              aria-label="تكبير المعاينة"
              title="تكبير المعاينة"
              onClick={() =>
                setZoom(value => Math.min(MAX_ZOOM, value + ZOOM_STEP))
              }
              disabled={zoom >= MAX_ZOOM}
            >
              <Plus aria-hidden="true" />
            </button>
            <button
              type="button"
              aria-label="ملاءمة المعاينة لعرض الشاشة"
              title="ملاءمة العرض"
              onClick={resetZoom}
            >
              <Scan aria-hidden="true" />
            </button>
          </div>
          <button
            ref={fullscreenButtonRef}
            type="button"
            className="document-a4-preview-fullscreen-button"
            aria-label={isFullscreen ? "إنهاء ملء الشاشة" : "ملء الشاشة"}
            title={isFullscreen ? "إنهاء ملء الشاشة (Escape)" : "ملء الشاشة"}
            aria-pressed={isFullscreen}
            onClick={() => setFullscreen(value => !value)}
          >
            {isFullscreen ? (
              <Minimize2 aria-hidden="true" />
            ) : (
              <Maximize2 aria-hidden="true" />
            )}
            <span>{isFullscreen ? "خروج" : "ملء الشاشة"}</span>
          </button>
        </div>
      ) : null}
      {rulerVisible && settings ? (
        rulerInteractive ? (
          <DocumentRulerInteractive
            settings={settings}
            pageWidthPx={previewSize.widthPx}
            pageHeightPx={previewSize.heightPx}
            interactive
            onMarginChange={onRulerMarginChange}
            tabStops={rulerTabStops ?? []}
            onTabStopsChange={onRulerTabStopsChange}
            indentsMm={rulerIndentsMm ?? null}
            onIndentChange={onRulerIndentChange}
          />
        ) : (
          <DocumentRuler
            settings={settings}
            pageWidthPx={previewSize.widthPx}
            pageHeightPx={previewSize.heightPx}
          />
        )
      ) : null}
      <div
        ref={viewportRef}
        className="document-a4-preview-scrollport"
        dir="rtl"
        tabIndex={showControls ? 0 : undefined}
        role={showControls ? "region" : undefined}
        aria-label={
          showControls ? "ورقة الوثيقة؛ يمكن تمريرها عند التكبير" : undefined
        }
      >
        <div
          className="document-a4-preview-canvas"
          style={{ width: scaledWidth, height: scaledHeight }}
        >
          <div
            ref={internalPageRef}
            className={`document-a4-page document-a4-preview-page${gridVisible ? " document-a4-page--with-grid" : ""}`}
            data-document-grid={gridVisible ? "true" : undefined}
            dir="rtl"
            style={{
              width: previewSize.widthPx,
              minWidth: previewSize.widthPx,
              maxWidth: "none",
              minHeight: layout.pageHeight,
              position: "absolute",
              left: "50%",
              transform: `translateX(-50%) scale(${scale})`,
              transformOrigin: "top center",
              padding: pagePadding,
              boxSizing: "border-box",
              backgroundImage: "none",
              border: "none",
              borderRadius: 0,
              boxShadow: "none",
            }}
          >
            <DocumentFrameDecoration
              frameStyle={settings?.frameStyle ?? "none"}
              frameColor={settings?.frameColor ?? "#000000"}
              frameWidthPt={settings?.frameWidthPt ?? 1}
              pageHeightPx={layout.pageHeight}
              pageMarginsMm={{
                top: settings?.pageMarginTopMm ?? 5,
                right: settings?.pageMarginRightMm ?? 5,
                bottom: settings?.pageMarginBottomMm ?? 5,
                left: settings?.pageMarginLeftMm ?? 5,
              }}
              framePosition={settings?.framePosition ?? "text"}
              frameOffsetMm={settings?.frameOffsetMm ?? 2}
              frameOffsetsMm={{
                top: settings?.frameOffsetTopMm ?? legacyFrameOffset,
                right: settings?.frameOffsetRightMm ?? legacyFrameOffset,
                bottom: settings?.frameOffsetBottomMm ?? legacyFrameOffset,
                left: settings?.frameOffsetLeftMm ?? legacyFrameOffset,
              }}
            />
            {children}
          </div>
          <DocumentPageBreakMarkers
            pageHeight={layout.pageHeight}
            scale={scale}
          />
        </div>
      </div>
    </div>
  );
}
