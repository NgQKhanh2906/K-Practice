"use client";

import * as React from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowUpRight,
  BookOpen,
  CalendarClock,
  Check,
  Database,
  FileQuestion,
  FileText,
  FolderOpen,
  Pencil,
  Plus,
  RefreshCw,
  Search,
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
import { NumericInput } from "@/components/ui/numeric-input";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/shared/empty-state";
import { InfoTooltip } from "@/components/ui/info-tooltip";
import { useToast } from "@/components/ui/toast";
import { parseNumericDraft } from "@/lib/numeric-input";
import { cn } from "@/lib/utils";

const COLOR_PRESETS = [
  { hex: "#2563EB", label: "Xanh dương" },
  { hex: "#0D9488", label: "Xanh ngọc" },
  { hex: "#7C3AED", label: "Tím" },
  { hex: "#D97706", label: "Hổ phách" },
  { hex: "#DC2626", label: "Đỏ thẫm" },
  { hex: "#4F46E5", label: "Chàm" },
] as const;

type SubjectFilterTab = "all" | "urgent" | "due" | "pending_verify";

interface SubjectItem {
  id: string;
  is_system?: boolean;
  name: string;
  code: string | null;
  slug?: string;
  department_prefix?: string | null;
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
  item_counts?: {
    mcq: number;
    essay: number;
    sql: number;
    documents: number;
  };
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
  const { toast } = useToast();
  const [subjectsList, setSubjectsList] = React.useState<SubjectItem[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);
  const [activeFilter, setActiveFilter] = React.useState<SubjectFilterTab>("all");
  const [prefixFilter, setPrefixFilter] = React.useState<string>("ALL");
  const [searchQuery, setSearchQuery] = React.useState<string>("");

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

    if (!formState.name.trim()) {
      setFormError("Vui lòng nhập tên môn học.");
      return;
    }

    const bufferCheck = parseNumericDraft(formState.buffer_days, {
      min: 0,
      max: 7,
      integer: true,
      label: "Số ngày đệm",
    });
    if (!bufferCheck.valid || bufferCheck.value === null) {
      setFormError(bufferCheck.error ?? "Số ngày đệm phải là số nguyên từ 0 đến 7.");
      return;
    }

    const severityCheck = parseNumericDraft(formState.severity_weight, {
      min: 0.8,
      max: 1.5,
      integer: false,
      label: "Trọng số mức độ",
    });
    if (!severityCheck.valid || severityCheck.value === null) {
      setFormError(
        severityCheck.error ?? "Trọng số mức độ nghiêm trọng phải nằm trong [0.8, 1.5]."
      );
      return;
    }

    const unitCheck = parseNumericDraft(formState.daily_unit_minutes, {
      min: 1,
      max: 60,
      integer: true,
      label: "Phút / 1 câu hoặc bài",
    });
    if (!unitCheck.valid || unitCheck.value === null) {
      setFormError(
        unitCheck.error ?? "Thời lượng trung bình mỗi câu/bài phải từ 1 đến 60 phút."
      );
      return;
    }

    const bufferDays = bufferCheck.value;
    const severityWeight = severityCheck.value;
    const unitMins = unitCheck.value;

    setSubmitting(true);
    try {
      const endpoint = editingSubject
        ? `/api/subjects/${editingSubject.id}`
        : "/api/subjects";
      const method = editingSubject ? "PATCH" : "POST";

      const bodyPayload = editingSubject?.is_system
        ? {
            exam_date: formState.exam_date,
            buffer_days: bufferDays,
            severity_weight: severityWeight,
            daily_unit_minutes: unitMins,
            color: formState.color,
          }
        : {
            name: formState.name.trim(),
            code: formState.code.trim() ? formState.code.trim() : null,
            exam_date: formState.exam_date,
            buffer_days: bufferDays,
            severity_weight: severityWeight,
            daily_unit_minutes: unitMins,
            color: formState.color,
          };

      const res = await fetch(endpoint, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(bodyPayload),
      });

      const payload = (await res.json()) as {
        error?: { message?: string };
      };

      if (!res.ok) {
        const msg = payload.error?.message || "Không thể lưu môn học.";
        setFormError(msg);
        toast.error("Chưa lưu được môn học", msg);
        return;
      }

      toast.success(
        editingSubject ? "Đã cập nhật môn học" : "Đã tạo môn học mới"
      );
      setFormOpen(false);
      await loadSubjects();
    } catch {
      const msg = "Không thể kết nối máy chủ khi lưu môn học.";
      setFormError(msg);
      toast.error("Mất kết nối máy chủ", msg);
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
        toast.success(`Đã xóa môn "${deletingSubject.name}"`);
        setDeletingSubject(null);
        await loadSubjects();
      } else {
        const payload = (await res.json()) as {
          error?: { message?: string };
        };
        const msg = payload.error?.message || "Không thể xóa môn học.";
        setErrorMsg(msg);
        toast.error("Không thể xóa môn học", msg);
        setDeletingSubject(null);
      }
    } catch {
      const msg = "Lỗi kết nối khi xóa môn học.";
      setErrorMsg(msg);
      toast.error("Mất kết nối máy chủ", msg);
      setDeletingSubject(null);
    } finally {
      setDeleting(false);
    }
  };

  const urgentCount = subjectsList.filter((s) => s.days_left <= 14).length;
  const totalDueCount = subjectsList.reduce(
    (sum, s) => sum + s.due_cards_count,
    0
  );
  const totalPendingVerifyCount = subjectsList.reduce(
    (sum, s) => sum + s.pending_verify_count,
    0
  );

  const availablePrefixes = React.useMemo(() => {
    const set = new Set<string>();
    for (const s of subjectsList) {
      if (s.department_prefix) {
        set.add(s.department_prefix);
      }
    }
    return Array.from(set).sort();
  }, [subjectsList]);

  const filteredSubjects = React.useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return subjectsList.filter((s) => {
      if (activeFilter === "urgent" && s.days_left > 14) return false;
      if (activeFilter === "due" && s.due_cards_count <= 0) return false;
      if (activeFilter === "pending_verify" && s.pending_verify_count <= 0) {
        return false;
      }
      if (prefixFilter !== "ALL") {
        if (prefixFilter === "OTHER") {
          if (s.department_prefix) return false;
        } else if (s.department_prefix !== prefixFilter) {
          return false;
        }
      }
      if (q) {
        const hay = `${s.name} ${s.code ?? ""} ${s.department_prefix ?? ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [subjectsList, activeFilter, prefixFilter, searchQuery]);

  const filterPills: Array<{
    key: SubjectFilterTab;
    label: string;
    count: number;
  }> = [
    { key: "all", label: "Tất cả", count: subjectsList.length },
    { key: "urgent", label: "Sắp thi <= 14 ngày", count: urgentCount },
    {
      key: "due",
      label: "Có thẻ đến hạn",
      count: subjectsList.filter((s) => s.due_cards_count > 0).length,
    },
    {
      key: "pending_verify",
      label: "Chờ hậu kiểm",
      count: subjectsList.filter((s) => s.pending_verify_count > 0).length,
    },
  ];

  return (
    <div className="space-y-5">
      {/* Bento Header Card */}
      <section className="rounded-[24px] border border-[var(--border-default)] bg-[var(--bg-surface)] p-5 shadow-[var(--shadow-bento-card)] md:p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0 space-y-1">
            <div className="flex items-center gap-2">
              <h1 className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">
                Quản lý Môn học &amp; Kỳ thi
              </h1>
              <InfoTooltip
                title="Thuật toán lập lịch & Trọng số"
                content="Các tham số ngày thi, ngày đệm và trọng số được dùng để tính mức độ ưu tiên theo Largest Remainder và điều chỉnh mục tiêu ghi nhớ của mô hình FSRS."
              />
            </div>
            <p className="text-sm text-[var(--text-secondary)]">
              Thiết lập ngày thi, số ngày đệm và mức độ ưu tiên để hệ thống sắp
              xếp lịch học hằng ngày.
            </p>
          </div>

          <Button type="button" onClick={openCreateModal} className="shrink-0">
            <Plus className="h-4 w-4" />
            Thêm môn học
          </Button>
        </div>

        {subjectsList.length > 0 && (
          <div className="mt-4 space-y-3 border-t border-[var(--border-default)] pt-4">
            <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
              <div className="relative flex-1 sm:max-w-sm">
                <Search
                  aria-hidden="true"
                  className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]"
                />
                <Input
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Tìm tên môn hoặc mã môn (VD: INT1313, BAS1153)..."
                  className="pl-9"
                />
              </div>

              {availablePrefixes.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setPrefixFilter("ALL")}
                    className={cn(
                      "rounded-full px-3 py-1 text-xs font-medium transition-[background-color,color] duration-150",
                      prefixFilter === "ALL"
                        ? "bg-[var(--brand-sky)] text-white"
                        : "bg-[var(--bg-surface-muted)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                    )}
                  >
                    Tất cả mã
                  </button>
                  {availablePrefixes.map((pref) => (
                    <button
                      key={pref}
                      type="button"
                      onClick={() => setPrefixFilter(pref)}
                      className={cn(
                        "rounded-full px-3 py-1 font-mono text-xs font-semibold transition-[background-color,color] duration-150",
                        prefixFilter === pref
                          ? "bg-[var(--brand-sky)] text-white"
                          : "bg-[var(--bg-surface-muted)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                      )}
                    >
                      {pref}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap gap-1.5">
                {filterPills.map((pill) => {
                  const selected = activeFilter === pill.key;
                  return (
                    <button
                      key={pill.key}
                      type="button"
                      onClick={() => setActiveFilter(pill.key)}
                      className={cn(
                        "inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium transition-[background-color,color] duration-150",
                        selected
                          ? "bg-[var(--brand-primary)] text-white"
                          : "bg-[var(--bg-surface-muted)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                      )}
                    >
                      <span>{pill.label}</span>
                      <span
                        className={cn(
                          "rounded-full px-1.5 py-0.5 font-mono text-[11px] tabular-nums",
                          selected
                            ? "bg-white/20 text-white"
                            : "bg-[var(--bg-surface)] text-[var(--text-primary)]"
                        )}
                      >
                        {pill.count}
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center gap-2 text-xs">
                <Badge variant="secondary" className="font-mono tabular-nums">
                  {totalDueCount} thẻ đến hạn
                </Badge>
                {totalPendingVerifyCount > 0 && (
                  <Badge variant="warning" className="font-mono tabular-nums">
                    {totalPendingVerifyCount} chờ hậu kiểm
                  </Badge>
                )}
              </div>
            </div>
          </div>
        )}
      </section>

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
              loading={loading}
              loadingText="Đang tải..."
              onClick={() => void loadSubjects()}
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>Thử lại</span>
            </Button>
          </AlertDescription>
        </Alert>
      )}

      {loading ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {[1, 2, 3].map((idx) => (
            <Card key={idx} className="rounded-[22px]">
              <CardHeader className="space-y-2">
                <Skeleton className="h-5 w-2/3" />
                <Skeleton className="h-4 w-1/3" />
              </CardHeader>
              <CardContent className="space-y-3">
                <Skeleton className="h-2 w-full" />
                <Skeleton className="h-16 w-full" />
              </CardContent>
            </Card>
          ))}
        </div>
      ) : subjectsList.length === 0 ? (
        <EmptyState
          title="Chưa có môn học nào"
          description="Thêm môn học đầu tiên với ngày thi và mức ưu tiên để bắt đầu nhập tài liệu và lập lịch ôn tập."
          icon={<BookOpen className="h-6 w-6" />}
          illustrationSrc="/images/nature/empty-subjects-meadow.png"
          illustrationAlt="Linh vật thiên nhiên đồng hành trên đồi cỏ xanh"
          actionLabel="Tạo môn học đầu tiên"
          onAction={openCreateModal}
        />
      ) : filteredSubjects.length === 0 ? (
        <EmptyState
          title="Không có môn học khớp bộ lọc"
          description="Thử chuyển sang bộ lọc Tất cả để xem toàn bộ danh sách môn học hiện có."
          icon={<BookOpen className="h-6 w-6" />}
          actionLabel="Xem tất cả môn học"
          onAction={() => {
            setActiveFilter("all");
            setPrefixFilter("ALL");
            setSearchQuery("");
          }}
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {filteredSubjects.map((subj) => {
            const masteryPct = Math.round(subj.mastery_score * 100);
            const isUrgent = subj.days_left <= 14;

            return (
              <Card key={subj.id} className="flex flex-col justify-between rounded-[22px]">
                <CardHeader className="pb-3">
                  <div className="flex items-start justify-between gap-2.5">
                    <div className="flex min-w-0 items-start gap-2.5">
                      <span
                        className="mt-1.5 h-3 w-3 shrink-0 rounded-full"
                        style={{ backgroundColor: subj.color }}
                      />
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <CardTitle className="truncate text-base">
                            {subj.name}
                          </CardTitle>
                          {subj.is_system && (
                            <Badge variant="secondary" className="text-[10px]">
                              Kho chung
                            </Badge>
                          )}
                        </div>
                        <CardDescription className="mt-1 flex flex-wrap items-center gap-1.5">
                          {subj.code && (
                            <span className="rounded-full bg-[var(--bg-surface-muted)] px-2 py-0.5 font-mono text-[11px] font-medium text-[var(--text-primary)]">
                              {subj.code}
                            </span>
                          )}
                          <span className="text-xs">
                            Thi{" "}
                            <span className="font-mono tabular-nums">
                              {subj.exam_date}
                            </span>
                          </span>
                        </CardDescription>
                      </div>
                    </div>

                    <Badge
                      variant={isUrgent ? "warning" : "info"}
                      className="shrink-0 font-mono tabular-nums"
                    >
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
                      <span className="font-mono font-semibold text-[var(--text-primary)] tabular-nums">
                        {masteryPct}%
                      </span>
                    </div>
                    <Progress value={masteryPct} />
                  </div>

                  <div className="grid grid-cols-2 gap-2.5 rounded-[18px] bg-[var(--bg-surface-muted)] p-3.5 text-xs">
                    <div>
                      <p className="text-[11px] text-[var(--text-muted)]">
                        Mục tiêu nhớ
                      </p>
                      <p className="mt-0.5 font-mono font-semibold text-[var(--text-primary)] tabular-nums">
                        {Math.round(subj.target_retention * 100)}%
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] text-[var(--text-muted)]">
                        Ngày đệm
                      </p>
                      <p className="mt-0.5 font-mono font-semibold text-[var(--text-primary)] tabular-nums">
                        {subj.buffer_days} ngày
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] text-[var(--text-muted)]">
                        Trọng số
                      </p>
                      <p className="mt-0.5 font-mono font-semibold text-[var(--text-primary)] tabular-nums">
                        {subj.severity_weight.toFixed(2)}
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] text-[var(--text-muted)]">
                        Phút/đơn vị
                      </p>
                      <p className="mt-0.5 font-mono font-semibold text-[var(--text-primary)] tabular-nums">
                        {subj.daily_unit_minutes}p
                      </p>
                    </div>
                  </div>

                  {subj.item_counts &&
                    (subj.item_counts.mcq > 0 ||
                      subj.item_counts.essay > 0 ||
                      subj.item_counts.sql > 0 ||
                      subj.item_counts.documents > 0) && (
                      <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                        {subj.item_counts.mcq > 0 && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-[var(--bg-surface-muted)] px-2.5 py-1 font-medium text-[var(--text-primary)]">
                            <FileQuestion className="h-3 w-3 text-[var(--brand-primary)]" />
                            {subj.item_counts.mcq} TN
                          </span>
                        )}
                        {subj.item_counts.essay > 0 && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-[var(--bg-surface-muted)] px-2.5 py-1 font-medium text-[var(--text-primary)]">
                            <FileText className="h-3 w-3 text-[var(--brand-sky)]" />
                            {subj.item_counts.essay} TL
                          </span>
                        )}
                        {subj.item_counts.sql > 0 && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-[var(--bg-surface-muted)] px-2.5 py-1 font-medium text-[var(--text-primary)]">
                            <Database className="h-3 w-3 text-[var(--brand-meadow)]" />
                            {subj.item_counts.sql} SQL
                          </span>
                        )}
                        {subj.item_counts.documents > 0 && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-[var(--bg-surface-muted)] px-2.5 py-1 font-medium text-[var(--text-primary)]">
                            <FolderOpen className="h-3 w-3 text-[var(--brand-sun)]" />
                            {subj.item_counts.documents} TLiệu
                          </span>
                        )}
                      </div>
                    )}

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge variant="secondary" className="font-mono tabular-nums">
                        Đến hạn: {subj.due_cards_count}
                      </Badge>
                      {subj.pending_verify_count > 0 && (
                        <Badge variant="warning" className="font-mono tabular-nums">
                          Hậu kiểm: {subj.pending_verify_count}
                        </Badge>
                      )}
                    </div>

                    <div className="flex items-center gap-1">
                      <Link
                        href={`/subjects/${encodeURIComponent(subj.slug || subj.id)}`}
                        prefetch={false}
                        aria-label={`Vào không gian môn ${subj.name}`}
                        title="Vào không gian môn học"
                        className="inline-flex h-8 items-center gap-1 rounded-full bg-[var(--brand-primary)] px-3 text-xs font-semibold text-white transition-[background-color] duration-150 hover:bg-[var(--brand-primary-hover)]"
                      >
                        <span>Vào môn</span>
                        <ArrowUpRight className="h-3.5 w-3.5" />
                      </Link>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8 rounded-full"
                        onClick={() => openEditModal(subj)}
                        aria-label={`Sửa môn ${subj.name}`}
                        title={
                          subj.is_system
                            ? "Tùy chỉnh ngày thi & lịch ôn cá nhân"
                            : "Chỉnh sửa"
                        }
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </Button>
                      {!subj.is_system && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8 rounded-full"
                          onClick={() => setDeletingSubject(subj)}
                          aria-label={`Xóa môn ${subj.name}`}
                          title="Xóa môn học"
                        >
                          <Trash2 className="h-3.5 w-3.5 text-[var(--status-danger)]" />
                        </Button>
                      )}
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
              {editingSubject
                ? editingSubject.is_system
                  ? "Tùy chỉnh lịch thi cá nhân"
                  : "Cập nhật môn học"
                : "Thêm môn học mới"}
            </DialogTitle>
            <DialogDescription>
              {editingSubject?.is_system
                ? "Tên và mã học phần của môn dùng chung được cố định. Bạn có thể tự chỉnh ngày thi, số ngày đệm, trọng số, thời lượng và màu sắc cho kế hoạch học của riêng mình."
                : "Các tham số này quyết định thứ tự ưu tiên trên Dashboard và tần suất nhắc ôn."}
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
                  disabled={Boolean(editingSubject?.is_system)}
                  maxLength={160}
                  placeholder="Nhập tên môn học của bạn"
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
                  disabled={Boolean(editingSubject?.is_system)}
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
                <Label htmlFor="subj-buffer">Số ngày đệm tổng hợp (0-7)</Label>
                <NumericInput
                  id="subj-buffer"
                  min={0}
                  max={7}
                  required
                  value={formState.buffer_days}
                  onValueChange={(nextRaw) =>
                    setFormState((s) => ({ ...s, buffer_days: nextRaw }))
                  }
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="subj-severity">
                  Trọng số mức độ (0.80-1.50)
                </Label>
                <NumericInput
                  id="subj-severity"
                  allowDecimal
                  min={0.8}
                  max={1.5}
                  required
                  value={formState.severity_weight}
                  onValueChange={(nextRaw) =>
                    setFormState((s) => ({
                      ...s,
                      severity_weight: nextRaw,
                    }))
                  }
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="subj-unit-mins">
                  Phút / 1 câu hoặc bài (1-60)
                </Label>
                <NumericInput
                  id="subj-unit-mins"
                  min={1}
                  max={60}
                  required
                  value={formState.daily_unit_minutes}
                  onValueChange={(nextRaw) =>
                    setFormState((s) => ({
                      ...s,
                      daily_unit_minutes: nextRaw,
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
                      className="flex h-9 w-9 items-center justify-center rounded-full border border-[var(--border-default)] transition-transform duration-150 hover:scale-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)]"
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
              <Button
                type="submit"
                loading={submitting}
                loadingText="Đang lưu..."
              >
                <span>{editingSubject ? "Lưu thay đổi" : "Tạo môn học"}</span>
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
              ? Toàn bộ tài liệu, câu hỏi và thẻ ôn tập thuộc môn này sẽ bị xóa
              vĩnh viễn.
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
              loading={deleting}
              loadingText="Đang xóa..."
              onClick={handleDeleteSubject}
            >
              <span>Xóa vĩnh viễn</span>
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
