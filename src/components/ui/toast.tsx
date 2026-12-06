"use client";

import * as React from "react";
import { AlertTriangle, CheckCircle2, Info, X } from "lucide-react";
import { cn } from "@/lib/utils";

export type ToastVariant = "success" | "error" | "info";

export interface ToastItem {
  id: string;
  variant: ToastVariant;
  title: string;
  description?: string;
}

export interface ToastApi {
  success: (title: string, description?: string) => void;
  error: (title: string, description?: string) => void;
  info: (title: string, description?: string) => void;
}

interface ToastContextValue {
  toast: ToastApi;
  dismiss: (id: string) => void;
}

const NOOP_TOAST_CONTEXT: ToastContextValue = {
  toast: {
    success: () => {},
    error: () => {},
    info: () => {},
  },
  dismiss: () => {},
};

const ToastContext = React.createContext<ToastContextValue>(NOOP_TOAST_CONTEXT);

const TOAST_STYLE: Record<
  ToastVariant,
  {
    container: string;
    iconWrap: string;
    icon: React.ComponentType<{ className?: string }>;
  }
> = {
  success: {
    container:
      "border-[var(--status-success)]/30 bg-[var(--bg-surface)] text-[var(--text-primary)]",
    iconWrap:
      "bg-[var(--status-success-bg)] text-[var(--status-success)]",
    icon: CheckCircle2,
  },
  error: {
    container:
      "border-[var(--status-danger)]/35 bg-[var(--bg-surface)] text-[var(--text-primary)]",
    iconWrap:
      "bg-[var(--status-danger-bg)] text-[var(--status-danger)]",
    icon: AlertTriangle,
  },
  info: {
    container:
      "border-[var(--status-info)]/30 bg-[var(--bg-surface)] text-[var(--text-primary)]",
    iconWrap:
      "bg-[var(--status-info-bg)] text-[var(--status-info)]",
    icon: Info,
  },
};

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = React.useState<ToastItem[]>([]);
  const timersRef = React.useRef<Map<string, number>>(new Map());

  const dismiss = React.useCallback((id: string) => {
    const timer = timersRef.current.get(id);
    if (timer !== undefined) {
      window.clearTimeout(timer);
      timersRef.current.delete(id);
    }
    setItems((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const push = React.useCallback(
    (variant: ToastVariant, title: string, description?: string) => {
      const id = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      setItems((prev) => [...prev.slice(-2), { id, variant, title, description }]);

      const durationMs = variant === "error" ? 5200 : 3400;
      const timer = window.setTimeout(() => {
        timersRef.current.delete(id);
        setItems((prev) => prev.filter((item) => item.id !== id));
      }, durationMs);
      timersRef.current.set(id, timer);
    },
    []
  );

  React.useEffect(() => {
    const timers = timersRef.current;
    return () => {
      for (const timer of timers.values()) {
        window.clearTimeout(timer);
      }
      timers.clear();
    };
  }, []);

  const toast = React.useMemo<ToastApi>(
    () => ({
      success: (title, description) => push("success", title, description),
      error: (title, description) => push("error", title, description),
      info: (title, description) => push("info", title, description),
    }),
    [push]
  );

  const contextValue = React.useMemo(
    () => ({ toast, dismiss }),
    [toast, dismiss]
  );

  return (
    <ToastContext.Provider value={contextValue}>
      {children}
      {items.length > 0 && (
        <div
          aria-live="polite"
          aria-label="Thông báo trạng thái hệ thống"
          className="pointer-events-none fixed inset-x-3 bottom-20 z-50 flex flex-col gap-2.5 sm:inset-x-auto sm:right-5 sm:bottom-5 sm:w-[360px]"
        >
          {items.map((item) => {
            const meta = TOAST_STYLE[item.variant];
            const Icon = meta.icon;
            return (
              <div
                key={item.id}
                role={item.variant === "error" ? "alert" : "status"}
                className={cn(
                  "animate-toast-in pointer-events-auto flex items-start gap-3 rounded-[20px] border p-3.5 shadow-[var(--shadow-bento-float)]",
                  meta.container
                )}
              >
                <span
                  className={cn(
                    "mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full",
                    meta.iconWrap
                  )}
                >
                  <Icon className="h-4 w-4" aria-hidden="true" />
                </span>
                <div className="min-w-0 flex-1 space-y-0.5">
                  <p className="text-sm font-semibold leading-snug text-[var(--text-primary)]">
                    {item.title}
                  </p>
                  {item.description && (
                    <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
                      {item.description}
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => dismiss(item.id)}
                  aria-label="Đóng thông báo"
                  className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[var(--text-muted)] transition-[background-color,color] duration-150 hover:bg-[var(--bg-surface-muted)] hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)]"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            );
          })}
        </div>
      )}
    </ToastContext.Provider>
  );
}

export function useToast(): ToastContextValue {
  return React.useContext(ToastContext);
}
