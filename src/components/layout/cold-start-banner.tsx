"use client";

import * as React from "react";
import { RefreshCw } from "lucide-react";

const COLD_START_DELAY_MS = 3000;
const RETRYABLE_STATUSES = new Set([502, 503]);

function resolveRequestUrl(input: RequestInfo | URL): URL | null {
  try {
    const raw =
      typeof input === "string"
        ? input
        : input instanceof URL
          ? input.href
          : input.url;
    return new URL(raw, window.location.origin);
  } catch {
    return null;
  }
}

function resolveRequestMethod(
  input: RequestInfo | URL,
  init?: RequestInit
): string {
  if (init?.method) return init.method.toUpperCase();
  if (typeof Request !== "undefined" && input instanceof Request) {
    return input.method.toUpperCase();
  }
  return "GET";
}

function isAbortError(error: unknown, signal?: AbortSignal | null): boolean {
  if (signal?.aborted) return true;
  return error instanceof DOMException && error.name === "AbortError";
}

export function ColdStartBanner() {
  const [visible, setVisible] = React.useState(false);

  React.useEffect(() => {
    if (typeof window === "undefined" || typeof window.fetch !== "function") {
      return;
    }

    const originalFetch = window.fetch.bind(window);
    const activeTimers = new Map<symbol, number>();
    const slowRequests = new Set<symbol>();
    let disposed = false;

    const syncVisibility = () => {
      if (!disposed) {
        setVisible(slowRequests.size > 0);
      }
    };

    const interceptedFetch: typeof window.fetch = async (input, init) => {
      const resolvedUrl = resolveRequestUrl(input);
      const isSameOriginApi =
        resolvedUrl !== null &&
        resolvedUrl.origin === window.location.origin &&
        resolvedUrl.pathname.startsWith("/api/");

      if (!isSameOriginApi) {
        return originalFetch(input, init);
      }

      const method = resolveRequestMethod(input, init);
      const signal =
        init?.signal ??
        (typeof Request !== "undefined" && input instanceof Request
          ? input.signal
          : undefined);
      const reqId = Symbol("api-request");

      const timerId = window.setTimeout(() => {
        if (!disposed) {
          slowRequests.add(reqId);
          syncVisibility();
        }
      }, COLD_START_DELAY_MS);
      activeTimers.set(reqId, timerId);

      try {
        let response: Response;
        try {
          response = await originalFetch(input, init);
        } catch (networkErr) {
          if (method === "GET" && !isAbortError(networkErr, signal)) {
            response = await originalFetch(input, init);
          } else {
            throw networkErr;
          }
        }

        if (
          method === "GET" &&
          RETRYABLE_STATUSES.has(response.status) &&
          !signal?.aborted
        ) {
          response = await originalFetch(input, init);
        }

        return response;
      } finally {
        const activeTimer = activeTimers.get(reqId);
        if (activeTimer !== undefined) {
          window.clearTimeout(activeTimer);
          activeTimers.delete(reqId);
        }
        slowRequests.delete(reqId);
        syncVisibility();
      }
    };

    window.fetch = interceptedFetch;

    return () => {
      disposed = true;
      window.fetch = originalFetch;
      for (const timerId of activeTimers.values()) {
        window.clearTimeout(timerId);
      }
      activeTimers.clear();
      slowRequests.clear();
    };
  }, []);

  if (!visible) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="pointer-events-none sticky top-2 z-50 flex w-full justify-center px-3"
    >
      <div className="pointer-events-auto flex max-w-2xl items-center gap-2.5 rounded-full border border-[var(--status-info)]/30 bg-[var(--status-info-bg)]/95 px-4 py-2 text-xs font-medium text-[var(--status-info)] shadow-[var(--shadow-bento-float)] backdrop-blur-md sm:text-sm">
        <RefreshCw className="h-4 w-4 shrink-0 animate-spin" aria-hidden="true" />
        <span>
          Đang đánh thức máy chủ Render Free (thường mất 30-50 giây ở lần truy
          cập đầu). Nội dung bạn đang nhập được giữ an toàn.
        </span>
      </div>
    </div>
  );
}
