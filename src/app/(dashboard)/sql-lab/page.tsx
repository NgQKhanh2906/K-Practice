"use client";

import * as React from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Database,
  FileCode2,
  FileUp,
  Filter,
  Loader2,
  RefreshCw,
  Search,
  Sparkles,
  UploadCloud,
} from "lucide-react";
import { EmptyState } from "@/components/shared/empty-state";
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
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { Select } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import type { SqlContent, SqlTaxonomyTag } from "@/lib/db/schema";
import {
  SQL_TAXONOMY_LIST,
  SQL_TAXONOMY_MAP,
} from "@/lib/sql-judge/taxonomy";
import { cn } from "@/lib/utils";

interface SubjectOption {
  id: string;
  name: string;
  code: string | null;
  color: string;
}

interface SqlStudyItemRow {
  id: string;
  subject_id: string;
  subject_name: string;
  topic_tag: string;
  taxonomy_tag: SqlTaxonomyTag | null;
  difficulty_level: number;
  content_json: SqlContent;
  is_verified: boolean;
  fsrs_state: "new" | "learning" | "review" | "relearning" | null;
  fsrs_lapses: number;
  created_at: string;
}

interface ImportHtmlResult {
  imported: Array<{
    study_item_id: string;
    title: string;
    taxonomy_tag: string;
    grading_mode: "dql" | "dml" | "ddl";
    sandbox_verified: boolean;
  }>;
  failed: Array<{
    filename: string;
    error: string;
  }>;
}

type CompletionFilter = "all" | "completed" | "in_progress" | "not_started";
type GradingModeFilter = "all" | "dql" | "dml" | "ddl";

function getCompletionBucket(
  fsrsState: SqlStudyItemRow["fsrs_state"]
): Exclude<CompletionFilter, "all"> {
  if (fsrsState === "review") return "completed";
  if (fsrsState === "learning" || fsrsState === "relearning") {
    return "in_progress";
  }
  return "not_started";
}

function getCompletionLabel(
  bucket: Exclude<CompletionFilter, "all">
): { label: string; variant: "success" | "warning" | "secondary" } {
  if (bucket === "completed") {
    return { label: "Đã hoàn thành", variant: "success" };
  }
  if (bucket === "in_progress") {
    return { label: "Đang luyện", variant: "warning" };
  }
  return { label: "Chưa làm", variant: "secondary" };
}

function getTaxonomySlug(tag: SqlTaxonomyTag): string {
  return tag.replace(/_/g, "-");
}

export default function SqlLabListPage() {
  const [items, setItems] = React.useState<SqlStudyItemRow[]>([]);
  const [subjects, setSubjects] = React.useState<SubjectOption[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);
  const [coldStartBanner, setColdStartBanner] = React.useState(false);

  // Filters
  const [selectedTaxonomy, setSelectedTaxonomy] = React.useState<
    SqlTaxonomyTag | "all"
  >("all");
  const [selectedMode, setSelectedMode] =
    React.useState<GradingModeFilter>("all");
  const [selectedStatus, setSelectedStatus] =
    React.useState<CompletionFilter>("all");
  const [selectedSubjectId, setSelectedSubjectId] =
    React.useState<string>("all");
  const [searchQuery, setSearchQuery] = React.useState("");

  // Import HTML Modal State
  const [importOpen, setImportOpen] = React.useState(false);
  const [importSubjectId, setImportSubjectId] = React.useState("");
  const [selectedFiles, setSelectedFiles] = React.useState<File[]>([]);
  const [importing, setImporting] = React.useState(false);
  const [importError, setImportError] = React.useState<string | null>(null);
  const [importResult, setImportResult] =
    React.useState<ImportHtmlResult | null>(null);

  const fetchSqlLabPayload = React.useCallback(async () => {
    const [itemsRes, subjectsRes] = await Promise.all([
      fetch("/api/study-items?item_type=sql&limit=100", { cache: "no-store" }),
      fetch("/api/subjects", { cache: "no-store" }),
    ]);

    const itemsJson = (await itemsRes.json()) as {
      data?: SqlStudyItemRow[];
      error?: { message?: string };
    };
    const subjectsJson = (await subjectsRes.json()) as {
      data?: SubjectOption[];
      error?: { message?: string };
    };

    if (!itemsRes.ok || !itemsJson.data) {
      throw new Error(
        itemsJson.error?.message ?? "Không thể tải danh sách bài tập SQL."
      );
    }

    return {
      items: itemsJson.data,
      subjects: subjectsRes.ok && subjectsJson.data ? subjectsJson.data : null,
    };
  }, []);

  const applyLoadedPayload = React.useCallback(
    (payload: { items: SqlStudyItemRow[]; subjects: SubjectOption[] | null }) => {
      setItems(payload.items);
      if (payload.subjects) {
        setSubjects(payload.subjects);
        if (payload.subjects.length > 0) {
          const list = payload.subjects;
          setImportSubjectId((prev) => {
            if (prev) return prev;
            const csdl = list.find(
              (s) => s.id === "subj_csdl" || /cơ sở dữ liệu/i.test(s.name)
            );
            return csdl?.id ?? list[0].id;
          });
        }
      }
    },
    []
  );

  const loadData = React.useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);

    const coldTimer = window.setTimeout(() => {
      setColdStartBanner(true);
    }, 3000);

    try {
      const payload = await fetchSqlLabPayload();
      applyLoadedPayload(payload);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : "Lỗi kết nối máy chủ khi tải danh sách SQL Lab."
      );
    } finally {
      window.clearTimeout(coldTimer);
      setColdStartBanner(false);
      setLoading(false);
    }
  }, [applyLoadedPayload, fetchSqlLabPayload]);

  React.useEffect(() => {
    let active = true;
    const coldTimer = window.setTimeout(() => {
      if (active) setColdStartBanner(true);
    }, 3000);

    const urlTax = new URLSearchParams(window.location.search).get(
      "taxonomy"
    ) as SqlTaxonomyTag | null;

    fetchSqlLabPayload()
      .then((payload) => {
        if (!active) return;
        applyLoadedPayload(payload);
        if (urlTax && SQL_TAXONOMY_LIST.some((t) => t.id === urlTax)) {
          setSelectedTaxonomy(urlTax);
        }
        setErrorMsg(null);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setErrorMsg(
          err instanceof Error
            ? err.message
            : "Lỗi kết nối máy chủ khi tải danh sách SQL Lab."
        );
      })
      .finally(() => {
        window.clearTimeout(coldTimer);
        if (active) {
          setColdStartBanner(false);
          setLoading(false);
        }
      });

    return () => {
      active = false;
      window.clearTimeout(coldTimer);
    };
  }, [applyLoadedPayload, fetchSqlLabPayload]);

  const taxonomyCounts = React.useMemo(() => {
    const counts: Record<string, number> = {};
    for (const tax of SQL_TAXONOMY_LIST) {
      counts[tax.id] = 0;
    }
    for (const item of items) {
      if (item.taxonomy_tag && counts[item.taxonomy_tag] !== undefined) {
        counts[item.taxonomy_tag] += 1;
      }
    }
    return counts;
  }, [items]);

  const completionStats = React.useMemo(() => {
    let completed = 0;
    let inProgress = 0;
    let notStarted = 0;
    for (const item of items) {
      const bucket = getCompletionBucket(item.fsrs_state);
      if (bucket === "completed") completed += 1;
      else if (bucket === "in_progress") inProgress += 1;
      else notStarted += 1;
    }
    const total = items.length;
    const pct = total > 0 ? Math.round((completed / total) * 100) : 0;
    return { total, completed, inProgress, notStarted, pct };
  }, [items]);

  const filteredItems = React.useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return items.filter((item) => {
      if (
        selectedTaxonomy !== "all" &&
        item.taxonomy_tag !== selectedTaxonomy
      ) {
        return false;
      }
      if (
        selectedMode !== "all" &&
        item.content_json?.grading_mode !== selectedMode
      ) {
        return false;
      }
      if (selectedSubjectId !== "all" && item.subject_id !== selectedSubjectId) {
        return false;
      }
      if (selectedStatus !== "all") {
        if (getCompletionBucket(item.fsrs_state) !== selectedStatus) {
          return false;
        }
      }
      if (q) {
        const title = (item.content_json?.title ?? "").toLowerCase();
        const topic = (item.topic_tag ?? "").toLowerCase();
        const prompt = (item.content_json?.prompt_markdown ?? "").toLowerCase();
        if (
          !title.includes(q) &&
          !topic.includes(q) &&
          !prompt.includes(q)
        ) {
          return false;
        }
      }
      return true;
    });
  }, [
    items,
    searchQuery,
    selectedMode,
    selectedStatus,
    selectedSubjectId,
    selectedTaxonomy,
  ]);

  const handleOpenImportModal = () => {
    setImportError(null);
    setImportResult(null);
    setSelectedFiles([]);
    setImportOpen(true);
  };

  const handleImportSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setImportError(null);
    setImportResult(null);

    if (!importSubjectId) {
      setImportError("Vui lòng chọn môn học đích trước khi nhập đề SQL.");
      return;
    }
    if (selectedFiles.length === 0) {
      setImportError("Vui lòng chọn ít nhất một tệp .html từ DBLab PTIT.");
      return;
    }

    setImporting(true);
    try {
      const formData = new FormData();
      formData.append("subject_id", importSubjectId);
      for (const file of selectedFiles) {
        formData.append("files[]", file);
      }

      const res = await fetch("/api/sql-lab/import-html", {
        method: "POST",
        body: formData,
      });

      const json = (await res.json()) as {
        data?: ImportHtmlResult;
        error?: { message?: string };
      };

      if (!res.ok || !json.data) {
        setImportError(
          json.error?.message ?? "Không thể phân tích và nhập đề HTML lúc này."
        );
        return;
      }

      setImportResult(json.data);
      if (json.data.imported.length > 0) {
        await loadData();
      }
    } catch {
      setImportError("Lỗi kết nối máy chủ khi tải lên tệp .html.");
    } finally {
      setImporting(false);
    }
  };

  return (
    <div className="space-y-6">
      {coldStartBanner && (
        <Alert variant="info">
          <div className="flex items-start gap-2.5">
            <Sparkles className="mt-0.5 h-4 w-4 shrink-0" />
            <div>
              <AlertTitle>Đang đánh thức máy chủ Render Free</AlertTitle>
              <AlertDescription className="text-xs">
                Quá trình tải đầu tiên sau thời gian nghỉ có thể mất 30–50 giây.
              </AlertDescription>
            </div>
          </div>
        </Alert>
      )}

      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">
            Phòng Lab Thực hành SQL (MySQL 8.0)
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Luyện tập truy vấn DQL, thao tác DML và thiết kế DDL theo chuẩn 10
            nhóm kỹ thuật db-pshit &amp; DBLab PTIT.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={() => void loadData()}
            disabled={loading}
          >
            <RefreshCw className={cn("h-4 w-4", loading && "animate-spin")} />
            Làm mới
          </Button>
          <Button type="button" onClick={handleOpenImportModal}>
            <UploadCloud className="h-4 w-4" />
            Import đề .html DBLab
          </Button>
        </div>
      </div>

      {/* Loading Skeleton */}
      {loading && (
        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {Array.from({ length: 4 }).map((_, idx) => (
              <Card key={idx}>
                <CardContent className="space-y-2 p-4">
                  <Skeleton className="h-4 w-24" />
                  <Skeleton className="h-7 w-16" />
                </CardContent>
              </Card>
            ))}
          </div>
          <div className="grid gap-4 md:grid-cols-2">
            {Array.from({ length: 4 }).map((_, idx) => (
              <Card key={idx}>
                <CardContent className="space-y-3 p-5">
                  <Skeleton className="h-5 w-32" />
                  <Skeleton className="h-6 w-3/4" />
                  <Skeleton className="h-4 w-full" />
                </CardContent>
              </Card>
            ))}
          </div>
        </div>
      )}

      {/* Error State */}
      {!loading && errorMsg && (
        <Alert variant="danger">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <div>
                <AlertTitle>Không thể tải dữ liệu SQL Lab</AlertTitle>
                <AlertDescription>{errorMsg}</AlertDescription>
              </div>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => void loadData()}
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Thử lại
            </Button>
          </div>
        </Alert>
      )}

      {/* Main Content */}
      {!loading && !errorMsg && (
        <>
          {/* Completion Summary Strip */}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Card>
              <CardContent className="p-5">
                <p className="text-xs font-medium text-[var(--text-secondary)]">
                  Tổng bài tập SQL
                </p>
                <p className="mt-1 font-mono text-2xl font-bold text-[var(--text-primary)] tabular-nums">
                  {completionStats.total}
                </p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-5">
                <p className="text-xs font-medium text-[var(--text-secondary)]">
                  Đã hoàn thành (Review)
                </p>
                <p className="mt-1 font-mono text-2xl font-bold text-[var(--status-success)] tabular-nums">
                  {completionStats.completed}
                </p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-5">
                <p className="text-xs font-medium text-[var(--text-secondary)]">
                  Đang luyện / Chưa làm
                </p>
                <p className="mt-1 font-mono text-2xl font-bold text-[var(--text-primary)] tabular-nums">
                  {completionStats.inProgress} / {completionStats.notStarted}
                </p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="space-y-2 p-5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-[var(--text-secondary)]">
                    Tỷ lệ hoàn thành
                  </span>
                  <span className="font-mono font-semibold text-[var(--text-primary)] tabular-nums">
                    {completionStats.pct}%
                  </span>
                </div>
                <Progress value={completionStats.pct} />
              </CardContent>
            </Card>
          </div>

          {items.length === 0 ? (
            <EmptyState
              icon={<Database className="h-6 w-6" />}
              illustrationSrc="/images/nature/empty-sql-pond.png"
              illustrationAlt="Hồ nước pha lê với các hàng đá cuội gọn gàng"
              title="Chưa có bài tập SQL nào"
              description="Hãy nhập tệp đề bài .html từ DBLab PTIT (hoặc chạy seed dữ liệu mẫu) để bắt đầu thực hành trên Sandbox MySQL 8.0."
              actionLabel="Import đề .html DBLab"
              onAction={handleOpenImportModal}
            />
          ) : (
            <>
              {/* 10-Taxonomy Pill Matrix & Mode Filters */}
              <Card>
                <CardHeader className="border-b border-[var(--border-default)] px-5 py-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <CardTitle className="flex items-center gap-2 text-sm">
                      <Filter className="h-4 w-4 text-[var(--brand-primary)]" />
                      Ma trận 10 nhóm Taxonomy SQL (db-pshit) &amp; Bộ lọc
                    </CardTitle>
                    <button
                      type="button"
                      onClick={() => setSelectedTaxonomy("all")}
                      className={cn(
                        "inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1 text-xs font-medium transition-[background-color,border-color,color] duration-150",
                        selectedTaxonomy === "all"
                          ? "border-[var(--brand-primary)] bg-[var(--brand-primary)] text-white shadow-sm"
                          : "border-[var(--border-default)] bg-[var(--bg-surface-muted)]/60 text-[var(--text-secondary)] hover:bg-[var(--bg-surface-muted)]"
                      )}
                    >
                      <span>Tất cả nhóm</span>
                      <span className="font-mono tabular-nums opacity-85">
                        ({items.length})
                      </span>
                    </button>
                  </div>
                </CardHeader>

                <CardContent className="space-y-4 p-5">
                  {/* 10-Taxonomy Pill Matrix (2 cols mobile, 5 cols desktop) */}
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-5">
                    {SQL_TAXONOMY_LIST.map((tax) => {
                      const active = selectedTaxonomy === tax.id;
                      const slug = getTaxonomySlug(tax.id);
                      const count = taxonomyCounts[tax.id] ?? 0;
                      return (
                        <button
                          key={tax.id}
                          type="button"
                          title={tax.description}
                          onClick={() =>
                            setSelectedTaxonomy(active ? "all" : tax.id)
                          }
                          style={
                            active
                              ? {
                                  color: `var(--tax-${slug}-text)`,
                                  backgroundColor: `var(--tax-${slug}-bg)`,
                                  borderColor: `var(--tax-${slug}-text)`,
                                }
                              : undefined
                          }
                          className={cn(
                            "flex items-center justify-between gap-2 rounded-full border px-3 py-2 text-left text-xs font-medium transition-[background-color,border-color,color,box-shadow] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)]",
                            active
                              ? "shadow-[var(--shadow-bento-card)]"
                              : "border-[var(--border-default)] bg-[var(--bg-surface-muted)]/40 text-[var(--text-secondary)] hover:border-[var(--border-focus)]/45 hover:bg-[var(--bg-surface-muted)]"
                          )}
                        >
                          <span className="flex min-w-0 items-center gap-2">
                            <span
                              className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full font-mono text-[10px] font-semibold tabular-nums"
                              style={{
                                color: `var(--tax-${slug}-text)`,
                                backgroundColor: `var(--tax-${slug}-bg)`,
                              }}
                            >
                              {tax.code}
                            </span>
                            <span className="truncate">{tax.name}</span>
                          </span>
                          <span className="shrink-0 font-mono text-[11px] tabular-nums opacity-80">
                            {count}
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  {/* Mode Pills + Secondary Filters */}
                  <div className="flex flex-col gap-3 border-t border-[var(--border-default)] pt-4 lg:flex-row lg:items-center lg:justify-between">
                    <div
                      role="group"
                      aria-label="Lọc theo chế độ chấm SQL"
                      className="inline-flex flex-wrap items-center gap-1 rounded-full border border-[var(--border-default)] bg-[var(--bg-surface-muted)] p-1"
                    >
                      {(
                        [
                          { value: "all", label: "Mọi chế độ" },
                          { value: "dql", label: "DQL (SELECT)" },
                          { value: "dml", label: "DML" },
                          { value: "ddl", label: "DDL" },
                        ] as const
                      ).map((modeOpt) => {
                        const isModeActive = selectedMode === modeOpt.value;
                        return (
                          <button
                            key={modeOpt.value}
                            type="button"
                            onClick={() => setSelectedMode(modeOpt.value)}
                            className={cn(
                              "rounded-full px-3 py-1 text-xs font-medium transition-[background-color,color,box-shadow] duration-150",
                              isModeActive
                                ? "bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm"
                                : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                            )}
                          >
                            {modeOpt.label}
                          </button>
                        );
                      })}
                    </div>

                    <div className="grid flex-1 gap-3 sm:grid-cols-3">
                      <div className="relative">
                        <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
                        <Input
                          value={searchQuery}
                          onChange={(e) => setSearchQuery(e.target.value)}
                          placeholder="Tìm tên bài, mã bài..."
                          className="pl-10"
                          aria-label="Tìm kiếm bài tập SQL"
                        />
                      </div>

                      <Select
                        value={selectedStatus}
                        onChange={(e) =>
                          setSelectedStatus(e.target.value as CompletionFilter)
                        }
                        aria-label="Lọc theo trạng thái hoàn thành"
                      >
                        <option value="all">Tất cả trạng thái</option>
                        <option value="not_started">Chưa làm</option>
                        <option value="in_progress">Đang luyện</option>
                        <option value="completed">Đã hoàn thành</option>
                      </Select>

                      <Select
                        value={selectedSubjectId}
                        onChange={(e) => setSelectedSubjectId(e.target.value)}
                        aria-label="Lọc theo môn học"
                      >
                        <option value="all">Tất cả môn học</option>
                        {subjects.map((subj) => (
                          <option key={subj.id} value={subj.id}>
                            {subj.name}
                          </option>
                        ))}
                      </Select>
                    </div>
                  </div>
                </CardContent>
              </Card>

              {/* Filtered List */}
              {filteredItems.length === 0 ? (
                <EmptyState
                  icon={<FileCode2 className="h-6 w-6" />}
                  title="Không có bài tập phù hợp bộ lọc"
                  description="Thử bỏ bớt điều kiện lọc Taxonomy, chế độ chấm hoặc từ khóa tìm kiếm."
                  actionLabel="Xóa toàn bộ bộ lọc"
                  onAction={() => {
                    setSelectedTaxonomy("all");
                    setSelectedMode("all");
                    setSelectedStatus("all");
                    setSelectedSubjectId("all");
                    setSearchQuery("");
                  }}
                />
              ) : (
                <div className="grid gap-4 md:grid-cols-2">
                  {filteredItems.map((item) => {
                    const taxMeta = item.taxonomy_tag
                      ? SQL_TAXONOMY_MAP[item.taxonomy_tag]
                      : null;
                    const taxSlug = item.taxonomy_tag
                      ? getTaxonomySlug(item.taxonomy_tag)
                      : null;
                    const bucket = getCompletionBucket(item.fsrs_state);
                    const statusBadge = getCompletionLabel(bucket);

                    return (
                      <Card
                        key={item.id}
                        className="flex flex-col justify-between rounded-[22px] transition-[border-color,box-shadow] duration-150 hover:border-[var(--border-focus)]"
                      >
                        <CardHeader className="space-y-2 pb-3">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-1.5">
                              {taxMeta && taxSlug && (
                                <span
                                  className="inline-flex items-center rounded-full px-3 py-0.5 text-xs font-medium"
                                  style={{
                                    color: `var(--tax-${taxSlug}-text)`,
                                    backgroundColor: `var(--tax-${taxSlug}-bg)`,
                                  }}
                                >
                                  {taxMeta.code}. {taxMeta.name}
                                </span>
                              )}
                              <Badge
                                variant="outline"
                                className="font-mono uppercase"
                              >
                                {item.content_json?.grading_mode ?? "dql"}
                              </Badge>
                            </div>

                            <Badge variant={statusBadge.variant}>
                              {bucket === "completed" && (
                                <CheckCircle2 className="mr-1 h-3 w-3" />
                              )}
                              {statusBadge.label}
                            </Badge>
                          </div>

                          <CardTitle className="text-base leading-snug">
                            {item.content_json?.title || item.topic_tag}
                          </CardTitle>
                        </CardHeader>

                        <CardContent className="flex flex-col justify-between gap-4 pt-0">
                          <p className="line-clamp-2 text-xs leading-relaxed text-[var(--text-secondary)]">
                            {item.content_json?.prompt_markdown}
                          </p>

                          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-default)] pt-3">
                            <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--text-secondary)]">
                              <span>{item.subject_name}</span>
                              {item.content_json?.target_tables?.length > 0 && (
                                <span className="font-mono text-[11px] text-[var(--text-muted)]">
                                  ({item.content_json.target_tables.join(", ")})
                                </span>
                              )}
                            </div>

                            <Link
                              href={`/sql-lab/${item.id}`}
                              className="inline-flex h-8 items-center gap-1.5 rounded-full bg-[var(--brand-primary)] px-4 text-xs font-medium text-white shadow-sm transition-[background-color] duration-150 hover:bg-[var(--brand-primary-hover)]"
                            >
                              Mở phòng Lab
                              <ArrowRight className="h-3.5 w-3.5" />
                            </Link>
                          </div>
                        </CardContent>
                      </Card>
                    );
                  })}
                </div>
              )}
            </>
          )}
        </>
      )}

      {/* Import .html DBLab Modal */}
      <Dialog open={importOpen} onOpenChange={setImportOpen}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <FileUp className="h-5 w-5 text-[var(--brand-primary)]" />
              Import đề bài SQL (.html DBLab / db-pshit)
            </DialogTitle>
            <DialogDescription>
              Tải lên 1 hoặc nhiều tệp .html từ hệ thống DBLab PTIT. Hệ thống sẽ
              phân tích đề bài, sinh dữ liệu kiểm thử MySQL 8.0 và chạy xác minh
              trên Sandbox trước khi lưu.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={(e) => void handleImportSubmit(e)} className="mt-4 space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="import-subject">Môn học đích</Label>
              {subjects.length === 0 ? (
                <p className="text-xs text-[var(--status-danger)]">
                  Bạn chưa có môn học nào. Hãy tạo môn học trước tại trang{" "}
                  <Link href="/subjects" className="underline">
                    Môn học
                  </Link>
                  .
                </p>
              ) : (
                <Select
                  id="import-subject"
                  value={importSubjectId}
                  onChange={(e) => setImportSubjectId(e.target.value)}
                >
                  {subjects.map((subj) => (
                    <option key={subj.id} value={subj.id}>
                      {subj.name} {subj.code ? `(${subj.code})` : ""}
                    </option>
                  ))}
                </Select>
              )}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="import-html-files">
                Chọn tệp .html đề bài (tối đa 5 MB / tệp)
              </Label>
              <Input
                id="import-html-files"
                type="file"
                accept=".html,.htm"
                multiple
                onChange={(e) => {
                  const list = Array.from(e.target.files ?? []);
                  setSelectedFiles(list);
                }}
              />
              {selectedFiles.length > 0 && (
                <p className="text-xs text-[var(--text-secondary)]">
                  Đã chọn {selectedFiles.length} tệp:{" "}
                  <span className="font-mono">
                    {selectedFiles.map((f) => f.name).join(", ")}
                  </span>
                </p>
              )}
            </div>

            {importError && (
              <Alert variant="danger">
                <AlertDescription className="text-xs">
                  {importError}
                </AlertDescription>
              </Alert>
            )}

            {importResult && (
              <div className="space-y-2 rounded-[18px] border border-[var(--border-default)] bg-[var(--bg-surface-muted)]/50 p-3.5 text-xs">
                <p className="font-semibold text-[var(--text-primary)]">
                  Kết quả nhập đề: {importResult.imported.length} thành công,{" "}
                  {importResult.failed.length} thất bại
                </p>
                {importResult.imported.map((imp) => (
                  <div
                    key={imp.study_item_id}
                    className="flex items-center justify-between gap-2 rounded-[14px] bg-[var(--status-success-bg)] px-3 py-2 text-[var(--status-success)]"
                  >
                    <span className="truncate font-medium">
                      {imp.title} ({imp.taxonomy_tag})
                    </span>
                    <Link
                      href={`/sql-lab/${imp.study_item_id}`}
                      className="shrink-0 font-semibold underline"
                    >
                      Làm ngay
                    </Link>
                  </div>
                ))}
                {importResult.failed.map((fail, idx) => (
                  <div
                    key={idx}
                    className="rounded-[14px] bg-[var(--status-danger-bg)] px-3 py-2 text-[var(--status-danger)]"
                  >
                    <strong>{fail.filename}:</strong> {fail.error}
                  </div>
                ))}
              </div>
            )}

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setImportOpen(false)}
                disabled={importing}
              >
                Đóng
              </Button>
              <Button
                type="submit"
                disabled={importing || subjects.length === 0}
              >
                {importing ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Đang phân tích &amp; kiểm thử...
                  </>
                ) : (
                  <>
                    <UploadCloud className="h-4 w-4" />
                    Tải lên &amp; Xác minh Sandbox
                  </>
                )}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
