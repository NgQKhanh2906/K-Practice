"use client";

import * as React from "react";
import {
  AlertTriangle,
  BookOpen,
  CalendarClock,
  Check,
  Pencil,
  Plus,
  RefreshCw,
  Trash2,
} from "lucide-react";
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
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/shared/empty-state";

const COLOR_PRESETS = [
  { hex: "#2563EB", label: "Xanh dương" },
  { hex: "#0D9488", label: "Xanh ngọc" },
  { hex: "#7C3AED", label: "Tím" },
  { hex: "#D97706", label: "Hổ phách" },
  { hex: "#DC2626", label: "Đỏ thẫm" },
  { hex: "#4F46E5", label: "Chàm" },
] as const;

interface SubjectItem {
  id: string;
  name: string;
  code: string | null;
  exam_date: string;
  buffer_days: number;
  severity_weight: number;
  daily_unit_minutes: number;
  target_retention: number;
  mastery_score: number;
  color: string;
  days_left: number;
  due_cards_count: number;
  pending_verify_count: number;
}

interface SubjectFormState {
  name: string;
  code: string;
  exam_date: string;
  buffer_days: string;
  severity_weight: string;
  daily_unit_minutes: string;
  color: string;
}

function getTodayDateInput(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function getDefaultExamDate(): string {
  const dt = new Date();
  dt.setDate(dt.getDate() + 21);
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, "0");
  const d = String(dt.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

const INITIAL_FORM: SubjectFormState = {
  name: "",
  code: "",
  exam_date: getDefaultExamDate(),
  buffer_days: "2",
  severity_weight: "1.0",
  daily_unit_minutes: "3",
  color: "#2563EB",
};

export default function SubjectsPage() {
  const [subjectsList, setSubjectsList] = React.useState<SubjectItem[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);

  const [formOpen, setFormOpen] = React.useState(false);
  const [editingSubject, setEditingSubject] =
    React.useState<SubjectItem | null>(null);
  const [formState, setFormState] =
    React.useState<SubjectFormState>(INITIAL_FORM);
  const [formError, setFormError] = React.useState<string | null>(null);
  const [submitting, setSubmitting] = React.useState(false);

  const [deletingSubject, setDeletingSubject] =
    React.useState<SubjectItem | null>(null);
  const [deleting, setDeleting] = React.useState(false);

  const fetchSubjectsRequest = React.useCallback(async () => {
    const res = await fetch("/api/subjects", { cache: "no-store" });
    const payload = (await res.json()) as {
      data?: SubjectItem[];
      error?: { message?: string };
    };
    if (!res.ok) {
      throw new Error(
        payload.error?.message || "Không thể tải danh sách môn học."
      );
    }
    return payload.data ?? [];
  }, []);

  const loadSubjects = React.useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const list = await fetchSubjectsRequest();
      setSubjectsList(list);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : "Lỗi kết nối máy chủ khi tải môn học."
      );
    } finally {
      setLoading(false);
    }
  }, [fetchSubjectsRequest]);

  React.useEffect(() => {
    let active = true;
    fetchSubjectsRequest()
      .then((list) => {
        if (!active) return;
        setSubjectsList(list);
        setErrorMsg(null);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setErrorMsg(
          err instanceof Error
            ? err.message
            : "Lỗi kết nối máy chủ khi tải môn học."
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [fetchSubjectsRequest]);

  const openCreateModal = () => {
    setEditingSubject(null);
    setFormState({
      ...INITIAL_FORM,
      exam_date: getDefaultExamDate(),
    });
    setFormError(null);
    setFormOpen(true);
  };

  const openEditModal = (subj: SubjectItem) => {
    setEditingSubject(subj);
    setFormState({
      name: subj.name,
      code: subj.code ?? "",
      exam_date: subj.exam_date,
      buffer_days: String(subj.buffer_days),
      severity_weight: String(subj.severity_weight),
      daily_unit_minutes: String(subj.daily_unit_minutes),
      color: subj.color,
    });
    setFormError(null);
    setFormOpen(true);
  };

  const handleSaveSubject = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const bufferDays = Number(formState.buffer_days);
    const severityWeight = Number(formState.severity_weight);
    const unitMins = Number(formState.daily_unit_minutes);

    if (!formState.name.trim()) {
      setFormError("Vui lòng nhập tên môn học.");
      return;
    }
    if (!Number.isInteger(bufferDays) || bufferDays < 0 || bufferDays > 7) {
      setFormError("Số ngày đệm phải là số nguyên từ 0 đến 7.");
      return;
    }
    if (
      Number.isNaN(severityWeight) ||
      severityWeight < 0.8 ||
      severityWeight > 1.5
    ) {
      setFormError("Trọng số mức độ nghiêm trọng phải nằm trong [0.8, 1.5].");
      return;
    }
    if (!Number.isInteger(unitMins) || unitMins < 1 || unitMins > 60) {
      setFormError("Thời lượng trung bình mỗi câu/bài phải từ 1 đến 60 phút.");
      return;
    }

    setSubmitting(true);
    try {
      const endpoint = editingSubject
        ? `/api/subjects/${editingSubject.id}`
        : "/api/subjects";
      const method = editingSubject ? "PATCH" : "POST";

      const res = await fetch(endpoint, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: formState.name.trim(),
          code: formState.code.trim() ? formState.code.trim() : null,
          exam_date: formState.exam_date,
          buffer_days: bufferDays,
          severity_weight: severityWeight,
          daily_unit_minutes: unitMins,
          color: formState.color,
        }),
      });

      const payload = (await res.json()) as {
        error?: { message?: string };
      };

      if (!res.ok) {
        setFormError(payload.error?.message || "Không thể lưu môn học.");
        return;
      }

      setFormOpen(false);
      await loadSubjects();
    } catch {
      setFormError("Không thể kết nối máy chủ khi lưu môn học.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteSubject = async () => {
    if (!deletingSubject) return;
    setDeleting(true);
    try {
      const res = await fetch(`/api/subjects/${deletingSubject.id}`, {
        method: "DELETE",
      });
      if (res.ok) {
        setDeletingSubject(null);
        await loadSubjects();
      } else {
        const payload = (await res.json()) as {
          error?: { message?: string };
        };
        setErrorMsg(payload.error?.message || "Không thể xóa môn học.");
        setDeletingSubject(null);
      }
    } catch {
      setErrorMsg("Lỗi kết nối khi xóa môn học.");
      setDeletingSubject(null);
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">
            Quản lý Môn học &amp; Kỳ thi
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Thiết lập ngày thi, số ngày đệm và trọng số ưu tiên để thuật toán FSRS chia lịch mỗi ngày.
          </p>
        </div>

        <Button type="button" onClick={openCreateModal}>
          <Plus className="h-4 w-4" />
          Thêm môn học
        </Button>
      </div>

      {errorMsg && (
        <Alert variant="danger">
          <AlertTitle className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4" />
            Đã xảy ra lỗi
          </AlertTitle>
          <AlertDescription className="mt-2 flex flex-wrap items-center justify-between gap-3">
            <span>{errorMsg}</span>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => void loadSubjects()}
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Thử lại
            </Button>
          </AlertDescription>
        </Alert>
      )}

      {loading ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {[1, 2, 3].map((idx) => (
            <Card key={idx}>
              <CardHeader className="space-y-2">
                <Skeleton className="h-5 w-2/3" />
                <Skeleton className="h-4 w-1/3" />
              </CardHeader>
              <CardContent className="space-y-3">
                <Skeleton className="h-2 w-full" />
                <Skeleton className="h-8 w-full" />
              </CardContent>
            </Card>
          ))}
        </div>
      ) : subjectsList.length === 0 ? (
        <EmptyState
          title="Chưa có môn học nào"
          description="Thêm môn học đầu tiên với ngày thi và trọng số ưu tiên để bắt đầu nhập đề cương và lập lịch ôn tập FSRS."
          icon={<BookOpen className="h-6 w-6" />}
          actionLabel="Tạo môn học đầu tiên"
          onAction={openCreateModal}
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {subjectsList.map((subj) => {
            const masteryPct = Math.round(subj.mastery_score * 100);
            const isUrgent = subj.days_left <= 14;

            return (
              <Card key={subj.id} className="overflow-hidden">
                <div
                  className="h-1.5 w-full"
                  style={{ backgroundColor: subj.color }}
                />
                <CardHeader className="pb-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <CardTitle className="truncate text-base">
                        {subj.name}
                      </CardTitle>
                      <CardDescription className="mt-1 flex flex-wrap items-center gap-2">
                        {subj.code && (
                          <span className="font-mono text-xs font-medium text-[var(--text-primary)]">
                            {subj.code}
                          </span>
                        )}
                        <span className="text-xs">
                          Thi ngày{" "}
                          <span className="font-mono">{subj.exam_date}</span>
                        </span>
                      </CardDescription>
                    </div>

                    <Badge variant={isUrgent ? "warning" : "info"}>
                      <CalendarClock className="mr-1 h-3 w-3" />
                      {subj.days_left} ngày
                    </Badge>
                  </div>
                </CardHeader>

                <CardContent className="space-y-4">
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-[var(--text-secondary)]">
                        Độ thành thạo (Mastery)
                      </span>
                      <span className="font-mono font-semibold text-[var(--text-primary)]">
                        {masteryPct}%
                      </span>
                    </div>
                    <Progress value={masteryPct} />
                  </div>

                  <div className="grid grid-cols-2 gap-2 rounded-md bg-[var(--bg-surface-muted)] p-3 text-xs">
                    <div>
                      <span className="text-[var(--text-secondary)]">
                        Ngưỡng FSRS:
                      </span>{" "}
                      <span className="font-mono font-semibold">
                        {Math.round(subj.target_retention * 100)}%
                      </span>
                    </div>
                    <div>
                      <span className="text-[var(--text-secondary)]">
                        Ngày đệm:
                      </span>{" "}
                      <span className="font-mono font-semibold">
                        {subj.buffer_days} ngày
                      </span>
                    </div>
                    <div>
                      <span className="text-[var(--text-secondary)]">
                        Trọng số:
                      </span>{" "}
                      <span className="font-mono font-semibold">
                        {subj.severity_weight.toFixed(2)}
                      </span>
                    </div>
                    <div>
                      <span className="text-[var(--text-secondary)]">
                        Phút/đơn vị:
                      </span>{" "}
                      <span className="font-mono font-semibold">
                        {subj.daily_unit_minutes}p
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-default)] pt-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant="secondary">
                        Đến hạn: {subj.due_cards_count}
                      </Badge>
                      {subj.pending_verify_count > 0 && (
                        <Badge variant="warning">
                          Chờ hậu kiểm: {subj.pending_verify_count}
                        </Badge>
                      )}
                    </div>

                    <div className="flex items-center gap-1">
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        onClick={() => openEditModal(subj)}
                        aria-label={`Sửa môn ${subj.name}`}
                        title="Chỉnh sửa"
                      >
                        <Pencil className="h-4 w-4" />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        onClick={() => setDeletingSubject(subj)}
                        aria-label={`Xóa môn ${subj.name}`}
                        title="Xóa môn học"
                      >
                        <Trash2 className="h-4 w-4 text-[var(--status-danger)]" />
                      </Button>
                    </div>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {/* Dialog Thêm / Sửa Môn học */}
      <Dialog open={formOpen} onOpenChange={setFormOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>
              {editingSubject ? "Cập nhật môn học" : "Thêm môn học mới"}
            </DialogTitle>
            <DialogDescription>
              Các tham số này quyết định trực tiếp thứ tự ưu tiên trên Dashboard và ngưỡng ghi nhớ FSRS.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSaveSubject} className="mt-4 space-y-4">
            {formError && (
              <Alert variant="danger">
                <AlertDescription>{formError}</AlertDescription>
              </Alert>
            )}

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="subj-name">Tên môn học</Label>
                <Input
                  id="subj-name"
                  required
                  maxLength={160}
                  placeholder="VD: Cơ sở dữ liệu (PTIT)"
                  value={formState.name}
                  onChange={(e) =>
                    setFormState((s) => ({ ...s, name: e.target.value }))
                  }
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="subj-code">Mã học phần</Label>
                <Input
                  id="subj-code"
                  maxLength={32}
                  placeholder="INT1313"
                  value={formState.code}
                  onChange={(e) =>
                    setFormState((s) => ({ ...s, code: e.target.value }))
                  }
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="subj-exam-date">Ngày thi dự kiến</Label>
                <Input
                  id="subj-exam-date"
                  type="date"
                  required
                  min={getTodayDateInput()}
                  value={formState.exam_date}
                  onChange={(e) =>
                    setFormState((s) => ({ ...s, exam_date: e.target.value }))
                  }
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="subj-buffer">Số ngày đệm tổng hợp (0–7)</Label>
                <Input
                  id="subj-buffer"
                  type="number"
                  min={0}
                  max={7}
                  step={1}
                  required
                  value={formState.buffer_days}
                  onChange={(e) =>
                    setFormState((s) => ({ ...s, buffer_days: e.target.value }))
                  }
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="subj-severity">
                  Trọng số mức độ (0.80–1.50)
                </Label>
                <Input
                  id="subj-severity"
                  type="number"
                  min={0.8}
                  max={1.5}
                  step={0.05}
                  required
                  value={formState.severity_weight}
                  onChange={(e) =>
                    setFormState((s) => ({
                      ...s,
                      severity_weight: e.target.value,
                    }))
                  }
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="subj-unit-mins">
                  Phút / 1 câu hoặc bài (1–60)
                </Label>
                <Input
                  id="subj-unit-mins"
                  type="number"
                  min={1}
                  max={60}
                  step={1}
                  required
                  value={formState.daily_unit_minutes}
                  onChange={(e) =>
                    setFormState((s) => ({
                      ...s,
                      daily_unit_minutes: e.target.value,
                    }))
                  }
                />
              </div>
            </div>

            <div className="space-y-2">
              <Label>Màu nhận diện</Label>
              <div className="flex flex-wrap gap-2.5">
                {COLOR_PRESETS.map((preset) => {
                  const selected = formState.color === preset.hex;
                  return (
                    <button
                      key={preset.hex}
                      type="button"
                      onClick={() =>
                        setFormState((s) => ({ ...s, color: preset.hex }))
                      }
                      aria-label={preset.label}
                      title={preset.label}
                      className="flex h-9 w-9 items-center justify-center rounded-md border border-[var(--border-default)] transition-transform hover:scale-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)]"
                      style={{ backgroundColor: preset.hex }}
                    >
                      {selected && <Check className="h-4 w-4 text-white" />}
                    </button>
                  );
                })}
              </div>
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setFormOpen(false)}
              >
                Hủy
              </Button>
              <Button type="submit" disabled={submitting}>
                {submitting
                  ? "Đang lưu..."
                  : editingSubject
                    ? "Lưu thay đổi"
                    : "Tạo môn học"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Dialog Xác nhận Xóa */}
      <Dialog
        open={Boolean(deletingSubject)}
        onOpenChange={(open) => {
          if (!open) setDeletingSubject(null);
        }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Xác nhận xóa môn học</DialogTitle>
            <DialogDescription>
              Bạn có chắc chắn muốn xóa môn{" "}
              <span className="font-semibold text-[var(--text-primary)]">
                {deletingSubject?.name}
              </span>
              ? Toàn bộ tài liệu, câu hỏi và thẻ FSRS thuộc môn này sẽ bị xóa vĩnh viễn.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setDeletingSubject(null)}
            >
              Hủy
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={deleting}
              onClick={handleDeleteSubject}
            >
              {deleting ? "Đang xóa..." : "Xóa vĩnh viễn"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
