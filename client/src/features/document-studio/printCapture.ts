export const STUDIO_PRINT_PIXEL_RATIO = 3.125; // 300 DPI at 96 CSS DPI
export const PRINT_CAPTURE_TIMEOUT_MS = 60_000;
export const PRINT_PAGE_ENCODE_TIMEOUT_MS = 30_000;

export type PrintCaptureGuardOptions<T> = {
  signal?: AbortSignal;
  timeoutMs: number;
  timeoutMessage: string;
  onTimeout?: () => void;
  onLateResult?: (value: T) => void;
};

/**
 * html-to-image and canvas.toBlob do not accept an AbortSignal. Race them against
 * cancellation and a finite timeout so a stalled browser API cannot leave the
 * print dialog locked indefinitely. Late results are disposed by the caller.
 */
export function runWithPrintCaptureGuard<T>(
  operation: () => Promise<T>,
  options: PrintCaptureGuardOptions<T>
): Promise<T> {
  const { signal, timeoutMs, timeoutMessage, onTimeout, onLateResult } =
    options;
  signal?.throwIfAborted();

  return new Promise<T>((resolve, reject) => {
    let finished = false;
    let abandoned = false;
    let timeout: ReturnType<typeof setTimeout> | undefined;

    const cleanup = () => {
      if (timeout !== undefined) clearTimeout(timeout);
      signal?.removeEventListener("abort", handleAbort);
    };

    const fail = (error: unknown) => {
      if (finished) return;
      finished = true;
      abandoned = true;
      cleanup();
      reject(error);
    };

    const handleAbort = () => {
      fail(
        signal?.reason ??
          new DOMException("The print operation was aborted", "AbortError")
      );
    };

    signal?.addEventListener("abort", handleAbort, { once: true });
    timeout = setTimeout(() => {
      const error = new Error(timeoutMessage);
      error.name = "TimeoutError";
      try {
        onTimeout?.();
      } finally {
        fail(error);
      }
    }, timeoutMs);

    Promise.resolve()
      .then(operation)
      .then(
        value => {
          if (abandoned) {
            try {
              onLateResult?.(value);
            } catch {
              // Disposal is best-effort; the original timeout/cancellation wins.
            }
            return;
          }
          if (finished) return;
          finished = true;
          cleanup();
          resolve(value);
        },
        error => {
          if (!abandoned) fail(error);
        }
      );
  });
}
