import { useCallback, useRef, useState, type CSSProperties } from "react";
import type { PlatformDocumentSettings } from "@shared/features/platform-settings/platformDocumentSettings";
import { getPageDimensionsMm } from "./documentPageSetup";

export type RulerMarginSide = "top" | "right" | "bottom" | "left";
export type RulerTabAlign = "left" | "center" | "right" | "decimal";
export type RulerTabStop = { positionMm: number; align: RulerTabAlign };
export type RulerIndentKind = "firstLine" | "hanging" | "left" | "right";

export type DocumentRulerInteractiveProps = {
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
  /** When false the ruler stays a pure visual aid (print/preview modes). */
  interactive?: boolean;
  onMarginChange?: (side: RulerMarginSide, valueMm: number) => void;
  /** Tab stops for the active paragraph (Word ruler tab selector area). */
  tabStops?: readonly RulerTabStop[];
  onTabStopsChange?: (stops: RulerTabStop[]) => void;
  /** Paragraph indents in mm relative to the text area; null = unavailable. */
  indentsMm?: {
    firstLineMm: number;
    hangingMm: number;
    leftMm: number;
    rightMm: number;
  } | null;
  onIndentChange?: (kind: RulerIndentKind, valueMm: number) => void;
};

const MAX_MARGIN_MM = 35;
const TAB_ALIGN_CYCLE: RulerTabAlign[] = ["left", "center", "right", "decimal"];
const TAB_ALIGN_LABEL: Record<RulerTabAlign, string> = {
  left: "تبويب أيسر",
  center: "تبويب وسطي",
  right: "تبويب أيمن",
  decimal: "تبويب عشري",
};

function clampMargin(mm: number): number {
  if (!Number.isFinite(mm)) return 0;
  return Math.round(Math.min(MAX_MARGIN_MM, Math.max(0, mm)) * 10) / 10;
}

function clampIndent(mm: number): number {
  if (!Number.isFinite(mm)) return 0;
  return Math.round(Math.min(50, Math.max(-50, mm)) * 10) / 10;
}

/** Tab stops are stored relative to the text edge, like Word (range -50..200). */
function clampTabPosition(mm: number): number {
  if (!Number.isFinite(mm)) return 0;
  return Math.round(Math.min(200, Math.max(-50, mm)) * 10) / 10;
}

/**
 * Word-style interactive rulers.
 *
 * Horizontal ruler (LTR page coordinates like Word):
 * - Drag the grey margin blocks / edges to change page margins live.
 * - Click the tab selector at the far left to cycle the tab-stop type,
 *   then click the ruler to add a tab stop; drag a stop off the ruler to
 *   remove it (exactly like Word).
 * - Drag the indent markers (first-line triangle, hanging triangle, left
 *   indent block, right indent triangle) to indent the active paragraph.
 *
 * Vertical ruler: drag the top/bottom margin blocks.
 *
 * Everything is an editing aid rendered outside the printable page clone,
 * so it never enters print/PDF output. When `interactive` is false (or no
 * callbacks are provided) it degrades to the previous purely visual ruler.
 * Keyboard: handles are focusable sliders (arrow keys move by 0.5mm,
 * Shift+arrow by 2mm) with Arabic aria labels and live value readouts.
 */
export default function DocumentRulerInteractive({
  settings,
  pageWidthPx,
  pageHeightPx,
  interactive = false,
  onMarginChange,
  tabStops = [],
  onTabStopsChange,
  indentsMm = null,
  onIndentChange,
}: DocumentRulerInteractiveProps) {
  const { widthMm, heightMm } = getPageDimensionsMm(settings.pageSetup);
  const margins = {
    top: settings.pageMarginTopMm,
    right: settings.pageMarginRightMm,
    bottom: settings.pageMarginBottomMm,
    left: settings.pageMarginLeftMm,
  };
  const canEditMargins = interactive && !!onMarginChange;
  const canEditTabs = interactive && !!onTabStopsChange;
  const canEditIndents = interactive && !!onIndentChange && !!indentsMm;

  const horizontalRef = useRef<HTMLDivElement | null>(null);
  const verticalRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<{
    kind: "margin" | "tab" | "indent";
    side?: RulerMarginSide;
    tabIndex?: number;
    indentKind?: RulerIndentKind;
    pointerId: number;
  } | null>(null);

  const mmToPxX = useCallback(
    (mm: number) => (mm / widthMm) * pageWidthPx,
    [widthMm, pageWidthPx]
  );
  const mmToPxY = useCallback(
    (mm: number) => (mm / heightMm) * pageHeightPx,
    [heightMm, pageHeightPx]
  );
  const pxToMmX = useCallback(
    (px: number) => (px / pageWidthPx) * widthMm,
    [pageWidthPx, widthMm]
  );
  const pxToMmY = useCallback(
    (px: number) => (px / pageHeightPx) * heightMm,
    [pageHeightPx, heightMm]
  );

  const applyDrag = useCallback(
    (clientX: number, clientY: number) => {
      const drag = dragRef.current;
      if (!drag) return;
      if (drag.kind === "margin" && drag.side) {
        const horizontal = drag.side === "left" || drag.side === "right";
        const rect = (
          horizontal ? horizontalRef.current : verticalRef.current
        )?.getBoundingClientRect();
        if (!rect) return;
        if (horizontal) {
          const mm = pxToMmX(clientX - rect.left);
          const value =
            drag.side === "left" ? clampMargin(mm) : clampMargin(widthMm - mm);
          onMarginChange?.(drag.side, value);
        } else {
          const mm = pxToMmY(clientY - rect.top);
          const value =
            drag.side === "top" ? clampMargin(mm) : clampMargin(heightMm - mm);
          onMarginChange?.(drag.side, value);
        }
        return;
      }
      if (drag.kind === "tab" && drag.tabIndex !== undefined) {
        const rect = horizontalRef.current?.getBoundingClientRect();
        if (!rect) return;
        const mm = pxToMmX(clientX - rect.left);
        const next = tabStops.map((stop, index) =>
          index === drag.tabIndex
            ? { ...stop, positionMm: clampTabPosition(mm - margins.left) }
            : stop
        );
        // Dragging a tab stop below the ruler removes it, like Word.
        if (clientY - rect.top > 30) {
          onTabStopsChange?.(next.filter((_, i) => i !== drag.tabIndex));
        } else {
          onTabStopsChange?.(next);
        }
        return;
      }
      if (drag.kind === "indent" && drag.indentKind && indentsMm) {
        const rect = horizontalRef.current?.getBoundingClientRect();
        if (!rect) return;
        const mm = pxToMmX(clientX - rect.left);
        const textLeft = margins.left;
        const textRight = widthMm - margins.right;
        if (drag.indentKind === "right") {
          onIndentChange?.("right", clampIndent(textRight - mm));
        } else {
          onIndentChange?.(drag.indentKind, clampIndent(mm - textLeft));
        }
      }
    },
    [
      widthMm,
      heightMm,
      margins.left,
      margins.right,
      pxToMmX,
      pxToMmY,
      onMarginChange,
      onTabStopsChange,
      onIndentChange,
      tabStops,
      indentsMm,
    ]
  );

  const beginDrag = (
    event: React.PointerEvent,
    drag: Omit<NonNullable<typeof dragRef.current>, "pointerId">
  ) => {
    if (!interactive) return;
    event.preventDefault();
    dragRef.current = { ...drag, pointerId: event.pointerId };
    (event.target as HTMLElement).setPointerCapture?.(event.pointerId);
    applyDrag(event.clientX, event.clientY);
  };

  const onPointerMove = (event: React.PointerEvent) => {
    if (dragRef.current?.pointerId === event.pointerId) {
      applyDrag(event.clientX, event.clientY);
    }
  };

  const endDrag = (event: React.PointerEvent) => {
    if (dragRef.current?.pointerId === event.pointerId) {
      dragRef.current = null;
    }
  };

  const nudge =
    (current: number, delta: number, apply: (valueMm: number) => void) =>
    (event: React.KeyboardEvent) => {
      const step = event.shiftKey ? 2 : 0.5;
      if (event.key === "ArrowLeft") {
        event.preventDefault();
        apply(current - step);
      } else if (event.key === "ArrowRight") {
        event.preventDefault();
        apply(current + step);
      } else if (delta) {
        apply(current + delta);
      }
    };

  const rulerStyle: CSSProperties = {
    position: "relative",
    flexShrink: 0,
    background: "var(--muted)",
    color: "var(--muted-foreground)",
    overflow: "hidden",
    userSelect: "none",
    touchAction: "none",
  };

  const marginBlockStyle: CSSProperties = {
    position: "absolute",
    top: 0,
    bottom: 0,
    background: "color-mix(in srgb, var(--border) 65%, transparent)",
    cursor: canEditMargins ? "ew-resize" : undefined,
    touchAction: "none",
  };

  const horizontalTicks: { mm: number; major: boolean }[] = [];
  for (let mm = 0; mm <= Math.floor(widthMm); mm += 5) {
    horizontalTicks.push({ mm, major: mm % 10 === 0 });
  }
  const verticalTicks: { mm: number; major: boolean }[] = [];
  for (let mm = 0; mm <= Math.floor(heightMm); mm += 10) {
    verticalTicks.push({ mm, major: mm % 50 === 0 });
  }

  const textLeftPx = mmToPxX(margins.left);
  const textRightPx = mmToPxX(widthMm - margins.right);
  // State (not a ref) so the selector button glyph/title re-render on click.
  const [tabSelectorIndex, setTabSelectorIndex] = useState(0);
  const selectedTabAlign =
    TAB_ALIGN_CYCLE[tabSelectorIndex % TAB_ALIGN_CYCLE.length];

  const addTabStop = (event: React.MouseEvent) => {
    if (!canEditTabs) return;
    // Only clicks on the ruler background itself add a stop. Clicks that end
    // a margin/indent drag land on a handle and must not add a tab stop.
    if (event.target !== event.currentTarget) return;
    const rect = horizontalRef.current?.getBoundingClientRect();
    if (!rect) return;
    const mm = pxToMmX(event.clientX - rect.left);
    const align = selectedTabAlign;
    const next = [
      ...tabStops,
      { positionMm: clampTabPosition(mm - margins.left), align },
    ].sort((a, b) => a.positionMm - b.positionMm);
    onTabStopsChange?.(next);
  };

  const indentMarkerStyle = (leftPx: number): CSSProperties => ({
    position: "absolute",
    bottom: 0,
    left: leftPx,
    width: 0,
    height: 0,
    borderLeft: "5px solid transparent",
    borderRight: "5px solid transparent",
    borderBottom: "8px solid var(--primary)",
    transform: "translateX(-5px)",
    cursor: canEditIndents ? "ew-resize" : "default",
    touchAction: "none",
    zIndex: 3,
  });

  return (
    <div
      className="document-ruler document-studio-no-print"
      dir="ltr"
      data-testid="document-ruler"
      aria-label={
        interactive
          ? "مسطرة Word: اسحب حدود الهوامش أو علامات المسافة البادئة والتبويب"
          : undefined
      }
    >
      <div
        className="document-ruler-corner"
        style={{ ...rulerStyle, width: 24, height: 24 }}
      />
      <div
        ref={horizontalRef}
        className="document-ruler-horizontal"
        style={{ ...rulerStyle, height: 24, flex: 1 }}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onClick={addTabStop}
      >
        {/* Left margin block (Word: grey area before the left margin) */}
        <div
          className="document-ruler-margin document-ruler-margin--left"
          style={{
            ...marginBlockStyle,
            left: 0,
            width: textLeftPx,
            borderRight: "1px solid var(--border)",
          }}
          role={canEditMargins ? "slider" : undefined}
          aria-label={
            canEditMargins ? `الهامش الأيسر ${margins.left} مم` : undefined
          }
          aria-valuemin={0}
          aria-valuemax={MAX_MARGIN_MM}
          aria-valuenow={margins.left}
          tabIndex={canEditMargins ? 0 : undefined}
          title={
            canEditMargins
              ? `الهامش الأيسر: ${margins.left} مم — اسحب أو استخدم الأسهم`
              : undefined
          }
          onPointerDown={event =>
            canEditMargins && beginDrag(event, { kind: "margin", side: "left" })
          }
          onKeyDown={
            canEditMargins
              ? nudge(margins.left, 0, v =>
                  onMarginChange?.("left", clampMargin(v))
                )
              : undefined
          }
        />
        {/* Right margin block */}
        <div
          className="document-ruler-margin document-ruler-margin--right"
          style={{
            ...marginBlockStyle,
            right: 0,
            width: mmToPxX(margins.right),
            borderLeft: "1px solid var(--border)",
          }}
          role={canEditMargins ? "slider" : undefined}
          aria-label={
            canEditMargins ? `الهامش الأيمن ${margins.right} مم` : undefined
          }
          aria-valuemin={0}
          aria-valuemax={MAX_MARGIN_MM}
          aria-valuenow={margins.right}
          tabIndex={canEditMargins ? 0 : undefined}
          title={
            canEditMargins
              ? `الهامش الأيمن: ${margins.right} مم — اسحب أو استخدم الأسهم`
              : undefined
          }
          onPointerDown={event =>
            canEditMargins &&
            beginDrag(event, { kind: "margin", side: "right" })
          }
          onKeyDown={
            canEditMargins
              ? nudge(margins.right, 0, v =>
                  onMarginChange?.("right", clampMargin(v))
                )
              : undefined
          }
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
        {/* Tab stops (positions are relative to the text area, like Word) */}
        {canEditTabs &&
          tabStops.map((stop, index) => {
            const leftPx = textLeftPx + mmToPxX(stop.positionMm);
            return (
              <button
                key={`tab-${index}-${stop.positionMm}`}
                type="button"
                className="document-ruler-tab-stop"
                style={{
                  position: "absolute",
                  bottom: 1,
                  left: leftPx,
                  transform: "translateX(-50%)",
                  width: 10,
                  height: 10,
                  padding: 0,
                  border: 0,
                  background: "transparent",
                  color: "var(--primary)",
                  fontSize: 9,
                  lineHeight: 1,
                  cursor: "grab",
                  touchAction: "none",
                  zIndex: 4,
                }}
                aria-label={`${TAB_ALIGN_LABEL[stop.align]} عند ${stop.positionMm} مم — اسحب للأسفل للإزالة`}
                title={`${TAB_ALIGN_LABEL[stop.align]}: ${stop.positionMm} مم`}
                onPointerDown={event =>
                  beginDrag(event, { kind: "tab", tabIndex: index })
                }
                onClick={event => event.stopPropagation()}
              >
                {stop.align === "center"
                  ? "⊣⊢"
                  : stop.align === "right"
                    ? "⊣"
                    : stop.align === "decimal"
                      ? "⌗"
                      : "⊢"}
              </button>
            );
          })}
        {/* Indent markers for the active paragraph */}
        {canEditIndents && indentsMm && (
          <>
            <span
              role="slider"
              tabIndex={0}
              aria-label={`مسافة بادئة للسطر الأول ${indentsMm.firstLineMm} مم`}
              aria-valuemin={-50}
              aria-valuemax={50}
              aria-valuenow={indentsMm.firstLineMm}
              title={`السطر الأول: ${indentsMm.firstLineMm} مم`}
              style={{
                ...indentMarkerStyle(
                  textLeftPx + mmToPxX(indentsMm.firstLineMm)
                ),
                bottom: 14,
              }}
              onPointerDown={event =>
                beginDrag(event, {
                  kind: "indent",
                  indentKind: "firstLine",
                })
              }
              onKeyDown={nudge(indentsMm.firstLineMm, 0, v =>
                onIndentChange?.("firstLine", clampIndent(v))
              )}
            />
            <span
              role="slider"
              tabIndex={0}
              aria-label={`مسافة بادئة معلّقة ${indentsMm.hangingMm} مم`}
              aria-valuemin={-50}
              aria-valuemax={50}
              aria-valuenow={indentsMm.hangingMm}
              title={`معلّقة: ${indentsMm.hangingMm} مم`}
              style={{
                ...indentMarkerStyle(textLeftPx + mmToPxX(indentsMm.hangingMm)),
                bottom: 6,
                borderBottomColor: "var(--ring)",
              }}
              onPointerDown={event =>
                beginDrag(event, { kind: "indent", indentKind: "hanging" })
              }
              onKeyDown={nudge(indentsMm.hangingMm, 0, v =>
                onIndentChange?.("hanging", clampIndent(v))
              )}
            />
            <span
              role="slider"
              tabIndex={0}
              aria-label={`مسافة بادئة يسرى ${indentsMm.leftMm} مم`}
              aria-valuemin={-50}
              aria-valuemax={50}
              aria-valuenow={indentsMm.leftMm}
              title={`يسار الفقرة: ${indentsMm.leftMm} مم`}
              style={{
                ...indentMarkerStyle(textLeftPx + mmToPxX(indentsMm.leftMm)),
                bottom: 0,
              }}
              onPointerDown={event =>
                beginDrag(event, { kind: "indent", indentKind: "left" })
              }
              onKeyDown={nudge(indentsMm.leftMm, 0, v =>
                onIndentChange?.("left", clampIndent(v))
              )}
            />
            <span
              role="slider"
              tabIndex={0}
              aria-label={`مسافة بادئة يمنى ${indentsMm.rightMm} مم`}
              aria-valuemin={-50}
              aria-valuemax={50}
              aria-valuenow={indentsMm.rightMm}
              title={`يمين الفقرة: ${indentsMm.rightMm} مم`}
              style={{
                ...indentMarkerStyle(textRightPx - mmToPxX(indentsMm.rightMm)),
                bottom: 0,
                borderBottomColor: "var(--muted-foreground)",
              }}
              onPointerDown={event =>
                beginDrag(event, { kind: "indent", indentKind: "right" })
              }
              onKeyDown={nudge(indentsMm.rightMm, 0, v =>
                onIndentChange?.("right", clampIndent(v))
              )}
            />
          </>
        )}
      </div>
      <div
        ref={verticalRef}
        className="document-ruler-vertical"
        style={{ ...rulerStyle, width: 24 }}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
      >
        <div
          className="document-ruler-margin document-ruler-margin--top"
          style={{
            position: "absolute",
            left: 0,
            right: 0,
            top: 0,
            height: mmToPxY(margins.top),
            background: "color-mix(in srgb, var(--border) 65%, transparent)",
            borderBottom: "1px solid var(--border)",
            cursor: canEditMargins ? "ns-resize" : undefined,
            touchAction: "none",
          }}
          role={canEditMargins ? "slider" : undefined}
          aria-label={
            canEditMargins ? `الهامش العلوي ${margins.top} مم` : undefined
          }
          aria-valuemin={0}
          aria-valuemax={MAX_MARGIN_MM}
          aria-valuenow={margins.top}
          tabIndex={canEditMargins ? 0 : undefined}
          title={
            canEditMargins
              ? `الهامش العلوي: ${margins.top} مم — اسحب أو استخدم الأسهم`
              : undefined
          }
          onPointerDown={event =>
            canEditMargins && beginDrag(event, { kind: "margin", side: "top" })
          }
          onKeyDown={
            canEditMargins
              ? nudge(margins.top, 0, v =>
                  onMarginChange?.("top", clampMargin(v))
                )
              : undefined
          }
        />
        <div
          className="document-ruler-margin document-ruler-margin--bottom"
          style={{
            position: "absolute",
            left: 0,
            right: 0,
            bottom: 0,
            height: mmToPxY(margins.bottom),
            background: "color-mix(in srgb, var(--border) 65%, transparent)",
            borderTop: "1px solid var(--border)",
            cursor: canEditMargins ? "ns-resize" : undefined,
            touchAction: "none",
          }}
          role={canEditMargins ? "slider" : undefined}
          aria-label={
            canEditMargins ? `الهامش السفلي ${margins.bottom} مم` : undefined
          }
          aria-valuemin={0}
          aria-valuemax={MAX_MARGIN_MM}
          aria-valuenow={margins.bottom}
          tabIndex={canEditMargins ? 0 : undefined}
          title={
            canEditMargins
              ? `الهامش السفلي: ${margins.bottom} مم — اسحب أو استخدم الأسهم`
              : undefined
          }
          onPointerDown={event =>
            canEditMargins &&
            beginDrag(event, { kind: "margin", side: "bottom" })
          }
          onKeyDown={
            canEditMargins
              ? nudge(margins.bottom, 0, v =>
                  onMarginChange?.("bottom", clampMargin(v))
                )
              : undefined
          }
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
      {canEditTabs && (
        <button
          type="button"
          className="document-ruler-tab-selector"
          style={{
            position: "absolute",
            insetInlineStart: 1,
            bottom: 1,
            width: 20,
            height: 20,
            padding: 0,
            border: "1px solid var(--border)",
            borderRadius: 4,
            background: "var(--card)",
            color: "var(--foreground)",
            fontSize: 10,
            lineHeight: 1,
            cursor: "pointer",
            zIndex: 5,
          }}
          aria-label="نوع علامة التبويب التالية"
          title={`نوع التبويب: ${TAB_ALIGN_LABEL[selectedTabAlign]} — انقر للتبديل ثم انقر على المسطرة للإضافة`}
          onClick={() => {
            setTabSelectorIndex(current => current + 1);
          }}
        >
          {selectedTabAlign === "center"
            ? "⊣⊢"
            : selectedTabAlign === "right"
              ? "⊣"
              : selectedTabAlign === "decimal"
                ? "⌗"
                : "⊢"}
        </button>
      )}
    </div>
  );
}
