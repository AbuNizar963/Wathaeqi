import { useEffect, useState } from "react";
import { Loader2, Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { openPrintWindow } from "../document-library/printSheets";
import DocumentOperationProgress from "../document-progress/DocumentOperationProgress";
import { useDocumentProgress } from "../document-progress/useDocumentProgress";
import {
  measuredProgress,
  throwIfAborted,
  type DocumentOperationOptions,
} from "../document-progress/documentProgress";
import PrintSettingsPanel from "../document-library/PrintSettingsPanel";
import { countA4Pages, measureA4Page } from "./a4PrintLayout";
import { applyDocumentPrintVisibility } from "./documentPrintSections";
import { getA4PagePixelBounds } from "./documentPageLayout";
import { showDocumentEditorPrintCopies } from "./documentEditorPrintLayout";
import type {
  PagesPerSheet,
  PrintLayoutMode,
  PrintOrientation,
  SourcePage,
} from "../document-library/types";
import {
  DEFAULT_CUT_MARGIN_MM,
  DEFAULT_SHOW_CUT_MARKS,
} from "../document-library/types";
import {
  canvasToPngObjectUrl,
  getBoundedPixelRatio,
} from "../document-library/renderQuality";
import {
  PRINT_CAPTURE_TIMEOUT_MS,
  PRINT_PAGE_ENCODE_TIMEOUT_MS,
  runWithPrintCaptureGuard,
  STUDIO_PRINT_PIXEL_RATIO,
} from "./printCapture";

async function renderA4Pages(
  element: HTMLElement,
  options: DocumentOperationOptions = {}
): Promise<SourcePage[]> {
  throwIfAborted(options.signal);
  options.onProgress?.({
    phase: "preparation",
    message: "جارٍ تحميل خطوط الوثيقة…",
  });
  await document.fonts?.ready;
  throwIfAborted(options.signal);

  // html-to-image renders the real DOM through an SVG foreignObject, so Arabic
  // shaping and the letterhead layout match the on-screen page exactly.
  const { toCanvas } = await import("html-to-image");
  const inputs = Array.from(
    element.querySelectorAll<HTMLElement>(".document-editor-input")
  );
  const warnings = Array.from(
    element.querySelectorAll<HTMLElement>(".document-editor-warning")
  );
  const previous = [...inputs, ...warnings].map(node => node.style.display);
  const restorePrintCopies = showDocumentEditorPrintCopies(element);
  const captureController = new AbortController();
  const forwardAbort = () => captureController.abort(options.signal?.reason);
  options.signal?.addEventListener("abort", forwardAbort, { once: true });
  if (options.signal?.aborted) forwardAbort();

  [...inputs, ...warnings].forEach(node => {
    node.style.display = "none";
  });

  let width = 0;
  let height = 0;
  let canvas: HTMLCanvasElement | null = null;

  try {
    // Measure after switching to the exact textarea copy used for print.
    // The editor and print copy share wrapping and the helper synchronizes
    // their heights before this measurement.
    element.getBoundingClientRect();
    const computedStyle = window.getComputedStyle(element);
    const borderWidths = {
      horizontal:
        (Number.parseFloat(computedStyle.borderLeftWidth) || 0) +
        (Number.parseFloat(computedStyle.borderRightWidth) || 0),
      vertical:
        (Number.parseFloat(computedStyle.borderTopWidth) || 0) +
        (Number.parseFloat(computedStyle.borderBottomWidth) || 0),
    };
    const measured = measureA4Page(element, borderWidths);
    width = measured.width;
    height = measured.height;

    if (width <= 0 || height <= 0) {
      throw new Error("تعذر تحديد أبعاد صفحة الوثيقة للطباعة");
    }

    options.onProgress?.({
      phase: "render",
      message: "جارٍ رسم محتوى الوثيقة؛ نسبة الرسم غير قابلة للقياس",
    });
    canvas = await runWithPrintCaptureGuard(
      () =>
        toCanvas(element, {
          pixelRatio: getBoundedPixelRatio(
            width,
            height,
            STUDIO_PRINT_PIXEL_RATIO
          ),
          cacheBust: true,
          fetchRequestInit: { signal: captureController.signal },
          width,
          height,
          style: {
            // Keep the A4 page as the containing block for absolute watermark,
            // frame, and decoration layers while removing only the screen scale.
            transform: "none",
            transformOrigin: "top left",
            position: "relative",
            left: "auto",
            top: "auto",
            margin: "0",
            width: `${width}px`,
            height: `${height}px`,
            minHeight: `${height}px`,
            maxWidth: "none",
            maxHeight: "none",
            boxSizing: "border-box",
            overflow: "visible",
          },
        }),
      {
        signal: options.signal,
        timeoutMs: PRINT_CAPTURE_TIMEOUT_MS,
        timeoutMessage:
          "استغرق رسم الوثيقة وقتاً أطول من المتوقع؛ أُوقفت المحاولة لتجنب تعليق التصدير. أعد المحاولة، أو قلّل المحتوى إذا تكرر ذلك.",
        onTimeout: () => captureController.abort(),
        onLateResult: lateCanvas => {
          lateCanvas.width = 0;
          lateCanvas.height = 0;
        },
      }
    );
  } finally {
    options.signal?.removeEventListener("abort", forwardAbort);
    [...inputs, ...warnings].forEach((node, index) => {
      node.style.display = previous[index] ?? "";
    });
    restorePrintCopies();
  }

  if (!canvas) {
    throw new Error("تعذر تجهيز صورة الوثيقة للطباعة");
  }

  const scale = canvas.width / width;
  const pageCount = countA4Pages(height, width);
  const pages: SourcePage[] = [];

  try {
    for (let pageIndex = 0; pageIndex < pageCount; pageIndex += 1) {
      throwIfAborted(options.signal);
      const pageBounds = getA4PagePixelBounds(pageIndex, scale);
      if (pageBounds.top >= canvas.height) break;

      const sourceHeight = Math.min(
        pageBounds.height,
        canvas.height - pageBounds.top
      );
      const pageCanvas = document.createElement("canvas");
      pageCanvas.width = canvas.width;
      pageCanvas.height = pageBounds.height;

      try {
        const context = pageCanvas.getContext("2d", { alpha: false });
        if (!context) {
          throw new Error("تعذر تجهيز صفحة الوثيقة للطباعة");
        }
        context.fillStyle = "#ffffff";
        context.fillRect(0, 0, pageCanvas.width, pageCanvas.height);
        context.drawImage(
          canvas,
          0,
          pageBounds.top,
          canvas.width,
          sourceHeight,
          0,
          0,
          canvas.width,
          sourceHeight
        );
        pages.push({
          src: await runWithPrintCaptureGuard(
            () => canvasToPngObjectUrl(pageCanvas),
            {
              signal: options.signal,
              timeoutMs: PRINT_PAGE_ENCODE_TIMEOUT_MS,
              timeoutMessage:
                "استغرق ترميز صورة صفحة الطباعة وقتاً أطول من المتوقع؛ أُوقفت المحاولة. أعد المحاولة، أو قلّل محتوى الوثيقة إذا تكرر ذلك.",
              onLateResult: lateUrl => URL.revokeObjectURL(lateUrl),
            }
          ),
          width: pageCanvas.width,
          height: pageCanvas.height,
        });
        options.onProgress?.(
          measuredProgress(
            "render",
            "جارٍ تجهيز جميع صفحات A4…",
            pages.length,
            pageCount
          )
        );
      } finally {
        pageCanvas.width = 0;
        pageCanvas.height = 0;
      }
    }

    if (pages.length === 0) {
      throw new Error("لم يتم العثور على صفحات قابلة للطباعة");
    }
    return pages;
  } catch (error) {
    pages.forEach(page => URL.revokeObjectURL(page.src));
    throw error;
  } finally {
    canvas.width = 0;
    canvas.height = 0;
  }
}

export default function DocumentStudioPrintDialog({
  open,
  onOpenChange,
  title,
  pageElement,
  onBeforePrint,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  pageElement: HTMLElement | null;
  onBeforePrint?: () => Promise<void>;
}) {
  const [layoutMode, setLayoutMode] = useState<PrintLayoutMode>("sequential");
  const [pagesPerSheet, setPagesPerSheet] = useState<PagesPerSheet>(1);
  const [copiesPerSheet, setCopiesPerSheet] = useState<PagesPerSheet>(2);
  const [orientation, setOrientation] = useState<PrintOrientation>("portrait");
  const [marginMm, setMarginMm] = useState(0);
  const [cutMarginMm, setCutMarginMm] = useState(DEFAULT_CUT_MARGIN_MM);
  const [showPageNumbers, setShowPageNumbers] = useState(false);
  const [showCutMarks, setShowCutMarks] = useState(DEFAULT_SHOW_CUT_MARKS);
  const [showDocumentHeader, setShowDocumentHeader] = useState(true);
  const [showDocumentFooter, setShowDocumentFooter] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const operation = useDocumentProgress();

  const handleLayoutModeChange = (value: PrintLayoutMode) => {
    setLayoutMode(value);
    setOrientation(
      (value === "repeat" ? copiesPerSheet : pagesPerSheet) === 2
        ? "landscape"
        : "portrait"
    );
  };

  useEffect(() => {
    if (!open) {
      setShowDocumentHeader(true);
      setShowDocumentFooter(true);
      return;
    }
    setError(null);
    setShowDocumentHeader(true);
    setShowDocumentFooter(true);
    setLayoutMode("sequential");
    setPagesPerSheet(1);
    setCopiesPerSheet(2);
    setOrientation("portrait");
    setMarginMm(0);
    setCutMarginMm(DEFAULT_CUT_MARGIN_MM);
    setShowPageNumbers(false);
    setShowCutMarks(DEFAULT_SHOW_CUT_MARKS);
  }, [open, title]);

  useEffect(() => {
    if (!open || !pageElement) return;
    return applyDocumentPrintVisibility(pageElement, {
      showHeader: showDocumentHeader,
      showFooter: showDocumentFooter,
    });
  }, [open, pageElement, showDocumentHeader, showDocumentFooter]);

  async function handlePrint() {
    setLoading(true);
    setError(null);
    try {
      if (!pageElement || !pageElement.isConnected) {
        throw new Error("تعذر العثور على صفحة الوثيقة الحالية");
      }
      await operation.run(async progressOptions => {
        const pages = await renderA4Pages(pageElement, progressOptions);
        await onBeforePrint?.();
        await openPrintWindow({
          ...progressOptions,
          title,
          pages,
          options: {
            pagesPerSheet,
            layoutMode,
            copiesPerSheet,
            orientation,
            marginMm,
            headerText: "",
            footerText: "",
            showPageNumbers,
            cutMarginMm,
            showCutMarks,
          },
        });
      });
    } catch (printError) {
      if (printError instanceof Error && printError.name === "AbortError")
        return;
      setError(
        printError instanceof Error
          ? printError.message
          : "تعذرت تهيئة الوثيقة للطباعة"
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={nextOpen => {
        if (!nextOpen) {
          operation.cancel();
          setError(null);
        }
        onOpenChange(nextOpen);
      }}
    >
      <DialogContent
        className="max-h-[92vh] max-w-5xl overflow-y-auto"
        dir="rtl"
      >
        <DialogHeader>
          <DialogTitle className="text-right">إعداد طباعة الوثيقة</DialogTitle>
          <DialogDescription className="text-right">
            {title} — اختر الصفحات المختلفة في الورقة أو كرر كل صفحة كنسخ، ثم
            اضبط اتجاه الورقة والهوامش.
          </DialogDescription>
        </DialogHeader>
        <PrintSettingsPanel
          mode={layoutMode}
          onModeChange={handleLayoutModeChange}
          count={layoutMode === "repeat" ? copiesPerSheet : pagesPerSheet}
          onCountChange={
            layoutMode === "repeat" ? setCopiesPerSheet : setPagesPerSheet
          }
          orientation={orientation}
          onOrientationChange={setOrientation}
          marginMm={marginMm}
          onMarginChange={setMarginMm}
          showPageNumbers={showPageNumbers}
          onShowPageNumbersChange={setShowPageNumbers}
          cutMarginMm={cutMarginMm}
          onCutMarginChange={setCutMarginMm}
          showCutMarks={showCutMarks}
          onShowCutMarksChange={setShowCutMarks}
        />
        <fieldset className="rounded-xl border bg-card p-4">
          <legend className="px-2 text-sm font-semibold">محتوى الوثيقة</legend>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="flex cursor-pointer items-start gap-2 text-sm">
              <input
                type="checkbox"
                checked={showDocumentHeader}
                onChange={event => setShowDocumentHeader(event.target.checked)}
                className="mt-1 size-4 accent-primary"
              />
              <span>
                <span className="block font-medium">إظهار الترويسة</span>
                <span className="block text-xs text-muted-foreground">
                  الشعار والبيانات ورقم الوثيقة وتاريخها.
                </span>
              </span>
            </label>
            <label className="flex cursor-pointer items-start gap-2 text-sm">
              <input
                type="checkbox"
                checked={showDocumentFooter}
                onChange={event => setShowDocumentFooter(event.target.checked)}
                className="mt-1 size-4 accent-primary"
              />
              <span>
                <span className="block font-medium">
                  إظهار التذييل والتوقيع
                </span>
                <span className="block text-xs text-muted-foreground">
                  بيانات التوقيع والسطور المخصصة أسفل الوثيقة.
                </span>
              </span>
            </label>
          </div>
          <p className="mt-3 text-xs leading-5 text-muted-foreground">
            تتغير معاينة A4 خلف هذا الحوار فوراً، وتُطبّق الخيارات نفسها على
            الطباعة والحفظ بصيغة PDF.
          </p>
        </fieldset>
        <DocumentOperationProgress progress={operation.progress} />
        {error ? (
          <p
            role="alert"
            className="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive"
          >
            {error}
          </p>
        ) : null}
        <DialogFooter className="gap-2 sm:justify-start">
          <Button
            onClick={() => void handlePrint()}
            disabled={loading}
            className="gap-2"
          >
            {loading ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              <Printer className="size-4" />
            )}
            {loading ? "جارٍ تجهيز الطباعة..." : "متابعة الطباعة / حفظ PDF"}
          </Button>
          <Button
            variant="outline"
            onClick={() => {
              operation.cancel();
              onOpenChange(false);
            }}
          >
            {loading ? "إلغاء التجهيز" : "إغلاق"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
