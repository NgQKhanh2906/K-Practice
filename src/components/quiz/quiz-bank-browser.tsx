"use client";

import * as React from "react";
import Link from "next/link";
import {
  CheckCircle2,
  Eye,
  EyeOff,
  Filter,
  Layers,
  Search,
} from "lucide-react";
import { EmptyState } from "@/components/shared/empty-state";
import { KatexRenderer } from "@/components/shared/katex-renderer";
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
import { Input } from "@/components/ui/input";
import { InfoTooltip } from "@/components/ui/info-tooltip";
import { Select } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

export type FsrsCardState = "new" | "learning" | "review" | "relearning";

export interface QuizBankItem {
  id: string;
  subjectId: string;
  subjectName: string;
  subjectColor: string;
  topicTag: string;
  difficultyLevel: number;
  isVerified: boolean;
  fsrsState: FsrsCardState;
  lapses: number;
  questionMarkdown: string;
  options: string[];
  correctAnswer: number;
  explanation: string;
}

const FSRS_STATE_LABELS: Record<FsrsCardState, string> = {
  new: "Chưa học",
  learning: "Đang làm quen",
  review: "Đang ôn định kỳ",
  relearning: "Cần ôn lại",
};

const OPTION_LETTERS = ["A", "B", "C", "D", "E", "F"];

interface QuizBankBrowserProps {
  subjects: Array<{ id: string; name: string; color: string }>;
  initialItems: QuizBankItem[];
  initialTotal: number;
  initialTotalPages: number;
  pageSize?: number;
  topicsBySubject: Record<string, string[]>;
  defaultSubjectId?: string;
}

interface ApiStudyItemRow {
  id: string;
  subject_id: string;
  subject_name: string;
  topic_tag: string;
  difficulty_level: number;
  is_verified: boolean;
  fsrs_state: FsrsCardState | null;
  fsrs_lapses: number;
  content_json: {
    question_markdown?: string;
    options?: string[];
    correct_answer?: number;
    explanation?: string;
  };
}

export function QuizBankBrowser({
  subjects,
  initialItems,
  initialTotal,
  initialTotalPages,
  pageSize = 20,
  topicsBySubject,
  defaultSubjectId,
}: QuizBankBrowserProps) {
  const [subjectFilter, setSubjectFilter] = React.useState<string>(
    defaultSubjectId ?? "all"
  );
  const [topicFilter, setTopicFilter] = React.useState<string>("all");
  const [verifiedFilter, setVerifiedFilter] = React.useState<string>("all");
  const [stateFilter, setStateFilter] = React.useState<string>("all");
  const [searchQuery, setSearchQuery] = React.useState<string>("");
  const [debouncedQuery, setDebouncedQuery] = React.useState<string>("");
  const [page, setPage] = React.useState<number>(1);
  const [remoteState, setRemoteState] = React.useState<{
    key: string;
    items: QuizBankItem[];
    total: number;
    totalPages: number;
  } | null>(null);
  const [fetchErrorState, setFetchErrorState] = React.useState<{
    key: string;
    message: string;
  } | null>(null);
  const [expandedIds, setExpandedIds] = React.useState<Record<string, boolean>>(
    {}
  );

  const prevDefaultSubjectIdRef = React.useRef(defaultSubjectId);
  React.useEffect(() => {
    if (prevDefaultSubjectIdRef.current === defaultSubjectId) return;
    prevDefaultSubjectIdRef.current = defaultSubjectId;
    setSubjectFilter(defaultSubjectId ?? "all");
    setTopicFilter("all");
    setPage(1);
  }, [defaultSubjectId]);

  const subjectColorMap = React.useMemo(
    () => new Map(subjects.map((s) => [s.id, s.color])),
    [subjects]
  );

  const availableTopics = React.useMemo(() => {
    if (subjectFilter !== "all") {
      return topicsBySubject[subjectFilter] ?? [];
    }
    const merged = new Set<string>();
    for (const list of Object.values(topicsBySubject)) {
      for (const tag of list) merged.add(tag);
    }
    return Array.from(merged).sort((a, b) => a.localeCompare(b, "vi"));
  }, [subjectFilter, topicsBySubject]);

  React.useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedQuery(searchQuery.trim());
    }, 250);
    return () => window.clearTimeout(timer);
  }, [searchQuery]);

  const isDefaultUnfilteredPage1 =
    page === 1 &&
    subjectFilter === "all" &&
    topicFilter === "all" &&
    verifiedFilter === "all" &&
    stateFilter === "all" &&
    debouncedQuery === "";

  const filterKey = `${page}|${subjectFilter}|${topicFilter}|${verifiedFilter}|${stateFilter}|${debouncedQuery}`;

  React.useEffect(() => {
    if (isDefaultUnfilteredPage1) {
      return;
    }

    const controller = new AbortController();
    const params = new URLSearchParams({
      item_type: "mcq",
      page: String(page),
      limit: String(pageSize),
    });
    if (subjectFilter !== "all") params.set("subject_id", subjectFilter);
    if (topicFilter !== "all") params.set("topic_tag", topicFilter);
    if (verifiedFilter === "verified") params.set("is_verified", "true");
    else if (verifiedFilter === "unverified") params.set("is_verified", "false");
    if (stateFilter !== "all") params.set("fsrs_state", stateFilter);
    if (debouncedQuery) params.set("q", debouncedQuery);

    fetch(`/api/study-items?${params.toString()}`, {
      signal: controller.signal,
    })
      .then(async (res) => {
        const json = (await res.json()) as {
          data?: ApiStudyItemRow[];
          meta?: { total?: number; total_pages?: number };
          error?: { message?: string };
        };
        if (!res.ok || !json.data) {
          throw new Error(
            json.error?.message ?? "Không thể tải trang câu hỏi."
          );
        }
        const mapped: QuizBankItem[] = json.data.map((row) => ({
          id: row.id,
          subjectId: row.subject_id,
          subjectName: row.subject_name ?? "Môn học",
          subjectColor: subjectColorMap.get(row.subject_id) ?? "#2563EB",
          topicTag: row.topic_tag,
          difficultyLevel: row.difficulty_level,
          isVerified: row.is_verified,
          fsrsState: row.fsrs_state ?? "new",
          lapses: row.fsrs_lapses ?? 0,
          questionMarkdown: row.content_json?.question_markdown ?? "",
          options: Array.isArray(row.content_json?.options)
            ? row.content_json.options
            : [],
          correctAnswer:
            typeof row.content_json?.correct_answer === "number"
              ? row.content_json.correct_answer
              : 0,
          explanation: row.content_json?.explanation ?? "",
        }));
        const nextTotal = Number(json.meta?.total ?? mapped.length);
        setFetchErrorState(null);
        setRemoteState({
          key: filterKey,
          items: mapped,
          total: nextTotal,
          totalPages: Math.max(
            1,
            Number(json.meta?.total_pages ?? Math.ceil(nextTotal / pageSize))
          ),
        });
      })
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === "AbortError") return;
        setFetchErrorState({
          key: filterKey,
          message:
            err instanceof Error
              ? err.message
              : "Lỗi kết nối khi lọc câu hỏi.",
        });
      });

    return () => controller.abort();
  }, [
    debouncedQuery,
    filterKey,
    isDefaultUnfilteredPage1,
    page,
    pageSize,
    stateFilter,
    subjectColorMap,
    subjectFilter,
    topicFilter,
    verifiedFilter,
  ]);

  const items = isDefaultUnfilteredPage1
    ? initialItems
    : (remoteState?.items ?? initialItems);
  const total = isDefaultUnfilteredPage1
    ? initialTotal
    : (remoteState?.total ?? initialTotal);
  const totalPages = isDefaultUnfilteredPage1
    ? initialTotalPages
    : (remoteState?.totalPages ?? initialTotalPages);
  const fetchError =
    !isDefaultUnfilteredPage1 && fetchErrorState?.key === filterKey
      ? fetchErrorState.message
      : null;
  const loading =
    !isDefaultUnfilteredPage1 &&
    remoteState?.key !== filterKey &&
    fetchErrorState?.key !== filterKey;

  const toggleExpand = React.useCallback((id: string) => {
    setExpandedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  }, []);

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <CardTitle className="flex items-center gap-2 text-lg">
              <Layers className="h-5 w-5 text-[var(--brand-secondary)]" />
              Ngân hàng câu hỏi Trắc nghiệm (
              <span className="font-mono tabular-nums">
                {total}
              </span>{" "}
              câu)
            </CardTitle>
            <CardDescription className="mt-1 flex items-center gap-1.5">
              <span>Lọc theo môn học, chủ đề, trạng thái duyệt và mức độ ghi nhớ.</span>
              <InfoTooltip
                title="Phân loại tiến độ ghi nhớ"
                content="Tiến độ ghi nhớ sử dụng thuật toán ôn tập ngắt quãng FSRS gồm 4 trạng thái (Chưa học / Đang làm quen / Đang ôn định kỳ / Cần ôn lại) và gắn cờ câu hay quên (Leech) nếu sai lặp lại nhiều lần."
              />
            </CardDescription>
          </div>
          <Link
            href="/verify"
            prefetch={false}
            className="inline-flex h-8 items-center gap-1.5 rounded-full border border-[var(--border-default)] bg-[var(--bg-surface)] px-3.5 text-xs font-medium text-[var(--text-primary)] transition-[background-color] duration-150 hover:bg-[var(--bg-surface-muted)]"
          >
            <CheckCircle2 className="h-3.5 w-3.5 text-[var(--status-success)]" />
            Duyệt câu chờ hậu kiểm
          </Link>
        </div>
      </CardHeader>

      <CardContent className="space-y-4">
        {/* Filter Bar */}
        <div className="grid grid-cols-1 gap-3 rounded-[20px] border border-[var(--border-default)] bg-[var(--bg-surface-muted)]/60 p-3.5 sm:grid-cols-2 lg:grid-cols-5">
          <div className="relative">
            <Search
              aria-hidden="true"
              className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]"
            />
            <Input
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setPage(1);
              }}
              placeholder="Tìm nội dung câu hỏi..."
              className="pl-10"
              aria-label="Tìm nội dung câu hỏi"
            />
          </div>

          <Select
            value={subjectFilter}
            onChange={(e) => {
              setSubjectFilter(e.target.value);
              setTopicFilter("all");
              setPage(1);
            }}
            aria-label="Lọc theo môn học"
          >
            <option value="all">Tất cả môn học</option>
            {subjects.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </Select>

          <Select
            value={topicFilter}
            onChange={(e) => {
              setTopicFilter(e.target.value);
              setPage(1);
            }}
            aria-label="Lọc theo chủ đề"
          >
            <option value="all">Tất cả chủ đề</option>
            {availableTopics.map((tag) => (
              <option key={tag} value={tag}>
                {tag}
              </option>
            ))}
          </Select>

          <Select
            value={verifiedFilter}
            onChange={(e) => {
              setVerifiedFilter(e.target.value);
              setPage(1);
            }}
            aria-label="Lọc theo trạng thái duyệt"
          >
            <option value="all">Mọi trạng thái duyệt</option>
            <option value="verified">Đã duyệt (Verified)</option>
            <option value="unverified">Chờ hậu kiểm</option>
          </Select>

          <Select
            value={stateFilter}
            onChange={(e) => {
              setStateFilter(e.target.value);
              setPage(1);
            }}
            aria-label="Lọc theo tiến độ ghi nhớ"
          >
            <option value="all">Mọi tiến độ</option>
            <option value="new">Chưa học</option>
            <option value="learning">Đang làm quen</option>
            <option value="review">Đang ôn định kỳ</option>
            <option value="relearning">Cần ôn lại</option>
          </Select>
        </div>

        {fetchError && (
          <Alert variant="danger">
            <AlertTitle>Không thể tải danh sách câu hỏi</AlertTitle>
            <AlertDescription>{fetchError}</AlertDescription>
          </Alert>
        )}

        {/* Question List */}
        {loading ? (
          <div className="space-y-3">
            {[1, 2, 3, 4].map((row) => (
              <Skeleton key={row} className="h-28 w-full rounded-[20px]" />
            ))}
          </div>
        ) : items.length === 0 ? (
          <EmptyState
            icon={<Filter className="h-6 w-6" />}
            title="Không tìm thấy câu hỏi phù hợp"
            description="Thử nới lỏng bộ lọc hiện tại hoặc nhập thêm đề trắc nghiệm từ tài liệu."
            actionLabel="Nhập tài liệu mới"
            actionHref="/ingest"
          />
        ) : (
          <div className="space-y-3">
            {items.map((item) => {
              const expanded = Boolean(expandedIds[item.id]);
              return (
                <div
                  key={item.id}
                  className="rounded-[20px] border border-[var(--border-default)] bg-[var(--bg-surface-muted)]/30 p-4 transition-[border-color] duration-150 hover:border-[var(--border-focus)]/40"
                >
                  <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 py-0.5 text-xs font-medium text-[var(--text-primary)]">
                        <span
                          className="h-2 w-2 rounded-full"
                          style={{ backgroundColor: item.subjectColor }}
                        />
                        {item.subjectName}
                      </span>
                      <Badge
                        variant="outline"
                        title={item.topicTag}
                        className="max-w-[260px] truncate"
                      >
                        {item.topicTag}
                      </Badge>
                      <Badge
                        variant={item.isVerified ? "success" : "warning"}
                      >
                        {item.isVerified ? "Đã duyệt" : "Chờ hậu kiểm"}
                      </Badge>
                      <Badge variant="secondary">
                        {FSRS_STATE_LABELS[item.fsrsState]}
                      </Badge>
                      {item.lapses >= 2 && (
                        <Badge variant="danger">
                          Hay sai ({item.lapses} lần)
                        </Badge>
                      )}
                    </div>

                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => toggleExpand(item.id)}
                    >
                      {expanded ? (
                        <>
                          <EyeOff className="h-3.5 w-3.5" />
                          Ẩn đáp án
                        </>
                      ) : (
                        <>
                          <Eye className="h-3.5 w-3.5" />
                          Xem phương án
                        </>
                      )}
                    </Button>
                  </div>

                  <div className="min-w-0 overflow-x-auto text-sm leading-relaxed text-[var(--text-primary)]">
                    <KatexRenderer content={item.questionMarkdown} />
                  </div>

                  {expanded && (
                    <div className="mt-3 space-y-2 border-t border-[var(--border-default)] pt-3">
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                        {item.options.map((opt, idx) => {
                          const isCorrect = idx === item.correctAnswer;
                          return (
                            <div
                              key={`${item.id}_opt_${idx}`}
                              className={cn(
                                "flex items-start gap-2 rounded-[16px] border p-3 text-xs",
                                isCorrect
                                  ? "border-[var(--status-success)] bg-[var(--status-success-bg)]/50"
                                  : "border-[var(--border-default)] bg-[var(--bg-surface)]"
                              )}
                            >
                              <span className="font-mono font-semibold text-[var(--text-primary)]">
                                {OPTION_LETTERS[idx] ?? idx + 1}.
                              </span>
                              <div className="min-w-0 flex-1 overflow-x-auto text-[var(--text-primary)]">
                                <KatexRenderer content={opt} inline />
                              </div>
                            </div>
                          );
                        })}
                      </div>
                      {item.explanation && (
                        <div className="min-w-0 overflow-x-auto rounded-[16px] bg-[var(--bg-surface)] p-3 text-xs text-[var(--text-secondary)]">
                          <span className="font-semibold text-[var(--text-primary)]">
                            Giải thích:{" "}
                          </span>
                          <KatexRenderer content={item.explanation} />
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {totalPages > 1 && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-default)] pt-4">
            <span className="font-mono text-xs text-[var(--text-secondary)] tabular-nums">
              Trang {page} / {totalPages} · Tổng {total} câu
            </span>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={loading || page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                Trang trước
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={loading || page >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              >
                Trang sau
              </Button>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
