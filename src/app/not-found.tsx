import Link from "next/link";
import { Compass, Home, LayoutDashboard } from "lucide-react";

export default function NotFoundPage() {
  return (
    <main className="nature-canvas-bg flex min-h-screen items-center justify-center px-4 py-12 text-[var(--text-primary)]">
      <div className="w-full max-w-lg rounded-[30px] border border-[var(--border-default)] bg-[var(--bg-surface)] p-6 text-center shadow-[var(--shadow-bento-float)] sm:p-8">
        <div className="mx-auto mb-5 flex h-14 w-14 items-center justify-center rounded-full bg-[var(--bg-surface-muted)] text-[var(--brand-primary)]">
          <Compass className="h-7 w-7" aria-hidden="true" />
        </div>

        <span className="inline-flex items-center rounded-full bg-[var(--bg-surface-muted)] px-3 py-1 font-mono text-xs font-semibold text-[var(--text-secondary)]">
          Lỗi 404
        </span>

        <h1 className="mt-3 text-2xl font-bold tracking-tight text-[var(--text-primary)]">
          Không tìm thấy trang
        </h1>

        <p className="mt-2 text-sm leading-relaxed text-[var(--text-secondary)]">
          Đường dẫn bạn truy cập không tồn tại hoặc đã được di chuyển sang phân
          khu khác trong K-Practice.
        </p>

        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          <Link
            href="/dashboard"
            prefetch={false}
            className="inline-flex h-10 items-center justify-center gap-2 rounded-full bg-[var(--brand-primary)] px-5 text-sm font-semibold text-white shadow-[var(--shadow-brand-pill)] transition-[background-color,transform] duration-150 hover:bg-[var(--brand-primary-hover)] active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)] focus-visible:ring-offset-2"
          >
            <LayoutDashboard className="h-4 w-4" aria-hidden="true" />
            <span>Về Dashboard</span>
          </Link>

          <Link
            href="/"
            prefetch={false}
            className="inline-flex h-10 items-center justify-center gap-2 rounded-full border border-[var(--border-default)] bg-[var(--bg-surface)] px-5 text-sm font-semibold text-[var(--text-primary)] transition-[background-color,border-color,transform] duration-150 hover:border-[var(--border-strong)] hover:bg-[var(--bg-surface-muted)] active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)] focus-visible:ring-offset-2"
          >
            <Home className="h-4 w-4" aria-hidden="true" />
            <span>Về Trang chủ</span>
          </Link>
        </div>
      </div>
    </main>
  );
}
