import { appwriteApiUrl } from "@/lib/appwriteApi";
import { fetchDocumentBlob } from "../document-progress/documentTransfer";
import {
  throwIfAborted,
  type DocumentOperationOptions,
} from "../document-progress/documentProgress";
import {
  classifyDeviceRasterTier,
  encodeCanvasToPngBlob,
  getBoundedPngDownloadPixelRatio,
  getMobilePngPixelRatioForTier,
} from "../document-library/renderQuality";
import {
  freezeDocumentEditorLineLayout,
  preserveEditorPrintTypography,
  showDocumentEditorPrintCopies,
  syncDocumentEditorTextareaValues,
} from "./documentEditorPrintLayout";
import {
  getDocumentExportStyle,
  measureDocumentExportPage,
} from "./documentExportLayout";
import {
  markRasterFontSizes,
  restoreRasterFontSizes,
} from "./documentRasterFonts";

export type ShareResult = "shared" | "copied";

type HtmlToImageModule = typeof import("html-to-image");
let htmlToImagePromise: Promise<HtmlToImageModule> | null = null;

/**
 * Load html-to-image once. Callers warm it up while the user is in preview
 * (idle time) so the first download click never pays the download+parse cost.
 */
export function preloadHtmlToImage(): void {
  htmlToImagePromise ??= import("html-to-image").catch(error => {
    htmlToImagePromise = null;
    throw error;
  });
  void htmlToImagePromise.catch(() => undefined);
}

export type PngDownloadQuality = "auto" | "high" | "fast";

const PNG_DOWNLOAD_QUALITY_KEY = "wathaeqi.png-download-quality";

export function getStoredPngDownloadQuality(): PngDownloadQuality {
  try {
    const value = localStorage.getItem(PNG_DOWNLOAD_QUALITY_KEY);
    return value === "high" || value === "fast" ? value : "auto";
  } catch {
    return "auto";
  }
}

export function storePngDownloadQuality(quality: PngDownloadQuality): void {
  try {
    localStorage.setItem(PNG_DOWNLOAD_QUALITY_KEY, quality);
  } catch {
    // Storage is best-effort only; the download itself never depends on it.
  }
}

export function documentStudioUrl(documentId: string): string {
  const origin = typeof window !== "undefined" ? window.location.origin : "";
  return `${origin}/documents?document=${encodeURIComponent(documentId)}`;
}

export function documentFileUrl(documentId: string): string {
  return appwriteApiUrl(
    `/api/documents/${encodeURIComponent(documentId)}/file`
  );
}

function triggerBlobDownload(blob: Blob, fileName: string): void {
  const objectUrl = URL.createObjectURL(blob);
  let requested = false;
  try {
    const link = window.document.createElement("a");
    link.href = objectUrl;
    link.download = fileName;
    link.rel = "noopener";
    window.document.body?.append(link);
    try {
      link.click();
      requested = true;
    } finally {
      link.remove?.();
    }
  } finally {
    // Resource lifetime only: never a simulated progress timer. Immediate
    // revocation can race the browser's Blob download navigation.
    if (requested)
      globalThis.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
    else URL.revokeObjectURL(objectUrl);
  }
}

export async function downloadDocumentFile(
  url: string,
  fileName: string,
  options: DocumentOperationOptions = {}
): Promise<void> {
  const blob = await fetchDocumentBlob(url, fileName, options);
  throwIfAborted(options.signal);
  options.onProgress?.({
    phase: "ready",
    message: "اكتمل تجهيز الملف؛ جارٍ تسليمه للمتصفح للحفظ",
  });
  triggerBlobDownload(blob, fileName);
}

export async function downloadA4PageAsPng(
  element: HTMLElement,
  fileName: string,
  options: DocumentOperationOptions = {},
  quality: PngDownloadQuality = "auto"
): Promise<void> {
  throwIfAborted(options.signal);
  // Real measured stages. Weights (percent of total work) were measured on
  // the live document: font embedding + SVG serialization dominate, PNG
  // encoding is next, decode/draw are comparatively cheap. The bar only
  // advances when a stage actually completes — no timers, no estimates.
  const reportStage = (
    stagePercent: number,
    message: string,
    percent?: number
  ) =>
    options.onProgress?.({
      phase:
        stagePercent >= 100
          ? "ready"
          : stagePercent >= 20
            ? "render"
            : "preparation",
      message,
      stagePercent,
      ...(percent === undefined ? {} : { percent }),
    });
  reportStage(5, "جارٍ تجهيز خطوط الوثيقة…");
  await document.fonts?.ready;
  throwIfAborted(options.signal);
  // html2canvas re-implements text layout and breaks Arabic shaping and table
  // geometry; html-to-image serializes the real DOM into an SVG foreignObject,
  // so the export matches the browser rendering exactly.
  htmlToImagePromise ??= import("html-to-image");
  const { toSvg } = await htmlToImagePromise;
  reportStage(15, "جارٍ تجهيز الصفحة للتصوير…");
  // Keep the live textarea as the rendered text source, just like PDF export.
  // showDocumentEditorPrintCopies hides its print-only fallback when it exists.
  const hidden = Array.from(
    element.querySelectorAll<HTMLElement>(
      ".document-studio-no-print, .document-editor-warning"
    )
  );
  const previousHidden = hidden.map(node => node.style.display);
  const restorePrintCopies = showDocumentEditorPrintCopies(element);
  hidden.forEach(node => {
    node.style.display = "none";
  });
  try {
    // Let the print-copy layout settle before measuring, exactly like the
    // print capture below; measuring in the same frame can read stale boxes.
    await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
    throwIfAborted(options.signal);
    element.getBoundingClientRect();
    const metrics = measureDocumentExportPage(element);
    if (metrics.width <= 0 || metrics.height <= 0) {
      throw new Error("تعذر تحديد أبعاد صفحة الوثيقة لتنزيل الصورة");
    }
    reportStage(25, "جارٍ قياس أبعاد الصفحة…");
    // Phones cap canvas backing stores well below the desktop 36 MP budget;
    // an oversized canvas throws or truncates there and the PNG comes out
    // squashed. Use the mobile-safe budget on touch/small-screen devices.
    const isMobileDevice =
      /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) ||
      (navigator.maxTouchPoints > 1 && window.innerWidth < 1024);
    let pixelRatio = getBoundedPngDownloadPixelRatio(
      metrics.width,
      metrics.height,
      isMobileDevice
    );
    if (isMobileDevice && quality !== "high") {
      const tier = classifyDeviceRasterTier({
        deviceMemory: (navigator as Navigator & { deviceMemory?: number })
          .deviceMemory,
        hardwareConcurrency: navigator.hardwareConcurrency,
      });
      const tierRatio = getMobilePngPixelRatioForTier(
        metrics.width,
        metrics.height,
        quality === "fast" ? "weak" : tier
      );
      pixelRatio = Math.min(pixelRatio, tierRatio);
    }
    // Capture a detached clone inside a fixed-size viewport, mirroring the
    // print raster path. Capturing the live preview element directly makes
    // Chromium re-layout the foreignObject against the preview's transform
    // and viewport, which stretches editor and watermark text vertically
    // in the downloaded PNG while the on-screen preview stays correct.
    const viewport = document.createElement("div");
    viewport.style.cssText = [
      "position:fixed",
      "left:0",
      "opacity:0",
      "top:0",
      `width:${metrics.width}px`,
      `height:${metrics.height}px`,
      "overflow:hidden",
      "background:#ffffff",
      "pointer-events:none",
      "z-index:2147483647",
    ].join(";");
    const pageClone = element.cloneNode(true) as HTMLElement;
    // The detached clone must carry the current edited value, not the
    // textarea's original/default child text.
    syncDocumentEditorTextareaValues(element, pageClone);
    Object.assign(pageClone.style, getDocumentExportStyle(element, metrics), {
      position: "absolute",
      left: "0",
      top: "0",
      width: `${metrics.width}px`,
      height: `${metrics.height}px`,
      minHeight: `${metrics.height}px`,
      margin: "0",
      transform: "none",
      overflow: "visible",
    });
    preserveEditorPrintTypography(element, pageClone);
    freezeDocumentEditorLineLayout(element, pageClone);
    viewport.appendChild(pageClone);
    document.body.appendChild(viewport);

    let rasterImage: HTMLImageElement | null = null;
    let canvas: HTMLCanvasElement | null = null;
    const restoreMarkedFontSizes = markRasterFontSizes(viewport);
    try {
      // The whole export is one retryable unit: if a weak phone cannot
      // rasterize/encode at the chosen ratio, halve the ratio and retry
      // once instead of failing the download outright.
      let blob: Blob | null = null;
      let lastError: unknown = null;
      for (let attempt = 0; attempt < 2 && !blob; attempt++) {
        try {
          reportStage(
            35,
            attempt === 0
              ? "جارٍ بناء صورة الصفحة (تضمين الخطوط والشعار)…"
              : "جارٍ إعادة البناء بحجم أخف ليناسب الجهاز…"
          );
          const svg = await toSvg(viewport, {
            pixelRatio,
            // Fonts/logo are same-origin static assets; cacheBust forced a
            // refetch on every download for no freshness benefit.
            cacheBust: false,
            width: metrics.width,
            height: metrics.height,
            style: {
              width: `${metrics.width}px`,
              height: `${metrics.height}px`,
              overflow: "hidden",
              backgroundColor: "#ffffff",
              // Keep the live capture host transparent; reveal only its clone.
              opacity: "1",
            },
          });
          reportStage(70, "جارٍ فكّ الصورة ورسمها…");
          rasterImage = new Image();
          rasterImage.src = restoreRasterFontSizes(svg);
          await rasterImage.decode();
          // Some mobile browsers decode the SVG at a capped or swapped size;
          // drawing that into the target canvas would squash the page. Only a
          // gross mismatch matters here (rounding differences are harmless):
          // reject when the decoded aspect ratio drifts from the page's.
          const expectedRatio = metrics.width / metrics.height;
          const decodedRatio =
            rasterImage.naturalWidth / Math.max(1, rasterImage.naturalHeight);
          if (
            rasterImage.naturalWidth <= 0 ||
            rasterImage.naturalHeight <= 0 ||
            Math.abs(decodedRatio - expectedRatio) / expectedRatio > 0.02
          ) {
            throw new Error(
              "تعذر رسم الصورة بالحجم الكامل على هذا الجهاز؛ جرّب تقليل تكبير المعاينة ثم أعد التنزيل"
            );
          }
          canvas = document.createElement("canvas");
          canvas.width = metrics.width * pixelRatio;
          canvas.height = metrics.height * pixelRatio;
          const context = canvas.getContext("2d");
          if (!context) {
            throw new Error("تعذر إنشاء لوحة رسم لصورة الوثيقة.");
          }
          context.fillStyle = "#ffffff";
          context.fillRect(0, 0, canvas.width, canvas.height);
          context.drawImage(rasterImage, 0, 0, canvas.width, canvas.height);
          reportStage(85, "جارٍ ترميز الصورة النهائية…");
          blob = await encodeCanvasToPngBlob(canvas);
          if (!blob) throw new Error("تعذر تجهيز صورة PNG للتنزيل");
        } catch (error) {
          lastError = error;
          if (options.signal?.aborted) throw error;
          if (attempt === 0) {
            // Weak device could not rasterize/encode at this ratio: retry
            // once at half ratio instead of failing the download.
            pixelRatio = Math.max(1, pixelRatio / 2);
            if (rasterImage) rasterImage.src = "";
            if (canvas) {
              canvas.width = 0;
              canvas.height = 0;
            }
            continue;
          }
          throw error;
        }
      }
      if (!blob) {
        throw lastError instanceof Error
          ? lastError
          : new Error("تعذر تجهيز صورة PNG للتنزيل");
      }
      throwIfAborted(options.signal);
      reportStage(100, "اكتمل تجهيز الصورة؛ جارٍ حفظها على جهازك…");
      triggerBlobDownload(blob, fileName);
    } finally {
      restoreMarkedFontSizes();
      if (rasterImage) rasterImage.src = "";
      if (canvas) {
        canvas.width = 0;
        canvas.height = 0;
      }
      viewport.remove();
    }
  } finally {
    hidden.forEach((node, index) => {
      node.style.display = previousHidden[index] ?? "";
    });
    restorePrintCopies();
  }
}

export async function shareDocument(input: {
  documentId: string;
  title: string;
  text?: string;
}): Promise<ShareResult> {
  const url = documentStudioUrl(input.documentId);
  if (
    typeof navigator !== "undefined" &&
    typeof navigator.share === "function"
  ) {
    await navigator.share({
      title: input.title,
      text: input.text || input.title,
      url,
    });
    return "shared";
  }

  if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(url);
    return "copied";
  }

  throw new Error(
    "تعذر نسخ رابط الوثيقة بأمان؛ استخدم متصفحًا يدعم المشاركة أو النسخ"
  );
}
