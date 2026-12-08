"use client";

import * as React from "react";
import { RefreshCw } from "lucide-react";

/**
 * Nút tải lại trang thực sự trên màn hình lỗi Dashboard để kích hoạt lại Server Component.
 */
export function DashboardRetryButton() {
  const [reloading, setReloading] = React.useState(false);

  const handleRetry = () => {
    setReloading(true);
    window.location.reload();
  };

  return (
    <button
      type="button"
      onClick={handleRetry}
      disabled={reloading}
      className="inline-flex h-9 items-center gap-2 rounded-full border border-[var(--border-default)] bg-[var(--bg-surface)] px-4 text-xs font-medium text-[var(--text-primary)] transition-[background-color,opacity] duration-150 hover:bg-[var(--bg-surface-muted)] disabled:cursor-not-allowed disabled:opacity-60"
    >
      <RefreshCw
        className={reloading ? "h-3.5 w-3.5 animate-spin" : "h-3.5 w-3.5"}
      />
      {reloading ? "Đang tải lại..." : "Thử lại"}
    </button>
  );
}
