"use client";

import * as React from "react";
import {
  AlertTriangle,
  BookMarked,
  ChevronDown,
  ChevronUp,
  Eraser,
  FileText,
  Lock,
  Search,
  Send,
  Sparkles,
} from "lucide-react";
import {
  ChecklistGraderView,
  type EssayGradeResult,
} from "@/components/essay/checklist-grader-view";
import { EmptyState } from "@/components/shared/empty-state";
import { KatexRenderer } from "@/components/shared/katex-renderer";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { InfoTooltip } from "@/components/ui/info-tooltip";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";

export interface EssaySubjectOption {
  id: string;
  name: string;
  code: string | null;
  color: string;
}

export interface EssayChecklistItemDTO {
  id: string;
  key_concept: string;
  point_weight: number;
  source_chunk_id: string;
  source_page: number;
}

export interface EssayChunkSourceMeta {
  document_id: string;
  document_title: string;
  heading_path: string | null;
  page_number: number;
}

export interface EssayStudyItemDTO {
  id: string;
  subject_id: string;
  subject_name: string;
  subject_color: string;
  document_id: string | null;
  topic_tag: string;
  difficulty_level: number;
  is_verified: boolean;
  prompt_markdown: string;
  model_answer_markdown: string;
  rubric_checklist: EssayChecklistItemDTO[];
  fsrs_state: "new" | "learning" | "review" | "relearning";
  fsrs_lapses: number;
  fsrs_consecutive_again: number;
  chunk_sources: Record<string, EssayChunkSourceMeta>;
  created_at: string;
}

export interface EssayPracticePaneProps {
  subjects: EssaySubjectOption[];
  initialEssays: EssayStudyItemDTO[];
}

const DRAFT_STORAGE_PREFIX = "kpractice:essay_draft:";

const DIFFICULTY_LABELS: Record<number, string> = {
  1: "Cơ bản",
  2: "Trung bình",
  3: "Nâng cao",
};

const FSRS_STATE_BADGE: Record<
  EssayStudyItemDTO["fsrs_state"],
  { label: string; variant: "info" | "warning" | "success" | "danger" }
> = {
  new: { label: "Mới", variant: "info" },
  learning: { label: "Đang học", variant: "warning" },
  review: { label: "Ôn tập", variant: "success" },
  relearning: { label: "Học lại", variant: "danger" },
};

export function EssayPracticePane({
  subjects,
  initialEssays,
}: EssayPracticePaneProps) {
  const { toast } = useToast();
  const [essays, setEssays] = React.useState<EssayStudyItemDTO[]>(initialEssays);
  const [selectedSubjectId, setSelectedSubjectId] =
    React.useState<string>("all");
  const [searchQuery, setSearchQuery] = React.useState("");
  const [selectedEssayId, setSelectedEssayId] = React.useState<string>(
    initialEssays[0]?.id ?? ""
  );

  // Answer editor + draft state
  const [answerText, setAnswerText] = React.useState("");
  const [draftSavedAt, setDraftSavedAt] = React.useState<string | null>(null);
  const [showRubricHint, setShowRubricHint] = React.useState(false);
  const startTimeRef = React.useRef<number>(0);

  // Grading state
  const [grading, setGrading] = React.useState(false);
  const [gradeError, setGradeError] = React.useState<string | null>(null);
  const [gradeResultsById, setGradeResultsById] = React.useState<
    Record<
      string,
      { result: EssayGradeResult; durationMs: number; gradedAt: number }
    >
  >({});

  // Generate dialog state
  const [genOpen, setGenOpen] = React.useState(false);
  const [genSubjectId, setGenSubjectId] = React.useState<string>(
    subjects[0]?.id ?? ""
  );
  const [genTopicQuery, setGenTopicQuery] = React.useState("");
  const [genCount, setGenCount] = React.useState<number>(2);
  const [generating, setGenerating] = React.useState(false);
  const [genError, setGenError] = React.useState<string | null>(null);

  const filteredEssays = React.useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return essays.filter((item) => {
      if (
        selectedSubjectId !== "all" &&
        item.subject_id !== selectedSubjectId
      ) {
        return false;
      }
      if (!q) return true;
      return (
        item.prompt_markdown.toLowerCase().includes(q) ||
        item.topic_tag.toLowerCase().includes(q) ||
        item.subject_name.toLowerCase().includes(q)
      );
    });
  }, [essays, selectedSubjectId, searchQuery]);

  const selectedEssay = React.useMemo(
    () =>
      filteredEssays.find((item) => item.id === selectedEssayId) ??
      filteredEssays[0] ??
      null,
    [filteredEssays, selectedEssayId]
  );

  const selectedEssayKey = selectedEssay?.id ?? "";

  // Load draft from localStorage and reset timer when switching selected essay
  React.useEffect(() => {
    startTimeRef.current = Date.now();
    const timer = window.setTimeout(() => {
      setGradeError(null);
      setShowRubricHint(false);

      if (!selectedEssayKey) {
        setAnswerText("");
        setDraftSavedAt(null);
        return;
      }

      try {
        const saved = window.localStorage.getItem(
          `${DRAFT_STORAGE_PREFIX}${selectedEssayKey}`
        );
        setAnswerText(saved ?? "");
        setDraftSavedAt(saved ? "Đã khôi phục bản nháp" : null);
      } catch {
        setAnswerText("");
        setDraftSavedAt(null);
      }
    }, 0);

    return () => window.clearTimeout(timer);
  }, [selectedEssayKey]);

  // Auto-save draft to localStorage
  React.useEffect(() => {
    if (!selectedEssay) return;

    const timer = window.setTimeout(() => {
      try {
        const key = `${DRAFT_STORAGE_PREFIX}${selectedEssay.id}`;
        if (answerText.trim()) {
          window.localStorage.setItem(key, answerText);
          setDraftSavedAt(
            `Đã lưu nháp lúc ${new Date().toLocaleTimeString("vi-VN")}`
          );
        } else {
          window.localStorage.removeItem(key);
          setDraftSavedAt(null);
        }
      } catch {
        // Ignore storage quota errors
      }
    }, 350);

    return () => window.clearTimeout(timer);
  }, [answerText, selectedEssay]);

  const handleClearDraft = () => {
    if (!selectedEssay) return;
    setAnswerText("");
    setDraftSavedAt(null);
    try {
      window.localStorage.removeItem(
        `${DRAFT_STORAGE_PREFIX}${selectedEssay.id}`
      );
    } catch {
      // Ignore storage error
    }
  };

  const handleGenerateEssays = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!genSubjectId) {
      setGenError("Vui lòng chọn môn học.");
      return;
    }
    if (genTopicQuery.trim().length < 2) {
      setGenError("Chủ đề cần sinh đề phải có ít nhất 2 ký tự.");
      return;
    }

    setGenerating(true);
    setGenError(null);

    try {
      const res = await fetch("/api/essay/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          subject_id: genSubjectId,
          topic_query: genTopicQuery.trim(),
          count: genCount,
        }),
      });

      const json = (await res.json()) as {
        data?: {
          items: Array<{
            id: string;
            subject_id: string;
            subject_name: string;
            document_id: string | null;
            topic_tag: string;
            difficulty_level: number;
            is_verified: boolean;
            content_json: {
              prompt_markdown: string;
              model_answer_markdown: string;
              rubric_checklist: EssayChecklistItemDTO[];
            };
            fsrs_state: "new" | "learning" | "review" | "relearning";
            fsrs_lapses: number;
            fsrs_consecutive_again: number;
            chunk_sources: Record<string, EssayChunkSourceMeta>;
            created_at: string;
          }>;
        };
        error?: { message?: string };
      };

      if (!res.ok || !json.data) {
        const msg =
          json.error?.message ?? "Không thể sinh câu tự luận từ giáo trình.";
        setGenError(msg);
        toast.error("Không thể sinh đề tự luận", msg);
        return;
      }

      const subjectObj = subjects.find((s) => s.id === genSubjectId);
      const createdDtos: EssayStudyItemDTO[] = json.data.items.map((item) => ({
        id: item.id,
        subject_id: item.subject_id,
        subject_name: item.subject_name || subjectObj?.name || "Môn học",
        subject_color: subjectObj?.color ?? "#2563EB",
        document_id: item.document_id,
        topic_tag: item.topic_tag,
        difficulty_level: item.difficulty_level,
        is_verified: item.is_verified,
        prompt_markdown: item.content_json.prompt_markdown,
        model_answer_markdown: item.content_json.model_answer_markdown,
        rubric_checklist: item.content_json.rubric_checklist ?? [],
        fsrs_state: item.fsrs_state,
        fsrs_lapses: item.fsrs_lapses,
        fsrs_consecutive_again: item.fsrs_consecutive_again,
        chunk_sources: item.chunk_sources ?? {},
        created_at: item.created_at,
      }));

      setEssays((prev) => [...createdDtos, ...prev]);
      if (createdDtos[0]) {
        setSelectedSubjectId("all");
        setSelectedEssayId(createdDtos[0].id);
      }
      setGenOpen(false);
      setGenTopicQuery("");
      toast.success(`Đã sinh ${createdDtos.length} câu tự luận từ giáo trình`);
    } catch {
      const msg = "Lỗi kết nối khi sinh đề tự luận.";
      setGenError(msg);
      toast.error("Mất kết nối máy chủ", msg);
    } finally {
      setGenerating(false);
    }
  };

  const handleGradeEssay = async () => {
    if (!selectedEssay) return;
    const trimmed = answerText.trim();
    if (!trimmed) {
      setGradeError("Vui lòng nhập bài làm trước khi gửi chấm điểm.");
      return;
    }

    const durationMs = Math.max(0, Date.now() - startTimeRef.current);
    setGrading(true);
    setGradeError(null);

    try {
      const res = await fetch("/api/essay/grade", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          study_item_id: selectedEssay.id,
          student_answer: trimmed,
          duration_ms: durationMs,
        }),
      });

      const json = (await res.json()) as {
        data?: EssayGradeResult;
        error?: { message?: string };
      };

      if (!res.ok || !json.data) {
        const msg =
          json.error?.message ?? "Không thể chấm bài tự luận lúc này.";
        setGradeError(msg);
        toast.error("Chưa chấm được bài", msg);
        return;
      }

      setGradeResultsById((prev) => ({
        ...prev,
        [selectedEssay.id]: {
          result: json.data!,
          durationMs,
          gradedAt: Date.now(),
        },
      }));
      toast.success(`Đã chấm xong (${json.data.total_score_pct}%)`);
    } catch {
      const msg = "Lỗi kết nối máy chủ khi chấm bài tự luận.";
      setGradeError(msg);
      toast.error("Mất kết nối máy chủ", msg);
    } finally {
      setGrading(false);
    }
  };

  const selectedGradeEntry = selectedEssay
    ? gradeResultsById[selectedEssay.id]
    : undefined;

  if (subjects.length === 0) {
    return (
      <div className="space-y-6">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">
              Luyện Tự luận từ tài liệu
            </h1>
            <InfoTooltip
              title="Cơ chế RAG & Chấm Checklist"
              content="Hệ thống dùng tìm kiếm ngữ nghĩa Hybrid Search (FTS + Vector RRF) để trích đoạn giáo trình gốc, chấm 3 mức độ theo bằng chứng (không suy diễn) và áp dụng Cổng Feynman + lịch FSRS cho câu sai nhiều lần."
            />
          </div>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Sinh đề tự luận từ tài liệu đã nạp và chấm điểm theo từng ý kèm dẫn
            chứng trang nguồn.
          </p>
        </div>

        <EmptyState
          title="Chưa có môn học nào"
          description="Hãy tạo ít nhất một môn học và nạp tài liệu giáo trình để bắt đầu luyện tập tự luận."
          actionLabel="Quản lý Môn học"
          actionHref="/subjects"
        />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">
              Luyện Tự luận từ tài liệu
            </h1>
            <InfoTooltip
              title="Cơ chế RAG & Chấm Checklist"
              content="Hệ thống dùng tìm kiếm ngữ nghĩa Hybrid Search (FTS + Vector RRF) từ tài liệu đã nạp, chấm Analytic Checklist 3 mức có kiểm chứng trích dẫn và quản lý lịch ôn bằng FSRS + Cổng Feynman."
            />
          </div>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Chấm phân tích 3 mức độ bám sát bài làm và liên kết trực tiếp tới
            đoạn tài liệu gốc.
          </p>
        </div>

        <Button
          type="button"
          onClick={() => {
            setGenError(null);
            if (!genSubjectId && subjects[0]) {
              setGenSubjectId(subjects[0].id);
            }
            setGenOpen(true);
          }}
          className="shrink-0"
        >
          <Sparkles className="h-4 w-4" />
          Sinh đề từ giáo trình
        </Button>
      </div>

      {/* Filters Toolbar */}
      <Card>
        <CardContent className="grid grid-cols-1 gap-3 p-4 md:grid-cols-12">
          <div className="md:col-span-4">
            <Select
              aria-label="Lọc theo môn học"
              value={selectedSubjectId}
              onChange={(e) => setSelectedSubjectId(e.target.value)}
            >
              <option value="all">Tất cả môn học ({essays.length} câu)</option>
              {subjects.map((subj) => (
                <option key={subj.id} value={subj.id}>
                  {subj.code ? `[${subj.code}] ` : ""}
                  {subj.name}
                </option>
              ))}
            </Select>
          </div>

          <div className="relative md:col-span-8">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
            <Input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Tìm theo chủ đề hoặc nội dung câu hỏi tự luận..."
              className="pl-10"
            />
          </div>
        </CardContent>
      </Card>

      {filteredEssays.length === 0 ? (
        <EmptyState
          title="Chưa có câu hỏi tự luận phù hợp"
          description="Bạn có thể bấm 'Sinh đề từ giáo trình' để AI tạo bộ câu hỏi tự luận kèm Checklist từ tài liệu đã nạp."
          icon={<FileText className="h-6 w-6" />}
          actionLabel="Sinh đề từ giáo trình"
          onAction={() => setGenOpen(true)}
        />
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Left Column: Essay Bank List */}
          <aside className="min-w-0 space-y-2.5 lg:col-span-4">
            <div className="flex items-center justify-between px-1">
              <span className="text-xs font-semibold uppercase tracking-wide text-[var(--text-secondary)]">
                Danh sách câu tự luận (
                <span className="font-mono tabular-nums">
                  {filteredEssays.length}
                </span>
                )
              </span>
            </div>

            <div className="max-h-[70vh] space-y-2.5 overflow-y-auto pr-0.5">
              {filteredEssays.map((item) => {
                const isSelected = item.id === selectedEssay?.id;
                const stateMeta = FSRS_STATE_BADGE[item.fsrs_state];
                const isLeech =
                  item.fsrs_lapses >= 2 || item.fsrs_consecutive_again >= 2;

                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setSelectedEssayId(item.id)}
                    className={cn(
                      "w-full rounded-[20px] border p-4 text-left transition-[background-color,border-color,box-shadow] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)]",
                      isSelected
                        ? "border-[var(--brand-primary)] bg-[var(--brand-primary)]/10 shadow-[var(--shadow-bento-card)]"
                        : "border-[var(--border-default)] bg-[var(--bg-surface)] hover:border-[var(--border-focus)]/40 hover:bg-[var(--bg-surface-muted)]/60"
                    )}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <span className="flex min-w-0 items-center gap-1.5 text-xs font-medium text-[var(--text-secondary)]">
                        <span
                          className="h-2 w-2 shrink-0 rounded-full"
                          style={{ backgroundColor: item.subject_color }}
                        />
                        <span className="truncate">{item.subject_name}</span>
                      </span>

                      <div className="flex items-center gap-1">
                        {isLeech && (
                          <Badge variant="warning" className="gap-1 text-[10px]">
                            <Lock className="h-2.5 w-2.5" />
                            Hay sai
                          </Badge>
                        )}
                        <Badge
                          variant={stateMeta.variant}
                          className="text-[10px]"
                        >
                          {stateMeta.label}
                        </Badge>
                      </div>
                    </div>

                    <p className="mt-2 line-clamp-2 text-sm font-medium text-[var(--text-primary)]">
                      {item.prompt_markdown}
                    </p>

                    <div className="mt-2.5 flex flex-wrap items-center gap-2 text-[11px] text-[var(--text-muted)]">
                      <Badge
                        variant="outline"
                        title={item.topic_tag}
                        className="max-w-[180px] truncate text-[10px]"
                      >
                        {item.topic_tag}
                      </Badge>
                      <span>
                        {DIFFICULTY_LABELS[item.difficulty_level] ?? "Trung bình"}
                      </span>
                      <span className="font-mono">
                        {item.rubric_checklist.length} ý checklist
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </aside>

          {/* Right Column: Practice Editor & Checklist Grader */}
          <section className="min-w-0 space-y-4 lg:col-span-8">
            {selectedEssay && (
              <>
                <Card>
                  <CardHeader className="pb-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge
                          variant="outline"
                          title={selectedEssay.topic_tag}
                          className="max-w-[260px] truncate sm:max-w-md"
                        >
                          {selectedEssay.topic_tag}
                        </Badge>
                        <Badge variant="secondary">
                          {DIFFICULTY_LABELS[selectedEssay.difficulty_level] ??
                            "Trung bình"}
                        </Badge>
                        {(selectedEssay.fsrs_lapses >= 2 ||
                          selectedEssay.fsrs_consecutive_again >= 2) && (
                          <Badge variant="warning" className="gap-1">
                            <Lock className="h-3 w-3" />
                            Câu hay quên (sai {selectedEssay.fsrs_lapses} lần)
                          </Badge>
                        )}
                      </div>

                      <span className="rounded-full bg-[var(--bg-surface-muted)] px-2.5 py-0.5 font-mono text-xs text-[var(--text-secondary)] tabular-nums">
                        {selectedEssay.rubric_checklist.length} tiêu chí
                      </span>
                    </div>

                    <CardTitle className="pt-2 text-base font-semibold leading-relaxed">
                      <div className="min-w-0 overflow-x-auto">
                        <KatexRenderer content={selectedEssay.prompt_markdown} />
                      </div>
                    </CardTitle>
                  </CardHeader>

                  <CardContent className="space-y-4">
                    {/* Optional Rubric Structure Preview (without answer reveal) */}
                    <div className="rounded-[18px] border border-[var(--border-default)] bg-[var(--bg-surface-muted)]/45">
                      <button
                        type="button"
                        onClick={() => setShowRubricHint((prev) => !prev)}
                        className="flex w-full items-center justify-between px-3 py-2 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                      >
                        <span className="flex items-center gap-1.5">
                          <BookMarked className="h-3.5 w-3.5 text-[var(--brand-primary)]" />
                          Phạm vi nguồn dẫn chứng (
                          {selectedEssay.rubric_checklist.length} ý)
                        </span>
                        {showRubricHint ? (
                          <ChevronUp className="h-4 w-4" />
                        ) : (
                          <ChevronDown className="h-4 w-4" />
                        )}
                      </button>

                      {showRubricHint && (
                        <div className="space-y-1.5 border-t border-[var(--border-default)] px-3 py-2.5 text-xs text-[var(--text-secondary)]">
                          {selectedEssay.rubric_checklist.map((chk, idx) => (
                            <div
                              key={chk.id}
                              className="flex items-center justify-between gap-2"
                            >
                              <span>
                                Tiêu chí {idx + 1} (
                                {Math.round(chk.point_weight * 100)}%)
                              </span>
                              <span className="font-mono text-[11px] text-[var(--text-muted)]">
                                Trang {chk.source_page}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Answer Editor */}
                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <Label htmlFor="essay-answer-editor">
                          Bài làm của bạn
                        </Label>
                        <div className="flex items-center gap-2">
                          {draftSavedAt && (
                            <span className="text-[11px] text-[var(--text-muted)]">
                              {draftSavedAt}
                            </span>
                          )}
                          {answerText.trim().length > 0 && (
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              onClick={handleClearDraft}
                              className="h-7 px-2 text-xs text-[var(--text-secondary)]"
                            >
                              <Eraser className="h-3.5 w-3.5" />
                              Xóa nháp
                            </Button>
                          )}
                        </div>
                      </div>

                      <Textarea
                        id="essay-answer-editor"
                        value={answerText}
                        onChange={(e) => setAnswerText(e.target.value)}
                        rows={8}
                        placeholder="Nhập câu trả lời đầy đủ hoặc dàn ý chi tiết các khái niệm, công thức và ví dụ minh họa..."
                        disabled={grading}
                        className="leading-relaxed"
                      />

                      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                        <span className="font-mono text-xs text-[var(--text-muted)]">
                          {answerText.trim().length} ký tự (tự động lưu nháp trên
                          trình duyệt)
                        </span>

                        <Button
                          type="button"
                          loading={grading}
                          loadingText="Đang chấm Checklist..."
                          disabled={!answerText.trim()}
                          onClick={() => void handleGradeEssay()}
                        >
                          <Send className="h-4 w-4" />
                          <span>Chấm bài theo Checklist</span>
                        </Button>
                      </div>
                    </div>

                    {gradeError && (
                      <Alert variant="danger">
                        <div className="flex items-start gap-2">
                          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                          <div className="space-y-1">
                            <AlertTitle className="text-xs">
                              Không thể chấm bài
                            </AlertTitle>
                            <AlertDescription className="text-xs">
                              {gradeError}
                            </AlertDescription>
                          </div>
                        </div>
                      </Alert>
                    )}
                  </CardContent>
                </Card>

                {selectedGradeEntry && (
                  <ChecklistGraderView
                    key={`${selectedEssay.id}:${selectedGradeEntry.gradedAt}`}
                    gradeResult={selectedGradeEntry.result}
                    studentAnswer={answerText}
                    promptMarkdown={selectedEssay.prompt_markdown}
                    durationMs={selectedGradeEntry.durationMs}
                    onFsrsUpdated={(review) => {
                      setEssays((prev) =>
                        prev.map((item) =>
                          item.id === selectedEssay.id
                            ? {
                                ...item,
                                fsrs_state: review.card.state,
                                fsrs_lapses: review.card.lapses,
                              }
                            : item
                        )
                      );
                    }}
                  />
                )}
              </>
            )}
          </section>
        </div>
      )}

      {/* Generate Essay Questions Dialog */}
      <Dialog open={genOpen} onOpenChange={setGenOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base">
              <Sparkles className="h-5 w-5 text-[var(--brand-primary)]" />
              Sinh đề tự luận từ tài liệu
            </DialogTitle>
            <DialogDescription>
              Hệ thống tìm các đoạn kiến thức phù hợp nhất từ tài liệu đã nạp và
              gắn số trang gốc cho từng ý chấm điểm.
            </DialogDescription>
          </DialogHeader>

          <form
            onSubmit={(e) => void handleGenerateEssays(e)}
            className="space-y-4 py-2"
          >
            <div className="space-y-1.5">
              <Label htmlFor="gen-subject">Môn học</Label>
              <Select
                id="gen-subject"
                value={genSubjectId}
                onChange={(e) => setGenSubjectId(e.target.value)}
                disabled={generating}
              >
                {subjects.map((subj) => (
                  <option key={subj.id} value={subj.id}>
                    {subj.code ? `[${subj.code}] ` : ""}
                    {subj.name}
                  </option>
                ))}
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="gen-topic">Chủ đề trọng tâm</Label>
              <Input
                id="gen-topic"
                value={genTopicQuery}
                onChange={(e) => setGenTopicQuery(e.target.value)}
                placeholder="Ví dụ: Tính chất ACID trong giao dịch chuyển khoản"
                disabled={generating}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="gen-count">Số lượng câu cần sinh (1–5)</Label>
              <Select
                id="gen-count"
                value={String(genCount)}
                onChange={(e) => setGenCount(Number(e.target.value))}
                disabled={generating}
              >
                {[1, 2, 3, 4, 5].map((num) => (
                  <option key={num} value={num}>
                    {num} câu tự luận
                  </option>
                ))}
              </Select>
            </div>

            {genError && (
              <Alert variant="danger">
                <div className="flex items-start gap-2">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                  <AlertDescription className="text-xs">
                    {genError}
                  </AlertDescription>
                </div>
              </Alert>
            )}

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setGenOpen(false)}
                disabled={generating}
              >
                Hủy
              </Button>
              <Button
                type="submit"
                loading={generating}
                loadingText="Đang truy hồi & Sinh đề..."
              >
                <Sparkles className="h-4 w-4" />
                <span>Sinh đề ngay</span>
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
