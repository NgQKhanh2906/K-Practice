"use client";

import * as React from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  CheckSquare,
  FolderOpen,
  RefreshCw,
} from "lucide-react";
import {
  BatchProgressTracker,
  type TrackedDocumentItem,
} from "@/components/ingest/batch-progress-tracker";
import {
  IngestionDropzone,
  type IngestSubjectOption,
} from "@/components/ingest/ingestion-dropzone";
import { FeatureInDevDialog } from "@/components/shared/feature-in-dev-dialog";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

export default function IngestPage() {
  const [subjects, setSubjects] = React.useState<IngestSubjectOption[]>([]);
  const [selectedSubjectId, setSelectedSubjectId] = React.useState("");
  const [documents, setDocuments] = React.useState<TrackedDocumentItem[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);
  const [devDialogOpen, setDevDialogOpen] = React.useState(false);

  const fetchInitialData = React.useCallback(async () => {
    const [subjRes, docRes] = await Promise.all([
      fetch("/api/subjects", { cache: "no-store" }),
      fetch("/api/documents", { cache: "no-store" }),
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
      ignore = false;
      ignore = true;
    };
  }, [fetchInitialData]);

  const refreshDocuments = React.useCallback(async () => {
    const res = await fetch("/api/documents", { cache: "no-store" });
    if (res.ok) {
      const payload = (await res.json()) as { data?: TrackedDocumentItem[] };
      if (Array.isArray(payload.data)) {
        setDocuments(payload.data);
      }
    }
  }, []);

  const triggerFeatureInDev = (e: React.SyntheticEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDevDialogOpen(true);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">
            Nhập tài liệu &amp; Số hóa đề thi (Cá nhân)
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Khu vực tải lên tài liệu cá nhân. Hiện tại toàn bộ học liệu chuẩn đã
            được cung cấp sẵn tại Kho Tài liệu chung.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/materials"
            className="inline-flex h-10 items-center justify-center gap-2 rounded-full bg-[var(--brand-primary)] px-5 text-sm font-medium text-white shadow-[var(--shadow-brand-pill)] transition-[background-color] duration-150 hover:bg-[var(--brand-primary-hover)]"
          >
            <FolderOpen className="h-4 w-4" />
            <span>Đi tới Tài liệu chung</span>
            <ArrowRight className="h-4 w-4" />
          </Link>
          <Link
            href="/verify"
            className="inline-flex h-10 items-center justify-center gap-2 rounded-full border border-[var(--border-default)] bg-[var(--bg-surface)] px-5 text-sm font-medium text-[var(--text-primary)] shadow-[var(--shadow-bento-card)] transition-[background-color,border-color] duration-150 hover:bg-[var(--bg-surface-muted)]"
          >
            <CheckSquare className="h-4 w-4 text-[var(--brand-primary)]" />
            <span>Hậu kiểm</span>
          </Link>
        </div>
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
      ) : (
        <div className="space-y-6">
          <div
            role="button"
            tabIndex={0}
            aria-label="Khu vực nạp tài liệu cá nhân đang trong quá trình phát triển"
            onClickCapture={triggerFeatureInDev}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                triggerFeatureInDev(e);
              }
            }}
            className="cursor-pointer rounded-[24px] transition-opacity hover:opacity-95"
          >
            <IngestionDropzone
              subjects={
                subjects.length > 0
                  ? subjects
                  : [
                      {
                        id: "placeholder",
                        name: "Môn học cá nhân (Đang phát triển)",
                        code: null,
                        color: "#2563EB",
                      },
                    ]
              }
              selectedSubjectId={selectedSubjectId || "placeholder"}
              onSelectSubject={setSelectedSubjectId}
              onDocumentCreated={() => setDevDialogOpen(true)}
            />
          </div>

          <BatchProgressTracker
            documents={documents}
            onRefreshDocuments={refreshDocuments}
            onDocumentDeleted={() => setDevDialogOpen(true)}
          />
        </div>
      )}

      <FeatureInDevDialog
        open={devDialogOpen}
        onOpenChange={setDevDialogOpen}
        featureName="Nạp và số hóa tài liệu cá nhân"
      />
    </div>
  );
}
