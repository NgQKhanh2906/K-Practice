import Image from "next/image";
import Link from "next/link";
import { redirect } from "next/navigation";
import {
  ArrowRight,
  ArrowUpRight,
  BookOpen,
  CalendarClock,
  Database,
  FileQuestion,
  LogIn,
  UserPlus,
} from "lucide-react";
import { getServerSession } from "@/lib/auth/session";
import { BentoHeroShowcase } from "@/components/landing/bento-hero-showcase";
import { ThemeToggle } from "@/components/layout/theme-toggle";

export const dynamic = "force-dynamic";

const EDITORIAL_FEATURES = [
  {
    code: "01",
    title: "Trắc nghiệm & Interleaved CBT",
    description:
      "Số hóa đề PDF và DOCX giữ nguyên công thức KaTeX, hậu kiểm đối chiếu ảnh gốc và phòng thi trộn đa chương toàn màn hình.",
    highlight: "Phím tắt 1-4 và khóa thẻ yếu bằng cổng Feynman",
    href: "/register",
    icon: FileQuestion,
  },
  {
    code: "02",
    title: "Tự luận RAG Tiếng Việt",
    description:
      "Tìm kiếm ngữ nghĩa Hybrid Search trên MySQL 8.0, chấm Analytic Checklist 3 mức và trích dẫn trực tiếp trang giáo trình gốc.",
    highlight: "Đánh dấu Đạt đầy đủ, Đạt một phần hoặc Thiếu",
    href: "/register",
    icon: BookOpen,
  },
  {
    code: "03",
    title: "SQL Lab Sandbox DBLab PTIT",
    description:
      "Thực thi cô lập DQL, DML và DDL trên MySQL 8.0 với đối chiếu Diff từng ô, khối Parsons kéo thả và gợi ý Socratic 3 nấc.",
    highlight: "10 nhóm Taxonomy SQL và kiểm tra ràng buộc DDL",
    href: "/register",
    icon: Database,
  },
  {
    code: "04",
    title: "Đếm ngược FSRS & Xuất Anki",
    description:
      "Phân bổ quỹ phút theo thuật toán Largest Remainder, cảnh báo quá tải học tập và đóng gói bộ thẻ .apkg ngay trên trình duyệt.",
    highlight: "Sao lưu phục hồi JSON an toàn theo từng tài khoản",
    href: "/login",
    icon: CalendarClock,
  },
] as const;

export default async function HomePage() {
  let session = null;
  try {
    session = await getServerSession();
  } catch {
    session = null;
  }

  if (session) {
    redirect("/dashboard");
  }

  return (
    <div className="flex min-h-screen flex-col bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      <div className="mx-auto w-full max-w-7xl px-3 pt-3 sm:px-6 sm:pt-5">
        <header className="flex h-14 items-center justify-between gap-2 rounded-full border border-[var(--border-default)] bg-[var(--bg-glass)] px-3 shadow-[var(--shadow-bento-card)] backdrop-blur-md sm:px-5">
          <Link
            href="/"
            className="flex min-w-0 shrink-0 items-center gap-2 font-semibold tracking-tight text-[var(--text-primary)]"
          >
            <Image
              src="/images/logo-kpractice.svg"
              alt="Logo K-Practice"
              width={28}
              height={28}
              unoptimized
              className="h-7 w-7 shrink-0 dark:invert"
            />
            <span className="text-[14px] font-semibold sm:text-[15px]">
              K-Practice
            </span>
          </Link>

          <nav
            aria-label="Điều hướng tài khoản"
            className="flex shrink-0 items-center gap-1 sm:gap-2"
          >
            <ThemeToggle className="h-8 w-8 sm:h-9 sm:w-9" />
            <Link
              href="/login"
              className="inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-full border border-[var(--border-default)] bg-[var(--bg-surface)] px-2.5 text-[12px] font-medium text-[var(--text-primary)] transition-[background-color,border-color] duration-150 hover:bg-[var(--bg-surface-muted)] sm:h-9 sm:px-4 sm:text-[13px]"
            >
              <LogIn
                className="hidden h-3.5 w-3.5 shrink-0 sm:inline-block"
                aria-hidden="true"
              />
              <span>Đăng nhập</span>
            </Link>
            <Link
              href="/register"
              className="inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-full bg-[var(--brand-primary)] px-2.5 text-[12px] font-medium text-white shadow-[0_6px_14px_-6px_rgba(15,92,98,0.45)] transition-[background-color] duration-150 hover:bg-[var(--brand-primary-hover)] sm:h-9 sm:px-4 sm:text-[13px]"
            >
              <UserPlus
                className="hidden h-3.5 w-3.5 shrink-0 sm:inline-block"
                aria-hidden="true"
              />
              <span>Đăng ký</span>
            </Link>
          </nav>
        </header>
      </div>

      <main className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-6 px-3 py-5 sm:gap-8 sm:px-6 sm:py-8">
        <section
          aria-label="Giới thiệu không gian học tập"
          className="rounded-[32px] border border-[var(--border-default)] bg-[var(--bg-surface)] p-5 shadow-[var(--shadow-bento-card)] sm:p-8 lg:p-10"
        >
          <div className="grid grid-cols-1 items-center gap-8 lg:grid-cols-12">
            <div className="space-y-5 lg:col-span-5">
              <h1 className="text-[28px] font-bold leading-[1.16] tracking-tight text-[var(--text-primary)] sm:text-[38px] lg:text-[42px]">
                Ôn thi đại học CNTT và thực hành SQL tập trung
              </h1>
              <p className="max-w-xl text-[15px] leading-6 text-[var(--text-secondary)]">
                Hợp nhất số hóa đề LaTeX, tự luận RAG Tiếng Việt, SQL Lab chuẩn
                DBLab PTIT và lịch ôn tập FSRS trong một studio.
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <Link
                  href="/login"
                  className="inline-flex h-11 items-center gap-2 whitespace-nowrap rounded-full bg-[var(--brand-primary)] px-6 text-[14px] font-medium text-white shadow-[0_8px_20px_-8px_rgba(15,92,98,0.55)] transition-[background-color,transform] duration-150 hover:bg-[var(--brand-primary-hover)] active:scale-[0.98]"
                >
                  <span>Bắt đầu học ngay</span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
                <Link
                  href="/register"
                  className="inline-flex h-11 items-center gap-2 whitespace-nowrap rounded-full border border-[var(--border-default)] bg-[var(--bg-surface-muted)] px-5 text-[14px] font-medium text-[var(--text-primary)] transition-[background-color] duration-150 hover:bg-[var(--border-default)]"
                >
                  <span>Tạo tài khoản mới</span>
                </Link>
              </div>
            </div>

            <div className="min-w-0 lg:col-span-7">
              <BentoHeroShowcase />
            </div>
          </div>
        </section>

        <section
          aria-label="Bốn trụ cột học thuật cốt lõi"
          className="rounded-[32px] bg-[var(--bg-editorial)] p-5 text-white shadow-[var(--shadow-bento-float)] sm:p-8 lg:p-10"
        >
          <div className="flex flex-col justify-between gap-4 md:flex-row md:items-end">
            <div className="max-w-2xl space-y-2">
              <h2 className="text-2xl font-bold tracking-tight text-white sm:text-3xl">
                Quy trình khép kín từ tài liệu thô tới điểm số thực chiến
              </h2>
              <p className="text-[15px] leading-6 text-white/80">
                Mỗi mô đun xử lý dữ liệu học thuật có kiểm chứng, bảo toàn công
                thức toán học và lưu lịch sử ôn tập theo từng tài khoản.
              </p>
            </div>
            <Link
              href="/dashboard"
              className="inline-flex h-10 shrink-0 items-center gap-2 self-start rounded-full bg-white px-5 text-sm font-semibold text-[#0B1920] transition-[background-color,transform] duration-150 hover:bg-[#EBF1F4] active:scale-[0.98] md:self-auto"
            >
              <span>Vào không gian học</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>

          <div className="mt-7 grid grid-cols-1 gap-4 md:grid-cols-2">
            {EDITORIAL_FEATURES.map((feature) => {
              const Icon = feature.icon;
              return (
                <article
                  key={feature.code}
                  className="flex flex-col justify-between rounded-[22px] bg-[var(--bg-surface)] p-5 text-[var(--text-primary)] shadow-[var(--shadow-bento-card)] sm:p-6"
                >
                  <div className="space-y-3.5">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3">
                        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[var(--bg-surface-muted)] text-[var(--brand-primary)]">
                          <Icon className="h-5 w-5" aria-hidden="true" />
                        </span>
                        <div>
                          <span className="font-mono text-xs font-semibold text-[var(--text-muted)]">
                            {feature.code}
                          </span>
                          <h3 className="text-base font-semibold leading-6 text-[var(--text-primary)]">
                            {feature.title}
                          </h3>
                        </div>
                      </div>
                      <Link
                        href={feature.href}
                        aria-label={`Khám phá ${feature.title}`}
                        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--bg-surface-muted)] text-[var(--text-primary)] transition-[background-color,color] duration-150 hover:bg-[var(--brand-primary)] hover:text-white"
                      >
                        <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
                      </Link>
                    </div>

                    <p className="text-sm leading-6 text-[var(--text-secondary)]">
                      {feature.description}
                    </p>
                  </div>

                  <div className="mt-4 rounded-[14px] bg-[var(--bg-surface-muted)] px-3.5 py-2.5 text-xs font-medium text-[var(--text-primary)]">
                    {feature.highlight}
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      </main>

      <footer className="mx-auto flex w-full max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-6 text-sm text-[var(--text-secondary)] sm:px-6">
        <span>K-Practice Academic Focus Studio</span>
        <div className="flex items-center gap-4">
          <Link
            href="/login"
            className="transition-[color] duration-150 hover:text-[var(--text-primary)]"
          >
            Đăng nhập
          </Link>
          <Link
            href="/register"
            className="transition-[color] duration-150 hover:text-[var(--text-primary)]"
          >
            Đăng ký
          </Link>
          <Link
            href="/dashboard"
            className="transition-[color] duration-150 hover:text-[var(--text-primary)]"
          >
            Dashboard
          </Link>
        </div>
      </footer>
    </div>
  );
}
