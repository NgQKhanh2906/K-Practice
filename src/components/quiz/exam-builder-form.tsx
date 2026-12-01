"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  BookOpen,
  Check,
  CheckCircle2,
  Clock,
  Eye,
  EyeOff,
  FileQuestion,
  Filter,
  Layers,
  Play,
  Search,
  Shuffle,
  Target,
} from "lucide-react";
import { EmptyState } from "@/components/shared/empty-state";
import { KatexRenderer } from "@/components/shared/katex-renderer";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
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
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { cn } from "@/lib/utils";

export type QuizModeOption = "chapter" | "mock" | "weakness" | "interleaved";
export type FsrsCardState = "new" | "learning" | "review" | "relearning";

export interface BuilderTopicStat {
  tag: string;
  verifiedCount: number;
  weakCount: number;
}

export interface BuilderSubjectOption {
  id: string;
  name: string;
  code: string | null;
  color: string;
  topics: BuilderTopicStat[];
}

export interface QuizBankItem {
  id: string;
  subjectId: string;
  subjectName: string;
  subjectColor: string;
  topicTag: string;
  difficultyLevel: number;
  isVerified: boolean;
  fsrsState: FsrsCardState;
  lapses: number;
  questionMarkdown: string;
  options: string[];
  correctAnswer: number;
  explanation: string;
}

interface ExamBuilderFormProps {
  subjects: BuilderSubjectOption[];
  defaultMode?: QuizModeOption;
  lockedMode?: "interleaved";
  defaultSubjectId?: string;
}

const MODE_META: Array<{
  value: QuizModeOption;
  label: string;
  shortDesc: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  {
    value: "chapter",
    label: "Luyện theo chương",
    shortDesc: "Hiện đáp án và giải thích KaTeX ngay sau khi chọn từng câu.",
    icon: BookOpen,
  },
  {
    value: "mock",
    label: "Đề thi thử chuẩn",
    shortDesc: "Trộn câu & phương án, đồng hồ đếm ngược, nộp bài chấm một lần.",
    icon: Clock,
  },
  {
    value: "weakness",
    label: "Đề đánh điểm yếu",
    shortDesc: "Ưu tiên câu có số lần quên (lapses) cao và thẻ sắp hết hạn.",
    icon: Target,
  },
  {
    value: "interleaved",
    label: "Interleaved CBT",
    shortDesc: "Phòng thi toàn màn hình, bắt buộc trộn từ tối thiểu 2 chủ đề.",
    icon: Shuffle,
  },
];

const FSRS_STATE_LABELS: Record<FsrsCardState, string> = {
  new: "Thẻ mới",
  learning: "Đang học",
  review: "Ôn tập",
  relearning: "Học lại",
};

const OPTION_LETTERS = ["A", "B", "C", "D", "E", "F"];

export function ExamBuilderForm({
  subjects,
  defaultMode = "chapter",
  lockedMode,
  defaultSubjectId,
}: ExamBuilderFormProps) {
  const router = useRouter();
  const effectiveDefaultMode = lockedMode ?? defaultMode;

  const [mode, setMode] = React.useState<QuizModeOption>(effectiveDefaultMode);
  const [subjectId, setSubjectId] = React.useState<string>(
    defaultSubjectId ?? subjects[0]?.id ?? ""
  );

  const selectedSubject = React.useMemo(
    () => subjects.find((s) => s.id === subjectId) ?? subjects[0] ?? null,
    [subjectId, subjects]
  );

  const [selectedTopics, setSelectedTopics] = React.useState<string[]>(() => {
    const initialSubj =
      subjects.find((s) => s.id === (defaultSubjectId ?? subjects[0]?.id)) ??
      subjects[0];
    if (!initialSubj) return [];
    return initialSubj.topics.map((t) => t.tag);
  });

  const [questionCount, setQuestionCount] = React.useState<number>(10);
  const [timeLimitSec, setTimeLimitSec] = React.useState<string>(
    effectiveDefaultMode === "mock" || effectiveDefaultMode === "interleaved"
      ? "1200"
      : "none"
  );
  const [shuffleOptions, setShuffleOptions] = React.useState<boolean>(true);
  const [submitting, setSubmitting] = React.useState<boolean>(false);
  const [coldStartBanner, setColdStartBanner] = React.useState<boolean>(false);
  const [errorMessage, setErrorMessage] = React.useState<string | null>(null);

  // When subject changes, reset selectedTopics to all topics in that subject
  const handleSubjectChange = (nextSubjectId: string) => {
    setSubjectId(nextSubjectId);
    const nextSubj = subjects.find((s) => s.id === nextSubjectId);
    setSelectedTopics(nextSubj ? nextSubj.topics.map((t) => t.tag) : []);
    setErrorMessage(null);
  };

  const handleModeChange = (nextMode: QuizModeOption) => {
    if (lockedMode) return;
    setMode(nextMode);
    if (nextMode === "mock" || nextMode === "interleaved") {
      if (timeLimitSec === "none") {
        setTimeLimitSec("1200");
      }
    }
    setErrorMessage(null);
  };

  const toggleTopic = (tag: string) => {
    setSelectedTopics((prev) =>
      prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag]
    );
    setErrorMessage(null);
  };

  const availableTopics = selectedSubject?.topics ?? [];
  const availableVerifiedCount = availableTopics
    .filter((t) =>
      selectedTopics.length === 0 ? true : selectedTopics.includes(t.tag)
    )
    .reduce((sum, t) => sum + t.verifiedCount, 0);

  const isInterleaved = mode === "interleaved";
  const hasEnoughTopicsInSubject = availableTopics.length >= 2;
  const hasEnoughSelectedTopics = selectedTopics.length >= 2;
  const interleavedBlocked =
    isInterleaved && (!hasEnoughTopicsInSubject || !hasEnoughSelectedTopics);

  const handleStartExam = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!selectedSubject) return;

    setErrorMessage(null);

    if (availableVerifiedCount === 0) {
      setErrorMessage(
        "Chủ đề hoặc môn học đang chọn chưa có câu hỏi trắc nghiệm nào đã duyệt."
      );
      return;
    }

    if (isInterleaved && selectedTopics.length < 2) {
      setErrorMessage(
        "Chế độ Interleaved CBT bắt buộc chọn tối thiểu 2 chủ đề khác nhau."
      );
      return;
    }

    const safeCount = Math.max(
      1,
      Math.min(100, Math.min(questionCount, availableVerifiedCount))
    );

    if (isInterleaved && safeCount < 2) {
      setErrorMessage(
        "Đề Interleaved CBT cần ít nhất 2 câu hỏi thuộc tối thiểu 2 chủ đề khác nhau."
      );
      return;
    }

    setSubmitting(true);
    const coldTimer = window.setTimeout(() => {
      setColdStartBanner(true);
    }, 3000);

    try {
      const res = await fetch("/api/quiz/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          subject_id: selectedSubject.id,
          mode,
          question_count: safeCount,
          topic_tags:
            selectedTopics.length > 0 ? selectedTopics : undefined,
          time_limit_sec:
            timeLimitSec === "none" ? null : Number(timeLimitSec),
          shuffle_options: shuffleOptions,
        }),
      });

      const json = (await res.json()) as {
        data?: { attempt_id: string };
        error?: { message?: string };
      };

      if (!res.ok || !json.data?.attempt_id) {
        setErrorMessage(
          json.error?.message ?? "Không thể khởi tạo đề thi. Vui lòng thử lại."
        );
        return;
      }

      router.push(`/cbt/session/${json.data.attempt_id}`);
    } catch {
      setErrorMessage("Lỗi kết nối máy chủ khi tạo đề thi.");
    } finally {
      window.clearTimeout(coldTimer);
      setColdStartBanner(false);
      setSubmitting(false);
    }
  };

  if (subjects.length === 0) {
    return (
      <EmptyState
        title="Chưa có môn học nào"
        description="Hãy tạo môn học và nhập tài liệu trắc nghiệm trước khi tạo đề thi."
        actionLabel="Quản lý môn học"
        actionHref="/subjects"
      />
    );
  }

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <CardTitle className="flex items-center gap-2 text-lg">
              {isInterleaved ? (
                <Shuffle className="h-5 w-5 text-[var(--brand-primary)]" />
              ) : (
                <FileQuestion className="h-5 w-5 text-[var(--brand-primary)]" />
              )}
              {lockedMode === "interleaved"
                ? "Thiết lập Phòng thi Interleaved CBT"
                : "Bộ tạo đề Trắc nghiệm & Phòng thi CBT"}
            </CardTitle>
            <CardDescription className="mt-1">
              {lockedMode === "interleaved"
                ? "Bắt buộc trộn câu hỏi từ tối thiểu 2 chương/chủ đề để tránh đoán công thức theo quán tính."
                : "Chọn 1 trong 4 chế độ luyện tập phù hợp với mục tiêu ôn thi của bạn."}
            </CardDescription>
          </div>
          {!lockedMode && (
            <Link
              href="/cbt"
              className="inline-flex h-9 items-center gap-1.5 rounded-md border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-surface-muted)]"
            >
              <Shuffle className="h-3.5 w-3.5 text-[var(--brand-primary)]" />
              Mở launcher Interleaved CBT
            </Link>
          )}
        </div>
      </CardHeader>

      <CardContent>
        <form onSubmit={handleStartExam} className="space-y-5">
          {coldStartBanner && (
            <Alert variant="info">
              <AlertTitle>Đang khởi động máy chủ Render Free</AlertTitle>
              <AlertDescription>
                Yêu cầu tạo đề đang chờ phản hồi (có thể mất 30-50 giây ở lần
                truy cập đầu). Vui lòng giữ nguyên trang.
              </AlertDescription>
            </Alert>
          )}

          {errorMessage && (
            <Alert variant="danger">
              <AlertTitle>Không thể tạo đề thi</AlertTitle>
              <AlertDescription>{errorMessage}</AlertDescription>
            </Alert>
          )}

          {/* Mode Selection */}
          {!lockedMode && (
            <div className="space-y-2">
              <Label>Chế độ luyện tập / thi</Label>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
                {MODE_META.map((item) => {
                  const Icon = item.icon;
                  const active = mode === item.value;
                  return (
                    <button
                      key={item.value}
                      type="button"
                      onClick={() => handleModeChange(item.value)}
                      className={cn(
                        "flex flex-col items-start gap-1.5 rounded-lg border p-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)]",
                        active
                          ? "border-[var(--brand-primary)] bg-[var(--brand-primary)]/10"
                          : "border-[var(--border-default)] bg-[var(--bg-surface)] hover:bg-[var(--bg-surface-muted)]"
                      )}
                    >
                      <div className="flex items-center gap-2">
                        <Icon
                          className={cn(
                            "h-4 w-4",
                            active
                              ? "text-[var(--brand-primary)]"
                              : "text-[var(--text-secondary)]"
                          )}
                        />
                        <span className="text-sm font-semibold text-[var(--text-primary)]">
                          {item.label}
                        </span>
                      </div>
                      <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
                        {item.shortDesc}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Subject & Parameters */}
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <div className="space-y-2">
              <Label htmlFor="quiz-subject-select">Môn học</Label>
              <Select
                id="quiz-subject-select"
                value={selectedSubject?.id ?? ""}
                onChange={(e) => handleSubjectChange(e.target.value)}
              >
                {subjects.map((subj) => {
                  const totalVerified = subj.topics.reduce(
                    (sum, t) => sum + t.verifiedCount,
                    0
                  );
                  return (
                    <option key={subj.id} value={subj.id}>
                      {subj.name} ({totalVerified} câu đã duyệt)
                    </option>
                  );
                })}
              </Select>
            </div>

            <div className="space-y-2">
              <Label htmlFor="quiz-count-input">
                Số lượng câu hỏi (khả dụng: {availableVerifiedCount})
              </Label>
              <div className="flex items-center gap-2">
                <Input
                  id="quiz-count-input"
                  type="number"
                  min={isInterleaved ? 2 : 1}
                  max={Math.max(1, availableVerifiedCount)}
                  value={questionCount}
                  onChange={(e) =>
                    setQuestionCount(Math.max(1, Number(e.target.value) || 1))
                  }
                  className="font-mono"
                />
                <div className="flex shrink-0 gap-1">
                  {[5, 10, 20].map((preset) => (
                    <Button
                      key={preset}
                      type="button"
                      variant={questionCount === preset ? "default" : "outline"}
                      size="sm"
                      onClick={() => setQuestionCount(preset)}
                    >
                      {preset}
                    </Button>
                  ))}
                </div>
              </div>
            </div>

            <div className="space-y-2">
              <Label htmlFor="quiz-time-select">Giới hạn thời gian</Label>
              <Select
                id="quiz-time-select"
                value={timeLimitSec}
                onChange={(e) => setTimeLimitSec(e.target.value)}
              >
                <option value="none">Không giới hạn thời gian</option>
                <option value="600">10 phút</option>
                <option value="900">15 phút</option>
                <option value="1200">20 phút</option>
                <option value="1800">30 phút</option>
                <option value="2700">45 phút</option>
                <option value="3600">60 phút</option>
              </Select>
            </div>
          </div>

          {/* Topic Selection */}
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Label>
                Chọn chương / chủ đề{" "}
                {isInterleaved && (
                  <span className="ml-1 text-xs font-normal text-[var(--brand-primary)]">
                    (Bắt buộc tối thiểu 2 chủ đề)
                  </span>
                )}
              </Label>
              {availableTopics.length > 0 && (
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() =>
                      setSelectedTopics(availableTopics.map((t) => t.tag))
                    }
                  >
                    Chọn tất cả
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => setSelectedTopics([])}
                  >
                    Bỏ chọn
                  </Button>
                </div>
              )}
            </div>

            {availableTopics.length === 0 ? (
              <Alert variant="warning">
                <AlertTitle>Chưa có câu hỏi trắc nghiệm đã duyệt</AlertTitle>
                <AlertDescription className="flex flex-wrap items-center justify-between gap-2">
                  <span>
                    Môn học này hiện chưa có câu hỏi MCQ nào ở trạng thái đã
                    duyệt (`is_verified = true`).
                  </span>
                  <div className="flex gap-2">
                    <Link
                      href="/verify"
                      className="font-medium text-[var(--brand-primary)] underline"
                    >
                      Mở Hậu kiểm
                    </Link>
                    <Link
                      href="/ingest"
                      className="font-medium text-[var(--brand-primary)] underline"
                    >
                      Nhập tài liệu
                    </Link>
                  </div>
                </AlertDescription>
              </Alert>
            ) : (
              <div className="flex flex-wrap gap-2">
                {availableTopics.map((topic) => {
                  const isChecked = selectedTopics.includes(topic.tag);
                  return (
                    <button
                      key={topic.tag}
                      type="button"
                      onClick={() => toggleTopic(topic.tag)}
                      className={cn(
                        "inline-flex items-center gap-2 rounded-md border px-3 py-1.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)]",
                        isChecked
                          ? "border-[var(--brand-primary)] bg-[var(--brand-primary)]/10 text-[var(--text-primary)]"
                          : "border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-surface-muted)]"
                      )}
                    >
                      <span
                        className={cn(
                          "flex h-4 w-4 items-center justify-center rounded border",
                          isChecked
                            ? "border-[var(--brand-primary)] bg-[var(--brand-primary)] text-white"
                            : "border-[var(--border-default)]"
                        )}
                      >
                        {isChecked && <Check className="h-3 w-3" />}
                      </span>
                      <span>{topic.tag}</span>
                      <Badge variant="secondary" className="font-mono text-[11px]">
                        {topic.verifiedCount}
                      </Badge>
                    </button>
                  );
                })}
              </div>
            )}

            {interleavedBlocked && availableTopics.length > 0 && (
              <Alert variant="warning">
                <AlertTitle className="flex items-center gap-1.5">
                  <AlertTriangle className="h-4 w-4" />
                  Chưa đủ điều kiện trộn đa chương
                </AlertTitle>
                <AlertDescription>
                  {!hasEnoughTopicsInSubject
                    ? "Môn học này mới có 1 chủ đề đã duyệt. Cần tối thiểu 2 chủ đề khác nhau để kích hoạt Interleaved CBT."
                    : `Bạn mới chọn ${selectedTopics.length} chủ đề. Hãy chọn thêm ít nhất ${2 - selectedTopics.length} chủ đề nữa.`}
                </AlertDescription>
              </Alert>
            )}
          </div>

          {/* Options & Submit */}
          <div className="flex flex-wrap items-center justify-between gap-4 border-t border-[var(--border-default)] pt-4">
            <label className="flex cursor-pointer items-center gap-2 text-sm text-[var(--text-primary)]">
              <input
                type="checkbox"
                checked={shuffleOptions}
                onChange={(e) => setShuffleOptions(e.target.checked)}
                className="h-4 w-4 rounded border-[var(--border-default)] accent-[var(--brand-primary)]"
              />
              <span>Xáo trộn thứ tự phương án A/B/C/D</span>
            </label>

            <Button
              type="submit"
              disabled={
                submitting ||
                availableVerifiedCount === 0 ||
                interleavedBlocked
              }
            >
              <Play className="h-4 w-4" />
              {submitting
                ? "Đang tạo đề thi..."
                : isInterleaved
                  ? "Vào phòng thi Interleaved CBT"
                  : "Bắt đầu làm bài"}
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}

interface QuizBankBrowserProps {
  subjects: Array<{ id: string; name: string; color: string }>;
  items: QuizBankItem[];
}

export function QuizBankBrowser({ subjects, items }: QuizBankBrowserProps) {
  const [subjectFilter, setSubjectFilter] = React.useState<string>("all");
  const [topicFilter, setTopicFilter] = React.useState<string>("all");
  const [verifiedFilter, setVerifiedFilter] = React.useState<string>("all");
  const [stateFilter, setStateFilter] = React.useState<string>("all");
  const [searchQuery, setSearchQuery] = React.useState<string>("");
  const [expandedIds, setExpandedIds] = React.useState<Record<string, boolean>>(
    {}
  );

  const availableTopics = React.useMemo(() => {
    const set = new Set<string>();
    for (const item of items) {
      if (subjectFilter === "all" || item.subjectId === subjectFilter) {
        set.add(item.topicTag);
      }
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, "vi"));
  }, [items, subjectFilter]);

  const filteredItems = React.useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return items.filter((item) => {
      if (subjectFilter !== "all" && item.subjectId !== subjectFilter) {
        return false;
      }
      if (topicFilter !== "all" && item.topicTag !== topicFilter) {
        return false;
      }
      if (verifiedFilter === "verified" && !item.isVerified) {
        return false;
      }
      if (verifiedFilter === "unverified" && item.isVerified) {
        return false;
      }
      if (stateFilter !== "all" && item.fsrsState !== stateFilter) {
        return false;
      }
      if (
        q &&
        !item.questionMarkdown.toLowerCase().includes(q) &&
        !item.topicTag.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [
    items,
    searchQuery,
    stateFilter,
    subjectFilter,
    topicFilter,
    verifiedFilter,
  ]);

  const toggleExpand = (id: string) => {
    setExpandedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <CardTitle className="flex items-center gap-2 text-lg">
              <Layers className="h-5 w-5 text-[var(--brand-secondary)]" />
              Ngân hàng câu hỏi Trắc nghiệm ({filteredItems.length}/
              {items.length})
            </CardTitle>
            <CardDescription className="mt-1">
              Lọc theo môn học, chủ đề, trạng thái hậu kiểm và trạng thái trí
              nhớ FSRS.
            </CardDescription>
          </div>
          <Link
            href="/verify"
            className="inline-flex h-8 items-center gap-1.5 rounded-md border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-surface-muted)]"
          >
            <CheckCircle2 className="h-3.5 w-3.5 text-[var(--status-success)]" />
            Duyệt câu chờ hậu kiểm
          </Link>
        </div>
      </CardHeader>

      <CardContent className="space-y-4">
        {/* Filter Bar */}
        <div className="grid grid-cols-1 gap-3 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface-muted)]/60 p-3 sm:grid-cols-2 lg:grid-cols-5">
          <div className="relative">
            <Search
              aria-hidden="true"
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]"
            />
            <Input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Tìm nội dung câu hỏi..."
              className="pl-9"
              aria-label="Tìm nội dung câu hỏi"
            />
          </div>

          <Select
            value={subjectFilter}
            onChange={(e) => {
              setSubjectFilter(e.target.value);
              setTopicFilter("all");
            }}
            aria-label="Lọc theo môn học"
          >
            <option value="all">Tất cả môn học</option>
            {subjects.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </Select>

          <Select
            value={topicFilter}
            onChange={(e) => setTopicFilter(e.target.value)}
            aria-label="Lọc theo chủ đề"
          >
            <option value="all">Tất cả chủ đề</option>
            {availableTopics.map((tag) => (
              <option key={tag} value={tag}>
                {tag}
              </option>
            ))}
          </Select>

          <Select
            value={verifiedFilter}
            onChange={(e) => setVerifiedFilter(e.target.value)}
            aria-label="Lọc theo trạng thái duyệt"
          >
            <option value="all">Mọi trạng thái duyệt</option>
            <option value="verified">Đã duyệt (Verified)</option>
            <option value="unverified">Chờ hậu kiểm</option>
          </Select>

          <Select
            value={stateFilter}
            onChange={(e) => setStateFilter(e.target.value)}
            aria-label="Lọc theo trạng thái FSRS"
          >
            <option value="all">Mọi trạng thái FSRS</option>
            <option value="new">Thẻ mới (new)</option>
            <option value="learning">Đang học (learning)</option>
            <option value="review">Ôn tập (review)</option>
            <option value="relearning">Học lại (relearning)</option>
          </Select>
        </div>

        {/* Question List */}
        {filteredItems.length === 0 ? (
          <EmptyState
            icon={<Filter className="h-6 w-6" />}
            title="Không tìm thấy câu hỏi phù hợp"
            description="Thử nới lỏng bộ lọc hiện tại hoặc nhập thêm đề trắc nghiệm từ tài liệu."
            actionLabel="Nhập tài liệu mới"
            actionHref="/ingest"
          />
        ) : (
          <div className="space-y-3">
            {filteredItems.map((item) => {
              const expanded = Boolean(expandedIds[item.id]);
              return (
                <div
                  key={item.id}
                  className="rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] p-4"
                >
                  <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className="inline-flex items-center gap-1.5 rounded-md border border-[var(--border-default)] px-2 py-0.5 text-xs font-medium text-[var(--text-primary)]"
                      >
                        <span
                          className="h-2 w-2 rounded-full"
                          style={{ backgroundColor: item.subjectColor }}
                        />
                        {item.subjectName}
                      </span>
                      <Badge variant="outline">{item.topicTag}</Badge>
                      <Badge
                        variant={item.isVerified ? "success" : "warning"}
                      >
                        {item.isVerified ? "Đã duyệt" : "Chờ hậu kiểm"}
                      </Badge>
                      <Badge variant="secondary">
                        {FSRS_STATE_LABELS[item.fsrsState]}
                      </Badge>
                      {item.lapses >= 2 && (
                        <Badge variant="danger">
                          Leech ({item.lapses} lần quên)
                        </Badge>
                      )}
                    </div>

                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => toggleExpand(item.id)}
                    >
                      {expanded ? (
                        <>
                          <EyeOff className="h-3.5 w-3.5" />
                          Ẩn đáp án
                        </>
                      ) : (
                        <>
                          <Eye className="h-3.5 w-3.5" />
                          Xem phương án
                        </>
                      )}
                    </Button>
                  </div>

                  <div className="min-w-0 overflow-x-auto text-sm leading-relaxed text-[var(--text-primary)]">
                    <KatexRenderer content={item.questionMarkdown} />
                  </div>

                  {expanded && (
                    <div className="mt-3 space-y-2 border-t border-[var(--border-default)] pt-3">
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                        {item.options.map((opt, idx) => {
                          const isCorrect = idx === item.correctAnswer;
                          return (
                            <div
                              key={`${item.id}_opt_${idx}`}
                              className={cn(
                                "flex items-start gap-2 rounded-md border p-2.5 text-xs",
                                isCorrect
                                  ? "border-[var(--status-success)] bg-[var(--status-success-bg)]/50"
                                  : "border-[var(--border-default)] bg-[var(--bg-surface-muted)]/40"
                              )}
                            >
                              <span className="font-mono font-semibold text-[var(--text-primary)]">
                                {OPTION_LETTERS[idx] ?? idx + 1}.
                              </span>
                              <div className="min-w-0 flex-1 overflow-x-auto text-[var(--text-primary)]">
                                <KatexRenderer content={opt} />
                              </div>
                            </div>
                          );
                        })}
                      </div>
                      {item.explanation && (
                        <div className="min-w-0 overflow-x-auto rounded-md bg-[var(--bg-surface-muted)] p-3 text-xs text-[var(--text-secondary)]">
                          <span className="font-semibold text-[var(--text-primary)]">
                            Giải thích:{" "}
                          </span>
                          <KatexRenderer content={item.explanation} />
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
