"use client";

import * as React from "react";
import Link from "next/link";
import {
  AlertTriangle,
  BookOpen,
  Calendar,
  Check,
  Clock,
  FileQuestion,
  History,
  Play,
  RefreshCw,
  Shuffle,
  Target,
} from "lucide-react";
import { useNavigationStatus } from "@/components/layout/navigation-progress";
import { EmptyState } from "@/components/shared/empty-state";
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
import { InfoTooltip } from "@/components/ui/info-tooltip";
import { Label } from "@/components/ui/label";
import { NumericInput } from "@/components/ui/numeric-input";
import { Select } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useToast } from "@/components/ui/toast";
import { parseNumericDraft } from "@/lib/numeric-input";
import { cn } from "@/lib/utils";

export type QuizModeOption = "chapter" | "mock" | "weakness" | "interleaved";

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

interface ExamAttemptHistoryItem {
  id: string;
  subject_id: string;
  subject_name: string;
  subject_color: string;
  mode: QuizModeOption;
  score: number | null;
  correct_count: number;
  total_count: number;
  time_spent_sec: number;
  started_at: string;
  completed_at: string | null;
  href: string;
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
    shortDesc: "Ưu tiên các câu bạn hay quên và câu sắp tới hạn cần ôn lại.",
    icon: Target,
  },
  {
    value: "interleaved",
    label: "Phòng thi Trộn chương",
    shortDesc: "Phòng thi toàn màn hình, bắt buộc trộn từ tối thiểu 2 chủ đề.",
    icon: Shuffle,
  },
];

const MODE_LABELS: Record<QuizModeOption, string> = {
  chapter: "Luyện theo chương",
  mock: "Đề thi thử",
  weakness: "Đánh điểm yếu",
  interleaved: "Trộn chương",
};

function formatDurationClock(totalSec: number): string {
  const safe = Math.max(0, Math.floor(totalSec));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

function formatAttemptDate(iso: string): string {
  try {
    return new Date(iso).toLocaleString("vi-VN", {
      timeZone: "Asia/Ho_Chi_Minh",
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return iso;
  }
}

export function ExamBuilderForm({
  subjects,
  defaultMode = "chapter",
  lockedMode,
  defaultSubjectId,
}: ExamBuilderFormProps) {
  const { navigate } = useNavigationStatus();
  const { toast } = useToast();
  const countInputRef = React.useRef<HTMLInputElement | null>(null);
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

  const [questionCountInput, setQuestionCountInput] =
    React.useState<string>("10");
  const [countError, setCountError] = React.useState<string | null>(null);
  const [isAllCount, setIsAllCount] = React.useState<boolean>(false);
  const [timeLimitSec, setTimeLimitSec] = React.useState<string>(
    effectiveDefaultMode === "mock" || effectiveDefaultMode === "interleaved"
      ? "1200"
      : "none"
  );
  const [shuffleOptions, setShuffleOptions] = React.useState<boolean>(true);
  const [submitting, setSubmitting] = React.useState<boolean>(false);
  const [errorMessage, setErrorMessage] = React.useState<string | null>(null);

  const prevDefaultSubjectIdRef = React.useRef(defaultSubjectId);
  React.useEffect(() => {
    if (prevDefaultSubjectIdRef.current === defaultSubjectId) return;
    prevDefaultSubjectIdRef.current = defaultSubjectId;
    const nextId = defaultSubjectId ?? subjects[0]?.id ?? "";
    setSubjectId(nextId);
    const nextSubj = subjects.find((s) => s.id === nextId);
    setSelectedTopics(nextSubj ? nextSubj.topics.map((t) => t.tag) : []);
    setErrorMessage(null);
  }, [defaultSubjectId, subjects]);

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
    if (!selectedSubject || submitting) return;

    setErrorMessage(null);
    setCountError(null);

    if (availableVerifiedCount === 0) {
      const msg =
        "Chủ đề hoặc môn học đang chọn chưa có câu hỏi trắc nghiệm nào đã duyệt.";
      setErrorMessage(msg);
      toast.error("Chưa có câu hỏi khả dụng", msg);
      return;
    }

    if (isInterleaved && selectedTopics.length < 2) {
      const msg =
        "Chế độ Interleaved CBT bắt buộc chọn tối thiểu 2 chủ đề khác nhau.";
      setErrorMessage(msg);
      toast.error("Thiếu chủ đề trộn", msg);
      return;
    }

    const minRequired = isInterleaved ? 2 : 1;
    let safeCount = availableVerifiedCount;

    if (!isAllCount) {
      const parsed = parseNumericDraft(questionCountInput, {
        min: minRequired,
        integer: true,
        label: "Số lượng câu hỏi",
      });

      if (!parsed.valid || parsed.value === null) {
        const msg = parsed.error ?? "Vui lòng nhập số lượng câu hỏi hợp lệ.";
        setCountError(msg);
        setErrorMessage(msg);
        toast.error("Số lượng câu hỏi chưa hợp lệ", msg);
        countInputRef.current?.focus();
        return;
      }

      safeCount = Math.min(parsed.value, availableVerifiedCount);
      if (parsed.value > availableVerifiedCount) {
        setQuestionCountInput(String(safeCount));
        toast.info(
          `Đã tự động điều chỉnh về ${safeCount} câu`,
          `Hiện có tối đa ${availableVerifiedCount} câu đã duyệt trong các chương đã chọn.`
        );
      }
    }

    if (isInterleaved && safeCount < 2) {
      const msg =
        "Đề Interleaved CBT cần ít nhất 2 câu hỏi thuộc tối thiểu 2 chủ đề khác nhau.";
      setCountError(msg);
      setErrorMessage(msg);
      toast.error("Không đủ câu hỏi", msg);
      return;
    }

    setSubmitting(true);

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
        const msg =
          json.error?.message ?? "Không thể khởi tạo đề thi. Vui lòng thử lại.";
        setErrorMessage(msg);
        toast.error("Không thể tạo đề thi", msg);
        return;
      }

      toast.success("Đã tạo đề thi thành công", "Đang chuyển vào phòng làm bài...");
      navigate(`/cbt/session/${json.data.attempt_id}`);
    } catch {
      const msg = "Lỗi kết nối máy chủ khi tạo đề thi.";
      setErrorMessage(msg);
      toast.error("Mất kết nối máy chủ", msg);
    } finally {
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
              <span>
                {lockedMode === "interleaved"
                  ? "Thiết lập Phòng thi Trộn chương"
                  : "Bộ tạo đề Trắc nghiệm & Phòng thi"}
              </span>
              <InfoTooltip
                title="Chế độ thi tập trung"
                content="Chế độ Trộn chương (Interleaved CBT) yêu cầu chọn tối thiểu 2 chủ đề để rèn khả năng nhận diện dạng bài, đồng thời tự động tráo thứ tự phương án."
              />
            </CardTitle>
            <CardDescription className="mt-1">
              {lockedMode === "interleaved"
                ? "Bắt buộc trộn câu hỏi từ tối thiểu 2 chủ đề để tránh đoán theo quán tính."
                : "Chọn 1 trong 4 chế độ luyện tập phù hợp với mục tiêu ôn thi của bạn."}
            </CardDescription>
          </div>
          {!lockedMode && (
            <Link
              href="/cbt"
              prefetch={false}
              className="inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-[var(--border-default)] bg-[var(--bg-surface-muted)]/60 px-4 text-xs font-medium text-[var(--text-primary)] transition-[background-color,border-color,transform] duration-150 hover:border-[var(--border-strong)] hover:bg-[var(--bg-surface-muted)] active:scale-[0.98]"
            >
              <Shuffle className="h-3.5 w-3.5 shrink-0 text-[var(--brand-primary)]" />
              <span>Mở Phòng thi Trộn chương</span>
            </Link>
          )}
        </div>
      </CardHeader>

      <CardContent>
        <form onSubmit={handleStartExam} className="space-y-5">
          {errorMessage && (
            <Alert variant="danger">
              <AlertTitle>Không thể tạo đề thi</AlertTitle>
              <AlertDescription>{errorMessage}</AlertDescription>
            </Alert>
          )}

          {/* Soft Bento Mode Cards */}
          {!lockedMode && (
            <div className="space-y-2.5">
              <Label>Chế độ luyện tập / thi</Label>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {MODE_META.map((item) => {
                  const Icon = item.icon;
                  const active = mode === item.value;
                  return (
                    <button
                      key={item.value}
                      type="button"
                      onClick={() => handleModeChange(item.value)}
                      className={cn(
                        "flex flex-col items-start gap-2 rounded-[20px] border p-4 text-left transition-[background-color,border-color,box-shadow] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)]",
                        active
                          ? "border-[var(--brand-primary)] bg-[var(--brand-primary)]/10 shadow-[var(--shadow-bento-card)]"
                          : "border-[var(--border-default)] bg-[var(--bg-surface-muted)]/40 hover:border-[var(--border-focus)]/45 hover:bg-[var(--bg-surface-muted)]/75"
                      )}
                    >
                      <div className="flex items-center gap-2.5">
                        <span
                          className={cn(
                            "flex h-8 w-8 items-center justify-center rounded-full transition-[background-color,color] duration-150",
                            active
                              ? "bg-[var(--brand-primary)] text-white"
                              : "bg-[var(--bg-surface)] text-[var(--text-secondary)]"
                          )}
                        >
                          <Icon className="h-4 w-4" />
                        </span>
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
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-12">
            <div className="min-w-0 space-y-2 xl:col-span-4">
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

            <div className="min-w-0 space-y-2 xl:col-span-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Label htmlFor="quiz-count-input" className="leading-snug">
                  Số lượng câu hỏi
                </Label>
                <span className="whitespace-nowrap rounded-full bg-[var(--bg-surface-muted)] px-2.5 py-0.5 font-mono text-[11px] font-medium text-[var(--text-secondary)] tabular-nums">
                  Khả dụng: {availableVerifiedCount}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <NumericInput
                  id="quiz-count-input"
                  ref={countInputRef}
                  min={isInterleaved ? 2 : 1}
                  max={Math.max(1, availableVerifiedCount)}
                  invalid={Boolean(countError)}
                  placeholder="Nhập số"
                  value={
                    isAllCount
                      ? availableVerifiedCount > 0
                        ? String(availableVerifiedCount)
                        : ""
                      : questionCountInput
                  }
                  onValueChange={(nextRaw) => {
                    setIsAllCount(false);
                    setCountError(null);
                    setErrorMessage(null);
                    setQuestionCountInput(nextRaw);
                  }}
                  className="w-24 shrink-0 sm:w-28"
                />
                <div className="flex flex-wrap items-center gap-1.5">
                  {[5, 10, 20].map((preset) => (
                    <Button
                      key={preset}
                      type="button"
                      variant={
                        !isAllCount && questionCountInput === String(preset)
                          ? "default"
                          : "outline"
                      }
                      size="sm"
                      onClick={() => {
                        setIsAllCount(false);
                        setCountError(null);
                        setErrorMessage(null);
                        setQuestionCountInput(String(preset));
                      }}
                    >
                      {preset}
                    </Button>
                  ))}
                  <Button
                    type="button"
                    variant={isAllCount ? "default" : "outline"}
                    size="sm"
                    disabled={availableVerifiedCount === 0}
                    onClick={() => {
                      setIsAllCount(true);
                      setCountError(null);
                      setErrorMessage(null);
                      if (availableVerifiedCount > 0) {
                        setQuestionCountInput(String(availableVerifiedCount));
                      }
                    }}
                  >
                    All
                  </Button>
                </div>
              </div>
              {countError && (
                <p className="text-xs font-medium text-[var(--status-danger)]">
                  {countError}
                </p>
              )}
            </div>

            <div className="min-w-0 space-y-2 xl:col-span-3">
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

          {/* Pill Topic Chips */}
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
                        "inline-flex max-w-full items-center gap-2 rounded-[16px] border px-3.5 py-2 text-left text-xs font-medium leading-snug transition-[background-color,border-color,color,transform] duration-150 active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)]",
                        isChecked
                          ? "border-[var(--brand-primary)] bg-[var(--brand-primary)]/12 text-[var(--text-primary)]"
                          : "border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-surface-muted)]"
                      )}
                    >
                      <span
                        className={cn(
                          "flex h-4 w-4 shrink-0 items-center justify-center rounded-full border transition-[background-color,border-color] duration-150",
                          isChecked
                            ? "border-[var(--brand-primary)] bg-[var(--brand-primary)] text-white"
                            : "border-[var(--border-default)]"
                        )}
                      >
                        {isChecked && <Check className="h-2.5 w-2.5" />}
                      </span>
                      <span className="min-w-0 break-words">{topic.tag}</span>
                      <Badge
                        variant="secondary"
                        className="shrink-0 font-mono text-[11px] tabular-nums"
                      >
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
            <label className="flex cursor-pointer items-center gap-2.5 text-sm text-[var(--text-primary)]">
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
              loading={submitting}
              loadingText="Đang tạo đề thi..."
              disabled={
                availableVerifiedCount === 0 || interleavedBlocked
              }
            >
              <Play className="h-4 w-4" />
              <span>
                {isInterleaved
                  ? "Vào phòng thi Interleaved CBT"
                  : "Bắt đầu làm bài"}
              </span>
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}

export function QuizStudioTabs({
  subjects,
  defaultMode = "chapter",
  defaultSubjectId,
}: {
  subjects: BuilderSubjectOption[];
  defaultMode?: QuizModeOption;
  defaultSubjectId?: string;
}) {
  const { toast } = useToast();
  const [activeTab, setActiveTab] = React.useState<"builder" | "history">(
    "builder"
  );
  const [attempts, setAttempts] = React.useState<ExamAttemptHistoryItem[]>([]);
  const [historyLoading, setHistoryLoading] = React.useState<boolean>(false);
  const [historyError, setHistoryError] = React.useState<string | null>(null);
  const [hasLoadedHistory, setHasLoadedHistory] = React.useState<boolean>(false);

  const loadHistory = React.useCallback(async () => {
    setHistoryLoading(true);
    setHistoryError(null);
    try {
      const res = await fetch("/api/exam-attempts?limit=20", {
        cache: "no-store",
      });
      const json = (await res.json()) as {
        data?: ExamAttemptHistoryItem[];
        error?: { message?: string };
      };
      if (!res.ok || !Array.isArray(json.data)) {
        throw new Error(
          json.error?.message || "Không tải được lịch sử làm bài."
        );
      }
      setAttempts(json.data);
      setHasLoadedHistory(true);
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : "Lỗi kết nối khi tải lịch sử làm bài.";
      setHistoryError(msg);
      toast.error("Không thể tải lịch sử", msg);
    } finally {
      setHistoryLoading(false);
    }
  }, [toast]);

  const handleTabChange = (val: string) => {
    const nextTab = val as "builder" | "history";
    setActiveTab(nextTab);
    if (nextTab === "history" && !hasLoadedHistory && !historyLoading) {
      void loadHistory();
    }
  };

  return (
    <Tabs value={activeTab} onValueChange={handleTabChange}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <TabsList>
          <TabsTrigger value="builder" className="gap-1.5">
            <FileQuestion className="h-3.5 w-3.5" />
            <span>Tạo đề thi</span>
          </TabsTrigger>
          <TabsTrigger value="history" className="gap-1.5">
            <History className="h-3.5 w-3.5" />
            <span>Lịch sử làm bài</span>
          </TabsTrigger>
        </TabsList>
      </div>

      <TabsContent value="builder">
        <ExamBuilderForm
          subjects={subjects}
          defaultMode={defaultMode}
          defaultSubjectId={defaultSubjectId}
        />
      </TabsContent>

      <TabsContent value="history">
        <Card>
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <CardTitle className="flex items-center gap-2 text-lg">
                  <History className="h-5 w-5 text-[var(--brand-primary)]" />
                  Lịch sử làm bài gần đây (20 phiên)
                </CardTitle>
                <CardDescription className="mt-1">
                  Xem lại điểm số, thời gian hoàn thành và mở lại từng phiên thi để đối chiếu đáp án.
                </CardDescription>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => void loadHistory()}
                loading={historyLoading}
                loadingText="Đang tải..."
              >
                <RefreshCw className="h-3.5 w-3.5" />
                <span>Làm mới</span>
              </Button>
            </div>
          </CardHeader>

          <CardContent>
            {historyLoading && !hasLoadedHistory ? (
              <div className="space-y-3">
                {[1, 2, 3].map((row) => (
                  <Skeleton key={row} className="h-16 w-full rounded-[18px]" />
                ))}
              </div>
            ) : historyError ? (
              <Alert variant="danger">
                <AlertTitle className="flex items-center gap-2">
                  <AlertTriangle className="h-4 w-4" />
                  <span>Không thể tải lịch sử làm bài</span>
                </AlertTitle>
                <AlertDescription className="mt-2 flex flex-wrap items-center justify-between gap-2">
                  <span>{historyError}</span>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => void loadHistory()}
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    <span>Thử lại</span>
                  </Button>
                </AlertDescription>
              </Alert>
            ) : attempts.length === 0 ? (
              <EmptyState
                icon={<History className="h-6 w-6" />}
                title="Chưa có phiên làm bài nào"
                description="Hãy chọn chế độ luyện tập ở tab Tạo đề thi để bắt đầu phiên làm bài đầu tiên."
                actionLabel="Tạo đề thi ngay"
                onAction={() => setActiveTab("builder")}
              />
            ) : (
              <div className="space-y-2.5">
                {attempts.map((att) => (
                  <div
                    key={att.id}
                    className="flex flex-col gap-3 rounded-[20px] border border-[var(--border-default)] bg-[var(--bg-surface-muted)]/45 p-4 transition-[border-color,background-color] duration-150 hover:border-[var(--border-focus)]/45 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className="h-2.5 w-2.5 shrink-0 rounded-full"
                          style={{ backgroundColor: att.subject_color }}
                        />
                        <span className="truncate text-sm font-semibold text-[var(--text-primary)]">
                          {att.subject_name}
                        </span>
                        <Badge variant="outline">
                          {MODE_LABELS[att.mode] ?? att.mode}
                        </Badge>
                        {att.completed_at ? (
                          <Badge
                            variant={
                              att.score !== null && att.score >= 7
                                ? "success"
                                : "warning"
                            }
                            className="font-mono tabular-nums"
                          >
                            {att.score !== null
                              ? `${att.score.toFixed(2)} / 10`
                              : "Đã nộp"}{" "}
                            ({att.correct_count}/{att.total_count})
                          </Badge>
                        ) : (
                          <Badge variant="warning">Đang làm dở</Badge>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-3 text-xs text-[var(--text-secondary)]">
                        <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                          <Clock className="h-3.5 w-3.5 text-[var(--text-muted)]" />
                          {formatDurationClock(att.time_spent_sec)}
                        </span>
                        <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                          <Calendar className="h-3.5 w-3.5 text-[var(--text-muted)]" />
                          {formatAttemptDate(att.completed_at ?? att.started_at)}
                        </span>
                      </div>
                    </div>

                    <Link
                      href={`/cbt/session/${att.id}`}
                      prefetch={false}
                      className="inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-full border border-[var(--border-default)] bg-[var(--bg-surface)] px-4 text-xs font-medium text-[var(--text-primary)] transition-[background-color,border-color] duration-150 hover:bg-[var(--bg-surface-muted)]"
                    >
                      <Play className="h-3.5 w-3.5 text-[var(--brand-primary)]" />
                      <span>
                        {att.completed_at ? "Xem lại bài làm" : "Tiếp tục làm"}
                      </span>
                    </Link>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </TabsContent>
    </Tabs>
  );
}
