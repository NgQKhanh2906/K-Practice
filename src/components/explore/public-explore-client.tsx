"use client";

import * as React from "react";
import Link from "next/link";
import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Database,
  Eye,
  EyeOff,
  FileQuestion,
  FileText,
  FolderOpen,
  Loader2,
  Play,
  Search,
  XCircle,
} from "lucide-react";
import { KatexRenderer } from "@/components/shared/katex-renderer";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type {
  PublicSubjectSummary,
  PublicSubjectTrialPayload,
} from "@/lib/catalog/cached-catalog";
import { cn } from "@/lib/utils";

const OPTION_LETTERS = ["A", "B", "C", "D", "E", "F"];

export function PublicExploreClient({
  subjects,
  isAuthenticated,
}: {
  subjects: PublicSubjectSummary[];
  isAuthenticated: boolean;
}) {
  const [query, setQuery] = React.useState("");
  const [prefix, setPrefix] = React.useState("ALL");

  // Guest trial state
  const [activeSlug, setActiveSlug] = React.useState<string | null>(
    subjects[0]?.slug ?? null
  );
  const [trialData, setTrialData] =
    React.useState<PublicSubjectTrialPayload | null>(null);
  const [trialLoading, setTrialLoading] = React.useState(false);
  const [trialError, setTrialError] = React.useState<string | null>(null);
  const [selectedAnswers, setSelectedAnswers] = React.useState<
    Record<string, number>
  >({});
  const [revealedEssays, setRevealedEssays] = React.useState<
    Record<string, boolean>
  >({});
  const [revealedSql, setRevealedSql] = React.useState<Record<string, boolean>>(
    {}
  );

  const prefixes = React.useMemo(() => {
    const set = new Set<string>();
    for (const s of subjects) {
      if (s.departmentPrefix) set.add(s.departmentPrefix);
    }
    return Array.from(set).sort();
  }, [subjects]);

  const filteredSubjects = React.useMemo(() => {
    const q = query.trim().toLowerCase();
    return subjects.filter((s) => {
      if (prefix !== "ALL" && s.departmentPrefix !== prefix) return false;
      if (q) {
        const topicsText = s.topics.map((t) => t.tag).join(" ");
        const hay = `${s.name} ${s.code ?? ""} ${s.departmentPrefix ?? ""} ${topicsText}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [prefix, query, subjects]);

  const fetchTrialRequest = React.useCallback(async (slug: string) => {
    const res = await fetch(
      `/api/public/catalog?slug=${encodeURIComponent(slug)}`
    );
    const json = (await res.json()) as {
      data?: PublicSubjectTrialPayload;
      error?: { message?: string };
    };
    if (!res.ok || !json.data) {
      throw new Error(
        json.error?.message ?? "Không thể tải dữ liệu học thử cho môn này."
      );
    }
    return json.data;
  }, []);

  const loadTrial = React.useCallback(
    async (slug: string) => {
      setActiveSlug(slug);
      setTrialLoading(true);
      setTrialError(null);
      setSelectedAnswers({});
      setRevealedEssays({});
      setRevealedSql({});
      try {
        const data = await fetchTrialRequest(slug);
        setTrialData(data);
      } catch (err) {
        setTrialError(
          err instanceof Error
            ? err.message
            : "Lỗi kết nối khi tải bài học thử."
        );
        setTrialData(null);
      } finally {
        setTrialLoading(false);
      }
    },
    [fetchTrialRequest]
  );

  React.useEffect(() => {
    const firstSlug = subjects[0]?.slug;
    if (!firstSlug) return;
    let active = true;
    fetchTrialRequest(firstSlug)
      .then((data) => {
        if (!active) return;
        setTrialData(data);
        setTrialError(null);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setTrialError(
          err instanceof Error
            ? err.message
            : "Lỗi kết nối khi tải bài học thử."
        );
        setTrialData(null);
      })
      .finally(() => {
        if (active) setTrialLoading(false);
      });
    return () => {
      active = false;
    };
  }, [fetchTrialRequest, subjects]);

  const mcqTotal = trialData?.mcqSamples.length ?? 0;
  const mcqCorrect = React.useMemo(() => {
    if (!trialData) return 0;
    return trialData.mcqSamples.filter(
      (q) => selectedAnswers[q.id] === q.correctAnswer
    ).length;
  }, [selectedAnswers, trialData]);

  return (
    <div className="space-y-7">
      {/* Search & Filter Strip */}
      <section className="rounded-[28px] border border-[var(--border-default)] bg-[var(--bg-surface)] p-5 shadow-[var(--shadow-bento-card)] sm:p-6">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div className="space-y-1.5">
            <Badge variant="info" className="text-xs">
              Học thử miễn phí không cần đăng nhập
            </Badge>
            <h1 className="text-2xl font-extrabold tracking-tight text-[var(--text-primary)] sm:text-3xl">
              Khám phá kho môn học chuẩn mã học phần
            </h1>
            <p className="max-w-2xl text-sm text-[var(--text-secondary)]">
              Xem danh mục học liệu, tìm kiếm theo mã môn hoặc chủ đề và làm thử
              ngay câu hỏi mẫu có công thức KaTeX trước khi đăng ký tài khoản.
            </p>
          </div>

          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <div className="relative min-w-[260px]">
              <Search
                aria-hidden="true"
                className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]"
              />
              <Input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Tìm tên môn, mã môn (INT1313, BAS1153)..."
                className="pl-10"
              />
            </div>
            {prefixes.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setPrefix("ALL")}
                  className={cn(
                    "rounded-full px-3.5 py-1.5 text-xs font-semibold transition-[background-color,color] duration-150",
                    prefix === "ALL"
                      ? "bg-[var(--brand-primary)] text-white"
                      : "bg-[var(--bg-surface-muted)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                  )}
                >
                  Tất cả
                </button>
                {prefixes.map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => setPrefix(p)}
                    className={cn(
                      "rounded-full px-3.5 py-1.5 font-mono text-xs font-semibold transition-[background-color,color] duration-150",
                      prefix === p
                        ? "bg-[var(--brand-primary)] text-white"
                        : "bg-[var(--bg-surface-muted)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                    )}
                  >
                    {p}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Public Subject Grid */}
      <section className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4">
        {filteredSubjects.map((subj) => {
          const isSelected = activeSlug === subj.slug;
          return (
            <Card
              key={subj.id}
              className={cn(
                "flex flex-col justify-between rounded-[24px] transition-[border-color,box-shadow] duration-150",
                isSelected
                  ? "border-[var(--brand-primary)] ring-2 ring-[var(--brand-primary)]/15"
                  : "hover:border-[var(--border-strong)]"
              )}
            >
              <CardHeader className="space-y-2 pb-3">
                <div className="flex items-center justify-between gap-2">
                  <span
                    className="h-3 w-3 shrink-0 rounded-full"
                    style={{ backgroundColor: subj.color }}
                  />
                  {subj.code && (
                    <Badge variant="outline" className="font-mono text-[11px]">
                      {subj.code}
                    </Badge>
                  )}
                </div>
                <CardTitle className="text-base leading-snug">
                  {subj.name}
                </CardTitle>
              </CardHeader>

              <CardContent className="space-y-4">
                <div className="flex flex-wrap gap-1.5 text-[11px]">
                  {subj.mcqCount > 0 && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-[var(--bg-surface-muted)] px-2.5 py-1 font-medium text-[var(--text-primary)]">
                      <FileQuestion className="h-3 w-3 text-[var(--brand-primary)]" />
                      {subj.mcqCount} TN
                    </span>
                  )}
                  {subj.essayCount > 0 && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-[var(--bg-surface-muted)] px-2.5 py-1 font-medium text-[var(--text-primary)]">
                      <FileText className="h-3 w-3 text-[var(--brand-sky)]" />
                      {subj.essayCount} TL
                    </span>
                  )}
                  {subj.sqlCount > 0 && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-[var(--bg-surface-muted)] px-2.5 py-1 font-medium text-[var(--text-primary)]">
                      <Database className="h-3 w-3 text-[var(--brand-meadow)]" />
                      {subj.sqlCount} SQL
                    </span>
                  )}
                  {subj.documentCount > 0 && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-[var(--bg-surface-muted)] px-2.5 py-1 font-medium text-[var(--text-primary)]">
                      <FolderOpen className="h-3 w-3 text-[var(--brand-sun)]" />
                      {subj.documentCount} Tài liệu
                    </span>
                  )}
                </div>

                <div className="flex items-center justify-between gap-2 border-t border-[var(--border-default)] pt-3">
                  <Button
                    type="button"
                    size="sm"
                    variant={isSelected ? "default" : "outline"}
                    onClick={() => void loadTrial(subj.slug)}
                  >
                    <Play className="h-3.5 w-3.5" />
                    <span>{isSelected ? "Đang học thử" : "Học thử mẫu"}</span>
                  </Button>
                  <Link
                    href={
                      isAuthenticated
                        ? `/subjects/${encodeURIComponent(subj.slug)}`
                        : "/register"
                    }
                    className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--brand-primary)] hover:underline"
                  >
                    <span>{isAuthenticated ? "Vào môn" : "Mở toàn bộ"}</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </div>
              </CardContent>
            </Card>
          );
        })}
      </section>

      {/* Interactive Guest Trial Workbench */}
      <section className="rounded-[28px] border border-[var(--border-default)] bg-[var(--bg-surface)] p-5 shadow-[var(--shadow-bento-card)] sm:p-6">
        {trialLoading ? (
          <div className="flex items-center justify-center gap-2 py-12 text-sm text-[var(--text-secondary)]">
            <Loader2 className="h-4 w-4 animate-spin text-[var(--brand-primary)]" />
            <span>Đang nạp bộ câu hỏi học thử...</span>
          </div>
        ) : trialError ? (
          <p className="py-6 text-center text-sm text-[var(--status-danger)]">
            {trialError}
          </p>
        ) : trialData ? (
          <div className="space-y-5">
            <div className="flex flex-col justify-between gap-3 border-b border-[var(--border-default)] pb-4 sm:flex-row sm:items-center">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="info">Chế độ Học thử</Badge>
                  {trialData.subject.code && (
                    <Badge variant="outline" className="font-mono text-xs">
                      {trialData.subject.code}
                    </Badge>
                  )}
                </div>
                <h2 className="mt-1 text-xl font-bold text-[var(--text-primary)]">
                  Trải nghiệm thực tế: {trialData.subject.name}
                </h2>
              </div>

              <Link
                href={
                  isAuthenticated
                    ? `/subjects/${encodeURIComponent(trialData.subject.slug)}`
                    : "/register"
                }
                className="inline-flex h-10 shrink-0 items-center gap-2 rounded-full bg-[var(--brand-primary)] px-5 text-xs font-semibold text-white shadow-[var(--shadow-brand-pill)] transition-[background-color] duration-150 hover:bg-[var(--brand-primary-hover)]"
              >
                <span>
                  {isAuthenticated
                    ? "Mở toàn bộ môn học"
                    : "Đăng ký miễn phí để học toàn bộ & lưu FSRS"}
                </span>
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>

            <Tabs
              defaultValue={
                trialData.mcqSamples.length > 0
                  ? "mcq"
                  : trialData.essaySamples.length > 0
                    ? "essay"
                    : "sql"
              }
            >
              <TabsList>
                <TabsTrigger value="mcq">
                  Trắc nghiệm mẫu ({trialData.mcqSamples.length})
                </TabsTrigger>
                <TabsTrigger value="essay">
                  Tự luận mẫu ({trialData.essaySamples.length})
                </TabsTrigger>
                <TabsTrigger value="sql">
                  SQL mẫu ({trialData.sqlSamples.length})
                </TabsTrigger>
              </TabsList>

              <TabsContent value="mcq" className="mt-4 space-y-4">
                {trialData.mcqSamples.length === 0 ? (
                  <p className="text-sm text-[var(--text-secondary)]">
                    Môn học này hiện tập trung vào Tự luận hoặc SQL Lab. Hãy
                    chuyển sang tab bên cạnh để xem thử.
                  </p>
                ) : (
                  <>
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-[16px] bg-[var(--bg-surface-muted)] px-4 py-2.5 text-xs">
                      <span className="font-medium text-[var(--text-secondary)]">
                        Bấm chọn phương án để kiểm tra đáp án &amp; giải thích
                        ngay lập tức
                      </span>
                      <span className="font-mono font-semibold text-[var(--text-primary)]">
                        Đã đúng: {mcqCorrect}/{mcqTotal}
                      </span>
                    </div>

                    {trialData.mcqSamples.map((q, idx) => {
                      const picked = selectedAnswers[q.id];
                      const answered = picked !== undefined;
                      const isRight = answered && picked === q.correctAnswer;

                      return (
                        <Card key={q.id} className="rounded-[20px]">
                          <CardHeader className="pb-2">
                            <div className="flex flex-wrap items-center gap-2">
                              <Badge variant="outline" className="font-mono">
                                Câu {idx + 1}
                              </Badge>
                              <Badge variant="secondary">{q.topicTag}</Badge>
                            </div>
                          </CardHeader>
                          <CardContent className="space-y-3">
                            <div className="min-w-0 overflow-x-auto text-sm leading-relaxed text-[var(--text-primary)]">
                              <KatexRenderer content={q.questionMarkdown} />
                            </div>
                            <div className="grid gap-2">
                              {q.options.map((opt, optIdx) => {
                                const isPicked = picked === optIdx;
                                const isCorrectOpt =
                                  answered && optIdx === q.correctAnswer;
                                return (
                                  <button
                                    key={`${q.id}_opt_${optIdx}`}
                                    type="button"
                                    onClick={() =>
                                      setSelectedAnswers((prev) => ({
                                        ...prev,
                                        [q.id]: optIdx,
                                      }))
                                    }
                                    className={cn(
                                      "flex w-full items-center gap-3 rounded-[16px] border px-3.5 py-2.5 text-left text-sm transition-[background-color,border-color] duration-150",
                                      isCorrectOpt
                                        ? "border-[var(--status-success)] bg-[var(--status-success-bg)]/70"
                                        : isPicked && !isRight
                                          ? "border-[var(--status-danger)] bg-[var(--status-danger-bg)]/70"
                                          : isPicked
                                            ? "border-[var(--brand-primary)] bg-[var(--brand-primary)]/10"
                                            : "border-[var(--border-default)] bg-[var(--bg-surface)] hover:bg-[var(--bg-surface-muted)]/60"
                                    )}
                                  >
                                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-[var(--border-default)] bg-[var(--bg-surface)] font-mono text-xs font-semibold">
                                      {OPTION_LETTERS[optIdx] ?? optIdx + 1}
                                    </span>
                                    <span className="min-w-0 flex-1 overflow-x-auto">
                                      <KatexRenderer content={opt} inline />
                                    </span>
                                  </button>
                                );
                              })}
                            </div>
                            {answered && (
                              <div
                                className={cn(
                                  "rounded-[16px] p-3 text-xs",
                                  isRight
                                    ? "bg-[var(--status-success-bg)] text-[var(--status-success)]"
                                    : "bg-[var(--status-danger-bg)] text-[var(--status-danger)]"
                                )}
                              >
                                <p className="flex items-center gap-1.5 font-semibold">
                                  {isRight ? (
                                    <CheckCircle2 className="h-4 w-4 shrink-0" />
                                  ) : (
                                    <XCircle className="h-4 w-4 shrink-0" />
                                  )}
                                  <span>
                                    {isRight
                                      ? "Chính xác!"
                                      : `Chưa chính xác. Đáp án đúng là ${OPTION_LETTERS[q.correctAnswer] ?? q.correctAnswer + 1}.`}
                                  </span>
                                </p>
                                {q.explanation && (
                                  <div className="mt-1.5 overflow-x-auto text-[var(--text-primary)]">
                                    <KatexRenderer content={q.explanation} />
                                  </div>
                                )}
                              </div>
                            )}
                          </CardContent>
                        </Card>
                      );
                    })}
                  </>
                )}
              </TabsContent>

              <TabsContent value="essay" className="mt-4 space-y-4">
                {trialData.essaySamples.length === 0 ? (
                  <p className="text-sm text-[var(--text-secondary)]">
                    Môn học này chưa có câu tự luận mẫu công khai.
                  </p>
                ) : (
                  trialData.essaySamples.map((e, idx) => {
                    const shown = Boolean(revealedEssays[e.id]);
                    return (
                      <Card key={e.id} className="rounded-[20px]">
                        <CardHeader className="pb-2">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-2">
                              <Badge variant="outline" className="font-mono">
                                {e.questionCode ?? `Câu tự luận ${idx + 1}`}
                              </Badge>
                              {e.pointTier && (
                                <Badge variant="info">
                                  Mức {e.pointTier} điểm
                                </Badge>
                              )}
                              <Badge variant="secondary">{e.topicTag}</Badge>
                            </div>
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() =>
                                setRevealedEssays((prev) => ({
                                  ...prev,
                                  [e.id]: !prev[e.id],
                                }))
                              }
                            >
                              {shown ? (
                                <>
                                  <EyeOff className="h-3.5 w-3.5" />
                                  <span>Ẩn đáp án</span>
                                </>
                              ) : (
                                <>
                                  <Eye className="h-3.5 w-3.5" />
                                  <span>Xem đáp án chuẩn</span>
                                </>
                              )}
                            </Button>
                          </div>
                        </CardHeader>
                        <CardContent className="space-y-3">
                          <div className="min-w-0 overflow-x-auto text-sm font-medium text-[var(--text-primary)]">
                            <KatexRenderer content={e.promptMarkdown} />
                          </div>
                          {shown && (
                            <div className="min-w-0 overflow-x-auto rounded-[16px] border border-[var(--border-default)] bg-[var(--bg-surface-muted)]/55 p-4 text-sm">
                              <KatexRenderer content={e.modelAnswerMarkdown} />
                            </div>
                          )}
                        </CardContent>
                      </Card>
                    );
                  })
                )}
              </TabsContent>

              <TabsContent value="sql" className="mt-4 space-y-4">
                {trialData.sqlSamples.length === 0 ? (
                  <p className="text-sm text-[var(--text-secondary)]">
                    Môn học này chưa có bài tập SQL mẫu. Xem môn Cơ sở dữ liệu
                    để trải nghiệm SQL Lab.
                  </p>
                ) : (
                  trialData.sqlSamples.map((s) => {
                    const shown = Boolean(revealedSql[s.id]);
                    return (
                      <Card key={s.id} className="rounded-[20px]">
                        <CardHeader className="pb-2">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="space-y-1">
                              <CardTitle className="text-base">
                                {s.title}
                              </CardTitle>
                              <CardDescription className="flex flex-wrap items-center gap-2">
                                <Badge
                                  variant="outline"
                                  className="font-mono uppercase"
                                >
                                  {s.gradingMode}
                                </Badge>
                                <Badge variant="secondary">
                                  Độ khó {s.difficultyLevel}/5
                                </Badge>
                              </CardDescription>
                            </div>
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() =>
                                setRevealedSql((prev) => ({
                                  ...prev,
                                  [s.id]: !prev[s.id],
                                }))
                              }
                            >
                              <BookOpen className="h-3.5 w-3.5" />
                              <span>
                                {shown ? "Ẩn lời giải" : "Xem lời giải chuẩn"}
                              </span>
                            </Button>
                          </div>
                        </CardHeader>
                        <CardContent className="space-y-3">
                          <div className="min-w-0 overflow-x-auto text-sm">
                            <KatexRenderer content={s.promptMarkdown} />
                          </div>
                          {s.setupDdlSql && (
                            <div className="overflow-x-auto rounded-[16px] border border-[var(--border-default)] bg-[var(--bg-editor)] p-3 font-mono text-xs text-[var(--text-primary)]">
                              <pre>{s.setupDdlSql}</pre>
                            </div>
                          )}
                          {shown && (
                            <div className="space-y-2 rounded-[16px] border border-[var(--status-success)]/40 bg-[var(--status-success-bg)]/45 p-3.5">
                              <p className="text-xs font-semibold text-[var(--status-success)]">
                                Truy vấn đáp án chuẩn (MySQL 8.0):
                              </p>
                              <pre className="overflow-x-auto rounded-[12px] bg-white p-3 font-mono text-xs text-[var(--text-primary)]">
                                {s.referenceSql}
                              </pre>
                              {s.explanation && (
                                <p className="text-xs text-[var(--text-secondary)]">
                                  {s.explanation}
                                </p>
                              )}
                            </div>
                          )}
                        </CardContent>
                      </Card>
                    );
                  })
                )}
              </TabsContent>
            </Tabs>
          </div>
        ) : null}
      </section>
    </div>
  );
}
