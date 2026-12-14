"use client";

import * as React from "react";
import Link from "next/link";
import { AlertTriangle, LayoutDashboard, RotateCcw } from "lucide-react";
import "./globals.css";

export default function GlobalError({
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
    <html lang="vi">
      <body className="min-h-screen bg-[#EBF4FA] text-[#0F2938] antialiased">
        <main className="flex min-h-screen items-center justify-center bg-[#EBF4FA] px-4 py-12">
          <div className="w-full max-w-lg rounded-[30px] border border-[#1D5F6E]/15 bg-[#FFFFFF] p-6 text-center shadow-[0_18px_42px_-16px_rgba(15,41,56,0.18)] sm:p-8">
            <div className="mx-auto mb-5 flex h-14 w-14 items-center justify-center rounded-full bg-[#FEE2E2] text-[#B91C1C]">
              <AlertTriangle className="h-7 w-7" aria-hidden="true" />
            </div>

            <h1 className="text-2xl font-bold tracking-tight text-[#0F2938]">
              Đã xảy ra sự cố không mong muốn
            </h1>

            <p className="mt-2 text-sm leading-relaxed text-[#395B6E]">
              Ứng dụng vừa gặp lỗi ngoài dự kiến. Bạn có thể thử tải lại trang
              hoặc quay về Dashboard để tiếp tục ôn tập.
            </p>

            {error.digest && (
              <p className="mt-2 font-mono text-xs text-[#577688]">
                Mã tham chiếu: {error.digest}
              </p>
            )}

            <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => reset()}
                className="inline-flex h-10 cursor-pointer items-center justify-center gap-2 rounded-full bg-[#1B6B74] px-5 text-sm font-semibold text-white transition-[background-color,transform] duration-150 hover:bg-[#14535B] active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1C7BB7] focus-visible:ring-offset-2"
              >
                <RotateCcw className="h-4 w-4" aria-hidden="true" />
                <span>Thử tải lại</span>
              </button>

              <Link
                href="/dashboard"
                prefetch={false}
                className="inline-flex h-10 items-center justify-center gap-2 rounded-full border border-[#1D5F6E]/20 bg-[#FFFFFF] px-5 text-sm font-semibold text-[#0F2938] transition-[background-color,border-color,transform] duration-150 hover:bg-[#E4F1FA] active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1C7BB7] focus-visible:ring-offset-2"
              >
                <LayoutDashboard className="h-4 w-4" aria-hidden="true" />
                <span>Về Dashboard</span>
              </Link>
            </div>
          </div>
        </main>
      </body>
    </html>
  );
}
