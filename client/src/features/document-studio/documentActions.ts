import { appwriteApiUrl } from "@/lib/appwriteApi";
import { fetchDocumentBlob } from "../document-progress/documentTransfer";
import {
  throwIfAborted,
  type DocumentOperationOptions,
} from "../document-progress/documentProgress";
import {
  DEFAULT_PRINT_PIXEL_RATIO,
  getBoundedPixelRatio,
} from "../document-library/renderQuality";
import { showDocumentEditorPrintCopies } from "./documentEditorPrintLayout";
import {
  getDocumentExportStyle,
  measureDocumentExportPage,
} from "./documentExportLayout";

export type ShareResult = "shared" | "copied";

export function documentStudioUrl(documentId: string): string {
  const origin = typeof window !== "undefined" ? window.location.origin : "";
  return `${origin}/documents?reference=${encodeURIComponent(documentId)}`;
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
  options: DocumentOperationOptions = {}
): Promise<void> {
  throwIfAborted(options.signal);
  options.onProgress?.({
    phase: "preparation",
    message: "جارٍ تحميل خطوط الوثيقة وتجهيز الصورة…",
  });
  await document.fonts?.ready;
  throwIfAborted(options.signal);
  // html2canvas re-implements text layout and breaks Arabic shaping and table
  // geometry; html-to-image serializes the real DOM into an SVG foreignObject,
  // so the export matches the browser rendering exactly.
  const { toBlob } = await import("html-to-image");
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
    const metrics = measureDocumentExportPage(element);
    options.onProgress?.({
      phase: "render",
      message: "جارٍ رسم صورة الوثيقة؛ نسبة الرسم غير قابلة للقياس",
    });
    const blob = await toBlob(element, {
      pixelRatio: getBoundedPixelRatio(
        metrics.width,
        metrics.height,
        DEFAULT_PRINT_PIXEL_RATIO
      ),
      cacheBust: true,
      width: metrics.width,
      height: metrics.height,
      style: getDocumentExportStyle(element, metrics),
    });
    if (!blob) throw new Error("تعذر تجهيز صورة PNG للتنزيل");
    throwIfAborted(options.signal);
    options.onProgress?.({
      phase: "ready",
      message: "اكتمل رسم الصورة؛ جارٍ تسليمها للمتصفح للحفظ",
    });
    triggerBlobDownload(blob, fileName);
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
