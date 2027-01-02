// 600 DPI is retained for general PNG/document exports.
export const DEFAULT_PRINT_PIXEL_RATIO = 6.25;
export const MAX_RASTER_PIXELS = 36_000_000;
export const MAX_RASTER_EDGE = 16_000;

// The Android print preview path uses a lower 300 DPI budget. A4 remains
// print-sharp while avoiding 35 MP canvases that can exhaust mobile memory.
export const DEFAULT_DOCUMENT_PRINT_PIXEL_RATIO = 3.125;
export const MAX_DOCUMENT_PRINT_PIXELS = 12_000_000;
export const MAX_DOCUMENT_PRINT_EDGE = 10_000;

/**
 * Return the highest requested raster ratio that stays within practical browser
 * canvas limits. At the normal A4 size the target ratio is preserved; unusually
 * large pages are reduced only as much as needed to avoid a failed canvas.
 */
export function getBoundedPixelRatio(
  width: number,
  height: number,
  targetRatio = DEFAULT_PRINT_PIXEL_RATIO
): number {
  if (
    !Number.isFinite(width) ||
    !Number.isFinite(height) ||
    width <= 0 ||
    height <= 0 ||
    !Number.isFinite(targetRatio) ||
    targetRatio <= 0
  ) {
    return DEFAULT_PRINT_PIXEL_RATIO;
  }

  const areaRatio = Math.sqrt(MAX_RASTER_PIXELS / (width * height));
  const edgeRatio = MAX_RASTER_EDGE / Math.max(width, height);
  return Math.min(targetRatio, areaRatio, edgeRatio);
}

export function getBoundedDocumentPrintPixelRatio(
  width: number,
  height: number,
  targetRatio = DEFAULT_DOCUMENT_PRINT_PIXEL_RATIO
): number {
  if (
    !Number.isFinite(width) ||
    !Number.isFinite(height) ||
    width <= 0 ||
    height <= 0 ||
    !Number.isFinite(targetRatio) ||
    targetRatio <= 0
  ) {
    return DEFAULT_DOCUMENT_PRINT_PIXEL_RATIO;
  }

  const areaRatio =
    Math.sqrt(MAX_DOCUMENT_PRINT_PIXELS / (width * height)) * (1 - 1e-12);
  const edgeRatio =
    (MAX_DOCUMENT_PRINT_EDGE / Math.max(width, height)) * (1 - 1e-12);
  return Math.min(targetRatio, areaRatio, edgeRatio);
}

/**
 * Ratio for PNG downloads captured in the browser. Desktop keeps the full
 * 600 DPI budget, but phones cap canvas backing stores far lower (Chrome on
 * Android throws or truncates around 16 MP), so mobile uses the same safe
 * 12 MP budget as the print path. A4 stays crisp at 300 DPI on phones.
 */
export function getBoundedPngDownloadPixelRatio(
  width: number,
  height: number,
  isMobile: boolean
): number {
  if (!isMobile) {
    return getBoundedPixelRatio(width, height, DEFAULT_PRINT_PIXEL_RATIO);
  }
  if (
    !Number.isFinite(width) ||
    !Number.isFinite(height) ||
    width <= 0 ||
    height <= 0
  ) {
    return DEFAULT_DOCUMENT_PRINT_PIXEL_RATIO;
  }
  return getBoundedDocumentPrintPixelRatio(
    width,
    height,
    DEFAULT_DOCUMENT_PRINT_PIXEL_RATIO
  );
}

export type DeviceRasterTier = "strong" | "medium" | "weak";

/**
 * Classify a phone's raster budget from hardware signals the browser
 * actually exposes. Weak devices (low reported memory or few cores) get a
 * lower pixel ratio so the canvas + decoded SVG + PNG encode peak stays
 * small; on a phone screen (~1080 physical px wide) even 2x A4 is sharper
 * than the display, so nothing visible is lost.
 */
export function classifyDeviceRasterTier(signals: {
  deviceMemory?: number;
  hardwareConcurrency?: number;
}): DeviceRasterTier {
  const memory = signals.deviceMemory;
  const cores = signals.hardwareConcurrency;
  if (
    (typeof memory === "number" && memory > 0 && memory <= 2) ||
    (typeof cores === "number" && cores > 0 && cores <= 4)
  ) {
    return "weak";
  }
  if (
    (typeof memory === "number" && memory > 0 && memory <= 4) ||
    (typeof cores === "number" && cores > 0 && cores <= 6)
  ) {
    return "medium";
  }
  return "strong";
}

export const MOBILE_PNG_PIXEL_RATIO_BY_TIER: Record<DeviceRasterTier, number> =
  {
    strong: DEFAULT_DOCUMENT_PRINT_PIXEL_RATIO,
    medium: 2.5,
    weak: 2,
  };

/**
 * Mobile PNG ratio for a device tier, additionally bounded so weak devices
 * never exceed ~4 MP of raster (canvas alone would need ~16 MB).
 */
export function getMobilePngPixelRatioForTier(
  width: number,
  height: number,
  tier: DeviceRasterTier
): number {
  const target = MOBILE_PNG_PIXEL_RATIO_BY_TIER[tier];
  if (
    !Number.isFinite(width) ||
    !Number.isFinite(height) ||
    width <= 0 ||
    height <= 0
  ) {
    return target;
  }
  const maxPixels = tier === "weak" ? 4_000_000 : MAX_DOCUMENT_PRINT_PIXELS;
  const areaRatio = Math.sqrt(maxPixels / (width * height)) * (1 - 1e-12);
  const edgeRatio =
    (MAX_DOCUMENT_PRINT_EDGE / Math.max(width, height)) * (1 - 1e-12);
  return Math.min(target, areaRatio, edgeRatio);
}

const PNG_WORKER_SOURCE = `
self.onmessage = async event => {
  const { id, bitmap, type, quality } = event.data;
  try {
    const offscreen = new OffscreenCanvas(bitmap.width, bitmap.height);
    const ctx = offscreen.getContext("2d");
    ctx.drawImage(bitmap, 0, 0);
    const blob = await offscreen.convertToBlob({ type, quality });
    self.postMessage({ id, ok: true, blob }, [blob]);
  } catch (error) {
    self.postMessage({ id, ok: false, error: String(error) });
  }
};
`;

/**
 * Encode a canvas to PNG in a Web Worker when OffscreenCanvas is available
 * so the UI thread (and touch scrolling) never freezes during encoding on
 * weak phones. Falls back to canvas.toBlob on the main thread otherwise.
 * The source canvas is transferred as an ImageBitmap and always closed.
 */
export async function encodeCanvasToPngBlob(
  canvas: HTMLCanvasElement
): Promise<Blob | null> {
  const OffscreenCtor = (
    globalThis as { OffscreenCanvas?: typeof OffscreenCanvas }
  ).OffscreenCanvas;
  if (!OffscreenCtor || typeof createImageBitmap !== "function") {
    return new Promise<Blob | null>(resolve =>
      canvas.toBlob(resolve, "image/png")
    );
  }
  let worker: Worker | null = null;
  let bitmap: ImageBitmap | null = null;
  let workerUrl: string | null = null;
  try {
    bitmap = await createImageBitmap(canvas);
    workerUrl = URL.createObjectURL(
      new Blob([PNG_WORKER_SOURCE], { type: "text/javascript" })
    );
    worker = new Worker(workerUrl);
    const result = await new Promise<{ ok: boolean; blob?: Blob }>(
      (resolve, reject) => {
        const timer = globalThis.setTimeout(
          () => reject(new Error("png worker timeout")),
          60_000
        );
        worker!.onmessage = event => {
          globalThis.clearTimeout(timer);
          resolve(event.data);
        };
        worker!.onerror = error => {
          globalThis.clearTimeout(timer);
          reject(error);
        };
        worker!.postMessage(
          { id: 1, bitmap, type: "image/png" },
          { transfer: [bitmap as unknown as Transferable] }
        );
        bitmap = null;
      }
    );
    if (result.ok && result.blob) return result.blob;
    return new Promise<Blob | null>(resolve =>
      canvas.toBlob(resolve, "image/png")
    );
  } catch {
    return new Promise<Blob | null>(resolve =>
      canvas.toBlob(resolve, "image/png")
    );
  } finally {
    bitmap?.close();
    worker?.terminate();
    if (workerUrl) URL.revokeObjectURL(workerUrl);
  }
}

export function canvasToPngObjectUrl(
  canvas: HTMLCanvasElement
): Promise<string> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(blob => {
      if (!blob) {
        reject(new Error("تعذر إنشاء صورة PNG للطباعة"));
        return;
      }
      resolve(URL.createObjectURL(blob));
    }, "image/png");
  });
}
