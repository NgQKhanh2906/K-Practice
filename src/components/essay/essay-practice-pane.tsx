"use client";

import * as React from "react";
import {
  AlertTriangle,
  BookMarked,
  BookOpenCheck,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Eraser,
  Eye,
  EyeOff,
  FilePlus2,
  FileText,
  Lightbulb,
  List,
  PenLine,
  Pin,
  PinOff,
  Search,
  Send,
  X,
} from "lucide-react";
import {
  ChecklistGraderView,
  type EssayGradeResult,
} from "@/components/essay/checklist-grader-view";
import { EssayTutorPanel } from "@/components/essay/essay-tutor-panel";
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
import type { EssaySourceOrigin } from "@/lib/db/schema";
import {
  compareEssayItems,
  getPointTierLabel,
  getSourceOriginLabel,
  type PointTierFilterValue,
} from "@/lib/essay/helpers";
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
  point_tier?: 1 | 2 | 3 | 4 | null;
  question_code?: string | null;
  source_origin?: EssaySourceOrigin | null;
  chapter?: string | null;
  key_takeaways?: string[];
  source_page?: number | null;
  card_id?: string | null;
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

type PracticeMode = "study" | "write";

const DRAFT_STORAGE_PREFIX = "kpractice:essay_draft:";
const ALWAYS_SHOW_ANSWER_KEY = "kpractice:essay_always_show_answer";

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

const POINT_TIER_BADGE_CLASS: Record<number, string> = {
  1: "border-[var(--brand-meadow)]/40 bg-[var(--bg-surface-meadow)] text-[#166534]",
  2: "border-[var(--brand-sky)]/40 bg-[#D7ECFA] text-[#075985]",
  3: "border-[var(--brand-sun)]/45 bg-[var(--bg-surface-sun)] text-[#9A5B06]",
  4: "border-[var(--brand-coral)]/45 bg-[#FFE4E6] text-[#9F1239]",
};

const SELF_FSRS_BUTTONS: Array<{
  rating: 1 | 2 | 3 | 4;
  label: string;
  hint: string;
  className: string;
}> = [
  {
    rating: 1,
    label: "Again (Quên)",
    hint: "Ôn lại ngay",
    className:
      "border-[var(--status-danger)]/40 text-[var(--status-danger)] hover:bg-[var(--status-danger-bg)]",
  },
  {
    rating: 2,
    label: "Hard (Khó)",
    hint: "Nhắc sớm",
    className:
      "border-[var(--status-warning)]/40 text-[var(--status-warning)] hover:bg-[var(--status-warning-bg)]",
  },
  {
    rating: 3,
    label: "Good (Tốt)",
    hint: "Nhớ ổn",
    className:
      "border-[var(--brand-primary)]/40 text-[var(--brand-primary)] hover:bg-[var(--brand-primary)]/10",
  },
  {
    rating: 4,
    label: "Easy (Dễ)",
    hint: "Thuộc chắc",
    className:
      "border-[var(--status-success)]/40 text-[var(--status-success)] hover:bg-[var(--status-success-bg)]",
  },
];

export function EssayPracticePane({
  subjects,
  initialEssays,
}: EssayPracticePaneProps) {
  const { toast } = useToast();
  const [essays, setEssays] = React.useState<EssayStudyItemDTO[]>(initialEssays);
  const [selectedSubjectId, setSelectedSubjectId] =
    React.useState<string>("all");
  const [selectedTier, setSelectedTier] =
    React.useState<PointTierFilterValue>("all");
  const [selectedChapter, setSelectedChapter] = React.useState<string>("all");
  const [searchQuery, setSearchQuery] = React.useState("");
  const [selectedEssayId, setSelectedEssayId] = React.useState<string>(
    initialEssays[0]?.id ?? ""
  );
  const [questionPickerOpen, setQuestionPickerOpen] = React.useState(false);
  const [pickerPinned, setPickerPinned] = React.useState(false);
  const activeItemRef = React.useRef<HTMLButtonElement | null>(null);

  // Study vs Write mode
  const [practiceMode, setPracticeMode] = React.useState<PracticeMode>("study");
  const [alwaysShowAnswer, setAlwaysShowAnswer] = React.useState(false);
  const [revealedIds, setRevealedIds] = React.useState<Record<string, boolean>>(
    {}
  );
  const [showStudyRubric, setShowStudyRubric] = React.useState(false);
  const [submittingSelfRating, setSubmittingSelfRating] = React.useState<
    1 | 2 | 3 | 4 | null
  >(null);
  const [selfReviewSavedMap, setSelfReviewSavedMap] = React.useState<
    Record<string, { scheduledDays: number; state: string }>
  >({});

  // Answer editor + draft state (Write & AI Grade mode)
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

  React.useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        const savedPref = window.localStorage.getItem(ALWAYS_SHOW_ANSWER_KEY);
        if (savedPref === "true") {
          setAlwaysShowAnswer(true);
        }
      } catch {
        // Ignore storage error
      }
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  React.useEffect(() => {
    if (!questionPickerOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setQuestionPickerOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    const frameId = window.requestAnimationFrame(() => {
      activeItemRef.current?.scrollIntoView({ block: "nearest" });
    });
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.cancelAnimationFrame(frameId);
    };
  }, [questionPickerOpen]);

  const handleToggleAlwaysShow = () => {
    setAlwaysShowAnswer((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(ALWAYS_SHOW_ANSWER_KEY, String(next));
      } catch {
        // Ignore storage error
      }
      return next;
    });
  };

  const subjectScopedEssays = React.useMemo(() => {
    return essays.filter((item) =>
      selectedSubjectId === "all" ? true : item.subject_id === selectedSubjectId
    );
  }, [essays, selectedSubjectId]);

  const tierStats = React.useMemo(() => {
    const counts = {
      all: subjectScopedEssays.length,
      "1": 0,
      "2": 0,
      "3": 0,
      "4": 0,
      word: 0,
    };
    for (const item of subjectScopedEssays) {
      if (item.point_tier === 1) counts["1"] += 1;
      else if (item.point_tier === 2) counts["2"] += 1;
      else if (item.point_tier === 3) counts["3"] += 1;
      else if (item.point_tier === 4) counts["4"] += 1;
      if (item.source_origin === "word") counts.word += 1;
    }
    const hasPointTiers =
      counts["1"] > 0 ||
      counts["2"] > 0 ||
      counts["3"] > 0 ||
      counts["4"] > 0 ||
      counts.word > 0;
    return { counts, hasPointTiers };
  }, [subjectScopedEssays]);

  const chapterOptions = React.useMemo(() => {
    const set = new Set<string>();
    for (const item of subjectScopedEssays) {
      const ch = item.chapter?.trim();
      if (ch) set.add(ch);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, "vi"));
  }, [subjectScopedEssays]);

  const filteredEssays = React.useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = subjectScopedEssays.filter((item) => {
      if (selectedTier === "word") {
        if (item.source_origin !== "word") return false;
      } else if (selectedTier !== "all") {
        if (String(item.point_tier ?? "") !== selectedTier) return false;
      }

      if (selectedChapter !== "all") {
        if ((item.chapter ?? "") !== selectedChapter) return false;
      }

      if (!q) return true;
      return (
        item.prompt_markdown.toLowerCase().includes(q) ||
        item.topic_tag.toLowerCase().includes(q) ||
        item.subject_name.toLowerCase().includes(q) ||
        (item.question_code ?? "").toLowerCase().includes(q) ||
        (item.chapter ?? "").toLowerCase().includes(q)
      );
    });

    return [...list].sort(compareEssayItems);
  }, [subjectScopedEssays, selectedTier, selectedChapter, searchQuery]);

  const selectedEssay = React.useMemo(
    () =>
      filteredEssays.find((item) => item.id === selectedEssayId) ??
      filteredEssays[0] ??
      null,
    [filteredEssays, selectedEssayId]
  );

  const selectedIndex = React.useMemo(
    () =>
      selectedEssay
        ? filteredEssays.findIndex((item) => item.id === selectedEssay.id)
        : -1,
    [filteredEssays, selectedEssay]
  );

  const selectedEssayKey = selectedEssay?.id ?? "";

  // Load draft from localStorage and reset timer when switching selected essay
  React.useEffect(() => {
    startTimeRef.current = Date.now();
    const timer = window.setTimeout(() => {
      setGradeError(null);
      setShowRubricHint(false);
      setShowStudyRubric(false);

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

  const handleSelfFsrsReview = React.useCallback(
    async (rating: 1 | 2 | 3 | 4) => {
      if (!selectedEssay || !selectedEssay.card_id || submittingSelfRating) {
        return;
      }

      setSubmittingSelfRating(rating);
      const durationMs = Math.max(0, Date.now() - startTimeRef.current);

      try {
        const res = await fetch("/api/fsrs/review", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            card_id: selectedEssay.card_id,
            rating,
            duration_ms: durationMs,
          }),
        });

        const payload = (await res.json()) as {
          data?: {
            card: {
              id: string;
              state: "new" | "learning" | "review" | "relearning";
              scheduled_days: number;
              lapses: number;
            };
          };
          error?: { message?: string };
        };

        if (!res.ok || !payload.data) {
          toast.error(
            "Không lưu được đánh giá FSRS",
            payload.error?.message ?? "Vui lòng thử lại."
          );
          return;
        }

        const updatedCard = payload.data.card;
        setEssays((prev) =>
          prev.map((item) =>
            item.id === selectedEssay.id
              ? {
                  ...item,
                  fsrs_state: updatedCard.state,
                  fsrs_lapses: updatedCard.lapses,
                }
              : item
          )
        );
        setSelfReviewSavedMap((prev) => ({
          ...prev,
          [selectedEssay.id]: {
            scheduledDays: updatedCard.scheduled_days,
            state: updatedCard.state,
          },
        }));

        toast.success(
          updatedCard.scheduled_days > 0
            ? `Đã lập lịch ôn lại sau ${updatedCard.scheduled_days} ngày`
            : "Đã ghi nhận lượt ôn tập ngay trong phiên"
        );
      } catch {
        toast.error("Mất kết nối", "Không thể cập nhật tiến độ FSRS.");
      } finally {
        setSubmittingSelfRating(null);
      }
    },
    [selectedEssay, submittingSelfRating, toast]
  );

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
        setSelectedTier("all");
        setSelectedChapter("all");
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

      const rawText = await res.text();
      let json: {
        data?: EssayGradeResult;
        error?: { message?: string };
      } = {};
      try {
        json = JSON.parse(rawText) as typeof json;
      } catch {
        // Non-JSON response body
      }

      if (!res.ok || !json.data) {
        const msg =
          json.error?.message ??
          `Không thể chấm bài tự luận lúc này (HTTP ${res.status}).`;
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

  const isAnswerVisible =
    Boolean(selectedEssay) &&
    (alwaysShowAnswer || Boolean(revealedIds[selectedEssay!.id]));

  if (subjects.length === 0) {
    return (
      <div className="space-y-6">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">
              Luyện Tự luận từ tài liệu
            </h1>
            <InfoTooltip
              title="Cơ chế Học Hỏi-Đáp & Chấm Checklist"
              content="Hỗ trợ ôn tập trực quan theo mức điểm (bảng, sơ đồ, code, từ khóa nổi bật) và chấm bài tự luận bằng AI theo bằng chứng giáo trình."
            />
          </div>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Học trực quan theo câu hỏi - đáp án chuẩn hoặc tự viết và chấm điểm
            Checklist.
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
              Luyện Tự luận & Hỏi - Đáp trực quan
            </h1>
            <InfoTooltip
              title="Học Tự luận trực quan & Chấm Checklist"
              content="Chuyển đổi linh hoạt giữa chế độ Học Hỏi-Đáp trực quan (lọc theo mức điểm 1-4đ, bảng, sơ đồ SVG/Mermaid, code, từ khóa nổi bật) và chế độ Tự viết & Chấm AI Checklist."
            />
          </div>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Ôn tập câu hỏi phân theo mức điểm với đáp án trực quan (bảng, sơ đồ,
            code, từ khóa ăn điểm) hoặc tự làm bài chấm AI.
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
          <FilePlus2 className="h-4 w-4" />
          Sinh đề từ giáo trình
        </Button>
      </div>

      {/* Filters Toolbar */}
      <Card>
        <CardContent className="space-y-3 p-4">
          <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
            <div className="md:col-span-4">
              <Select
                aria-label="Lọc theo môn học"
                value={selectedSubjectId}
                onChange={(e) => {
                  setSelectedSubjectId(e.target.value);
                  setSelectedTier("all");
                  setSelectedChapter("all");
                }}
              >
                <option value="all">Tất cả môn học ({essays.length} câu)</option>
                {subjects.map((subj) => {
                  const count = essays.filter(
                    (it) => it.subject_id === subj.id
                  ).length;
                  return (
                    <option key={subj.id} value={subj.id}>
                      {subj.code ? `[${subj.code}] ` : ""}
                      {subj.name} ({count})
                    </option>
                  );
                })}
              </Select>
            </div>

            {chapterOptions.length > 0 && (
              <div className="md:col-span-4">
                <Select
                  aria-label="Lọc theo chương"
                  value={selectedChapter}
                  onChange={(e) => setSelectedChapter(e.target.value)}
                >
                  <option value="all">Tất cả chương / phần</option>
                  {chapterOptions.map((ch) => (
                    <option key={ch} value={ch}>
                      {ch}
                    </option>
                  ))}
                </Select>
              </div>
            )}

            <div
              className={cn(
                "relative",
                chapterOptions.length > 0 ? "md:col-span-4" : "md:col-span-8"
              )}
            >
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
              <Input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Tìm mã câu (1.1, 4.6), chủ đề hoặc từ khóa..."
                className="pl-10"
              />
            </div>
          </div>

          {tierStats.hasPointTiers && (
            <div className="flex flex-wrap items-center gap-2 border-t border-[var(--border-default)]/70 pt-3">
              <span className="text-xs font-semibold text-[var(--text-secondary)]">
                Phân loại điểm số:
              </span>
              {(
                [
                  { key: "all", label: "Tất cả", count: tierStats.counts.all },
                  { key: "1", label: "1 điểm", count: tierStats.counts["1"] },
                  { key: "2", label: "2 điểm", count: tierStats.counts["2"] },
                  { key: "3", label: "3 điểm", count: tierStats.counts["3"] },
                  { key: "4", label: "4 điểm", count: tierStats.counts["4"] },
                  {
                    key: "word",
                    label: "Bổ sung (Word)",
                    count: tierStats.counts.word,
                  },
                ] as Array<{
                  key: PointTierFilterValue;
                  label: string;
                  count: number;
                }>
              )
                .filter((chip) => chip.key === "all" || chip.count > 0)
                .map((chip) => {
                  const active = selectedTier === chip.key;
                  return (
                    <button
                      key={chip.key}
                      type="button"
                      onClick={() => setSelectedTier(chip.key)}
                      className={cn(
                        "inline-flex items-center gap-1.5 rounded-[16px] border px-3 py-1.5 text-xs font-semibold transition-[background-color,border-color,color]",
                        active
                          ? "border-[var(--brand-primary)] bg-[var(--brand-primary)] text-white shadow-xs"
                          : "border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:border-[var(--brand-primary)]/45 hover:bg-[var(--bg-surface-muted)]/60"
                      )}
                    >
                      <span>{chip.label}</span>
                      <span
                        className={cn(
                          "rounded-md px-1.5 py-0.2 font-mono text-[11px] tabular-nums",
                          active
                            ? "bg-white/20 text-white"
                            : "bg-[var(--bg-surface-muted)] text-[var(--text-primary)]"
                        )}
                      >
                        {chip.count}
                      </span>
                    </button>
                  );
                })}
            </div>
          )}
        </CardContent>
      </Card>

      {filteredEssays.length === 0 ? (
        <EmptyState
          title="Chưa có câu hỏi tự luận phù hợp"
          description="Thử xóa bớt bộ lọc mức điểm/chương hoặc bấm 'Sinh đề từ giáo trình' để AI tạo thêm câu hỏi mới."
          icon={<FileText className="h-6 w-6" />}
          actionLabel="Sinh đề từ giáo trình"
          onAction={() => setGenOpen(true)}
        />
      ) : (
        <>
          {/* Full-width Dual-Mode Workspace */}
          <section className="min-w-0 space-y-4">
            {selectedEssay && (
              <>
                {/* Mode Switcher & Prev/Next Bar */}
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-[20px] border border-[var(--border-default)] bg-[var(--bg-surface)] p-2.5 shadow-2xs">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setPracticeMode("study")}
                      className={cn(
                        "inline-flex items-center gap-1.5 rounded-[14px] px-3.5 py-2 text-xs font-semibold transition-[background-color,color]",
                        practiceMode === "study"
                          ? "bg-[var(--brand-primary)] text-white shadow-xs"
                          : "text-[var(--text-secondary)] hover:bg-[var(--bg-surface-muted)]"
                      )}
                    >
                      <BookOpenCheck className="h-4 w-4 shrink-0" />
                      <span>Học Hỏi - Đáp trực quan</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setPracticeMode("write")}
                      className={cn(
                        "inline-flex items-center gap-1.5 rounded-[14px] px-3.5 py-2 text-xs font-semibold transition-[background-color,color]",
                        practiceMode === "write"
                          ? "bg-[var(--brand-primary)] text-white shadow-xs"
                          : "text-[var(--text-secondary)] hover:bg-[var(--bg-surface-muted)]"
                      )}
                    >
                      <PenLine className="h-4 w-4 shrink-0" />
                      <span>Tự viết & Chấm AI</span>
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <Button
                      type="button"
                      size="sm"
                      variant={questionPickerOpen ? "default" : "outline"}
                      onClick={() => setQuestionPickerOpen((prev) => !prev)}
                      aria-expanded={questionPickerOpen}
                      className="h-8 gap-1.5 px-3 text-xs"
                    >
                      <List className="h-3.5 w-3.5 shrink-0" />
                      <span>Danh sách câu hỏi</span>
                      <span
                        className={cn(
                          "rounded-md px-1.5 py-0.5 font-mono text-[11px] tabular-nums",
                          questionPickerOpen
                            ? "bg-white/20 text-white"
                            : "bg-[var(--bg-surface-muted)] text-[var(--text-primary)]"
                        )}
                      >
                        {filteredEssays.length}
                      </span>
                    </Button>

                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={selectedIndex <= 0}
                      onClick={() => {
                        const prev = filteredEssays[selectedIndex - 1];
                        if (prev) setSelectedEssayId(prev.id);
                      }}
                      className="h-8 px-2.5 text-xs"
                    >
                      <ChevronLeft className="h-4 w-4" />
                      Trước
                    </Button>
                    <span className="px-1.5 font-mono text-xs font-semibold text-[var(--text-secondary)] tabular-nums">
                      {selectedIndex + 1}/{filteredEssays.length}
                    </span>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={
                        selectedIndex < 0 ||
                        selectedIndex >= filteredEssays.length - 1
                      }
                      onClick={() => {
                        const next = filteredEssays[selectedIndex + 1];
                        if (next) setSelectedEssayId(next.id);
                      }}
                      className="h-8 px-2.5 text-xs"
                    >
                      Sau
                      <ChevronRight className="h-4 w-4" />
                    </Button>
                  </div>
                </div>

                {/* Question Card */}
                <Card>
                  <CardHeader className="pb-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                        {selectedEssay.question_code && (
                          <span className="rounded-lg bg-[var(--brand-primary)]/12 px-2.5 py-0.5 font-mono text-xs font-bold text-[var(--brand-primary-hover)]">
                            Câu {selectedEssay.question_code}
                          </span>
                        )}
                        {getPointTierLabel(selectedEssay.point_tier) && (
                          <span
                            className={cn(
                              "rounded-lg border px-2.5 py-0.5 font-mono text-xs font-bold",
                              POINT_TIER_BADGE_CLASS[
                                selectedEssay.point_tier ?? 1
                              ]
                            )}
                          >
                            {getPointTierLabel(selectedEssay.point_tier)}
                          </span>
                        )}
                        {selectedEssay.chapter && (
                          <Badge variant="outline" className="text-[11px]">
                            {selectedEssay.chapter}
                          </Badge>
                        )}
                        <Badge
                          variant="outline"
                          title={selectedEssay.topic_tag}
                          className="max-w-[260px] truncate sm:max-w-md"
                        >
                          {selectedEssay.topic_tag}
                        </Badge>
                        {getSourceOriginLabel(selectedEssay.source_origin) && (
                          <Badge variant="secondary" className="text-[11px]">
                            {getSourceOriginLabel(selectedEssay.source_origin)}
                            {selectedEssay.source_page
                              ? ` · Tr.${selectedEssay.source_page}`
                              : ""}
                          </Badge>
                        )}
                        {(selectedEssay.fsrs_lapses >= 2 ||
                          selectedEssay.fsrs_consecutive_again >= 2) && (
                          <Badge variant="danger" className="gap-1">
                            <AlertTriangle className="h-3 w-3" />
                            Hay sai ({selectedEssay.fsrs_lapses} lần)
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

                  {practiceMode === "study" ? (
                    <CardContent className="space-y-4">
                      {/* Key Takeaways (Core Exam Points) */}
                      {selectedEssay.key_takeaways &&
                        selectedEssay.key_takeaways.length > 0 && (
                          <div className="rounded-[18px] border border-[var(--brand-sun)]/40 bg-[var(--bg-surface-sun)]/60 p-4">
                            <div className="mb-2 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-[var(--status-warning)]">
                              <Lightbulb className="h-4 w-4 shrink-0" />
                              <span>Ý cốt lõi ăn điểm</span>
                            </div>
                            <ul className="list-disc space-y-1 pl-5 text-[13.5px] leading-relaxed text-[var(--text-primary)]">
                              {selectedEssay.key_takeaways.map((point, idx) => (
                                <li key={`kt-${idx}`}>
                                  <KatexRenderer content={point} />
                                </li>
                              ))}
                            </ul>
                          </div>
                        )}

                      {/* Active Recall Controls */}
                      <div className="flex flex-wrap items-center justify-between gap-3 rounded-[16px] border border-[var(--border-default)] bg-[var(--bg-surface-muted)]/45 px-3.5 py-2.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <Button
                            type="button"
                            size="sm"
                            variant={isAnswerVisible ? "outline" : "default"}
                            onClick={() =>
                              setRevealedIds((prev) => ({
                                ...prev,
                                [selectedEssay.id]: !isAnswerVisible,
                              }))
                            }
                            disabled={alwaysShowAnswer}
                          >
                            {isAnswerVisible ? (
                              <>
                                <EyeOff className="h-4 w-4" />
                                <span>Ẩn đáp án chuẩn</span>
                              </>
                            ) : (
                              <>
                                <Eye className="h-4 w-4" />
                                <span>Hiện đáp án chuẩn</span>
                              </>
                            )}
                          </Button>

                          <button
                            type="button"
                            onClick={handleToggleAlwaysShow}
                            className={cn(
                              "inline-flex items-center gap-1.5 rounded-[14px] border px-3 py-1.5 text-xs font-medium transition-[background-color,border-color,color]",
                              alwaysShowAnswer
                                ? "border-[var(--brand-primary)] bg-[var(--brand-primary)]/12 text-[var(--brand-primary-hover)]"
                                : "border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-surface-muted)]"
                            )}
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            <span>Luôn hiện đáp án khi học</span>
                          </button>
                        </div>

                        <span className="text-[11px] text-[var(--text-muted)]">
                          Tự nhẩm lại ý chính trước khi mở đáp án
                        </span>
                      </div>

                      {/* Visual Model Answer */}
                      {isAnswerVisible && (
                        <div className="space-y-4">
                          <div className="rounded-[20px] border border-[var(--brand-primary)]/25 bg-[var(--bg-surface)] p-4 shadow-2xs sm:p-5">
                            <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-default)] pb-2.5">
                              <span className="text-xs font-bold uppercase tracking-wide text-[var(--brand-primary)]">
                                Đáp án chuẩn & Trực quan hóa
                              </span>
                              <span className="text-[11px] text-[var(--text-muted)]">
                                Từ khóa tô nền vàng là điểm nhấn dễ mất điểm
                              </span>
                            </div>

                            <KatexRenderer
                              content={selectedEssay.model_answer_markdown}
                            />
                          </div>

                          {/* Rubric Checklist Collapsible */}
                          {selectedEssay.rubric_checklist.length > 0 && (
                            <div className="rounded-[18px] border border-[var(--border-default)] bg-[var(--bg-surface-muted)]/40">
                              <button
                                type="button"
                                onClick={() =>
                                  setShowStudyRubric((prev) => !prev)
                                }
                                className="flex w-full items-center justify-between px-4 py-2.5 text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                              >
                                <span className="flex items-center gap-1.5">
                                  <BookMarked className="h-3.5 w-3.5 text-[var(--brand-primary)]" />
                                  Phân bổ thang điểm chấm tự luận (
                                  {selectedEssay.rubric_checklist.length} ý)
                                </span>
                                {showStudyRubric ? (
                                  <ChevronUp className="h-4 w-4" />
                                ) : (
                                  <ChevronDown className="h-4 w-4" />
                                )}
                              </button>

                              {showStudyRubric && (
                                <div className="space-y-2 border-t border-[var(--border-default)] px-4 py-3">
                                  {selectedEssay.rubric_checklist.map(
                                    (chk, idx) => (
                                      <div
                                        key={chk.id}
                                        className="flex flex-wrap items-start justify-between gap-2 rounded-[12px] border border-[var(--border-default)]/70 bg-[var(--bg-surface)] px-3 py-2 text-xs"
                                      >
                                        <span className="min-w-0 flex-1 text-[var(--text-primary)]">
                                          <strong className="mr-1.5 font-mono text-[var(--brand-primary)]">
                                            Ý {idx + 1}:
                                          </strong>
                                          {chk.key_concept}
                                        </span>
                                        <span className="shrink-0 rounded-md bg-[var(--bg-surface-muted)] px-2 py-0.5 font-mono text-[11px] font-bold text-[var(--text-primary)] tabular-nums">
                                          {Math.round(chk.point_weight * 100)}%
                                        </span>
                                      </div>
                                    )
                                  )}
                                </div>
                              )}
                            </div>
                          )}

                          {/* Self-Rating FSRS Bar */}
                          {selectedEssay.card_id && (
                            <div className="rounded-[18px] border border-[var(--border-default)] bg-[var(--bg-surface-muted)]/35 p-3.5">
                              <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                                <span className="text-xs font-semibold text-[var(--text-primary)]">
                                  Tự đánh giá mức độ nhớ câu này (FSRS)
                                </span>
                                {selfReviewSavedMap[selectedEssay.id] && (
                                  <span className="font-mono text-[11px] font-semibold text-[var(--status-success)]">
                                    Đã lưu · Ôn lại sau{" "}
                                    {
                                      selfReviewSavedMap[selectedEssay.id]
                                        .scheduledDays
                                    }{" "}
                                    ngày
                                  </span>
                                )}
                              </div>

                              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                                {SELF_FSRS_BUTTONS.map((btn) => (
                                  <button
                                    key={btn.rating}
                                    type="button"
                                    disabled={submittingSelfRating !== null}
                                    onClick={() =>
                                      void handleSelfFsrsReview(btn.rating)
                                    }
                                    className={cn(
                                      "flex flex-col items-start rounded-[14px] border bg-[var(--bg-surface)] px-3 py-2 text-left transition-[background-color,border-color,transform] active:scale-[0.98] disabled:opacity-50",
                                      btn.className
                                    )}
                                  >
                                    <span className="text-xs font-bold">
                                      {btn.label}
                                    </span>
                                    <span className="text-[11px] opacity-80">
                                      {btn.hint}
                                    </span>
                                  </button>
                                ))}
                              </div>
                            </div>
                          )}
                        </div>
                      )}
                    </CardContent>
                  ) : (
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
                            {answerText.trim().length} ký tự (tự động lưu nháp
                            trên trình duyệt)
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
                  )}
                </Card>

                {practiceMode === "write" && selectedGradeEntry && (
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

                {/* Per-question Gemini AI Tutor */}
                <EssayTutorPanel
                  studyItemId={selectedEssay.id}
                  questionLabel={
                    selectedEssay.question_code
                      ? `Câu ${selectedEssay.question_code}`
                      : selectedEssay.topic_tag
                  }
                />
              </>
            )}
          </section>

          {/* Quick-open floating pill when question picker is collapsed */}
          {!questionPickerOpen && (
            <button
              type="button"
              onClick={() => setQuestionPickerOpen(true)}
              aria-label="Mở cửa sổ chọn câu hỏi"
              className="fixed bottom-20 right-4 z-30 inline-flex items-center gap-2 rounded-full border border-[var(--border-strong)] bg-[var(--bg-surface)] px-4 py-2.5 text-xs font-semibold text-[var(--text-primary)] shadow-[var(--shadow-bento-float)] transition-[background-color,transform] duration-150 hover:bg-[var(--bg-surface-muted)] active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)] md:bottom-6 md:right-6"
            >
              <List className="h-4 w-4 text-[var(--brand-primary)]" />
              <span>Chọn câu</span>
              <span className="rounded-full bg-[var(--bg-surface-muted)] px-2 py-0.5 font-mono text-[11px] font-bold text-[var(--brand-primary)] tabular-nums">
                {selectedIndex + 1}/{filteredEssays.length}
              </span>
            </button>
          )}

          {/* Collapsible Floating Overlay Question Picker Mini-Window */}
          {questionPickerOpen && (
            <>
              <div
                aria-hidden="true"
                onClick={() => setQuestionPickerOpen(false)}
                className={cn(
                  "fixed inset-0 z-40 bg-[#0F2938]/20 md:bg-[#0F2938]/10",
                  pickerPinned && "md:hidden"
                )}
              />
              <aside
                role="dialog"
                aria-label="Cửa sổ chọn câu hỏi tự luận"
                className="fixed right-4 top-20 bottom-20 z-40 flex w-[calc(100vw-2rem)] max-w-[400px] flex-col overflow-hidden rounded-[26px] border border-[var(--border-strong)] bg-[var(--bg-surface)] shadow-[var(--shadow-bento-float)] md:right-6 md:top-20 md:bottom-6"
              >
                <div className="shrink-0 space-y-2.5 border-b border-[var(--border-default)] bg-[var(--bg-surface)] p-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2">
                      <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--bg-surface-muted)] text-[var(--brand-primary)]">
                        <List className="h-4 w-4" />
                      </span>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <h2 className="truncate text-sm font-bold text-[var(--text-primary)]">
                            Danh sách câu hỏi
                          </h2>
                          <span className="rounded-full bg-[var(--bg-surface-muted)] px-2 py-0.5 font-mono text-[11px] font-semibold text-[var(--text-primary)] tabular-nums">
                            {filteredEssays.length}
                          </span>
                        </div>
                        <p className="truncate text-[11px] text-[var(--text-muted)]">
                          {pickerPinned
                            ? "Đang ghim mở bên cạnh bài làm"
                            : "Chạm một câu để chuyển và tự thu gọn"}
                        </p>
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-1">
                      <Button
                        type="button"
                        variant={pickerPinned ? "default" : "outline"}
                        size="icon"
                        onClick={() => setPickerPinned((prev) => !prev)}
                        aria-label={
                          pickerPinned
                            ? "Bỏ ghim cửa sổ chọn câu hỏi"
                            : "Ghim cửa sổ chọn câu hỏi"
                        }
                        title={
                          pickerPinned
                            ? "Bỏ ghim (tự thu gọn khi chọn câu)"
                            : "Ghim mở cửa sổ"
                        }
                        className="hidden h-8 w-8 rounded-full md:inline-flex"
                      >
                        {pickerPinned ? (
                          <PinOff className="h-3.5 w-3.5" />
                        ) : (
                          <Pin className="h-3.5 w-3.5" />
                        )}
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="icon"
                        onClick={() => setQuestionPickerOpen(false)}
                        aria-label="Thu gọn danh sách câu hỏi"
                        title="Thu gọn"
                        className="h-8 w-8 rounded-full"
                      >
                        <X className="h-4 w-4" />
                      </Button>
                    </div>
                  </div>

                  <div className="relative">
                    <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]" />
                    <Input
                      type="search"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Lọc nhanh mã câu, chủ đề..."
                      aria-label="Lọc nhanh danh sách câu hỏi"
                      className="h-9 pl-9 text-xs"
                    />
                  </div>
                </div>

                <div className="flex-1 space-y-2.5 overflow-y-auto p-3.5">
                  {filteredEssays.map((item) => {
                    const isSelected = item.id === selectedEssay?.id;
                    const stateMeta = FSRS_STATE_BADGE[item.fsrs_state];
                    const isLeech =
                      item.fsrs_lapses >= 2 || item.fsrs_consecutive_again >= 2;
                    const tierLabel = getPointTierLabel(item.point_tier);
                    const originLabel = getSourceOriginLabel(item.source_origin);

                    return (
                      <button
                        key={item.id}
                        ref={isSelected ? activeItemRef : undefined}
                        type="button"
                        onClick={() => {
                          setSelectedEssayId(item.id);
                          if (!pickerPinned || window.innerWidth < 768) {
                            setQuestionPickerOpen(false);
                          }
                        }}
                        className={cn(
                          "w-full rounded-[20px] border p-3.5 text-left transition-[background-color,border-color,box-shadow] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)]",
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

                          <div className="flex flex-wrap items-center gap-1">
                            {item.question_code && (
                              <span className="rounded-md bg-[var(--bg-surface-muted)] px-1.5 py-0.5 font-mono text-[10px] font-bold text-[var(--text-primary)]">
                                {item.question_code}
                              </span>
                            )}
                            {tierLabel && (
                              <span
                                className={cn(
                                  "rounded-md border px-1.5 py-0.5 font-mono text-[10px] font-bold",
                                  POINT_TIER_BADGE_CLASS[item.point_tier ?? 1]
                                )}
                              >
                                {tierLabel}
                              </span>
                            )}
                            {isLeech && (
                              <Badge variant="secondary" className="gap-1 text-[10px]">
                                <AlertTriangle className="h-2.5 w-2.5" />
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

                        <div className="mt-2.5 flex flex-wrap items-center gap-1.5 text-[11px] text-[var(--text-muted)]">
                          <Badge
                            variant="outline"
                            title={item.topic_tag}
                            className="max-w-[175px] truncate text-[10px]"
                          >
                            {item.topic_tag}
                          </Badge>
                          {originLabel && (
                            <span className="rounded-md bg-[var(--bg-surface-muted)]/70 px-1.5 py-0.5 text-[10px] font-medium text-[var(--text-secondary)]">
                              {originLabel}
                            </span>
                          )}
                          {!tierLabel && (
                            <span>
                              {DIFFICULTY_LABELS[item.difficulty_level] ??
                                "Trung bình"}
                            </span>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </aside>
            </>
          )}
        </>
      )}

      {/* Generate Essay Questions Dialog */}
      <Dialog open={genOpen} onOpenChange={setGenOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base">
              <FilePlus2 className="h-5 w-5 text-[var(--brand-primary)]" />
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
                placeholder="Ví dụ: Điều độ CPU, phân trang hoặc deadlock"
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
                <FilePlus2 className="h-4 w-4" />
                <span>Sinh đề ngay</span>
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
