"use client";

import * as React from "react";
import {
  AlertTriangle,
  BookMarked,
  CheckCircle2,
  Clock,
  Lock,
  Quote,
  Scale,
  ShieldAlert,
  Unlock,
  XCircle,
} from "lucide-react";
import {
  FeynmanGateModal,
  type FeynmanUnlockPayload,
} from "@/components/shared/feynman-gate-modal";
import { KatexRenderer } from "@/components/shared/katex-renderer";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";
import { InfoTooltip } from "@/components/ui/info-tooltip";

export interface EssayChecklistResultItem {
  checklist_id: string;
  key_concept: string;
  point_weight: number;
  status: "full" | "partial" | "missing";
  student_quote: string;
  comment: string;
  source_chunk_id: string;
  source_page: number;
  source_document_id: string | null;
  source_document_title: string | null;
  heading_path: string | null;
  evidence_verified?: boolean;
}

export interface EssayGradeResult {
  study_item_id: string;
  card_id: string;
  total_score_pct: number;
  require_self_verification: boolean;
  feynman_locked: boolean;
  checklist_results: EssayChecklistResultItem[];
  model_answer_markdown: string | null;
  overall_comment: string;
}

interface CitationChunkData {
  id: string;
  chunk_index: number;
  page_number: number;
  heading_path: string | null;
  content: string;
}

interface FsrsReviewSuccess {
  card: {
    id: string;
    state: "new" | "learning" | "review" | "relearning";
    due: string;
    scheduled_days: number;
    lapses: number;
  };
  effective_target_retention: number;
}

export interface ChecklistGraderViewProps {
  gradeResult: EssayGradeResult;
  studentAnswer: string;
  promptMarkdown: string;
  durationMs: number;
  onFsrsUpdated?: (review: FsrsReviewSuccess) => void;
}

const STATUS_META: Record<
  "full" | "partial" | "missing",
  { label: string; variant: "success" | "warning" | "danger" }
> = {
  full: { label: "Đạt đầy đủ (100%)", variant: "success" },
  partial: { label: "Đạt một phần (50%)", variant: "warning" },
  missing: { label: "Thiếu / Sai (0%)", variant: "danger" },
};

const FSRS_BUTTONS: Array<{
  rating: 1 | 2 | 3 | 4;
  label: string;
  sublabel: string;
  className: string;
}> = [
  {
    rating: 1,
    label: "Again (Quên)",
    sublabel: "Ôn lại ngay",
    className:
      "border-[var(--status-danger)]/40 text-[var(--status-danger)] hover:bg-[var(--status-danger-bg)]",
  },
  {
    rating: 2,
    label: "Hard (Khó)",
    sublabel: "Chu kỳ ngắn",
    className:
      "border-[var(--status-warning)]/40 text-[var(--status-warning)] hover:bg-[var(--status-warning-bg)]",
  },
  {
    rating: 3,
    label: "Good (Tốt)",
    sublabel: "Đúng chuẩn",
    className:
      "border-[var(--brand-primary)]/40 text-[var(--brand-primary)] hover:bg-[var(--brand-primary)]/10",
  },
  {
    rating: 4,
    label: "Easy (Dễ)",
    sublabel: "Nhớ rất chắc",
    className:
      "border-[var(--status-success)]/40 text-[var(--status-success)] hover:bg-[var(--status-success-bg)]",
  },
];

export function ChecklistGraderView({
  gradeResult,
  studentAnswer,
  promptMarkdown,
  durationMs,
  onFsrsUpdated,
}: ChecklistGraderViewProps) {
  const { toast } = useToast();
  const [feynmanModalOpen, setFeynmanModalOpen] = React.useState(false);
  const [unlockedAnswer, setUnlockedAnswer] = React.useState<string | null>(
    null
  );
  const [feynmanExplanationUsed, setFeynmanExplanationUsed] = React.useState<
    string | null
  >(null);
  const [feynmanAiFeedback, setFeynmanAiFeedback] = React.useState<
    string | null
  >(null);

  // Citation modal state
  const [citationOpen, setCitationOpen] = React.useState(false);
  const [citationTarget, setCitationTarget] =
    React.useState<EssayChecklistResultItem | null>(null);
  const [citationLoading, setCitationLoading] = React.useState(false);
  const [citationError, setCitationError] = React.useState<string | null>(null);
  const [citationChunk, setCitationChunk] =
    React.useState<CitationChunkData | null>(null);

  // FSRS submission state
  const [submittingRating, setSubmittingRating] = React.useState<
    1 | 2 | 3 | 4 | null
  >(null);
  const [fsrsError, setFsrsError] = React.useState<string | null>(null);
  const [fsrsSaved, setFsrsSaved] = React.useState<FsrsReviewSuccess | null>(
    null
  );

  const effectiveModelAnswer =
    gradeResult.model_answer_markdown ?? unlockedAnswer;
  const isLocked = gradeResult.feynman_locked && !effectiveModelAnswer;

  const handleOpenCitation = async (item: EssayChecklistResultItem) => {
    setCitationTarget(item);
    setCitationOpen(true);
    setCitationChunk(null);
    setCitationError(null);

    if (!item.source_document_id) {
      setCitationError(
        "Đoạn trích dẫn này chưa gắn mã tài liệu nguồn để truy xuất toàn văn."
      );
      return;
    }

    setCitationLoading(true);
    try {
      const res = await fetch(
        `/api/documents/${encodeURIComponent(item.source_document_id)}/chunks?chunk_id=${encodeURIComponent(item.source_chunk_id)}`,
        { cache: "no-store" }
      );
      const json = (await res.json()) as {
        data?: CitationChunkData[];
        error?: { message?: string };
      };

      if (!res.ok || !Array.isArray(json.data) || json.data.length === 0) {
        setCitationError(
          json.error?.message ??
            "Không tìm thấy đoạn văn bản nguồn trong giáo trình."
        );
        return;
      }

      setCitationChunk(json.data[0]);
    } catch {
      setCitationError("Lỗi kết nối khi tải đoạn giáo trình gốc.");
    } finally {
      setCitationLoading(false);
    }
  };

  const handleFeynmanUnlocked = (payload: FeynmanUnlockPayload) => {
    setUnlockedAnswer(payload.unlocked_answer.model_answer_markdown);
    setFeynmanExplanationUsed(payload.explanation);
    setFeynmanAiFeedback(payload.ai_feedback);
  };

  const handleSubmitFsrs = async (rating: 1 | 2 | 3 | 4) => {
    setSubmittingRating(rating);
    setFsrsError(null);

    try {
      const res = await fetch("/api/fsrs/review", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          card_id: gradeResult.card_id,
          rating,
          duration_ms: Math.max(0, Math.round(durationMs)),
          feynman_explanation: feynmanExplanationUsed,
        }),
      });

      const json = (await res.json()) as {
        data?: FsrsReviewSuccess;
        error?: { message?: string };
      };

      if (!res.ok || !json.data) {
        const msg =
          json.error?.message ?? "Không thể cập nhật lịch ôn tập.";
        setFsrsError(msg);
        toast.error("Chưa lưu được đánh giá", msg);
        return;
      }

      setFsrsSaved(json.data);
      toast.success("Đã cập nhật lịch ôn tập");
      onFsrsUpdated?.(json.data);
    } catch {
      const msg = "Lỗi kết nối khi lưu đánh giá.";
      setFsrsError(msg);
      toast.error("Mất kết nối máy chủ", msg);
    } finally {
      setSubmittingRating(null);
    }
  };

  const scoreVariant =
    gradeResult.total_score_pct >= 70
      ? "success"
      : gradeResult.total_score_pct >= 40
        ? "warning"
        : "danger";

  return (
    <div className="space-y-4">
      {/* Score Summary Card */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle className="text-base">
              Kết quả chấm Checklist dẫn chứng
            </CardTitle>
            <div className="flex items-center gap-2">
              <Badge variant={scoreVariant} className="font-mono text-sm">
                {gradeResult.total_score_pct}%
              </Badge>
              {isLocked && (
                <Badge variant="warning" className="gap-1">
                  <Lock className="h-3 w-3" />
                  Đang khóa đáp án
                </Badge>
              )}
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-3">
          <p className="text-sm text-[var(--text-secondary)]">
            {gradeResult.overall_comment}
          </p>

          {gradeResult.require_self_verification && (
            <Alert variant="info">
              <div className="flex items-start gap-2.5">
                <Scale className="mt-0.5 h-4 w-4 shrink-0" />
                <div className="space-y-1">
                  <AlertTitle className="text-xs">
                    Vòng tự đối chiếu chống lạm phát điểm
                  </AlertTitle>
                  <AlertDescription className="text-xs">
                    Điểm dưới 70% hoặc có ý đạt một phần. Hãy đối chiếu bài làm
                    với đáp án chuẩn và nguồn giáo trình trước khi lưu tiến độ
                    bên dưới.
                  </AlertDescription>
                </div>
              </div>
            </Alert>
          )}

          {isLocked && (
            <Alert variant="warning">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-start gap-2.5">
                  <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
                  <div className="space-y-1">
                    <AlertTitle className="flex items-center gap-1.5 text-xs">
                      <span>Cần giải thích ngắn để mở Đáp án chuẩn</span>
                      <InfoTooltip
                        title="Cổng Tự giải thích kiểu Feynman"
                        content="Khi câu hay sai (lặp lỗi >= 2 lần) đạt dưới 70%, bạn cần viết 2 câu tự giải thích nguyên nhân sai để mở khóa đáp án."
                      />
                    </AlertTitle>
                    <AlertDescription className="text-xs">
                      Câu này từng sai nhiều lần và lượt làm này dưới 70%. Hãy
                      tự giải thích nguyên nhân sai (tối thiểu 40 ký tự, 2 câu)
                      để mở khóa đáp án chuẩn.
                    </AlertDescription>
                  </div>
                </div>
                <Button
                  type="button"
                  size="sm"
                  onClick={() => setFeynmanModalOpen(true)}
                  className="shrink-0"
                >
                  <Unlock className="h-4 w-4" />
                  Giải thích để mở khóa
                </Button>
              </div>
            </Alert>
          )}

          {feynmanAiFeedback && (
            <Alert variant="success">
              <div className="flex items-start gap-2">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                <div className="space-y-1">
                  <AlertTitle className="text-xs">
                    Nhận xét phần giải thích
                  </AlertTitle>
                  <AlertDescription className="text-xs">
                    {feynmanAiFeedback}
                  </AlertDescription>
                </div>
              </div>
            </Alert>
          )}
        </CardContent>
      </Card>

      {/* 3-Level Analytic Checklist */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-sm font-semibold">
            Chi tiết từng ý trong Checklist ({gradeResult.checklist_results.length}{" "}
            ý)
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {gradeResult.checklist_results.map((item, idx) => {
            const meta = STATUS_META[item.status];
            return (
              <div
                key={item.checklist_id}
                className="rounded-[20px] border border-[var(--border-default)] bg-[var(--bg-surface-muted)]/45 p-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-full bg-[var(--bg-surface)] px-2.5 py-0.5 font-mono text-xs font-semibold text-[var(--text-secondary)] tabular-nums">
                        Ý {idx + 1} ({Math.round(item.point_weight * 100)}%)
                      </span>
                      <Badge variant={meta.variant} className="rounded-full">
                        {meta.label}
                      </Badge>
                    </div>
                    <div className="min-w-0 overflow-x-auto text-sm font-medium text-[var(--text-primary)]">
                      <KatexRenderer content={item.key_concept} />
                    </div>
                  </div>

                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => void handleOpenCitation(item)}
                    className="h-8 shrink-0 gap-1.5 text-xs"
                  >
                    <BookMarked className="h-3.5 w-3.5 text-[var(--brand-primary)]" />
                    Trang {item.source_page}
                  </Button>
                </div>

                {item.student_quote && (
                  <div className="mt-2.5 flex items-start gap-2 rounded-[16px] border border-[var(--border-default)] bg-[var(--bg-surface)] px-3.5 py-2.5 text-xs text-[var(--text-primary)]">
                    <Quote className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--brand-secondary)]" />
                    <p className="italic leading-relaxed">
                      &ldquo;{item.student_quote}&rdquo;
                    </p>
                  </div>
                )}

                <p className="mt-2.5 text-xs leading-relaxed text-[var(--text-secondary)]">
                  {item.comment}
                </p>
              </div>
            );
          })}
        </CardContent>
      </Card>

      {/* Side-by-side Self Verification */}
      {(gradeResult.require_self_verification || effectiveModelAnswer) && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-semibold">
                Bài làm của bạn
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="max-h-72 overflow-y-auto overflow-x-auto rounded-[18px] border border-[var(--border-default)] bg-[var(--bg-surface-muted)]/45 p-3.5 text-sm leading-relaxed text-[var(--text-primary)] whitespace-pre-wrap">
                {studentAnswer}
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="flex items-center justify-between gap-2 text-sm font-semibold">
                <span>Đáp án chuẩn đối chiếu</span>
                {isLocked ? (
                  <Badge variant="warning" className="gap-1">
                    <Lock className="h-3 w-3" />
                    Đã khóa
                  </Badge>
                ) : (
                  <Badge variant="success" className="gap-1">
                    <Unlock className="h-3 w-3" />
                    Sẵn sàng đối chiếu
                  </Badge>
                )}
              </CardTitle>
            </CardHeader>
            <CardContent>
              {isLocked ? (
                <div className="flex flex-col items-center justify-center rounded-[18px] border border-dashed border-[var(--status-warning)]/60 bg-[var(--status-warning-bg)]/25 px-4 py-8 text-center">
                  <Lock className="mb-2 h-6 w-6 text-[var(--status-warning)]" />
                  <p className="text-xs text-[var(--text-secondary)]">
                    Hoàn thành bước tự giải thích ngắn để mở khóa đáp án chuẩn.
                  </p>
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => setFeynmanModalOpen(true)}
                    className="mt-3"
                  >
                    Giải thích để mở khóa
                  </Button>
                </div>
              ) : (
                <div className="max-h-72 overflow-y-auto overflow-x-auto rounded-[18px] border border-[var(--border-default)] bg-[var(--bg-surface-muted)]/45 p-3.5 text-sm">
                  <KatexRenderer content={effectiveModelAnswer ?? ""} />
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {/* FSRS Self-Rating Bar */}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="flex items-center gap-1.5 text-sm font-semibold">
            <span>Đánh giá mức độ ghi nhớ sau đối chiếu</span>
            <InfoTooltip
              title="Lịch ôn tập ngắt quãng FSRS"
              content="Hệ thống tính khoảng thời gian nhắc ôn tiếp theo dựa trên độ khó, độ ổn định trí nhớ và mục tiêu ghi nhớ của môn học."
            />
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {fsrsSaved ? (
            <Alert variant="success">
              <div className="flex items-start gap-2.5">
                <Clock className="mt-0.5 h-4 w-4 shrink-0" />
                <div className="space-y-1">
                  <AlertTitle className="text-xs">
                    Đã lưu lịch ôn tập thành công
                  </AlertTitle>
                  <AlertDescription className="text-xs">
                    Trạng thái:{" "}
                    <span className="font-mono font-semibold">
                      {fsrsSaved.card.state}
                    </span>{" "}
                    | Hẹn ôn tiếp:{" "}
                    <span className="font-mono font-semibold">
                      {new Date(fsrsSaved.card.due).toLocaleString("vi-VN", {
                        timeZone: "Asia/Ho_Chi_Minh",
                      })}
                    </span>{" "}
                    (chu kỳ {fsrsSaved.card.scheduled_days} ngày, ngưỡng ghi nhớ{" "}
                    {Math.round(fsrsSaved.effective_target_retention * 100)}%).
                  </AlertDescription>
                </div>
              </div>
            </Alert>
          ) : (
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              {FSRS_BUTTONS.map((btn) => (
                <Button
                  key={btn.rating}
                  type="button"
                  variant="outline"
                  loading={submittingRating === btn.rating}
                  loadingText="Đang lưu..."
                  disabled={submittingRating !== null}
                  onClick={() => void handleSubmitFsrs(btn.rating)}
                  className={cn(
                    "h-auto flex-col items-start gap-0.5 rounded-[18px] px-3.5 py-2.5 text-left",
                    btn.className
                  )}
                >
                  <span className="text-xs font-semibold">{btn.label}</span>
                  <span className="text-[11px] opacity-80">{btn.sublabel}</span>
                </Button>
              ))}
            </div>
          )}

          {fsrsError && (
            <Alert variant="danger">
              <div className="flex items-start gap-2">
                <XCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <AlertDescription className="text-xs">
                  {fsrsError}
                </AlertDescription>
              </div>
            </Alert>
          )}
        </CardContent>
      </Card>

      {/* Glass-Backed Citation Dialog */}
      <Dialog open={citationOpen} onOpenChange={setCitationOpen}>
        <DialogContent className="max-h-[85vh] max-w-2xl overflow-y-auto border-[var(--border-default)] bg-[#FFFFFF]/95">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base">
              <BookMarked className="h-5 w-5 text-[var(--brand-primary)]" />
              Trích dẫn giáo trình gốc
            </DialogTitle>
            <DialogDescription>
              {citationTarget?.source_document_title ?? "Tài liệu giáo trình"} (
              Trang {citationChunk?.page_number ?? citationTarget?.source_page})
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 py-2">
            {citationLoading ? (
              <div className="space-y-2">
                <Skeleton className="h-4 w-2/3" />
                <Skeleton className="h-24 w-full rounded-[18px]" />
              </div>
            ) : citationError ? (
              <Alert variant="warning">
                <div className="flex items-start gap-2">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                  <AlertDescription className="text-xs">
                    {citationError}
                  </AlertDescription>
                </div>
              </Alert>
            ) : citationChunk ? (
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <Badge variant="info" className="font-mono tabular-nums">
                    Trang {citationChunk.page_number}
                  </Badge>
                  {citationChunk.heading_path && (
                    <Badge
                      variant="secondary"
                      title={citationChunk.heading_path}
                      className="max-w-full truncate"
                    >
                      {citationChunk.heading_path}
                    </Badge>
                  )}
                  <Badge variant="outline" className="font-mono">
                    ID: {citationChunk.id}
                  </Badge>
                </div>
                <div className="min-w-0 overflow-x-auto rounded-[18px] border border-[var(--border-default)] bg-[var(--bg-surface)]/95 p-4 text-sm leading-relaxed">
                  <KatexRenderer content={citationChunk.content} />
                </div>
              </div>
            ) : null}
          </div>
        </DialogContent>
      </Dialog>

      {/* Feynman Gate Modal */}
      <FeynmanGateModal
        open={feynmanModalOpen}
        onOpenChange={setFeynmanModalOpen}
        studyItemId={gradeResult.study_item_id}
        questionContext={promptMarkdown}
        onUnlocked={handleFeynmanUnlocked}
      />
    </div>
  );
}
