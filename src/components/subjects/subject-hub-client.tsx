"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  CalendarClock,
  Check,
  Clock,
  Database,
  FileQuestion,
  FileText,
  FolderOpen,
  Play,
  Shuffle,
  SlidersHorizontal,
  Target,
} from "lucide-react";
import { EmptyState } from "@/components/shared/empty-state";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useToast } from "@/components/ui/toast";
import { SQL_TAXONOMY_MAP } from "@/lib/shared/sql-taxonomy";
import type { SqlTaxonomyTag } from "@/lib/db/schema";
import { cn } from "@/lib/utils";

export interface HubTopicStat {
  tag: string;
  verifiedCount: number;
  weakCount: number;
}

export interface HubEssayItem {
  id: string;
  topicTag: string;
  promptPreview: string;
  pointTier: number | null;
  questionCode: string | null;
  fsrsState: string | null;
}

export interface HubSqlItem {
  id: string;
  title: string;
  gradingMode: "dql" | "dml" | "ddl";
  taxonomyTag: SqlTaxonomyTag | null;
  difficultyLevel: number;
  fsrsState: string | null;
}

export interface HubDocumentItem {
  id: string;
  title: string;
  sourceType: string;
  totalPages: number;
  isSystem: boolean;
  createdAt: string;
}

export interface SubjectHubData {
  id: string;
  slug: string;
  name: string;
  code: string | null;
  departmentPrefix: string | null;
  isSystem: boolean;
  color: string;
  examDate: string;
  daysLeft: number;
  masteryScore: number;
  dueCardsCount: number;
  mcqCount: number;
  essayCount: number;
  sqlCount: number;
  documentCount: number;
  topics: HubTopicStat[];
  essays: HubEssayItem[];
  sqlProblems: HubSqlItem[];
  documents: HubDocumentItem[];
}

type HubTab = "quiz" | "essay" | "sql" | "materials";
type QuickMode = "chapter" | "mock" | "weakness" | "interleaved";

const COUNT_PRESETS = [20, 40, 50, 60] as const;

function getDifficultyMeta(level: number): {
  label: string;
  variant: "success" | "warning" | "danger";
} {
  if (level <= 2) return { label: "Dễ", variant: "success" };
  if (level === 3) return { label: "Trung bình", variant: "warning" };
  return { label: "Khó", variant: "danger" };
}

export function SubjectHubClient({ data }: { data: SubjectHubData }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { toast } = useToast();

  const defaultTab: HubTab = React.useMemo(() => {
    const param = searchParams.get("tab");
    if (
      param === "quiz" ||
      param === "essay" ||
      param === "sql" ||
      param === "materials"
    ) {
      return param;
    }
    if (data.mcqCount > 0) return "quiz";
    if (data.essayCount > 0) return "essay";
    if (data.sqlCount > 0) return "sql";
    return "materials";
  }, [data.essayCount, data.mcqCount, data.sqlCount, searchParams]);

  const [activeTab, setActiveTab] = React.useState<HubTab>(defaultTab);
  const [selectedTopics, setSelectedTopics] = React.useState<string[]>([]);
  const [mode, setMode] = React.useState<QuickMode>("chapter");
  const [questionCount, setQuestionCount] = React.useState<number | "all">(40);
  const [shuffleOptions, setShuffleOptions] = React.useState(true);
  const [generating, setGenerating] = React.useState(false);
  const [genError, setGenError] = React.useState<string | null>(null);

  // SQL quick filter state inside hub
  const [sqlModeFilter, setSqlModeFilter] = React.useState<
    "all" | "dql" | "dml" | "ddl"
  >("all");
  const [sqlDiffFilter, setSqlDiffFilter] = React.useState<
    "all" | "easy" | "medium" | "hard"
  >("all");

  const availablePoolCount = React.useMemo(() => {
    if (selectedTopics.length === 0) return data.mcqCount;
    const set = new Set(selectedTopics);
    return data.topics
      .filter((t) => set.has(t.tag))
      .reduce((acc, t) => acc + t.verifiedCount, 0);
  }, [data.mcqCount, data.topics, selectedTopics]);

  const effectiveCount =
    questionCount === "all"
      ? Math.max(1, availablePoolCount)
      : Math.min(questionCount, Math.max(1, availablePoolCount));

  const toggleTopic = (tag: string) => {
    setSelectedTopics((prev) =>
      prev.includes(tag) ? prev.filter((item) => item !== tag) : [...prev, tag]
    );
  };

  const handleQuickGenerate = async () => {
    if (availablePoolCount === 0) {
      setGenError("Không có câu hỏi trắc nghiệm nào phù hợp bộ lọc đã chọn.");
      return;
    }
    if (mode === "interleaved") {
      const distinctSelected =
        selectedTopics.length > 0 ? selectedTopics.length : data.topics.length;
      if (distinctSelected < 2) {
        setGenError(
          "Chế độ Interleaved CBT yêu cầu tối thiểu 2 chương/chủ đề khác nhau."
        );
        return;
      }
    }

    setGenerating(true);
    setGenError(null);
    try {
      const timeLimitSec =
        mode === "mock" || mode === "interleaved"
          ? Math.max(300, Math.min(5400, effectiveCount * 50))
          : null;

      const res = await fetch("/api/quiz/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          subject_id: data.id,
          mode,
          question_count: effectiveCount,
          topic_tags: selectedTopics.length > 0 ? selectedTopics : undefined,
          time_limit_sec: timeLimitSec,
          shuffle_options: shuffleOptions,
        }),
      });

      const json = (await res.json()) as {
        data?: { attempt_id: string };
        error?: { message?: string };
      };

      if (!res.ok || !json.data?.attempt_id) {
        const msg =
          json.error?.message ?? "Không thể khởi tạo phiên luyện đề lúc này.";
        setGenError(msg);
        toast.error("Tạo đề thất bại", msg);
        return;
      }

      router.push(`/cbt/session/${json.data.attempt_id}`);
    } catch {
      setGenError("Lỗi kết nối máy chủ khi tạo đề.");
    } finally {
      setGenerating(false);
    }
  };

  const filteredSqlProblems = React.useMemo(() => {
    return data.sqlProblems.filter((item) => {
      if (sqlModeFilter !== "all" && item.gradingMode !== sqlModeFilter) {
        return false;
      }
      if (sqlDiffFilter === "easy" && item.difficultyLevel > 2) return false;
      if (sqlDiffFilter === "medium" && item.difficultyLevel !== 3)
        return false;
      if (sqlDiffFilter === "hard" && item.difficultyLevel < 4) return false;
      return true;
    });
  }, [data.sqlProblems, sqlDiffFilter, sqlModeFilter]);

  const masteryPct = Math.round(
    Math.min(100, Math.max(0, data.masteryScore * 100))
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link
          href="/subjects"
          className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-default)] bg-[var(--bg-surface)] px-3.5 py-1.5 text-xs font-medium text-[var(--text-secondary)] transition-[background-color,color] duration-150 hover:bg-[var(--bg-surface-muted)] hover:text-[var(--text-primary)]"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Tất cả môn học</span>
        </Link>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/contests"
            className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-default)] bg-[var(--bg-surface)] px-3.5 py-1.5 text-xs font-semibold text-[var(--text-primary)] transition-[background-color] duration-150 hover:bg-[var(--bg-surface-muted)]"
          >
            <Target className="h-3.5 w-3.5 text-[var(--brand-primary)]" />
            <span>Tạo phòng thi thử nhóm</span>
          </Link>
        </div>
      </div>

      {/* Subject Hero Header */}
      <Card className="overflow-hidden rounded-[28px] border-[var(--border-default)] bg-[var(--bg-surface)]">
        <div
          className="h-2 w-full"
          style={{ backgroundColor: data.color || "#1B6B74" }}
        />
        <CardContent className="space-y-4 p-5 sm:p-6">
          <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-start">
            <div className="min-w-0 space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                {data.code && (
                  <Badge variant="outline" className="font-mono text-xs">
                    {data.code}
                  </Badge>
                )}
                {data.departmentPrefix && (
                  <Badge variant="secondary" className="font-mono text-xs">
                    Nhóm {data.departmentPrefix}
                  </Badge>
                )}
                {data.isSystem && (
                  <Badge variant="info" className="text-xs">
                    Kho dùng chung
                  </Badge>
                )}
              </div>

              <h1 className="text-2xl font-bold tracking-tight text-[var(--text-primary)] sm:text-3xl">
                {data.name}
              </h1>

              <div className="flex flex-wrap items-center gap-2 pt-1 text-xs">
                {data.mcqCount > 0 && (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--bg-surface-muted)] px-3 py-1 font-medium text-[var(--text-primary)]">
                    <FileQuestion className="h-3.5 w-3.5 text-[var(--brand-primary)]" />
                    {data.mcqCount} câu trắc nghiệm
                  </span>
                )}
                {data.essayCount > 0 && (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--bg-surface-muted)] px-3 py-1 font-medium text-[var(--text-primary)]">
                    <FileText className="h-3.5 w-3.5 text-[var(--brand-sky)]" />
                    {data.essayCount} câu tự luận
                  </span>
                )}
                {data.sqlCount > 0 && (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--bg-surface-muted)] px-3 py-1 font-medium text-[var(--text-primary)]">
                    <Database className="h-3.5 w-3.5 text-[var(--brand-meadow)]" />
                    {data.sqlCount} bài SQL Lab
                  </span>
                )}
                {data.documentCount > 0 && (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--bg-surface-muted)] px-3 py-1 font-medium text-[var(--text-primary)]">
                    <FolderOpen className="h-3.5 w-3.5 text-[var(--brand-sun)]" />
                    {data.documentCount} tài liệu
                  </span>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3 rounded-[22px] border border-[var(--border-default)] bg-[var(--bg-surface-muted)]/55 p-4 lg:min-w-[300px]">
              <div className="min-w-0 flex-1 space-y-2">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="flex items-center gap-1 text-[var(--text-secondary)]">
                    <CalendarClock className="h-3.5 w-3.5" />
                    Ngày thi: {data.examDate}
                  </span>
                  <span className="font-mono font-semibold text-[var(--brand-primary)]">
                    Còn {data.daysLeft} ngày
                  </span>
                </div>
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-[var(--text-secondary)]">
                      Mức nắm vững FSRS
                    </span>
                    <span className="font-mono font-semibold text-[var(--text-primary)]">
                      {masteryPct}%
                    </span>
                  </div>
                  <Progress value={masteryPct} />
                </div>
                <p className="text-xs text-[var(--text-secondary)]">
                  Thẻ đến hạn ôn hôm nay:{" "}
                  <span className="font-mono font-semibold text-[var(--text-primary)]">
                    {data.dueCardsCount}
                  </span>
                </p>
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Multi-format Subject Workspace Tabs */}
      <Tabs
        value={activeTab}
        onValueChange={(val) => setActiveTab(val as HubTab)}
      >
        <TabsList className="flex h-auto w-full flex-wrap justify-start gap-1.5 rounded-[22px] bg-[var(--bg-surface)] p-1.5">
          <TabsTrigger value="quiz" className="gap-1.5">
            <FileQuestion className="h-4 w-4" />
            <span>Trắc nghiệm ({data.mcqCount})</span>
          </TabsTrigger>
          <TabsTrigger value="essay" className="gap-1.5">
            <FileText className="h-4 w-4" />
            <span>Tự luận ({data.essayCount})</span>
          </TabsTrigger>
          <TabsTrigger value="sql" className="gap-1.5">
            <Database className="h-4 w-4" />
            <span>SQL Lab ({data.sqlCount})</span>
          </TabsTrigger>
          <TabsTrigger value="materials" className="gap-1.5">
            <FolderOpen className="h-4 w-4" />
            <span>Tài liệu ({data.documentCount})</span>
          </TabsTrigger>
        </TabsList>

        {/* Tab 1: Quiz Quick Builder */}
        <TabsContent value="quiz" className="mt-4 space-y-4">
          {data.mcqCount === 0 ? (
            <EmptyState
              icon={<FileQuestion className="h-6 w-6" />}
              title="Môn học chưa có ngân hàng trắc nghiệm"
              description="Bạn có thể nhập đề cương PDF hoặc Word để hệ thống tự động tách câu hỏi trắc nghiệm LaTeX."
              actionLabel="Nhập tài liệu ngay"
              actionHref="/ingest"
            />
          ) : (
            <Card className="rounded-[24px]">
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-lg">
                  <SlidersHorizontal className="h-4 w-4 text-[var(--brand-primary)]" />
                  <span>Tạo đề ngẫu nhiên 1 chạm</span>
                </CardTitle>
                <CardDescription>
                  Chọn các chương cần ôn, số lượng câu, chế độ làm bài và bắt
                  đầu ngay trong phòng thi tập trung.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-5">
                {/* Chapter / Topic Selector */}
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-[var(--text-primary)]">
                      Phạm vi chương / chủ đề (
                      {selectedTopics.length === 0
                        ? "Tất cả"
                        : `${selectedTopics.length} chương đã chọn`}
                      )
                    </span>
                    <div className="flex items-center gap-2 text-xs">
                      <button
                        type="button"
                        onClick={() =>
                          setSelectedTopics(data.topics.map((t) => t.tag))
                        }
                        className="font-medium text-[var(--brand-primary)] hover:underline"
                      >
                        Chọn tất cả
                      </button>
                      <span className="text-[var(--text-muted)]">·</span>
                      <button
                        type="button"
                        onClick={() => setSelectedTopics([])}
                        className="font-medium text-[var(--text-secondary)] hover:underline"
                      >
                        Bỏ lọc
                      </button>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {data.topics.map((topic) => {
                      const active = selectedTopics.includes(topic.tag);
                      return (
                        <button
                          key={topic.tag}
                          type="button"
                          onClick={() => toggleTopic(topic.tag)}
                          className={cn(
                            "inline-flex items-center gap-1.5 rounded-[16px] border px-3.5 py-2 text-left text-xs font-medium leading-snug transition-[background-color,border-color,color] duration-150",
                            active
                              ? "border-[var(--brand-primary)] bg-[var(--brand-primary)] text-white"
                              : "border-[var(--border-default)] bg-[var(--bg-surface-muted)]/60 text-[var(--text-primary)] hover:border-[var(--brand-primary)]/40"
                          )}
                        >
                          {active && (
                            <Check className="h-3.5 w-3.5 shrink-0" />
                          )}
                          <span>{topic.tag}</span>
                          <span
                            className={cn(
                              "font-mono text-[11px]",
                              active
                                ? "text-white/85"
                                : "text-[var(--text-secondary)]"
                            )}
                          >
                            ({topic.verifiedCount})
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Mode & Count Controls */}
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  <div className="space-y-2">
                    <span className="text-sm font-semibold text-[var(--text-primary)]">
                      Chế độ làm bài
                    </span>
                    <div className="grid grid-cols-2 gap-2">
                      {(
                        [
                          {
                            id: "chapter",
                            label: "Luyện tập",
                            hint: "Xem đáp án ngay",
                            icon: BookOpen,
                          },
                          {
                            id: "mock",
                            label: "Thi thử",
                            hint: "Đếm ngược & chấm cuối giờ",
                            icon: Clock,
                          },
                          {
                            id: "weakness",
                            label: "Đánh điểm yếu",
                            hint: "Ưu tiên câu hay sai FSRS",
                            icon: Target,
                          },
                          {
                            id: "interleaved",
                            label: "Trộn chương CBT",
                            hint: "Trộn xen kẽ đa chương",
                            icon: Shuffle,
                          },
                        ] as const
                      ).map((opt) => {
                        const Icon = opt.icon;
                        const active = mode === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => setMode(opt.id)}
                            className={cn(
                              "flex flex-col items-start gap-1 rounded-[18px] border p-3 text-left transition-[background-color,border-color] duration-150",
                              active
                                ? "border-[var(--brand-primary)] bg-[var(--brand-primary)]/10 text-[var(--text-primary)]"
                                : "border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-surface-muted)]/50"
                            )}
                          >
                            <span className="flex items-center gap-1.5 text-xs font-semibold text-[var(--text-primary)]">
                              <Icon className="h-3.5 w-3.5 text-[var(--brand-primary)]" />
                              {opt.label}
                            </span>
                            <span className="text-[11px] leading-snug text-[var(--text-secondary)]">
                              {opt.hint}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="space-y-4">
                    <div className="space-y-2">
                      <span className="text-sm font-semibold text-[var(--text-primary)]">
                        Số lượng câu hỏi (Khả dụng: {availablePoolCount})
                      </span>
                      <div className="flex flex-wrap gap-2">
                        {COUNT_PRESETS.map((n) => (
                          <button
                            key={n}
                            type="button"
                            onClick={() => setQuestionCount(n)}
                            className={cn(
                              "rounded-full border px-4 py-1.5 font-mono text-xs font-semibold transition-[background-color,border-color,color] duration-150",
                              questionCount === n
                                ? "border-[var(--brand-primary)] bg-[var(--brand-primary)] text-white"
                                : "border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--bg-surface-muted)]"
                            )}
                          >
                            {n} câu
                          </button>
                        ))}
                        <button
                          type="button"
                          onClick={() => setQuestionCount("all")}
                          className={cn(
                            "rounded-full border px-4 py-1.5 text-xs font-semibold transition-[background-color,border-color,color] duration-150",
                            questionCount === "all"
                              ? "border-[var(--brand-primary)] bg-[var(--brand-primary)] text-white"
                              : "border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--bg-surface-muted)]"
                          )}
                        >
                          Tất cả ({availablePoolCount})
                        </button>
                      </div>
                    </div>

                    <label className="flex cursor-pointer items-center justify-between gap-3 rounded-[18px] border border-[var(--border-default)] bg-[var(--bg-surface-muted)]/45 px-4 py-3">
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-[var(--text-primary)]">
                          Xáo trộn thứ tự phương án A/B/C/D
                        </p>
                        <p className="text-[11px] text-[var(--text-secondary)]">
                          Tránh học vẹt theo vị trí đáp án cố định.
                        </p>
                      </div>
                      <input
                        type="checkbox"
                        checked={shuffleOptions}
                        onChange={(e) => setShuffleOptions(e.target.checked)}
                        className="h-4 w-4 accent-[var(--brand-primary)]"
                      />
                    </label>
                  </div>
                </div>

                {genError && (
                  <Alert variant="danger">
                    <AlertDescription>{genError}</AlertDescription>
                  </Alert>
                )}

                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-default)] pt-4">
                  <Link
                    href="/quiz"
                    className="text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--brand-primary)] hover:underline"
                  >
                    Mở ngân hàng câu hỏi & lịch sử làm bài chi tiết
                  </Link>
                  <Button
                    type="button"
                    loading={generating}
                    loadingText="Đang khởi tạo đề..."
                    onClick={() => void handleQuickGenerate()}
                  >
                    <Play className="h-4 w-4" />
                    <span>Bắt đầu làm {effectiveCount} câu ngay</span>
                  </Button>
                </div>
              </CardContent>
            </Card>
          )}
        </TabsContent>

        {/* Tab 2: Essays */}
        <TabsContent value="essay" className="mt-4 space-y-4">
          {data.essayCount === 0 ? (
            <EmptyState
              icon={<FileText className="h-6 w-6" />}
              title="Môn học chưa có ngân hàng tự luận"
              description="Bạn có thể tạo câu tự luận có dẫn chứng trang từ giáo trình tại không gian Luyện Tự luận."
              actionLabel="Mở Luyện Tự luận"
              actionHref="/essay"
            />
          ) : (
            <Card className="rounded-[24px]">
              <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
                <div>
                  <CardTitle className="text-lg">
                    Ngân hàng Tự luận ({data.essayCount} câu)
                  </CardTitle>
                  <CardDescription>
                    Hỗ trợ chế độ học Hỏi - Đáp trực quan, sơ đồ minh họa, tự
                    viết chấm AI Checklist và Gia sư AI theo từng câu.
                  </CardDescription>
                </div>
                <Link
                  href="/essay"
                  className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[var(--brand-primary)] px-4 text-xs font-semibold text-white shadow-[var(--shadow-brand-pill)] transition-[background-color] duration-150 hover:bg-[var(--brand-primary-hover)]"
                >
                  <span>Vào phòng luyện Tự luận</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </CardHeader>
              <CardContent className="space-y-2.5">
                {data.essays.map((item) => (
                  <div
                    key={item.id}
                    className="flex flex-col justify-between gap-2 rounded-[18px] border border-[var(--border-default)] bg-[var(--bg-surface-muted)]/35 p-3.5 sm:flex-row sm:items-center"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {item.questionCode && (
                          <Badge variant="outline" className="font-mono text-[11px]">
                            {item.questionCode}
                          </Badge>
                        )}
                        {item.pointTier && (
                          <Badge variant="info" className="text-[11px]">
                            Mức {item.pointTier} điểm
                          </Badge>
                        )}
                        <Badge variant="secondary" className="text-[11px]">
                          {item.topicTag}
                        </Badge>
                      </div>
                      <p className="line-clamp-2 text-sm font-medium text-[var(--text-primary)]">
                        {item.promptPreview}
                      </p>
                    </div>
                    <Link
                      href="/essay"
                      className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-[var(--brand-primary)] hover:underline"
                    >
                      <span>Ôn câu này</span>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                  </div>
                ))}
              </CardContent>
            </Card>
          )}
        </TabsContent>

        {/* Tab 3: SQL Lab */}
        <TabsContent value="sql" className="mt-4 space-y-4">
          {data.sqlCount === 0 ? (
            <EmptyState
              icon={<Database className="h-6 w-6" />}
              title="Môn học chưa có bài tập SQL Lab"
              description="Bạn có thể nhập trực tiếp tệp đề HTML chuẩn DBLab PTIT tại trang SQL Lab."
              actionLabel="Mở SQL Lab & Nhập đề DBLab"
              actionHref="/sql-lab"
            />
          ) : (
            <Card className="rounded-[24px]">
              <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
                <div>
                  <CardTitle className="text-lg">
                    Bài tập SQL Sandbox ({filteredSqlProblems.length}/
                    {data.sqlCount})
                  </CardTitle>
                  <CardDescription>
                    Chấm tự động DQL, DML, DDL trên MySQL 8.0 Sandbox cô lập kèm
                    bảng so sánh Diff từng ô và gợi ý Socratic 3 nấc.
                  </CardDescription>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {(["all", "dql", "dml", "ddl"] as const).map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setSqlModeFilter(m)}
                      className={cn(
                        "rounded-full border px-3 py-1 font-mono text-xs font-semibold uppercase transition-[background-color,color] duration-150",
                        sqlModeFilter === m
                          ? "border-[var(--brand-primary)] bg-[var(--brand-primary)] text-white"
                          : "border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-secondary)]"
                      )}
                    >
                      {m === "all" ? "Tất cả" : m}
                    </button>
                  ))}
                  {(
                    [
                      { id: "all", label: "Mọi độ khó" },
                      { id: "easy", label: "Dễ" },
                      { id: "medium", label: "TB" },
                      { id: "hard", label: "Khó" },
                    ] as const
                  ).map((d) => (
                    <button
                      key={d.id}
                      type="button"
                      onClick={() => setSqlDiffFilter(d.id)}
                      className={cn(
                        "rounded-full border px-3 py-1 text-xs font-medium transition-[background-color,color] duration-150",
                        sqlDiffFilter === d.id
                          ? "border-[var(--brand-sky)] bg-[var(--brand-sky)] text-white"
                          : "border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-secondary)]"
                      )}
                    >
                      {d.label}
                    </button>
                  ))}
                </div>
              </CardHeader>
              <CardContent className="space-y-2.5">
                {filteredSqlProblems.map((prob) => {
                  const diff = getDifficultyMeta(prob.difficultyLevel);
                  const taxLabel = prob.taxonomyTag
                    ? SQL_TAXONOMY_MAP[prob.taxonomyTag]?.name
                    : null;
                  return (
                    <Link
                      key={prob.id}
                      href={`/sql-lab/${prob.id}`}
                      className="flex flex-col justify-between gap-2 rounded-[18px] border border-[var(--border-default)] bg-[var(--bg-surface-muted)]/35 p-3.5 transition-[border-color,background-color] duration-150 hover:border-[var(--brand-primary)]/45 hover:bg-[var(--bg-surface-muted)]/70 sm:flex-row sm:items-center"
                    >
                      <div className="min-w-0 space-y-1">
                        <p className="font-semibold text-[var(--text-primary)]">
                          {prob.title}
                        </p>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Badge
                            variant="outline"
                            className="font-mono text-[11px] uppercase"
                          >
                            {prob.gradingMode}
                          </Badge>
                          <Badge variant={diff.variant} className="text-[11px]">
                            {diff.label}
                          </Badge>
                          {taxLabel && (
                            <Badge variant="secondary" className="text-[11px]">
                              {taxLabel}
                            </Badge>
                          )}
                          {prob.fsrsState === "review" && (
                            <Badge variant="success" className="text-[11px]">
                              Đã AC
                            </Badge>
                          )}
                        </div>
                      </div>
                      <span className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-[var(--brand-primary)]">
                        <span>Giải bài</span>
                        <ArrowRight className="h-3.5 w-3.5" />
                      </span>
                    </Link>
                  );
                })}
              </CardContent>
            </Card>
          )}
        </TabsContent>

        {/* Tab 4: Materials */}
        <TabsContent value="materials" className="mt-4 space-y-4">
          {data.documents.length === 0 ? (
            <EmptyState
              icon={<FolderOpen className="h-6 w-6" />}
              title="Chưa có tài liệu nào trong môn học"
              description="Tải lên PDF, Word hoặc chọn từ Google Drive để số hóa thành đề ôn tập."
              actionLabel="Nhập tài liệu cá nhân"
              actionHref="/ingest"
            />
          ) : (
            <Card className="rounded-[24px]">
              <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
                <div>
                  <CardTitle className="text-lg">
                    Học liệu & Giáo trình ({data.documents.length})
                  </CardTitle>
                  <CardDescription>
                    Danh sách tài liệu đã được chuẩn hóa vào kho tri thức của
                    môn học này.
                  </CardDescription>
                </div>
                <Link
                  href="/materials"
                  className="text-xs font-semibold text-[var(--brand-primary)] hover:underline"
                >
                  Xem toàn bộ thư viện tài liệu chung
                </Link>
              </CardHeader>
              <CardContent className="space-y-2.5">
                {data.documents.map((doc) => (
                  <div
                    key={doc.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-[18px] border border-[var(--border-default)] bg-[var(--bg-surface-muted)]/35 px-4 py-3"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-[var(--text-primary)]">
                        {doc.title}
                      </p>
                      <p className="text-xs text-[var(--text-secondary)]">
                        Định dạng: {doc.sourceType.toUpperCase()} ·{" "}
                        {doc.totalPages} trang
                      </p>
                    </div>
                    <Badge variant={doc.isSystem ? "info" : "secondary"}>
                      {doc.isSystem ? "Tài liệu chung" : "Cá nhân"}
                    </Badge>
                  </div>
                ))}
              </CardContent>
            </Card>
          )}
        </TabsContent>
      </Tabs>
    </div>
  );
}
