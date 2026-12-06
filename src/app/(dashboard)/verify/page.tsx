"use client";

import * as React from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  FolderOpen,
  RefreshCw,
  UploadCloud,
} from "lucide-react";
import {
  SplitVerifyPanel,
  type VerifyStudyItem,
} from "@/components/ingest/split-verify-panel";
import { EmptyState } from "@/components/shared/empty-state";
import { FeatureInDevDialog } from "@/components/shared/feature-in-dev-dialog";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Select } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";

interface SubjectOption {
  id: string;
  name: string;
  code: string | null;
}

export default function VerifyPage() {
  const [items, setItems] = React.useState<VerifyStudyItem[]>([]);
  const [subjects, setSubjects] = React.useState<SubjectOption[]>([]);
  const [selectedSubjectId, setSelectedSubjectId] = React.useState("");
  const [activeIndex, setActiveIndex] = React.useState(0);
  const [loading, setLoading] = React.useState(true);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);
  const [bannerNotice, setBannerNotice] = React.useState<string | null>(null);
  const [devDialogOpen, setDevDialogOpen] = React.useState(false);

  const fetchQueueData = React.useCallback(async (subjectFilter: string) => {
    const params = new URLSearchParams({
      is_verified: "false",
      limit: "50",
      page: "1",
    });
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
    async (subjectFilter: string) => {
      setLoading(true);
      setErrorMsg(null);
      try {
        const result = await fetchQueueData(subjectFilter);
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

    fetchQueueData(initialSubject)
      .then((result) => {
        if (ignore) return;
        setSelectedSubjectId(initialSubject);
        setItems(result.items);
        setSubjects(result.subjects);
        setActiveIndex(0);
      })
      .catch((err) => {
        if (ignore) return;
        setSelectedSubjectId(initialSubject);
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
    void loadQueue(nextSubjectId);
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
              Hàng đợi Hậu kiểm (Split-View)
            </h1>
            <Badge variant={items.length > 0 ? "warning" : "success"}>
              {items.length} câu chờ duyệt
            </Badge>
          </div>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Đối chiếu trang nguồn bên trái, sửa nhanh công thức LaTeX bên phải và bấm Duyệt để đưa vào kho ôn tập FSRS.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={() => setDevDialogOpen(true)}
            className="h-10 px-4 text-xs"
          >
            <UploadCloud className="h-3.5 w-3.5" />
            <span>Hậu kiểm tài liệu cá nhân</span>
          </Button>
          <Link
            href="/materials"
            className="inline-flex h-10 items-center justify-center gap-1.5 whitespace-nowrap rounded-full bg-[var(--brand-primary)] px-4 text-xs font-semibold text-white shadow-[var(--shadow-brand-pill)] transition-[background-color,transform] duration-150 hover:bg-[var(--brand-primary-hover)] active:scale-[0.98]"
          >
            <FolderOpen className="h-3.5 w-3.5 shrink-0" />
            <span>Tài liệu chung</span>
            <ArrowRight className="h-3.5 w-3.5 shrink-0" />
          </Link>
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
            loading={loading}
            loadingText="Đang tải..."
            onClick={() => void loadQueue(selectedSubjectId)}
            className="h-10 px-4 text-xs"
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
              loading={loading}
              loadingText="Đang tải..."
              onClick={() => void loadQueue(selectedSubjectId)}
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>Thử lại</span>
            </Button>
          </AlertDescription>
        </Alert>
      ) : !currentItem ? (
        <EmptyState
          title="Hàng đợi hậu kiểm đang trống"
          description="Toàn bộ câu hỏi dùng chung đã được kiểm chứng sẵn sàng để học ngay. Tính năng hậu kiểm tài liệu cá nhân hiện đang trong quá trình phát triển."
          icon={<CheckCircle2 className="h-6 w-6 text-[var(--status-success)]" />}
          illustrationSrc="/images/nature/empty-verify-sprout.png"
          illustrationAlt="Linh vật chồi non soi giọt sương bên bờ suối xanh"
          actionLabel="Hậu kiểm tài liệu cá nhân"
          onAction={() => setDevDialogOpen(true)}
        />
      ) : (
        <div
          className="space-y-4"
          onClickCapture={(e) => {
            const target = e.target as HTMLElement | null;
            if (target?.closest("button[type='submit'], button")) {
              const btnText = target.closest("button")?.textContent ?? "";
              if (/duyệt|lưu|xóa/i.test(btnText)) {
                e.preventDefault();
                e.stopPropagation();
                setDevDialogOpen(true);
              }
            }
          }}
        >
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
            onApproved={(id) =>
              removeItemFromQueue(
                id,
                "Đã duyệt câu hỏi vào kho và khởi tạo thẻ FSRS mới."
              )
            }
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

      <FeatureInDevDialog
        open={devDialogOpen}
        onOpenChange={setDevDialogOpen}
        featureName="Hậu kiểm tài liệu cá nhân"
      />
    </div>
  );
}
