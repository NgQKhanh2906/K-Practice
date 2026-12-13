"use client";

import * as React from "react";
import {
  AlertTriangle,
  Brain,
  CheckCircle2,
  Loader2,
  Lock,
  Unlock,
} from "lucide-react";
import { KatexRenderer } from "@/components/shared/katex-renderer";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { InfoTooltip } from "@/components/ui/info-tooltip";
import { validateFeynmanExplanation } from "@/lib/rag/feynman-validation";

export interface FeynmanUnlockPayload {
  study_item_id: string;
  explanation: string;
  ai_feedback: string;
  is_sound: boolean;
  missing_link: string | null;
  unlocked_answer: {
    model_answer_markdown: string | null;
    reference_sql: string | null;
    explanation: string | null;
    correct_index: number | null;
  };
}

export interface FeynmanGateModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  studyItemId: string;
  itemTitle?: string;
  questionContext?: string;
  onUnlocked?: (payload: FeynmanUnlockPayload) => void;
}

function FeynmanGateModalBody({
  onOpenChange,
  studyItemId,
  itemTitle,
  questionContext,
  onUnlocked,
}: Omit<FeynmanGateModalProps, "open">) {
  const [explanation, setExplanation] = React.useState("");
  const [submitting, setSubmitting] = React.useState(false);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);
  const [unlockResult, setUnlockResult] =
    React.useState<FeynmanUnlockPayload | null>(null);

  const feynmanCheck = validateFeynmanExplanation(explanation);
  const trimmedLength = feynmanCheck.trimmed.length;
  const sentenceCount = feynmanCheck.sentenceCount;
  const meetsCriteria = feynmanCheck.valid;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const check = validateFeynmanExplanation(explanation);
    const trimmed = check.trimmed;

    if (!check.valid) {
      setErrorMsg(
        check.reason ??
          "Vui lòng nhập giải thích tối thiểu 40 ký tự và ít nhất 2 câu rõ ý (phân tách bằng dấu chấm, chấm hỏi, chấm than hoặc xuống dòng)."
      );
      return;
    }

    setSubmitting(true);
    setErrorMsg(null);

    try {
      const res = await fetch("/api/essay/feynman", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          study_item_id: studyItemId,
          explanation: trimmed,
        }),
      });

      const json = (await res.json()) as {
        data?: {
          unlocked: boolean;
          ai_feedback: string;
          is_sound?: boolean;
          missing_link?: string | null;
          unlocked_answer: {
            model_answer_markdown: string | null;
            reference_sql: string | null;
            explanation: string | null;
            correct_index: number | null;
          } | null;
        };
        error?: { message?: string };
      };

      if (!res.ok || !json.data) {
        setErrorMsg(
          json.error?.message ?? "Không thể xác thực Cổng Feynman lúc này."
        );
        return;
      }

      if (!json.data.unlocked) {
        const feedbackText =
          json.data.ai_feedback?.trim() ||
          "Giải thích chưa đạt yêu cầu để mở khóa đáp án.";
        setErrorMsg(
          json.data.missing_link
            ? `${feedbackText} Mắt xích cần bổ sung: ${json.data.missing_link}`
            : feedbackText
        );
        return;
      }

      if (!json.data.unlocked_answer) {
        setErrorMsg("Không nhận được dữ liệu đáp án mở khóa từ máy chủ.");
        return;
      }

      const payload: FeynmanUnlockPayload = {
        study_item_id: studyItemId,
        explanation: trimmed,
        ai_feedback: json.data.ai_feedback,
        is_sound: json.data.is_sound ?? true,
        missing_link: json.data.missing_link ?? null,
        unlocked_answer: json.data.unlocked_answer,
      };

      setUnlockResult(payload);
      onUnlocked?.(payload);
    } catch {
      setErrorMsg("Lỗi kết nối máy chủ khi gửi giải thích Feynman.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto rounded-[24px]">
      <DialogHeader>
        <DialogTitle className="flex items-center gap-2 text-base">
          {unlockResult ? (
            <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[var(--status-success-bg)] text-[var(--status-success)]">
              <Unlock className="h-4 w-4" />
            </span>
          ) : (
            <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[var(--status-warning-bg)] text-[var(--status-warning)]">
              <Lock className="h-4 w-4" />
            </span>
          )}
          <span>Giải thích để mở khóa đáp án</span>
          <InfoTooltip
            title="Cổng Tự giải thích kiểu Feynman"
            content="Những câu thuộc nhóm hay sai lặp lại (leech) sẽ khóa đáp án chuẩn cho tới khi bạn diễn giải ngắn lại lỗi sai bằng ngôn từ của mình, giúp khắc phục lỗi nhớ máy móc."
          />
        </DialogTitle>
        <DialogDescription>
          Câu này từng có nhiều lần sai lặp lại. Hãy viết ngắn gọn bản chất đúng
          trước khi xem đáp án chuẩn.
        </DialogDescription>
      </DialogHeader>

      <div className="space-y-4 py-2">
        {(itemTitle || questionContext) && (
          <div className="rounded-[18px] border border-[var(--border-default)] bg-[var(--bg-surface-muted)]/60 p-3.5">
            {itemTitle && (
              <p className="mb-1 text-xs font-semibold text-[var(--text-secondary)]">
                {itemTitle}
              </p>
            )}
            {questionContext && (
              <div className="max-h-36 min-w-0 overflow-y-auto overflow-x-auto text-sm text-[var(--text-primary)]">
                <KatexRenderer content={questionContext} />
              </div>
            )}
          </div>
        )}

        {!unlockResult ? (
          <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3">
            <Alert variant="warning">
              <div className="flex items-start gap-2.5">
                <Brain className="mt-0.5 h-4 w-4 shrink-0" />
                <div className="space-y-1">
                  <AlertTitle className="text-xs">
                    Câu hỏi tự kiểm tra
                  </AlertTitle>
                  <AlertDescription className="text-xs">
                    Vì sao hướng làm hoặc đáp án vừa rồi còn thiếu/sai và bản
                    chất đúng ở đây là gì?
                  </AlertDescription>
                </div>
              </div>
            </Alert>

            <div className="space-y-1.5">
              <Textarea
                value={explanation}
                onChange={(e) => setExplanation(e.target.value)}
                rows={5}
                placeholder="Ví dụ: Lần trước mình nhầm Consistency với Isolation. Thực tế Consistency đảm bảo ràng buộc toàn vẹn trước và sau giao dịch, còn Isolation giữ cho các giao dịch đồng thời không đọc dữ liệu trung gian của nhau."
                disabled={submitting}
              />
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2">
                  <Badge
                    variant={trimmedLength >= 40 ? "success" : "secondary"}
                    className="font-mono"
                  >
                    {trimmedLength}/40 ký tự
                  </Badge>
                  <Badge
                    variant={sentenceCount >= 2 ? "success" : "secondary"}
                    className="font-mono"
                  >
                    {sentenceCount}/2 câu
                  </Badge>
                </div>
                <span className="text-[var(--text-muted)]">
                  Lời giải thích được lưu vào lịch sử ôn tập
                </span>
              </div>
            </div>

            {errorMsg && (
              <Alert variant="danger">
                <div className="flex items-start gap-2">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                  <AlertDescription className="text-xs">
                    {errorMsg}
                  </AlertDescription>
                </div>
              </Alert>
            )}

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => onOpenChange(false)}
                disabled={submitting}
              >
                Đóng
              </Button>
              <Button type="submit" disabled={submitting || !meetsCriteria}>
                {submitting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Đang phân tích...
                  </>
                ) : (
                  <>
                    <Unlock className="h-4 w-4" />
                    Gửi giải thích & Mở khóa
                  </>
                )}
              </Button>
            </DialogFooter>
          </form>
        ) : (
          <div className="space-y-3">
            <Alert variant="success">
              <div className="flex items-start gap-2.5">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                <div className="space-y-1">
                  <AlertTitle className="text-xs">
                    Đã mở khóa lời giải chuẩn
                  </AlertTitle>
                  <AlertDescription className="text-xs">
                    {unlockResult.ai_feedback}
                  </AlertDescription>
                  {unlockResult.missing_link && (
                    <p className="pt-1 text-xs font-medium text-[var(--status-warning)]">
                      Mắt xích cần lưu ý thêm: {unlockResult.missing_link}
                    </p>
                  )}
                </div>
              </div>
            </Alert>

            {unlockResult.unlocked_answer.model_answer_markdown && (
              <div className="rounded-[18px] border border-[var(--border-default)] bg-[var(--bg-surface-muted)]/45 p-3.5">
                <p className="mb-1.5 text-xs font-semibold text-[var(--text-secondary)]">
                  Đáp án chuẩn đã mở khóa:
                </p>
                <div className="min-w-0 overflow-x-auto text-sm">
                  <KatexRenderer
                    content={unlockResult.unlocked_answer.model_answer_markdown}
                  />
                </div>
              </div>
            )}

            <DialogFooter>
              <Button type="button" onClick={() => onOpenChange(false)}>
                Tiếp tục đối chiếu &amp; Lưu tiến độ
              </Button>
            </DialogFooter>
          </div>
        )}
      </div>
    </DialogContent>
  );
}

export function FeynmanGateModal({
  open,
  onOpenChange,
  studyItemId,
  itemTitle,
  questionContext,
  onUnlocked,
}: FeynmanGateModalProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <FeynmanGateModalBody
        key={studyItemId}
        onOpenChange={onOpenChange}
        studyItemId={studyItemId}
        itemTitle={itemTitle}
        questionContext={questionContext}
        onUnlocked={onUnlocked}
      />
    </Dialog>
  );
}
