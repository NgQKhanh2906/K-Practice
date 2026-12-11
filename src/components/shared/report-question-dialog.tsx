"use client";

import * as React from "react";
import { AlertCircle, Send } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/components/ui/toast";
import type { QuestionReportReason } from "@/lib/db/schema";

const REASON_OPTIONS: Array<{ value: QuestionReportReason; label: string }> = [
  { value: "wrong_answer", label: "Đáp án chuẩn chưa chính xác" },
  { value: "typo_formula", label: "Lỗi chính tả hoặc công thức KaTeX" },
  { value: "sql_test_bug", label: "Lỗi bộ test / lược đồ SQL Sandbox" },
  { value: "outdated", label: "Nội dung cũ hoặc không đúng giáo trình" },
  { value: "other", label: "Lỗi khác" },
];

export interface ReportQuestionDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  studyItemId: string;
  itemLabel?: string;
  defaultReason?: QuestionReportReason;
}

export function ReportQuestionDialog({
  open,
  onOpenChange,
  studyItemId,
  itemLabel,
  defaultReason = "wrong_answer",
}: ReportQuestionDialogProps) {
  const { toast } = useToast();
  const [reason, setReason] =
    React.useState<QuestionReportReason>(defaultReason);
  const [description, setDescription] = React.useState("");
  const [submitting, setSubmitting] = React.useState(false);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);

  const handleDialogOpenChange = (nextOpen: boolean) => {
    if (!nextOpen) {
      setReason(defaultReason);
      setDescription("");
      setErrorMsg(null);
    }
    onOpenChange(nextOpen);
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    const trimmed = description.trim();
    if (trimmed.length < 10) {
      setErrorMsg("Vui lòng mô tả lỗi tối thiểu 10 ký tự để dễ kiểm tra.");
      return;
    }

    setSubmitting(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/reports/questions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          study_item_id: studyItemId,
          reason,
          description: trimmed,
        }),
      });
      const json = (await res.json()) as {
        error?: { message?: string };
      };
      if (!res.ok) {
        setErrorMsg(
          json.error?.message ?? "Không thể gửi báo lỗi lúc này. Vui lòng thử lại."
        );
        return;
      }
      toast.success(
        "Đã ghi nhận báo lỗi câu hỏi",
        "Cảm ơn bạn đã góp phần nâng cao chất lượng ngân hàng đề."
      );
      handleDialogOpenChange(false);
    } catch {
      setErrorMsg("Mất kết nối máy chủ khi gửi báo lỗi.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={handleDialogOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <AlertCircle
              aria-hidden="true"
              className="h-4 w-4 shrink-0 text-[var(--status-warning)]"
            />
            <span>Báo lỗi câu hỏi</span>
          </DialogTitle>
          <DialogDescription>
            {itemLabel
              ? `Gửi phản hồi kỹ thuật cho mục: ${itemLabel}.`
              : "Mô tả ngắn gọn sai sót về đáp án, công thức hoặc đề bài để cập nhật kịp thời."}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="report-reason">Phân loại lỗi</Label>
            <Select
              id="report-reason"
              value={reason}
              onChange={(e) =>
                setReason(e.target.value as QuestionReportReason)
              }
            >
              {REASON_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </Select>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="report-desc">Chi tiết lỗi gặp phải</Label>
            <Textarea
              id="report-desc"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={4}
              maxLength={1500}
              placeholder="Ví dụ: Phương án B mới đúng theo giáo trình trang 42, công thức bị thiếu dấu đóng ngoặc nhọn..."
            />
            <p className="text-xs text-[var(--text-muted)]">
              {description.trim().length}/1500 ký tự (tối thiểu 10 ký tự).
            </p>
          </div>

          {errorMsg && (
            <Alert variant="danger">
              <AlertDescription>{errorMsg}</AlertDescription>
            </Alert>
          )}

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => handleDialogOpenChange(false)}
              disabled={submitting}
            >
              Hủy
            </Button>
            <Button
              type="submit"
              loading={submitting}
              loadingText="Đang gửi..."
            >
              <Send className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Gửi báo lỗi</span>
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
