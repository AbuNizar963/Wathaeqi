import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import pdfWorkerUrl from "pdfjs-dist/build/pdf.worker.mjs?url";
import {
  ChevronLeft,
  ChevronRight,
  FileWarning,
  Loader2,
  Pencil,
} from "lucide-react";
import type { PDFDocumentProxy } from "pdfjs-dist";
import { fileKind } from "./types";
import { calculatePdfPreviewScale } from "./pdfPreviewSizing";
import { appwriteApiUrl } from "@/lib/appwriteApi";
import { getSessionToken } from "@/lib/sessionToken";
import { normalizeDocxWatermark } from "./normalizeDocxWatermark";
import { useConfirmAction } from "@/components/ConfirmActionDialog";

const InternalWordEditor = lazy(
  () => import("@/features/document-studio/InternalWordEditor")
);

function WordEditorLoading() {
  return (
    <div
      className="flex items-center justify-center gap-2 py-16 text-sm text-muted-foreground"
      role="status"
      aria-live="polite"
    >
      <Loader2 className="size-4 animate-spin" /> جارٍ تحميل محرر Word…
    </div>
  );
}

export default function FilePreview({
  url,
  fileName,
  mimeType,
  fitToViewport = true,
  documentId,
}: {
  url: string;
  fileName: string;
  mimeType: string;
  fitToViewport?: boolean;
  documentId?: string;
}) {
  const kind = fileKind(fileName, mimeType);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [pdfPageUrl, setPdfPageUrl] = useState<string | null>(null);
  const [pdfPageCount, setPdfPageCount] = useState(0);
  const [pdfPageNumber, setPdfPageNumber] = useState(1);
  const [internalEditorSource, setInternalEditorSource] =
    useState<Uint8Array | null>(null);
  const [internalEditorReadOnly, setInternalEditorReadOnly] = useState(true);
  const [internalEditorError, setInternalEditorError] = useState<string | null>(
    null
  );
  const [internalEditorSaving, setInternalEditorSaving] = useState(false);
  const internalEditorSaveInFlightRef = useRef(false);
  const [internalEditorSuccess, setInternalEditorSuccess] = useState<
    string | null
  >(null);
  const pdfDocument = useRef<PDFDocumentProxy | null>(null);
  const previewStageRef = useRef<HTMLDivElement>(null);
  const editToggleRef = useRef<HTMLButtonElement>(null);
  const { confirmAction, confirmDialog } = useConfirmAction();
  const editToggleResizeObserverRef = useRef<ResizeObserver | null>(null);
  const observedWordPageRef = useRef<HTMLElement | null>(null);
  const editToggleLayoutFrameRef = useRef<number | null>(null);

  const updateEditTogglePosition = useCallback(() => {
    const stage = previewStageRef.current;
    const paper = stage?.querySelector<HTMLElement>(".odx-page");
    const button = editToggleRef.current;
    if (!stage || !button) return;
    if (!paper) {
      if (editToggleLayoutFrameRef.current === null) {
        editToggleLayoutFrameRef.current = window.requestAnimationFrame(() => {
          editToggleLayoutFrameRef.current = null;
          updateEditTogglePosition();
        });
      }
      return;
    }

    const host = paper.closest<HTMLElement>(".document-word-editor-host");
    const canvas = host?.querySelector<HTMLElement>(".odx-canvas");
    if (host && canvas) {
      if (host.classList.contains("document-word-editor-host--preview")) {
        const canvasRect = canvas.getBoundingClientRect();
        const sheets = Array.from(
          canvas.querySelectorAll<HTMLElement>(".odx-sheet")
        );
        const contentBottom = Math.max(
          ...sheets.map(sheet => sheet.getBoundingClientRect().bottom),
          paper.getBoundingClientRect().bottom
        );
        const contentHeight = Math.max(
          1,
          Math.ceil(contentBottom - canvasRect.top)
        );
        host.style.height = `${contentHeight}px`;
        host.style.minHeight = "0";
        canvas.style.flex = "0 0 auto";
        canvas.style.height = `${contentHeight}px`;
        canvas.style.overflow = "hidden";
      } else {
        host.style.removeProperty("height");
        host.style.removeProperty("min-height");
        canvas.style.removeProperty("flex");
        canvas.style.removeProperty("height");
        canvas.style.removeProperty("overflow");
      }
    }

    if (paper !== observedWordPageRef.current) {
      editToggleResizeObserverRef.current?.disconnect();
      observedWordPageRef.current = paper;
      if (typeof ResizeObserver !== "undefined") {
        const observer = new ResizeObserver(() => {
          if (editToggleLayoutFrameRef.current !== null) return;
          editToggleLayoutFrameRef.current = window.requestAnimationFrame(
            () => {
              editToggleLayoutFrameRef.current = null;
              updateEditTogglePosition();
            }
          );
        });
        observer.observe(paper);
        if (canvas) observer.observe(canvas);
        editToggleResizeObserverRef.current = observer;
      }
    }

    const stageRect = stage.getBoundingClientRect();
    const paperRect = paper.getBoundingClientRect();
    const inlineEndOffset =
      getComputedStyle(stage).direction === "rtl"
        ? paperRect.left - stageRect.left
        : stageRect.right - paperRect.right;
    button.style.insetInlineEnd = `${Math.max(0, inlineEndOffset) + 12}px`;
    button.style.bottom = `${Math.max(0, stageRect.bottom - paperRect.bottom) + 12}px`;
  }, []);

  useEffect(() => {
    if (kind !== "word" || !internalEditorSource) return;
    const stage = previewStageRef.current;
    if (!stage) return;

    editToggleResizeObserverRef.current?.disconnect();
    editToggleResizeObserverRef.current = null;
    observedWordPageRef.current = null;
    const scheduleUpdate = () => {
      if (editToggleLayoutFrameRef.current !== null) return;
      editToggleLayoutFrameRef.current = window.requestAnimationFrame(() => {
        editToggleLayoutFrameRef.current = null;
        updateEditTogglePosition();
      });
    };
    window.addEventListener("resize", scheduleUpdate);
    const frame = window.requestAnimationFrame(updateEditTogglePosition);

    return () => {
      window.cancelAnimationFrame(frame);
      if (editToggleLayoutFrameRef.current !== null) {
        window.cancelAnimationFrame(editToggleLayoutFrameRef.current);
        editToggleLayoutFrameRef.current = null;
      }
      window.removeEventListener("resize", scheduleUpdate);
      editToggleResizeObserverRef.current?.disconnect();
      editToggleResizeObserverRef.current = null;
      observedWordPageRef.current = null;
    };
  }, [
    kind,
    internalEditorReadOnly,
    internalEditorSource,
    updateEditTogglePosition,
  ]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    setPdfPageUrl(null);
    setPdfPageCount(0);
    setPdfPageNumber(1);
    setInternalEditorSource(null);
    setInternalEditorReadOnly(true);
    setInternalEditorError(null);
    setInternalEditorSuccess(null);
    pdfDocument.current = null;
    if (!kind) {
      setError("صيغة الملف غير مدعومة للمعاينة");
      setLoading(false);
      return;
    }
    if (kind === "image") {
      setLoading(false);
      return;
    }
    if (kind === "pdf") {
      void (async () => {
        try {
          const pdfjs = await import("pdfjs-dist");
          pdfjs.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;
          const response = await fetch(url, { credentials: "omit" });
          if (!response.ok) throw new Error("تعذر تنزيل الملف");
          const document = await pdfjs.getDocument({
            data: new Uint8Array(await response.arrayBuffer()),
            cMapUrl: `${import.meta.env.BASE_URL}pdfjs/cmaps/`,
            cMapPacked: true,
          }).promise;
          if (!cancelled) {
            pdfDocument.current = document;
            setPdfPageCount(document.numPages);
          }
        } catch (previewError) {
          if (!cancelled) {
            setError(
              previewError instanceof Error
                ? previewError.message
                : "تعذر عرض الملف"
            );
          }
        } finally {
          if (!cancelled && !pdfDocument.current) setLoading(false);
        }
      })();
      return () => {
        cancelled = true;
        void pdfDocument.current?.cleanup();
        pdfDocument.current = null;
      };
    }

    if (kind === "word") {
      void (async () => {
        try {
          const response = await fetch(url, { credentials: "omit" });
          if (!response.ok) throw new Error("تعذر تنزيل الملف");
          const fetched = await response.arrayBuffer();
          // Turn a header text watermark (v:textpath / WordArt) into the
          // picture form the embedded editor centres on every page; files
          // without one pass through unchanged.
          const normalized = await normalizeDocxWatermark(fetched).catch(
            () => fetched
          );
          const source = new Uint8Array(normalized);
          if (!cancelled) setInternalEditorSource(source);
        } catch (previewError) {
          if (!cancelled) {
            setError(
              previewError instanceof Error
                ? previewError.message
                : "تعذر عرض ملف Word. تحقق من اتصال الإنترنت ثم أعد المحاولة."
            );
          }
        } finally {
          if (!cancelled) setLoading(false);
        }
      })();
      return () => {
        cancelled = true;
      };
    }

    return () => {
      cancelled = true;
    };
  }, [url, fileName, mimeType, kind]);

  useEffect(() => {
    if (kind !== "pdf" || !pdfDocument.current) return;
    let cancelled = false;
    let objectUrl: string | null = null;
    setLoading(true);
    void (async () => {
      try {
        const page = await pdfDocument.current!.getPage(pdfPageNumber);
        const base = page.getViewport({ scale: 1 });
        const scale = calculatePdfPreviewScale(
          base.width,
          base.height,
          Math.max(240, (fitToViewport ? window.innerWidth : base.width) - 24)
        );
        const viewport = page.getViewport({ scale });
        const canvas = window.document.createElement("canvas");
        const context = canvas.getContext("2d", { alpha: false });
        if (!context) throw new Error("تعذر تجهيز المعاينة");
        canvas.width = Math.ceil(viewport.width);
        canvas.height = Math.ceil(viewport.height);
        context.fillStyle = "#ffffff";
        context.fillRect(0, 0, canvas.width, canvas.height);
        await page.render({ canvas, canvasContext: context, viewport }).promise;
        const blob = await new Promise<Blob | null>(resolve =>
          canvas.toBlob(resolve, "image/jpeg", 0.88)
        );
        if (!blob) throw new Error("تعذر تجهيز صورة المعاينة");
        objectUrl = URL.createObjectURL(blob);
        if (!cancelled) setPdfPageUrl(objectUrl);
        page.cleanup();
      } catch (previewError) {
        if (!cancelled) {
          setError(
            previewError instanceof Error
              ? previewError.message
              : "تعذر عرض الملف"
          );
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [kind, pdfPageNumber, pdfPageCount, fitToViewport]);

  if (error) {
    return (
      <div className="flex flex-col items-center justify-center gap-2 rounded-lg border border-dashed px-6 py-16 text-center">
        <FileWarning className="size-8 text-warning" />
        <p className="text-sm font-medium">تعذر عرض المعاينة</p>
        <p className="max-w-sm text-xs text-muted-foreground">{error}</p>
      </div>
    );
  }

  if (kind === "image") {
    return (
      <div className="flex justify-center rounded-lg border bg-slate-100 p-3">
        <img
          src={url}
          alt={fileName}
          className="max-h-[70vh] max-w-full object-contain shadow"
        />
      </div>
    );
  }

  if (kind === "word") {
    if (loading || !internalEditorSource) {
      return (
        <div className="flex items-center justify-center gap-2 py-16 text-sm text-muted-foreground">
          <Loader2 className="size-4 animate-spin" /> جارٍ فتح ملف Word…
        </div>
      );
    }
    return (
      <section
        className="document-word-editor-shell min-w-0 overflow-hidden rounded-lg border bg-slate-100"
        aria-label="معاينة ملف Word"
        dir="rtl"
      >
        {confirmDialog}
        <div ref={previewStageRef} className="document-word-preview-stage">
          <Suspense fallback={<WordEditorLoading />}>
            <InternalWordEditor
              src={internalEditorSource}
              fileName={fileName}
              author="Wathaeqi"
              readOnly={internalEditorReadOnly}
              className={`document-word-editor-host ${
                internalEditorReadOnly
                  ? "document-word-editor-host--preview"
                  : "document-word-editor-host--editing"
              } bg-slate-200`}
              fitPageToViewport
              onOpened={updateEditTogglePosition}
              onError={editorError =>
                setInternalEditorError(
                  editorError instanceof Error
                    ? editorError.message
                    : "تعذر فتح ملف Word داخل المحرر."
                )
              }
              onSave={async bytes => {
                if (internalEditorSaveInFlightRef.current) return false;
                if (!documentId) {
                  setInternalEditorError(
                    "لا يمكن حفظ الملف دون معرّف الوثيقة."
                  );
                  return false;
                }
                if (
                  !(await confirmAction({
                    title: "استبدال الملف الأصلي؟",
                    description: `سيتم استبدال الملف الأصلي «${fileName}» بالنسخة المعدّلة داخل مستودع وثائقي.`,
                    confirmLabel: "استبدال وحفظ",
                  }))
                ) {
                  return false;
                }

                internalEditorSaveInFlightRef.current = true;
                setInternalEditorSaving(true);
                setInternalEditorError(null);
                setInternalEditorSuccess(null);
                try {
                  const token = getSessionToken();
                  const response = await fetch(
                    appwriteApiUrl(`/api/documents/${documentId}/file`),
                    {
                      method: "PUT",
                      headers: {
                        "Content-Type": "application/octet-stream",
                        ...(token ? { Authorization: `Bearer ${token}` } : {}),
                      },
                      body: new Uint8Array(bytes),
                    }
                  );
                  if (!response.ok) {
                    const responseBody = await response
                      .json()
                      .catch(() => null);
                    const payload = responseBody as { error?: string } | null;
                    throw new Error(
                      payload?.error || "تعذر حفظ الملف المعدّل."
                    );
                  }
                  setInternalEditorSuccess(
                    "تم حفظ النسخة المعدّلة واستبدال الملف الأصلي بنجاح."
                  );
                  return true;
                } catch (saveError) {
                  setInternalEditorError(
                    saveError instanceof Error
                      ? saveError.message
                      : "تعذر حفظ الملف المعدّل."
                  );
                  return false;
                } finally {
                  internalEditorSaveInFlightRef.current = false;
                  setInternalEditorSaving(false);
                }
              }}
            />
          </Suspense>
          {documentId ? (
            <button
              type="button"
              ref={editToggleRef}
              className="document-word-edit-toggle inline-flex size-11 items-center justify-center rounded-full bg-[#0F2A6B] text-white shadow-lg transition hover:bg-[#0c2258] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F2A6B] focus-visible:ring-offset-2"
              aria-label={
                internalEditorReadOnly ? "تحرير المستند" : "إيقاف التحرير"
              }
              aria-pressed={!internalEditorReadOnly}
              onClick={() => setInternalEditorReadOnly(value => !value)}
            >
              <Pencil className="size-5" aria-hidden="true" />
            </button>
          ) : null}
        </div>
        {internalEditorSaving ? (
          <p
            className="border-t bg-info-tint px-3 py-2 text-sm text-info"
            role="status"
          >
            جارٍ حفظ النسخة المعدّلة داخل مستودع الوثائق…
          </p>
        ) : null}
        {internalEditorError ? (
          <p
            role="alert"
            className="border-t bg-destructive-tint px-3 py-2 text-sm text-destructive"
          >
            {internalEditorError}
          </p>
        ) : null}
        {internalEditorSuccess ? (
          <p
            role="status"
            className="border-t bg-success-tint px-3 py-2 text-sm text-success"
          >
            {internalEditorSuccess}
          </p>
        ) : null}
      </section>
    );
  }

  if (kind === "pdf") {
    return (
      <div className="relative space-y-3 overflow-x-auto rounded-lg bg-slate-100 p-2 sm:p-3">
        {loading ? (
          <div className="flex items-center justify-center gap-2 py-16 text-sm text-muted-foreground">
            <Loader2 className="size-4 animate-spin" /> جارٍ تجهيز معاينة PDF…
          </div>
        ) : null}
        {pdfPageUrl ? (
          <img
            src={pdfPageUrl}
            alt={`صفحة ${pdfPageNumber} من ${pdfPageCount}`}
            className="mx-auto block h-auto w-full max-w-[820px] min-w-0 bg-white object-contain shadow"
          />
        ) : null}
        {!loading && pdfPageCount > 0 ? (
          <div className="flex items-center justify-center gap-3" dir="rtl">
            <button
              type="button"
              className="rounded-md border bg-background p-2 disabled:opacity-40"
              aria-label="الصفحة التالية"
              disabled={pdfPageNumber >= pdfPageCount}
              onClick={() =>
                setPdfPageNumber(value => Math.min(pdfPageCount, value + 1))
              }
            >
              <ChevronRight className="size-4" />
            </button>
            <span className="text-sm tabular-nums">
              صفحة {pdfPageNumber} من {pdfPageCount}
            </span>
            <button
              type="button"
              className="rounded-md border bg-background p-2 disabled:opacity-40"
              aria-label="الصفحة السابقة"
              disabled={pdfPageNumber <= 1}
              onClick={() => setPdfPageNumber(value => Math.max(1, value - 1))}
            >
              <ChevronLeft className="size-4" />
            </button>
          </div>
        ) : null}
      </div>
    );
  }

  return null;
}
