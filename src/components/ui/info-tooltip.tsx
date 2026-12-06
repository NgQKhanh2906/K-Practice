"use client";

import * as React from "react";
import { createPortal } from "react-dom";
import { Info } from "lucide-react";
import { cn } from "@/lib/utils";

export interface InfoTooltipProps {
  /** Nội dung giải thích chi tiết hiển thị khi trỏ chuột hoặc bấm vào biểu tượng (i). */
  content: React.ReactNode;
  /** Tiêu đề ngắn tùy chọn phía trên nội dung giải thích. */
  title?: string;
  /** Nhãn trợ năng cho nút biểu tượng (i). */
  label?: string;
  /** Hướng ưu tiên đặt khung giải thích trước khi tự động lật nếu sát mép màn hình. */
  side?: "top" | "bottom";
  className?: string;
  iconClassName?: string;
}

interface TooltipCoords {
  top: number;
  left: number;
  placement: "top" | "bottom";
  maxWidth: number;
}

const VIEWPORT_PADDING = 12;
const TRIGGER_GAP = 8;
const DEFAULT_MAX_WIDTH = 288;

export function InfoTooltip({
  content,
  title,
  label = "Xem thông tin chi tiết",
  side = "top",
  className,
  iconClassName,
}: InfoTooltipProps) {
  const [open, setOpen] = React.useState(false);
  const [pinned, setPinned] = React.useState(false);
  const [coords, setCoords] = React.useState<TooltipCoords | null>(null);
  const triggerRef = React.useRef<HTMLButtonElement | null>(null);
  const popupRef = React.useRef<HTMLDivElement | null>(null);
  const closeTimerRef = React.useRef<number | null>(null);
  const tooltipId = React.useId();

  const clearCloseTimer = React.useCallback(() => {
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  }, []);

  const scheduleClose = React.useCallback(() => {
    if (pinned) return;
    clearCloseTimer();
    closeTimerRef.current = window.setTimeout(() => {
      setOpen(false);
    }, 120);
  }, [clearCloseTimer, pinned]);

  const updatePosition = React.useCallback(() => {
    const triggerEl = triggerRef.current;
    if (!triggerEl) return;

    const triggerRect = triggerEl.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const maxWidth = Math.min(DEFAULT_MAX_WIDTH, vw - VIEWPORT_PADDING * 2);

    const measuredWidth = popupRef.current?.offsetWidth ?? maxWidth;
    const measuredHeight = popupRef.current?.offsetHeight ?? 96;

    const spaceAbove = triggerRect.top - VIEWPORT_PADDING;
    const spaceBelow = vh - triggerRect.bottom - VIEWPORT_PADDING;

    let placement: "top" | "bottom" = side;
    if (side === "top" && spaceAbove < measuredHeight + TRIGGER_GAP && spaceBelow > spaceAbove) {
      placement = "bottom";
    } else if (
      side === "bottom" &&
      spaceBelow < measuredHeight + TRIGGER_GAP &&
      spaceAbove > spaceBelow
    ) {
      placement = "top";
    }

    const rawTop =
      placement === "top"
        ? triggerRect.top - measuredHeight - TRIGGER_GAP
        : triggerRect.bottom + TRIGGER_GAP;
    const top = Math.max(
      VIEWPORT_PADDING,
      Math.min(vh - measuredHeight - VIEWPORT_PADDING, rawTop)
    );

    const centeredLeft =
      triggerRect.left + triggerRect.width / 2 - measuredWidth / 2;
    const left = Math.max(
      VIEWPORT_PADDING,
      Math.min(vw - measuredWidth - VIEWPORT_PADDING, centeredLeft)
    );

    setCoords({ top, left, placement, maxWidth });
  }, [side]);

  React.useLayoutEffect(() => {
    if (!open) return;
    updatePosition();
    const rafId = window.requestAnimationFrame(updatePosition);
    const onViewportChange = () => updatePosition();
    window.addEventListener("scroll", onViewportChange, true);
    window.addEventListener("resize", onViewportChange);
    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener("scroll", onViewportChange, true);
      window.removeEventListener("resize", onViewportChange);
    };
  }, [open, updatePosition]);

  React.useEffect(() => {
    if (!open) return;

    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (!target) return;
      if (triggerRef.current?.contains(target)) return;
      if (popupRef.current?.contains(target)) return;
      setPinned(false);
      setOpen(false);
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setPinned(false);
        setOpen(false);
      }
    };

    document.addEventListener("pointerdown", handlePointerDown);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  React.useEffect(() => {
    return () => clearCloseTimer();
  }, [clearCloseTimer]);

  return (
    <span className={cn("relative inline-flex shrink-0 items-center", className)}>
      <button
        ref={triggerRef}
        type="button"
        aria-label={label}
        aria-expanded={open}
        aria-describedby={open ? tooltipId : undefined}
        onMouseEnter={() => {
          clearCloseTimer();
          setOpen(true);
        }}
        onMouseLeave={scheduleClose}
        onFocus={() => {
          clearCloseTimer();
          setOpen(true);
        }}
        onBlur={(event) => {
          const next = event.relatedTarget as Node | null;
          if (next && popupRef.current?.contains(next)) return;
          if (!pinned) {
            scheduleClose();
          }
        }}
        onClick={(event) => {
          event.stopPropagation();
          clearCloseTimer();
          setOpen((prev) => {
            const nextOpen = !prev || !pinned;
            setPinned(nextOpen);
            return nextOpen;
          });
        }}
        className={cn(
          "relative inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-[var(--border-default)] bg-[var(--bg-surface-muted)]/80 text-[var(--text-secondary)] transition-[background-color,color,border-color] duration-150 before:absolute before:-inset-1.5 before:content-[''] hover:border-[var(--border-focus)]/50 hover:bg-[var(--status-info-bg)] hover:text-[var(--brand-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)]",
          open &&
            "border-[var(--border-focus)]/60 bg-[var(--status-info-bg)] text-[var(--brand-primary)]",
          iconClassName
        )}
      >
        <Info className="h-3.5 w-3.5" aria-hidden="true" />
      </button>

      {open &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            ref={popupRef}
            id={tooltipId}
            role="tooltip"
            onMouseEnter={clearCloseTimer}
            onMouseLeave={scheduleClose}
            style={{
              position: "fixed",
              top: coords ? `${coords.top}px` : "-9999px",
              left: coords ? `${coords.left}px` : "-9999px",
              maxWidth: coords ? `${coords.maxWidth}px` : `${DEFAULT_MAX_WIDTH}px`,
            }}
            className="z-[70] w-max rounded-[16px] border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3.5 py-2.5 text-left text-xs leading-relaxed font-normal text-[var(--text-secondary)] shadow-[var(--shadow-bento-float)]"
          >
            {title && (
              <p className="mb-1 text-xs font-semibold text-[var(--text-primary)]">
                {title}
              </p>
            )}
            <div className="space-y-1 break-words">{content}</div>
          </div>,
          document.body
        )}
    </span>
  );
}
