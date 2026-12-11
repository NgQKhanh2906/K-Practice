import Image from "next/image";
import Link from "next/link";
import type { Metadata } from "next";
import { ArrowRight, LogIn, UserPlus } from "lucide-react";
import { PublicExploreClient } from "@/components/explore/public-explore-client";
import { getServerSession } from "@/lib/auth/session";
import { getCachedPublicCatalogSummaries } from "@/lib/catalog/cached-catalog";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Khám phá & Học thử — K-Practice",
  description:
    "Khám phá ngân hàng câu hỏi trắc nghiệm, tự luận và SQL Lab chuẩn mã học phần CNTT PTIT. Học thử miễn phí không cần đăng nhập.",
};

export default async function ExplorePage() {
  const [subjects, session] = await Promise.all([
    getCachedPublicCatalogSummaries(),
    getServerSession().catch(() => null),
  ]);

  return (
    <div className="nature-canvas-bg flex min-h-screen flex-col text-[var(--text-primary)]">
      <div className="mx-auto w-full max-w-7xl px-3 pt-3 sm:px-6 sm:pt-5">
        <header className="flex h-14 items-center justify-between gap-2 rounded-full border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 shadow-[var(--shadow-bento-card)] sm:px-5">
          <Link
            href={session ? "/dashboard" : "/"}
            className="flex min-w-0 shrink-0 items-center gap-2.5 font-bold tracking-tight text-[var(--text-primary)]"
          >
            <Image
              src="/images/logo-kpractice.png"
              alt="Logo K-Practice"
              width={36}
              height={36}
              className="h-8 w-8 shrink-0 object-contain sm:h-9 sm:w-9"
            />
            <span className="text-[15px] font-bold sm:text-base">
              K-Practice
            </span>
          </Link>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            {session ? (
              <Link
                href="/dashboard"
                className="inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-full bg-[var(--brand-primary)] px-3.5 text-[13px] font-semibold text-white shadow-[var(--shadow-brand-pill)] sm:h-9 sm:px-4"
              >
                <span>Vào Dashboard</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            ) : (
              <>
                <Link
                  href="/login"
                  className="inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-full border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 text-[13px] font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-surface-muted)] sm:h-9 sm:px-4"
                >
                  <LogIn className="hidden h-3.5 w-3.5 sm:inline-block" />
                  <span>Đăng nhập</span>
                </Link>
                <Link
                  href="/register"
                  className="inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-full bg-[var(--brand-primary)] px-3 text-[13px] font-semibold text-white shadow-[var(--shadow-brand-pill)] sm:h-9 sm:px-4"
                >
                  <UserPlus className="hidden h-3.5 w-3.5 sm:inline-block" />
                  <span>Đăng ký</span>
                </Link>
              </>
            )}
          </div>
        </header>
      </div>

      <main className="mx-auto w-full max-w-7xl flex-1 px-3 py-6 sm:px-6 sm:py-8">
        <PublicExploreClient
          subjects={subjects}
          isAuthenticated={Boolean(session)}
        />
      </main>
    </div>
  );
}
