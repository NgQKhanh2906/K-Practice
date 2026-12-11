"use client";

import * as React from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Database,
  FileCode2,
  Filter,
  RefreshCw,
  Search,
  UploadCloud,
} from "lucide-react";
import { EmptyState } from "@/components/shared/empty-state";
import { DblabImportDialog } from "@/components/sql-lab/dblab-import-dialog";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { InfoTooltip } from "@/components/ui/info-tooltip";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { Select } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import type { SqlContent, SqlTaxonomyTag } from "@/lib/db/schema";
import {
  SQL_TAXONOMY_LIST,
  SQL_TAXONOMY_MAP,
} from "@/lib/sql-judge/taxonomy";
import {
  detectSqlCommandVerb,
  type SqlCommandVerb,
} from "@/lib/sql-judge/import-helpers";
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

type CompletionFilter = "all" | "completed" | "in_progress" | "not_started";
type GradingModeFilter = "all" | "dql" | "dml" | "ddl";
type DifficultyFilter = "all" | "easy" | "medium" | "hard";
type CommandVerbFilter = "all" | SqlCommandVerb;

function getDifficultyBadgeMeta(level: number): {
  label: string;
  variant: "success" | "warning" | "danger";
} {
  if (level <= 2) return { label: "Dễ", variant: "success" };
  if (level === 3) return { label: "Trung bình", variant: "warning" };
  return { label: "Khó", variant: "danger" };
}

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

  // Filters
  const [selectedTaxonomy, setSelectedTaxonomy] = React.useState<
    SqlTaxonomyTag | "all"
  >("all");
  const [selectedMode, setSelectedMode] =
    React.useState<GradingModeFilter>("all");
  const [selectedVerb, setSelectedVerb] =
    React.useState<CommandVerbFilter>("all");
  const [selectedDifficulty, setSelectedDifficulty] =
    React.useState<DifficultyFilter>("all");
  const [selectedStatus, setSelectedStatus] =
    React.useState<CompletionFilter>("all");
  const [selectedSubjectId, setSelectedSubjectId] =
    React.useState<string>("all");
  const [searchQuery, setSearchQuery] = React.useState("");

  // Import HTML Modal State
  const [importOpen, setImportOpen] = React.useState(false);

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
      }
    },
    []
  );

  const loadData = React.useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);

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
      setLoading(false);
    }
  }, [applyLoadedPayload, fetchSqlLabPayload]);

  React.useEffect(() => {
    let active = true;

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
        if (active) {
          setLoading(false);
        }
      });

    return () => {
      active = false;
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
      if (selectedVerb !== "all") {
        const verb = detectSqlCommandVerb(
          item.content_json?.reference_sql,
          item.content_json?.grading_mode
        );
        if (verb !== selectedVerb) return false;
      }
      if (selectedDifficulty !== "all") {
        if (selectedDifficulty === "easy" && item.difficulty_level > 2) {
          return false;
        }
        if (selectedDifficulty === "medium" && item.difficulty_level !== 3) {
          return false;
        }
        if (selectedDifficulty === "hard" && item.difficulty_level < 4) {
          return false;
        }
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
    selectedDifficulty,
    selectedMode,
    selectedStatus,
    selectedSubjectId,
    selectedTaxonomy,
    selectedVerb,
  ]);

  const handleOpenImportModal = () => {
    setImportOpen(true);
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">
              Phòng Lab Thực hành SQL
            </h1>
            <InfoTooltip
              title="Chuẩn đánh giá DQL / DML / DDL"
              content="Luyện tập truy vấn DQL, thao tác dữ liệu DML và thiết kế bảng DDL trên MySQL 8.0 tách biệt theo 10 nhóm kỹ thuật db-pshit & DBLab PTIT."
            />
          </div>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Thực hành viết câu lệnh SQL, chạy thử trực tiếp và đối chiếu kết quả
            theo 10 nhóm kỹ năng.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            loading={loading}
            loadingText="Đang tải..."
            onClick={() => void loadData()}
          >
            <RefreshCw className="h-4 w-4" />
            <span>Làm mới</span>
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
              loading={loading}
              loadingText="Đang tải..."
              onClick={() => void loadData()}
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>Thử lại</span>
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
              description="Hãy nhập tệp đề bài .html từ DBLab PTIT để bắt đầu thực hành trên Sandbox MySQL 8.0."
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
                      <span>Bộ lọc theo 10 nhóm kỹ năng SQL</span>
                      <InfoTooltip
                        title="Ma trận 10 nhóm kỹ thuật SQL"
                        content="Phân loại bài tập theo 10 nhóm kỹ năng từ truy vấn cơ bản, nhóm/lọc tổng hợp, phép chia quan hệ, ghép bảng phức tạp đến thao tác dữ liệu (db-pshit)."
                      />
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
                      className="inline-flex flex-wrap items-center gap-1 rounded-[20px] border border-[var(--border-default)] bg-[var(--bg-surface-muted)] p-1.5 sm:rounded-full"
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

                    <div className="grid flex-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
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
                        value={selectedVerb}
                        onChange={(e) =>
                          setSelectedVerb(e.target.value as CommandVerbFilter)
                        }
                        aria-label="Lọc theo loại câu lệnh SQL"
                      >
                        <option value="all">Mọi loại lệnh</option>
                        <option value="SELECT">SELECT</option>
                        <option value="INSERT">INSERT</option>
                        <option value="UPDATE">UPDATE</option>
                        <option value="DELETE">DELETE</option>
                        <option value="CREATE">CREATE</option>
                        <option value="ALTER">ALTER</option>
                      </Select>

                      <Select
                        value={selectedDifficulty}
                        onChange={(e) =>
                          setSelectedDifficulty(
                            e.target.value as DifficultyFilter
                          )
                        }
                        aria-label="Lọc theo độ khó bài tập"
                      >
                        <option value="all">Mọi độ khó</option>
                        <option value="easy">Dễ (1-2)</option>
                        <option value="medium">Trung bình (3)</option>
                        <option value="hard">Khó (4-5)</option>
                      </Select>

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
                    setSelectedVerb("all");
                    setSelectedDifficulty("all");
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
                    const diffBadge = getDifficultyBadgeMeta(
                      item.difficulty_level
                    );
                    const verb = detectSqlCommandVerb(
                      item.content_json?.reference_sql,
                      item.content_json?.grading_mode
                    );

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
                                  title={`${taxMeta.code}. ${taxMeta.name}`}
                                  className="inline-flex max-w-full items-center truncate rounded-full px-3 py-1 text-xs font-medium leading-tight"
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
                              {verb !== "OTHER" && (
                                <Badge
                                  variant="secondary"
                                  className="font-mono text-[11px]"
                                >
                                  {verb}
                                </Badge>
                              )}
                              <Badge
                                variant={diffBadge.variant}
                                className="text-[11px]"
                              >
                                {diffBadge.label}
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
                              prefetch={false}
                              className="inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full bg-[var(--brand-primary)] px-4 text-xs font-medium text-white shadow-sm transition-[background-color,transform] duration-150 hover:bg-[var(--brand-primary-hover)] active:scale-[0.98]"
                            >
                              <span>Mở phòng Lab</span>
                              <ArrowRight className="h-3.5 w-3.5 shrink-0" />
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
      <DblabImportDialog
        open={importOpen}
        onOpenChange={setImportOpen}
        subjects={subjects}
        onImported={loadData}
      />
    </div>
  );
}
