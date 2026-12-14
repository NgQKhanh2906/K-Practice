"use client";

import * as React from "react";
import Link from "next/link";
import { AlertTriangle, LayoutDashboard, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

export default function DashboardError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  React.useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <div className="mx-auto flex min-h-[60vh] max-w-xl items-center justify-center py-8">
      <Card className="w-full rounded-[28px] border-[var(--status-danger)]/25 p-6 text-center sm:p-8">
        <CardContent className="flex flex-col items-center">
          <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-[var(--status-danger-bg)] text-[var(--status-danger)]">
            <AlertTriangle className="h-7 w-7" aria-hidden="true" />
          </div>

          <h2 className="text-xl font-bold tracking-tight text-[var(--text-primary)]">
            Không thể tải nội dung phân khu
          </h2>

          <p className="mt-2 max-w-md text-sm leading-relaxed text-[var(--text-secondary)]">
            Có lỗi tạm thời xảy ra trong quá trình xử lý dữ liệu. Vui lòng thử
            tải lại hoặc quay về Dashboard.
          </p>

          {error.digest && (
            <p className="mt-2 font-mono text-xs text-[var(--text-muted)]">
              Mã lỗi: {error.digest}
            </p>
          )}

          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            <Button type="button" onClick={() => reset()}>
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
              <span>Thử lại</span>
            </Button>

            <Link
              href="/dashboard"
              prefetch={false}
              className="inline-flex h-10 items-center justify-center gap-2 rounded-full border border-[var(--border-default)] bg-[var(--bg-surface)] px-5 text-sm font-semibold text-[var(--text-primary)] transition-[background-color,border-color,transform] duration-150 hover:border-[var(--border-strong)] hover:bg-[var(--bg-surface-muted)] active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)] focus-visible:ring-offset-2"
            >
              <LayoutDashboard className="h-4 w-4" aria-hidden="true" />
              <span>Về Dashboard</span>
            </Link>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
