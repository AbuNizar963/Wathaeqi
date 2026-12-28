import { getSessionToken } from "./sessionToken";

export const LOGIN_REQUEST_TIMEOUT_MS = 30_000;

const READ_RETRY_DELAYS_MS = [250, 750] as const;
const RETRYABLE_HTTP_STATUSES = new Set([502, 503, 504]);

/** Return true only for failures that can reasonably recover on retry. */
export function isTransientApiError(error: unknown): boolean {
  if (error instanceof TypeError) return true;
  if (!error || typeof error !== "object") return false;

  const data = (error as { data?: unknown }).data;
  if (!data || typeof data !== "object") return false;

  const status = (data as { httpStatus?: unknown }).httpStatus;
  return (
    typeof status === "number" &&
    [408, 429, 502, 503, 504].includes(status)
  );
}

function isRetryableNetworkError(error: unknown): boolean {
  return error instanceof TypeError;
}

function waitForRetry(delayMs: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(signal.reason ?? new Error("Request aborted"));
      return;
    }

    const cleanup = () => signal?.removeEventListener("abort", onAbort);
    const timeoutId = setTimeout(() => {
      cleanup();
      resolve();
    }, delayMs);
    const onAbort = () => {
      clearTimeout(timeoutId);
      cleanup();
      reject(signal?.reason ?? new Error("Request aborted"));
    };

    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

function isLoginRequest(input: RequestInfo | URL): boolean {
  const requestUrl =
    typeof input === "string"
      ? input
      : input instanceof URL
        ? input.href
        : input.url;

  try {
    return new URL(requestUrl, globalThis.location?.href).pathname.endsWith(
      "/api/trpc/auth.login"
    );
  } catch {
    return false;
  }
}

/** Send API requests with a tab-scoped Bearer token and no browser credentials. */
export async function fetchWithSession(
  input: RequestInfo | URL,
  init?: RequestInit
): Promise<Response> {
  const requestSignal =
    init?.signal ??
    (typeof Request !== "undefined" && input instanceof Request
      ? input.signal
      : undefined);
  const requestMethod = (
    init?.method ??
    (typeof Request !== "undefined" && input instanceof Request
      ? input.method
      : "GET")
  ).toUpperCase();
  const isSafeRead = requestMethod === "GET" || requestMethod === "HEAD";
  const controller = isLoginRequest(input) ? new AbortController() : null;
  let timeoutId: ReturnType<typeof setTimeout> | undefined;
  let abortFromCaller: (() => void) | undefined;

  if (controller) {
    const callerSignal = requestSignal;
    if (callerSignal?.aborted) {
      controller.abort(callerSignal.reason);
    } else if (callerSignal) {
      abortFromCaller = () => controller.abort(callerSignal.reason);
      callerSignal.addEventListener("abort", abortFromCaller, { once: true });
    }

    timeoutId = setTimeout(() => {
      const timeoutError = new Error("Login request timed out");
      timeoutError.name = "TimeoutError";
      controller.abort(timeoutError);
    }, LOGIN_REQUEST_TIMEOUT_MS);
  }

  try {
    const headers = new Headers(
      init?.headers ??
        (typeof Request !== "undefined" && input instanceof Request
          ? input.headers
          : undefined)
    );
    const sessionToken = getSessionToken();
    if (sessionToken) headers.set("Authorization", `Bearer ${sessionToken}`);

    const requestInit: RequestInit = {
      ...init,
      headers,
      credentials: "omit",
      ...(controller ? { signal: controller.signal } : {}),
    };
    let retryIndex = 0;

    while (true) {
      try {
        const response = await globalThis.fetch(input, requestInit);
        if (
          !isSafeRead ||
          !RETRYABLE_HTTP_STATUSES.has(response.status) ||
          retryIndex >= READ_RETRY_DELAYS_MS.length
        ) {
          return response;
        }
        if (response.body) {
          await response.body.cancel().catch(() => undefined);
        }
      } catch (error) {
        if (
          !isSafeRead ||
          !isRetryableNetworkError(error) ||
          retryIndex >= READ_RETRY_DELAYS_MS.length ||
          requestSignal?.aborted
        ) {
          throw error;
        }
      }

      await waitForRetry(READ_RETRY_DELAYS_MS[retryIndex]!, requestSignal);
      retryIndex += 1;
    }
  } finally {
    if (timeoutId !== undefined) clearTimeout(timeoutId);
    if (abortFromCaller) {
      requestSignal?.removeEventListener("abort", abortFromCaller);
    }
  }
}
