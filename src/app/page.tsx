import Link from "next/link";
import { BookOpen, Database, FileQuestion, LayoutDashboard } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";

export default function HomePage() {
  return (
    <main className="mx-auto flex min-h-screen max-w-5xl flex-col justify-center px-4 py-12 md:px-6">
      <div className="space-y-6">
        <div className="space-y-3">
          <Badge variant="info">Academic Focus Studio</Badge>
          <h1 className="text-3xl font-bold tracking-tight text-[var(--text-primary)]">
            K-Practice — Nền tảng Ôn thi &amp; Thực hành SQL Lab
          </h1>
          <p className="max-w-2xl text-[15px] leading-6 text-[var(--text-secondary)]">
            Hợp nhất số hóa đề thi LaTeX, tự luận RAG Tiếng Việt, phòng Lab SQL chuẩn DBLab PTIT
            trên MySQL 8.0 và bộ lập lịch ôn tập thông minh FSRS.
          </p>
        </div>

        <div className="grid gap-4 md:grid-cols-3">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <FileQuestion className="h-4 w-4 text-[var(--brand-primary)]" />
                Trắc nghiệm &amp; CBT
              </CardTitle>
            </CardHeader>
            <CardContent className="text-sm text-[var(--text-secondary)]">
              Số hóa PDF/DOCX giữ nguyên công thức KaTeX và luyện đề trộn đa chương Interleaved CBT.
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <BookOpen className="h-4 w-4 text-[var(--brand-secondary)]" />
                Tự luận RAG &amp; Feynman
              </CardTitle>
            </CardHeader>
            <CardContent className="text-sm text-[var(--text-secondary)]">
              Chấm điểm Analytic Checklist 3 mức có trích dẫn trang nguồn từ giáo trình trên MySQL 8.0.
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <Database className="h-4 w-4 text-[var(--brand-primary)]" />
                SQL Lab Sandbox
              </CardTitle>
            </CardHeader>
            <CardContent className="text-sm text-[var(--text-secondary)]">
              Thực thi và chấm tự động DQL, DML, DDL trên schema cô lập với đối chiếu Diff từng ô.
            </CardContent>
          </Card>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <Link
            href="/api/health"
            className="inline-flex items-center gap-2 rounded-md bg-[var(--brand-primary)] px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-[var(--brand-primary-hover)]"
          >
            <LayoutDashboard className="h-4 w-4" />
            Kiểm tra trạng thái hệ thống
          </Link>
        </div>
      </div>
    </main>
  );
}
