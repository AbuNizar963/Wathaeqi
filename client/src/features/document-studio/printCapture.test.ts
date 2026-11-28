import { afterEach, describe, expect, it, vi } from "vitest";
import { getBoundedPixelRatio } from "../document-library/renderQuality";
import {
  PRINT_CAPTURE_TIMEOUT_MS,
  runWithPrintCaptureGuard,
  STUDIO_PRINT_PIXEL_RATIO,
} from "./printCapture";

afterEach(() => {
  vi.useRealTimers();
});

describe("studio print capture guard", () => {
  it("limits a multi-page A4 capture to approximately 300 DPI", () => {
    const ratio = getBoundedPixelRatio(794, 2 * 1123, STUDIO_PRINT_PIXEL_RATIO);

    expect(ratio).toBe(STUDIO_PRINT_PIXEL_RATIO);
    expect(794 * 2 * 1123 * ratio ** 2).toBeLessThan(18_000_000);
  });

  it("rejects promptly when the user cancels a pending capture", async () => {
    const controller = new AbortController();
    const pending = new Promise<string>(() => undefined);
    const guarded = runWithPrintCaptureGuard(() => pending, {
      signal: controller.signal,
      timeoutMs: PRINT_CAPTURE_TIMEOUT_MS,
      timeoutMessage: "انتهت المهلة",
    });

    controller.abort();

    await expect(guarded).rejects.toMatchObject({ name: "AbortError" });
  });

  it("times out an unresponsive canvas operation and disposes its late result", async () => {
    vi.useFakeTimers();
    let resolveOperation!: (value: HTMLCanvasElement) => void;
    const lateCanvas = { width: 640, height: 900 } as HTMLCanvasElement;
    const disposeLateResult = vi.fn((canvas: HTMLCanvasElement) => {
      canvas.width = 0;
      canvas.height = 0;
    });
    const pending = new Promise<HTMLCanvasElement>(resolve => {
      resolveOperation = resolve;
    });
    const guarded = runWithPrintCaptureGuard(() => pending, {
      timeoutMs: 25,
      timeoutMessage: "تعليق الرسم",
      onLateResult: disposeLateResult,
    });

    const assertion = expect(guarded).rejects.toMatchObject({
      name: "TimeoutError",
      message: "تعليق الرسم",
    });
    await vi.advanceTimersByTimeAsync(25);
    await assertion;

    resolveOperation(lateCanvas);
    await Promise.resolve();
    await Promise.resolve();

    expect(disposeLateResult).toHaveBeenCalledWith(lateCanvas);
    expect(lateCanvas.width).toBe(0);
    expect(lateCanvas.height).toBe(0);
  });

  it("aborts underlying resource fetches when the capture guard times out", async () => {
    vi.useFakeTimers();
    const captureController = new AbortController();
    const guarded = runWithPrintCaptureGuard(
      () => new Promise<string>(() => undefined),
      {
        timeoutMs: 10,
        timeoutMessage: "تعليق الرسم",
        onTimeout: () => captureController.abort(),
      }
    );

    const assertion = expect(guarded).rejects.toThrow("تعليق الرسم");
    await vi.advanceTimersByTimeAsync(10);
    await assertion;

    expect(captureController.signal.aborted).toBe(true);
  });
});
