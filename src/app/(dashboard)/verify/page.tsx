"use client";

import * as React from "react";
import Link from "next/link";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  RefreshCw,
  UploadCloud,
} from "lucide-react";
import {
  SplitVerifyPanel,
  type VerifyStudyItem,
} from "@/components/ingest/split-verify-panel";
import { EmptyState } from "@/components/shared/empty-state";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { InfoTooltip } from "@/components/ui/info-tooltip";
import { Select } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";

interface SubjectOption {
  id: string;
  name: string;
  code: string | null;
}

type VerifyStatusFilter = "pending" | "verified" | "all";

export default function VerifyPage() {
  const [items, setItems] = React.useState<VerifyStudyItem[]>([]);
  const [subjects, setSubjects] = React.useState<SubjectOption[]>([]);
  const [selectedSubjectId, setSelectedSubjectId] = React.useState("");
  const [statusFilter, setStatusFilter] =
    React.useState<VerifyStatusFilter>("pending");
  const [activeIndex, setActiveIndex] = React.useState(0);
  const [loading, setLoading] = React.useState(true);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);
  const [bannerNotice, setBannerNotice] = React.useState<string | null>(null);

  const fetchQueueData = React.useCallback(
    async (subjectFilter: string, nextStatus: VerifyStatusFilter) => {
      const params = new URLSearchParams({
        scope: "personal",
        limit: "50",
        page: "1",
      });
      if (nextStatus === "pending") {
        params.set("is_verified", "false");
      } else if (nextStatus === "verified") {
        params.set("is_verified", "true");
      }
      if (subjectFilter) {
        params.set("subject_id", subjectFilter);
      }

    const [itemsRes, subjRes] = await Promise.all([
      fetch(`/api/study-items?${params.toString()}`, { cache: "no-store" }),
      fetch("/api/subjects", { cache: "no-store" }),
    ]);

    const itemsJson = (await itemsRes.json()) as {
      data?: VerifyStudyItem[];
      error?: { message?: string };
    };
    const subjJson = (await subjRes.json()) as {
      data?: SubjectOption[];
    };

    if (!itemsRes.ok) {
      throw new Error(
        itemsJson.error?.message || "Không tải được hàng đợi hậu kiểm."
      );
    }

    return {
      items: itemsJson.data ?? [],
      subjects: subjJson.data ?? [],
    };
  }, []);

  const loadQueue = React.useCallback(
    async (subjectFilter: string, nextStatus: VerifyStatusFilter) => {
      setLoading(true);
      setErrorMsg(null);
      try {
        const result = await fetchQueueData(subjectFilter, nextStatus);
        setItems(result.items);
        setSubjects(result.subjects);
        setActiveIndex(0);
      } catch (err) {
        setErrorMsg(
          err instanceof Error ? err.message : "Lỗi tải hàng đợi hậu kiểm."
        );
      } finally {
        setLoading(false);
      }
    },
    [fetchQueueData]
  );

  React.useEffect(() => {
    let ignore = false;
    const urlParams = new URLSearchParams(window.location.search);
    const initialSubject = urlParams.get("subject_id") ?? "";
    const rawStatus = urlParams.get("status");
    const initialStatus: VerifyStatusFilter =
      rawStatus === "all" || rawStatus === "verified" ? rawStatus : "pending";

    fetchQueueData(initialSubject, initialStatus)
      .then((result) => {
        if (ignore) return;
        setSelectedSubjectId(initialSubject);
        setStatusFilter(initialStatus);
        setItems(result.items);
        setSubjects(result.subjects);
        setActiveIndex(0);
      })
      .catch((err) => {
        if (ignore) return;
        setSelectedSubjectId(initialSubject);
        setStatusFilter(initialStatus);
        setErrorMsg(
          err instanceof Error ? err.message : "Lỗi tải hàng đợi hậu kiểm."
        );
      })
      .finally(() => {
        if (!ignore) setLoading(false);
      });

    return () => {
      ignore = true;
    };
  }, [fetchQueueData]);

  const handleFilterChange = (nextSubjectId: string) => {
    setSelectedSubjectId(nextSubjectId);
    void loadQueue(nextSubjectId, statusFilter);
  };

  const handleStatusFilterChange = (nextStatus: VerifyStatusFilter) => {
    setStatusFilter(nextStatus);
    void loadQueue(selectedSubjectId, nextStatus);
  };

  const removeItemFromQueue = (itemId: string, notice: string) => {
    setItems((prev) => {
      const next = prev.filter((it) => it.id !== itemId);
      setActiveIndex((idx) => Math.max(0, Math.min(idx, next.length - 1)));
      return next;
    });
    setBannerNotice(notice);
  };

  const currentItem = items[activeIndex] ?? null;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">
              Hàng đợi Hậu kiểm
            </h1>
            <InfoTooltip
              title="Kiểm tra trước khi đưa vào ôn tập"
              content="Các câu hỏi trích xuất cần rà soát lại công thức toán học hoặc đáp án sẽ xuất hiện tại đây. Sau khi bạn bấm Duyệt, câu hỏi sẽ vào kho cá nhân và tự tạo lịch nhắc ôn."
            />
            <Badge
              variant={
                statusFilter === "pending" && items.length > 0
                  ? "warning"
                  : "success"
              }
            >
              {items.length}{" "}
              {statusFilter === "pending"
                ? "câu chờ duyệt"
                : statusFilter === "verified"
                  ? "câu đã duyệt"
                  : "câu cá nhân"}
            </Badge>
          </div>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Đối chiếu nội dung gốc bên trái, chỉnh sửa nhanh bên phải và bấm Duyệt
            để đưa vào kho ôn tập riêng của bạn.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="w-full sm:w-44">
            <Select
              aria-label="Lọc trạng thái duyệt"
              value={statusFilter}
              onChange={(e) =>
                handleStatusFilterChange(e.target.value as VerifyStatusFilter)
              }
            >
              <option value="pending">Chờ duyệt</option>
              <option value="verified">Đã tự duyệt</option>
              <option value="all">Tất cả câu cá nhân</option>
            </Select>
          </div>

          <div className="w-full sm:w-56">
            <Select
              aria-label="Lọc theo môn học"
              value={selectedSubjectId}
              onChange={(e) => handleFilterChange(e.target.value)}
            >
              <option value="">Tất cả môn học</option>
              {subjects.map((subj) => (
                <option key={subj.id} value={subj.id}>
                  {subj.code ? `[${subj.code}] ` : ""}
                  {subj.name}
                </option>
              ))}
            </Select>
          </div>

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void loadQueue(selectedSubjectId, statusFilter)}
            disabled={loading}
          >
            <RefreshCw className="h-3.5 w-3.5" />
            <span>Làm mới</span>
          </Button>
        </div>
      </div>

      {bannerNotice && (
        <Alert variant="success">
          <AlertDescription className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              {bannerNotice}
            </span>
            <button
              type="button"
              onClick={() => setBannerNotice(null)}
              className="text-xs underline"
            >
              Đóng
            </button>
          </AlertDescription>
        </Alert>
      )}

      {loading ? (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          {[1, 2].map((panel) => (
            <Card key={panel}>
              <CardHeader className="space-y-2">
                <Skeleton className="h-5 w-44" />
                <Skeleton className="h-4 w-64" />
              </CardHeader>
              <CardContent className="space-y-4">
                <Skeleton className="h-48 w-full" />
                <Skeleton className="h-24 w-full" />
              </CardContent>
            </Card>
          ))}
        </div>
      ) : errorMsg ? (
        <Alert variant="danger">
          <AlertTitle className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4" />
            <span>Lỗi tải hàng đợi Hậu kiểm</span>
          </AlertTitle>
          <AlertDescription className="mt-2 flex flex-wrap items-center justify-between gap-3">
            <span>{errorMsg}</span>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => void loadQueue(selectedSubjectId, statusFilter)}
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>Thử lại</span>
            </Button>
          </AlertDescription>
        </Alert>
      ) : !currentItem ? (
        <EmptyState
          title={
            statusFilter === "pending"
              ? "Hàng đợi hậu kiểm đang trống"
              : "Chưa có câu hỏi cá nhân phù hợp"
          }
          description={
            statusFilter === "pending"
              ? "Không có câu hỏi nào cần duyệt thủ công. Các câu đạt độ tin cậy cao đã tự động duyệt vào kho ôn tập; bạn có thể chuyển sang 'Tất cả câu cá nhân' để xem lại hoặc nạp thêm tài liệu."
              : "Chưa có câu hỏi cá nhân nào ở bộ lọc hiện tại. Hãy tải lên tài liệu mới tại mục Nạp tài liệu."
          }
          icon={<CheckCircle2 className="h-6 w-6 text-[var(--status-success)]" />}
          illustrationSrc="/images/nature/empty-verify-sprout.png"
          illustrationAlt="Linh vật chồi non soi giọt sương bên bờ suối xanh"
          actionLabel={
            statusFilter === "pending"
              ? "Xem tất cả câu cá nhân"
              : "Nạp thêm tài liệu"
          }
          onAction={
            statusFilter === "pending"
              ? () => handleStatusFilterChange("all")
              : undefined
          }
          actionHref={statusFilter === "pending" ? undefined : "/ingest"}
        />
      ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-[22px] border border-[var(--border-default)] bg-[var(--bg-surface)] px-4 py-3 shadow-[var(--shadow-bento-card)]">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-medium text-[var(--text-secondary)]">
                Câu{" "}
                <strong className="font-mono text-[var(--text-primary)] tabular-nums">
                  {activeIndex + 1}/{items.length}
                </strong>
              </span>
              <div className="flex flex-wrap gap-1.5">
                {items.slice(0, 12).map((it, idx) => (
                  <button
                    key={it.id}
                    type="button"
                    onClick={() => setActiveIndex(idx)}
                    className={
                      idx === activeIndex
                        ? "h-7 min-w-7 rounded-full bg-[var(--brand-primary)] px-2.5 font-mono text-xs font-semibold text-white shadow-sm tabular-nums"
                        : "h-7 min-w-7 rounded-full border border-[var(--border-default)] bg-[var(--bg-surface-muted)] px-2.5 font-mono text-xs text-[var(--text-secondary)] transition-[background-color,color] duration-150 hover:text-[var(--text-primary)] tabular-nums"
                    }
                  >
                    {idx + 1}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <span className="hidden rounded-full bg-[var(--bg-surface-muted)] px-3 py-1 font-mono text-[11px] text-[var(--text-secondary)] md:inline-flex">
                Ctrl/Cmd + Enter: Duyệt &amp; qua câu kế
              </span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setActiveIndex((i) => Math.max(0, i - 1))}
                disabled={activeIndex === 0}
              >
                <ChevronLeft className="h-4 w-4" />
                <span>Trước</span>
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() =>
                  setActiveIndex((i) => Math.min(items.length - 1, i + 1))
                }
                disabled={activeIndex >= items.length - 1}
              >
                <span>Tiếp</span>
                <ChevronRight className="h-4 w-4" />
              </Button>
              <Link
                href="/ingest"
                className="hidden h-8 items-center gap-1.5 rounded-full border border-[var(--border-default)] px-3 text-xs font-medium text-[var(--text-secondary)] transition-[background-color,color] duration-150 hover:bg-[var(--bg-surface-muted)] hover:text-[var(--text-primary)] sm:inline-flex"
              >
                <UploadCloud className="h-3.5 w-3.5" />
                <span>Nạp thêm</span>
              </Link>
            </div>
          </div>

          <SplitVerifyPanel
            key={currentItem.id}
            item={currentItem}
            onApproved={(id) => {
              if (statusFilter === "pending") {
                removeItemFromQueue(
                  id,
                  "Đã duyệt câu hỏi vào kho ôn tập cá nhân."
                );
              } else {
                setItems((prev) =>
                  prev.map((it) =>
                    it.id === id ? { ...it, is_verified: true } : it
                  )
                );
                setBannerNotice("Đã cập nhật và duyệt câu hỏi.");
              }
            }}
            onUpdated={(updated) => {
              setItems((prev) =>
                prev.map((it) => (it.id === updated.id ? updated : it))
              );
              setBannerNotice("Đã lưu bản nháp chỉnh sửa.");
            }}
            onDeleted={(id) =>
              removeItemFromQueue(id, "Đã xóa câu hỏi khỏi hàng đợi hậu kiểm.")
            }
          />
        </div>
      )}
    </div>
  );
}
