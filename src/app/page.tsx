import Image from "next/image";
import Link from "next/link";
import { redirect } from "next/navigation";
import {
  ArrowRight,
  BookOpen,
  CalendarClock,
  Database,
  FileQuestion,
  LayoutDashboard,
  LogIn,
  UserPlus,
} from "lucide-react";
import { getServerSession } from "@/lib/auth/session";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export const dynamic = "force-dynamic";

const PILLARS = [
  {
    title: "Trắc nghiệm & Interleaved CBT",
    description:
      "Số hóa PDF/DOCX giữ nguyên công thức KaTeX, hậu kiểm Split-View và phòng thi trộn đa chương toàn màn hình.",
    icon: FileQuestion,
    accentClass: "text-[var(--brand-primary)]",
  },
  {
    title: "Tự luận RAG & Cổng Feynman",
    description:
      "Tìm kiếm Hybrid Search trên MySQL 8.0, chấm Analytic Checklist 3 mức kèm dẫn chứng trang giáo trình gốc.",
    icon: BookOpen,
    accentClass: "text-[var(--brand-secondary)]",
  },
  {
    title: "SQL Lab Sandbox DBLab PTIT",
    description:
      "Thực thi cô lập DQL, DML, DDL trên MySQL 8.0 với đối chiếu Diff từng ô, 3 mức Parsons/Faded/Free và Socratic Tutor.",
    icon: Database,
    accentClass: "text-[var(--brand-primary)]",
  },
  {
    title: "Đếm ngược, FSRS & Xuất Anki",
    description:
      "Chia lịch động Largest Remainder theo ngày thi, khối Pomodoro 25 phút và đóng gói thẻ .apkg ngay trên trình duyệt.",
    icon: CalendarClock,
    accentClass: "text-[var(--brand-secondary)]",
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
      <header className="border-b border-[var(--border-default)] bg-[var(--bg-surface)]">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 md:px-6">
          <Link href="/" className="flex items-center gap-2.5 font-semibold">
            <Image
              src="/images/logo-kpractice.svg"
              alt="Logo K-Practice"
              width={32}
              height={32}
              unoptimized
              className="h-8 w-8 dark:invert"
            />
            <span className="text-base tracking-tight text-[var(--text-primary)]">
              K-Practice
            </span>
          </Link>

          <nav className="flex items-center gap-2">
            <Link
              href="/login"
              className="inline-flex h-9 items-center gap-1.5 rounded-md border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 text-sm font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-surface-muted)]"
            >
              <LogIn className="h-4 w-4" aria-hidden="true" />
              Đăng nhập
            </Link>
            <Link
              href="/register"
              className="inline-flex h-9 items-center gap-1.5 rounded-md bg-[var(--brand-primary)] px-3 text-sm font-medium text-white transition-colors hover:bg-[var(--brand-primary-hover)]"
            >
              <UserPlus className="h-4 w-4" aria-hidden="true" />
              Đăng ký
            </Link>
          </nav>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col justify-center px-4 py-12 md:px-6">
        <section className="space-y-5">
          <Badge variant="info">Academic Focus Studio</Badge>
          <h1 className="max-w-3xl text-3xl font-bold tracking-tight text-[var(--text-primary)] md:text-4xl">
            K-Practice — Không gian Ôn thi CNTT &amp; Thực hành SQL Lab Tập trung
          </h1>
          <p className="max-w-2xl text-[15px] leading-6 text-[var(--text-secondary)]">
            Hợp nhất số hóa đề thi LaTeX, tự luận RAG Tiếng Việt, phòng Lab SQL
            chuẩn DBLab PTIT trên MySQL 8.0, bộ lập lịch ôn tập FSRS và xuất
            gói thẻ Anki ngoại tuyến.
          </p>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <Link
              href="/login"
              className="inline-flex h-10 items-center gap-2 rounded-md bg-[var(--brand-primary)] px-4 text-sm font-medium text-white transition-colors hover:bg-[var(--brand-primary-hover)]"
            >
              <LogIn className="h-4 w-4" aria-hidden="true" />
              Bắt đầu học ngay
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
            <Link
              href="/register"
              className="inline-flex h-10 items-center gap-2 rounded-md border border-[var(--border-default)] bg-[var(--bg-surface)] px-4 text-sm font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-surface-muted)]"
            >
              <UserPlus className="h-4 w-4" aria-hidden="true" />
              Tạo tài khoản mới
            </Link>
            <Link
              href="/dashboard"
              className="inline-flex h-10 items-center gap-2 rounded-md px-3 text-sm font-medium text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-surface-muted)] hover:text-[var(--text-primary)]"
            >
              <LayoutDashboard className="h-4 w-4" aria-hidden="true" />
              Vào Dashboard
            </Link>
          </div>
        </section>

        <section className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {PILLARS.map((pillar) => {
            const Icon = pillar.icon;
            return (
              <Card key={pillar.title} className="flex flex-col justify-between">
                <CardHeader>
                  <CardTitle className="flex items-start gap-2.5 text-base">
                    <Icon
                      className={`mt-0.5 h-5 w-5 shrink-0 ${pillar.accentClass}`}
                      aria-hidden="true"
                    />
                    <span>{pillar.title}</span>
                  </CardTitle>
                </CardHeader>
                <CardContent className="text-sm leading-relaxed text-[var(--text-secondary)]">
                  {pillar.description}
                </CardContent>
              </Card>
            );
          })}
        </section>
      </main>
    </div>
  );
}
