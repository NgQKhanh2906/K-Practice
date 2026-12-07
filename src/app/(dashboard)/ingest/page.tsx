"use client";

import * as React from "react";
import Link from "next/link";
import {
  AlertTriangle,
  CheckSquare,
  RefreshCw,
  UploadCloud,
} from "lucide-react";
import {
  BatchProgressTracker,
  type TrackedDocumentItem,
} from "@/components/ingest/batch-progress-tracker";
import {
  IngestionDropzone,
  type CreatedDocumentSummary,
  type IngestSubjectOption,
} from "@/components/ingest/ingestion-dropzone";
import { EmptyState } from "@/components/shared/empty-state";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { InfoTooltip } from "@/components/ui/info-tooltip";
import { Skeleton } from "@/components/ui/skeleton";

export default function IngestPage() {
  const [subjects, setSubjects] = React.useState<IngestSubjectOption[]>([]);
  const [selectedSubjectId, setSelectedSubjectId] = React.useState("");
  const [documents, setDocuments] = React.useState<TrackedDocumentItem[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);

  const fetchInitialData = React.useCallback(async () => {
    const [subjRes, docRes] = await Promise.all([
      fetch("/api/subjects", { cache: "no-store" }),
      fetch("/api/documents?scope=personal", { cache: "no-store" }),
    ]);

    const subjJson = (await subjRes.json()) as {
      data?: IngestSubjectOption[];
      error?: { message?: string };
    };
    const docJson = (await docRes.json()) as {
      data?: TrackedDocumentItem[];
      error?: { message?: string };
    };

    if (!subjRes.ok) {
      throw new Error(subjJson.error?.message || "Không tải được danh sách môn học.");
    }
    if (!docRes.ok) {
      throw new Error(docJson.error?.message || "Không tải được danh sách tài liệu.");
    }

    return {
      subjects: subjJson.data ?? [],
      documents: docJson.data ?? [],
    };
  }, []);

  const loadInitialData = React.useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const result = await fetchInitialData();
      setSubjects(result.subjects);
      setSelectedSubjectId((prev) =>
        prev && result.subjects.some((s) => s.id === prev)
          ? prev
          : (result.subjects[0]?.id ?? "")
      );
      setDocuments(result.documents);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Lỗi tải dữ liệu trang nhập liệu."
      );
    } finally {
      setLoading(false);
    }
  }, [fetchInitialData]);

  React.useEffect(() => {
    let ignore = false;
    fetchInitialData()
      .then((result) => {
        if (ignore) return;
        setSubjects(result.subjects);
        setSelectedSubjectId((prev) =>
          prev && result.subjects.some((s) => s.id === prev)
            ? prev
            : (result.subjects[0]?.id ?? "")
        );
        setDocuments(result.documents);
      })
      .catch((err) => {
        if (ignore) return;
        setErrorMsg(
          err instanceof Error ? err.message : "Lỗi tải dữ liệu trang nhập liệu."
        );
      })
      .finally(() => {
        if (!ignore) setLoading(false);
      });

    return () => {
      ignore = true;
    };
  }, [fetchInitialData]);

  const refreshDocuments = React.useCallback(async () => {
    const res = await fetch("/api/documents?scope=personal", {
      cache: "no-store",
    });
    if (res.ok) {
      const payload = (await res.json()) as { data?: TrackedDocumentItem[] };
      if (Array.isArray(payload.data)) {
        setDocuments(payload.data);
      }
    }
  }, []);

  const handleDocumentCreated = (created: CreatedDocumentSummary) => {
    const subjName =
      subjects.find((s) => s.id === created.subject_id)?.name ?? "Môn học";
    setDocuments((prev) => [
      {
        id: created.id,
        subject_id: created.subject_id,
        subject_name: subjName,
        title: created.title,
        source_type: created.source_type,
        parse_status: created.parse_status,
        total_pages: created.total_pages,
        processed_pages: created.processed_pages,
        error_message: null,
      },
      ...prev,
    ]);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">
              Nhập tài liệu &amp; Số hóa đề thi
            </h1>
            <InfoTooltip
              title="Quy trình xử lý tài liệu cá nhân"
              content={
                <>
                  <p>
                    Tài liệu bạn tải lên được gắn vào môn học đã chọn và lưu
                    riêng hoàn toàn cho tài khoản của bạn.
                  </p>
                  <p>
                    Hệ thống tự chuyển công thức từ Word (OMML sang LaTeX),
                    đọc văn bản PDF hoặc nhận diện ảnh/PDF scan theo lô 12
                    trang để tạo câu hỏi và kho ngữ liệu tìm kiếm RAG.
                  </p>
                </>
              }
            />
          </div>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Tải lên giáo trình hoặc đề thi cá nhân (Word, PDF, ảnh chụp) để tự
            động tách câu hỏi và tạo ngữ liệu ôn tập riêng cho tài khoản của bạn.
          </p>
        </div>

        <Link
          href="/verify"
          prefetch={false}
          className="inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-full border border-[var(--border-default)] bg-[var(--bg-surface)] px-5 text-sm font-medium text-[var(--text-primary)] shadow-[var(--shadow-bento-card)] transition-[background-color,border-color] duration-150 hover:bg-[var(--bg-surface-muted)]"
        >
          <CheckSquare className="h-4 w-4 text-[var(--brand-primary)]" />
          <span>Đi tới Hàng đợi Hậu kiểm</span>
        </Link>
      </div>

      {loading ? (
        <div className="space-y-4">
          <Card>
            <CardHeader className="space-y-2">
              <Skeleton className="h-5 w-48" />
              <Skeleton className="h-4 w-80" />
            </CardHeader>
            <CardContent className="space-y-4">
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-36 w-full" />
            </CardContent>
          </Card>
        </div>
      ) : errorMsg ? (
        <Alert variant="danger">
          <AlertTitle className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4" />
            <span>Không thể tải trang Nhập tài liệu</span>
          </AlertTitle>
          <AlertDescription className="mt-2 flex flex-wrap items-center justify-between gap-3">
            <span>{errorMsg}</span>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => void loadInitialData()}
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>Thử lại</span>
            </Button>
          </AlertDescription>
        </Alert>
      ) : subjects.length === 0 ? (
        <EmptyState
          title="Chưa có môn học khả dụng"
          description="Hãy tạo môn học mới để bắt đầu tải tài liệu cá nhân và tách câu hỏi ôn tập."
          icon={<UploadCloud className="h-6 w-6" />}
          actionLabel="Tạo môn học ngay"
          actionHref="/subjects"
        />
      ) : (
        <div className="space-y-6">
          <IngestionDropzone
            subjects={subjects}
            selectedSubjectId={selectedSubjectId}
            onSelectSubject={setSelectedSubjectId}
            onDocumentCreated={handleDocumentCreated}
          />

          <BatchProgressTracker
            documents={documents}
            onRefreshDocuments={refreshDocuments}
            onDocumentDeleted={(deletedId) =>
              setDocuments((prev) => prev.filter((doc) => doc.id !== deletedId))
            }
          />
        </div>
      )}
    </div>
  );
}
