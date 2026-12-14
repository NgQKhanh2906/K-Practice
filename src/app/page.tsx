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
import {
  BreezeWisps,
  DriftingClouds,
  FallingLeavesOverlay,
  FoliageCornerOverlay,
  RollingHillsDivider,
} from "@/components/nature/nature-ambient-layer";
import { SusunCard } from "@/components/nature/susun-card";
import { InfoTooltip } from "@/components/ui/info-tooltip";

export const dynamic = "force-dynamic";

const EDITORIAL_FEATURES = [
  {
    tabLabel: "Trắc nghiệm & Ôn tập",
    title: "Số hóa đề thi & Phòng thi tập trung",
    description:
      "Chuyển đề PDF và Word thành bài trắc nghiệm giữ nguyên công thức toán học, kèm phòng thi toàn màn hình trộn kiến thức nhiều chương.",
    highlight: "Hỗ trợ phím tắt 1-4 và yêu cầu giải thích lại các câu hay sai",
    techInfo:
      "Bảo toàn công thức bằng KaTeX, tráo thứ tự phương án theo Interleaved CBT và kích hoạt Cổng tự giải thích Feynman khi lặp lỗi.",
    href: "/register",
    icon: FileQuestion,
  },
  {
    tabLabel: "Tự luận có dẫn chứng",
    title: "Chấm tự luận đối chiếu giáo trình",
    description:
      "Hệ thống tìm đoạn kiến thức liên quan trong giáo trình của bạn, chấm theo thang 3 mức độ và dẫn thẳng tới số trang gốc.",
    highlight: "Phân loại rõ ý Đạt đầy đủ, Đạt một phần hoặc Còn thiếu",
    techInfo:
      "Kết hợp tìm kiếm từ khóa và vector (Hybrid Search RRF) trên MySQL 8.0 cùng bước kiểm chứng trích dẫn chống suy diễn.",
    href: "/register",
    icon: BookOpen,
  },
  {
    tabLabel: "Thực hành SQL",
    title: "Phòng thực hành SQL & So sánh kết quả",
    description:
      "Chạy câu lệnh truy vấn trong môi trường tách biệt an toàn, đối chiếu bảng kết quả từng ô và nhận gợi ý từng bước khi vướng.",
    highlight: "Chia theo 10 nhóm kỹ năng SQL và kiểm tra cả cấu trúc bảng",
    techInfo:
      "Sandbox cô lập DQL, DML, DDL trên MySQL 8.0, đối chiếu Diff từng dòng/cột, ghép khối Parsons và gia sư Socratic 3 nấc.",
    href: "/register",
    icon: Database,
  },
  {
    tabLabel: "Lịch ôn & FSRS",
    title: "Phân bổ giờ học & Ghi nhớ FSRS",
    description:
      "Tự động chia thời lượng ôn tập theo ngày thi, cảnh báo khi bài tồn đọng quá tải và nhắc ôn đúng điểm rơi trí nhớ.",
    highlight: "Tự động tính áp lực ôn tập và gợi ý phương án xử lý quá tải",
    techInfo:
      "Lập lịch ghi nhớ bằng thuật toán FSRS, phân bổ quỹ thời gian học theo Largest Remainder và tự động nâng mục tiêu ghi nhớ khi cận ngày thi.",
    href: "/login",
    icon: CalendarClock,
  },
] as const;

export default async function HomePage({
  searchParams,
}: {
  searchParams?: Promise<{ view?: string }>;
}) {
  const resolvedSearchParams = searchParams ? await searchParams : undefined;
  const forceLandingView = resolvedSearchParams?.view === "landing";

  let session = null;
  try {
    session = await getServerSession();
  } catch {
    session = null;
  }

  if (session && !forceLandingView) {
    redirect("/dashboard");
  }

  return (
    <div className="nature-canvas-bg flex min-h-screen flex-col text-[var(--text-primary)]">
      <div className="mx-auto w-full max-w-7xl px-3 pt-3 sm:px-6 sm:pt-5">
        <header className="flex h-14 items-center justify-between gap-2 rounded-full border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 shadow-[var(--shadow-bento-card)] sm:px-5">
          <Link
            href={session ? "/?view=landing" : "/"}
            className="flex min-w-0 shrink-0 items-center gap-2.5 font-bold tracking-tight text-[var(--text-primary)]"
          >
            <Image
              src="/images/logo-kpractice.png"
              alt="Logo K-Practice"
              width={36}
              height={36}
              loading="eager"
              className="h-8 w-8 shrink-0 object-contain sm:h-9 sm:w-9"
            />
            <span className="text-[15px] font-bold sm:text-base">
              K-Practice
            </span>
          </Link>

          <div
            role="navigation"
            aria-label="Điều hướng tài khoản"
            className="flex shrink-0 items-center gap-1.5 sm:gap-2"
          >
            {session ? (
              <Link
                href="/dashboard"
                className="inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-full bg-[var(--brand-primary)] px-3.5 text-[13px] font-semibold text-white shadow-[var(--shadow-brand-pill)] transition-[background-color] duration-150 hover:bg-[var(--brand-primary-hover)] sm:h-9 sm:px-4"
              >
                <span>Vào Dashboard</span>
                <ArrowRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              </Link>
            ) : (
              <>
                <Link
                  href="/explore"
                  className="hidden h-8 items-center gap-1.5 whitespace-nowrap rounded-full px-3 text-[13px] font-medium text-[var(--text-secondary)] transition-[background-color,color] duration-150 hover:bg-[var(--bg-surface-muted)] hover:text-[var(--text-primary)] sm:inline-flex sm:h-9"
                >
                  <span>Học thử miễn phí</span>
                </Link>
                <Link
                  href="/login"
                  className="inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-full border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 text-[13px] font-semibold text-[var(--text-primary)] transition-[background-color,border-color] duration-150 hover:bg-[var(--bg-surface-muted)] sm:h-9 sm:px-4"
                >
                  <LogIn
                    className="hidden h-3.5 w-3.5 shrink-0 sm:inline-block"
                    aria-hidden="true"
                  />
                  <span>Đăng nhập</span>
                </Link>
                <Link
                  href="/register"
                  className="inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-full bg-[var(--brand-primary)] px-3 text-[13px] font-semibold text-white shadow-[var(--shadow-brand-pill)] transition-[background-color] duration-150 hover:bg-[var(--brand-primary-hover)] sm:h-9 sm:px-4"
                >
                  <UserPlus
                    className="hidden h-3.5 w-3.5 shrink-0 sm:inline-block"
                    aria-hidden="true"
                  />
                  <span>Đăng ký</span>
                </Link>
              </>
            )}
          </div>
        </header>
      </div>

      <main className="animate-route-enter mx-auto flex w-full max-w-7xl flex-1 flex-col gap-7 px-3 py-5 sm:gap-9 sm:px-6 sm:py-8">
        {/* Hero Panorama Stage (Susun-Susun Layered Canvas) */}
        <section
          aria-label="Giới thiệu không gian học tập"
          className="relative overflow-hidden rounded-[36px] border border-[var(--border-default)] bg-[var(--bg-surface)] shadow-[var(--shadow-bento-float)]"
        >
          <div className="relative overflow-hidden px-5 pt-9 pb-8 sm:px-10 sm:pt-12 sm:pb-12">
            {/* Pastoral Meadow Panorama Backdrop */}
            <Image
              src="/images/nature/hero-meadow-panorama.png"
              alt="Thung lũng thiên nhiên buổi sáng tươi sáng của K-Practice"
              fill
              preload
              sizes="(max-width: 1280px) 100vw, 1280px"
              className="object-cover object-bottom opacity-95"
            />
            {/* Soft sky veil ensuring WCAG AA text contrast in upper center */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 bg-gradient-to-b from-[#EAF5FC]/92 via-[#EAF5FC]/68 to-[#EAF5FC]/15"
            />
            <DriftingClouds />
            <BreezeWisps />
            <FallingLeavesOverlay />

            <div className="relative z-10 mx-auto max-w-3xl text-center">
              <h1 className="text-[30px] font-extrabold leading-[1.12] tracking-[-0.025em] text-[var(--text-primary)] sm:text-[42px] lg:text-[48px]">
                Ôn đúng trọng tâm, nhớ sâu tới ngày thi CNTT &amp; SQL Lab
              </h1>
              <p className="mx-auto mt-3.5 max-w-2xl text-[15px] leading-6 font-medium text-[var(--text-secondary)] sm:text-base">
                Trắc nghiệm theo chương &amp; thi thử trộn đề, Tự luận có dẫn
                chứng giáo trình, Phòng thực hành SQL MySQL 8.0 và lịch ôn tập
                tự động theo ngày thi — miễn phí hoàn toàn.
              </p>

              <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
                <Link
                  href="/explore"
                  className="inline-flex h-11 items-center gap-2 whitespace-nowrap rounded-full border border-[var(--border-strong)] bg-[var(--bg-surface)] px-6 text-[14px] font-semibold text-[var(--text-primary)] shadow-sm transition-[background-color,transform] duration-150 hover:-translate-y-0.5 hover:bg-[var(--bg-surface-muted)] active:scale-[0.98]"
                >
                  <BookOpen className="h-4 w-4 text-[var(--brand-primary)]" aria-hidden="true" />
                  <span>Khám phá &amp; Học thử ngay</span>
                </Link>
                <Link
                  href="/login"
                  className="inline-flex h-11 items-center gap-2 whitespace-nowrap rounded-full bg-[var(--brand-primary)] px-7 text-[14px] font-semibold text-white shadow-[var(--shadow-brand-pill)] transition-[background-color,transform] duration-150 hover:-translate-y-0.5 hover:bg-[var(--brand-primary-hover)] active:scale-[0.98]"
                >
                  <span>Bắt đầu học ngay</span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              </div>
            </div>

            {/* Interactive Susun-Susun Workbench tucked directly onto the panorama */}
            <div className="relative z-10 mx-auto mt-8 max-w-5xl sm:mt-10">
              <BentoHeroShowcase />
            </div>
          </div>
        </section>

        {/* Editorial Valley Section (Susun-Susun Tabbed Cards + Corner Action Cutouts) */}
        <section
          aria-label="Bốn trụ cột học thuật cốt lõi"
          className="relative overflow-hidden rounded-[36px] bg-gradient-to-br from-[var(--bg-editorial)] to-[var(--bg-editorial-deep)] text-white shadow-[var(--shadow-bento-float)]"
        >
          <RollingHillsDivider
            fillTop="#5BAEE8"
            fillBottom="#1D5F6E"
            className="-mt-1 bg-[#EAF4FB]/15"
          />
          <FoliageCornerOverlay />

          <div className="relative z-10 p-5 pt-4 sm:p-8 sm:pt-5 lg:p-10 lg:pt-6">
            <div className="flex flex-col justify-between gap-4 md:flex-row md:items-end">
              <div className="max-w-2xl space-y-2">
                <h2 className="text-2xl font-bold tracking-tight text-white sm:text-3xl">
                  Quy trình khép kín từ tài liệu thô tới điểm số thực chiến
                </h2>
                <p className="text-[15px] leading-6 text-[#D8EFF3]">
                  Mỗi mô đun xử lý dữ liệu học thuật có kiểm chứng, bảo toàn công
                  thức toán học và lưu lịch sử ôn tập theo từng tài khoản.
                </p>
              </div>
              <Link
                href="/dashboard"
                className="inline-flex h-10 shrink-0 items-center gap-2 self-start rounded-full bg-white px-5 text-sm font-semibold text-[var(--text-primary)] shadow-sm transition-[background-color,transform] duration-150 hover:bg-[var(--bg-surface-muted)] active:scale-[0.98] md:self-auto"
              >
                <span>Vào không gian học</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </div>

            <div className="mt-7 grid grid-cols-1 gap-5 md:grid-cols-2">
              {EDITORIAL_FEATURES.map((feature) => {
                const Icon = feature.icon;
                return (
                  <SusunCard
                    key={feature.tabLabel}
                    tabLabel={feature.tabLabel}
                    tabTone="surface"
                    tone="surface"
                    cutoutBg="#174F5C"
                    bodyClassName="p-5 sm:p-6"
                    cornerAction={
                      <Link
                        href={feature.href}
                        aria-label={`Khám phá ${feature.title}`}
                        className="flex h-10 w-10 items-center justify-center rounded-full bg-[var(--bg-surface)] text-[var(--brand-primary)] shadow-sm transition-[background-color,color,transform] duration-150 hover:scale-105 hover:bg-[var(--brand-meadow)] hover:text-white"
                      >
                        <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
                      </Link>
                    }
                  >
                    <div className="space-y-3">
                      <div className="flex items-center gap-3">
                        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[var(--bg-surface-muted)] text-[var(--brand-primary)]">
                          <Icon className="h-5 w-5" aria-hidden="true" />
                        </span>
                        <div className="flex flex-1 items-center gap-1.5">
                          <h3 className="text-base font-bold leading-6 text-[var(--text-primary)]">
                            {feature.title}
                          </h3>
                          <InfoTooltip
                            title="Chi tiết kỹ thuật"
                            content={feature.techInfo}
                          />
                        </div>
                      </div>

                      <p className="text-sm leading-6 text-[var(--text-secondary)]">
                        {feature.description}
                      </p>

                      <div className="rounded-[16px] bg-[var(--bg-surface-meadow)] px-3.5 py-2.5 text-[13px] font-medium text-[var(--status-success)]">
                        {feature.highlight}
                      </div>
                    </div>
                  </SusunCard>
                );
              })}
            </div>
          </div>
        </section>
      </main>

      <footer className="mx-auto flex w-full max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-6 text-sm text-[var(--text-secondary)] sm:px-6">
        <span className="font-medium">K-Practice — Susun-Susun Nature Studio</span>
        <div className="flex items-center gap-4">
          <Link
            href="/explore"
            className="transition-[color] duration-150 hover:text-[var(--text-primary)]"
          >
            Học thử
          </Link>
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
