"use client";

import * as React from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import {
  AlertTriangle,
  BookOpen,
  CalendarClock,
  Database,
  FileQuestion,
  FileText,
  FolderOpen,
  Layers,
  Loader2,
  RefreshCw,
  Search,
  Shuffle,
} from "lucide-react";
import { EmptyState } from "@/components/shared/empty-state";
import { StudyGuidesWorkspace } from "@/components/study-guides/study-guides-workspace";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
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
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

const KatexRenderer = dynamic(
  () => import("@/components/shared/katex-renderer").then((m) => m.KatexRenderer),
  {
    ssr: false,
    loading: () => <Skeleton className="h-16 w-full rounded-[14px]" />,
  }
);

const CHUNKS_PAGE_SIZE = 25;

interface MaterialDocumentDTO {
  id: string;
  title: string;
  source_type: string;
  is_system: boolean;
  parse_status: string;
  total_pages: number;
  processed_pages: number;
  chunks_count: number;
  updated_at: string;
}

interface MaterialSubjectDTO {
  id: string;
  is_system: boolean;
  name: string;
  code: string | null;
  color: string;
  exam_date: string;
  days_left: number;
  mastery_score: number;
  counts: {
    documents: number;
    chunks: number;
    mcq: number;
    essay: number;
    sql: number;
  };
  documents: MaterialDocumentDTO[];
}

interface DocumentChunkDTO {
  id: string;
  chunk_index: number;
  page_number: number;
  heading_path: string | null;
  content: string;
}

export function MaterialsLibraryClient() {
  const [subjects, setSubjects] = React.useState<MaterialSubjectDTO[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);
  const [searchQuery, setSearchQuery] = React.useState("");
  const [selectedSubjectId, setSelectedSubjectId] = React.useState<string>("all");
  const [activeTab, setActiveTab] = React.useState<"library" | "study-guides">(
    "library"
  );

  const [activeDoc, setActiveDoc] = React.useState<{
    subjectName: string;
    doc: MaterialDocumentDTO;
  } | null>(null);
  const [chunks, setChunks] = React.useState<DocumentChunkDTO[]>([]);
  const [chunksPage, setChunksPage] = React.useState(1);
  const [chunksTotal, setChunksTotal] = React.useState(0);
  const [chunksTotalPages, setChunksTotalPages] = React.useState(1);
  const [chunksLoading, setChunksLoading] = React.useState(false);
  const [chunksError, setChunksError] = React.useState<string | null>(null);

  const loadMaterialsRequest = React.useCallback(async () => {
    const res = await fetch("/api/materials", { cache: "no-store" });
    const payload = (await res.json()) as {
      data?: MaterialSubjectDTO[];
      error?: { message?: string };
    };
    if (!res.ok || !Array.isArray(payload.data)) {
      throw new Error(
        payload.error?.message || "Không tải được kho tài liệu chung."
      );
    }
    return payload.data;
  }, []);

  const fetchMaterials = React.useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const data = await loadMaterialsRequest();
      setSubjects(data);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Lỗi kết nối kho tài liệu chung."
      );
    } finally {
      setLoading(false);
    }
  }, [loadMaterialsRequest]);

  React.useEffect(() => {
    let active = true;
    loadMaterialsRequest()
      .then((data) => {
        if (!active) return;
        setSubjects(data);
        setErrorMsg(null);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setErrorMsg(
          err instanceof Error ? err.message : "Lỗi kết nối kho tài liệu chung."
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [loadMaterialsRequest]);

  const loadDocumentChunksPage = React.useCallback(
    async (docId: string, targetPage: number) => {
      setChunks([]);
      setChunksError(null);
      setChunksLoading(true);
      try {
        const res = await fetch(
          `/api/documents/${docId}/chunks?page=${targetPage}&limit=${CHUNKS_PAGE_SIZE}`,
          { cache: "no-store" }
        );
        const payload = (await res.json()) as {
          data?: DocumentChunkDTO[];
          meta?: { total?: number; total_pages?: number };
          error?: { message?: string };
        };
        if (!res.ok || !Array.isArray(payload.data)) {
          throw new Error(
            payload.error?.message || "Không tải được nội dung tài liệu."
          );
        }
        setChunks(payload.data);
        setChunksPage(targetPage);
        setChunksTotal(Number(payload.meta?.total ?? payload.data.length));
        setChunksTotalPages(Math.max(1, Number(payload.meta?.total_pages ?? 1)));
      } catch (err) {
        setChunksError(
          err instanceof Error ? err.message : "Lỗi đọc nội dung tài liệu."
        );
      } finally {
        setChunksLoading(false);
      }
    },
    []
  );

  const openDocumentReader = async (
    subjectName: string,
    doc: MaterialDocumentDTO
  ) => {
    setActiveDoc({ subjectName, doc });
    setChunksPage(1);
    setChunksTotal(doc.chunks_count);
    setChunksTotalPages(
      Math.max(1, Math.ceil(doc.chunks_count / CHUNKS_PAGE_SIZE))
    );
    await loadDocumentChunksPage(doc.id, 1);
  };

  const filteredSubjects = React.useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return subjects.filter((subj) => {
      if (selectedSubjectId !== "all" && subj.id !== selectedSubjectId) {
        return false;
      }
      if (!q) return true;
      const inSubject =
        subj.name.toLowerCase().includes(q) ||
        (subj.code ?? "").toLowerCase().includes(q);
      const inDocs = subj.documents.some((d) =>
        d.title.toLowerCase().includes(q)
      );
      return inSubject || inDocs;
    });
  }, [subjects, selectedSubjectId, searchQuery]);

  const totals = React.useMemo(() => {
    return subjects.reduce(
      (acc, s) => ({
        subjects: acc.subjects + 1,
        documents: acc.documents + s.counts.documents,
        questions: acc.questions + s.counts.mcq + s.counts.essay + s.counts.sql,
      }),
      { subjects: 0, documents: 0, questions: 0 }
    );
  }, [subjects]);

  return (
    <Tabs
      value={activeTab}
      onValueChange={(v) => setActiveTab(v as "library" | "study-guides")}
      className="space-y-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <TabsList className="bg-[var(--bg-surface-muted)] p-1">
          <TabsTrigger value="library" className="gap-1.5">
            <FolderOpen className="h-4 w-4" />
            Kho tài liệu chung
          </TabsTrigger>
          <TabsTrigger value="study-guides" className="gap-1.5">
            <BookOpen className="h-4 w-4" />
            Đề cương Chuẩn hóa (Source of Truth)
          </TabsTrigger>
        </TabsList>
      </div>

      <TabsContent value="study-guides" className="mt-0">
        <StudyGuidesWorkspace availableSubjects={subjects} />
      </TabsContent>

      <TabsContent value="library" className="mt-0 space-y-5">
      <section className="rounded-[24px] border border-[var(--border-default)] bg-[var(--bg-surface)] p-5 shadow-[var(--shadow-bento-card)] md:p-6">
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">
                Tài liệu chung &amp; Học liệu có sẵn
              </h1>
              <div className="flex flex-wrap items-center gap-1.5">
                {loading && subjects.length === 0 ? (
                  <>
                    <Skeleton className="h-6 w-16 rounded-full" />
                    <Skeleton className="h-6 w-20 rounded-full" />
                    <Skeleton className="h-6 w-20 rounded-full" />
                  </>
                ) : (
                  <>
                    <Badge variant="secondary" className="font-mono tabular-nums">
                      {totals.subjects} môn
                    </Badge>
                    <Badge variant="secondary" className="font-mono tabular-nums">
                      {totals.documents} tài liệu
                    </Badge>
                    <Badge variant="secondary" className="font-mono tabular-nums">
                      {totals.questions} bài tập
                    </Badge>
                  </>
                )}
              </div>
            </div>
            <p className="text-sm text-[var(--text-secondary)]">
              Toàn bộ đề cương, ngân hàng trắc nghiệm, tự luận và bài tập SQL
              đã được chuẩn hóa sẵn. Bạn có thể đọc tài liệu hoặc vào luyện thi
              ngay; tùy chỉnh ngày thi tại trang{" "}
              <Link
                href="/subjects"
                className="font-medium text-[var(--brand-primary)] underline"
              >
                Môn học
              </Link>
              .
            </p>
          </div>

          <div className="relative w-full md:w-72">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
            <Input
              type="search"
              placeholder="Tìm môn học hoặc tên tài liệu..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="pl-9"
            />
          </div>
        </div>

        {subjects.length > 0 && (
          <div className="mt-4 flex flex-wrap gap-1.5 border-t border-[var(--border-default)] pt-4">
            <button
              type="button"
              onClick={() => setSelectedSubjectId("all")}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium transition-[background-color,color] duration-150",
                selectedSubjectId === "all"
                  ? "bg-[var(--brand-primary)] text-white"
                  : "bg-[var(--bg-surface-muted)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              )}
            >
              Tất cả môn học
            </button>
            {subjects.map((subj) => {
              const active = selectedSubjectId === subj.id;
              return (
                <button
                  key={subj.id}
                  type="button"
                  onClick={() => setSelectedSubjectId(subj.id)}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium transition-[background-color,color] duration-150",
                    active
                      ? "bg-[var(--brand-primary)] text-white"
                      : "bg-[var(--bg-surface-muted)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                  )}
                >
                  <span
                    className="h-2 w-2 rounded-full"
                    style={{
                      backgroundColor: active ? "#ffffff" : subj.color,
                    }}
                  />
                  <span>{subj.name}</span>
                </button>
              );
            })}
          </div>
        )}
      </section>

      {errorMsg && (
        <Alert variant="danger">
          <AlertTitle className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4" />
            <span>Lỗi tải Tài liệu chung</span>
          </AlertTitle>
          <AlertDescription className="mt-2 flex flex-wrap items-center justify-between gap-3">
            <span>{errorMsg}</span>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => void fetchMaterials()}
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>Thử lại</span>
            </Button>
          </AlertDescription>
        </Alert>
      )}

      {loading ? (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {[1, 2].map((idx) => (
            <Card key={idx} className="rounded-[22px]">
              <CardHeader className="space-y-2">
                <Skeleton className="h-5 w-1/2" />
                <Skeleton className="h-4 w-1/3" />
              </CardHeader>
              <CardContent className="space-y-3">
                <Skeleton className="h-24 w-full" />
                <Skeleton className="h-10 w-full" />
              </CardContent>
            </Card>
          ))}
        </div>
      ) : filteredSubjects.length === 0 ? (
        <EmptyState
          title="Chưa có tài liệu nào khớp bộ lọc"
          description="Khi tài liệu từ thư mục môn học được đồng bộ lên cơ sở dữ liệu tổng, toàn bộ giáo trình và câu hỏi sẽ xuất hiện tại đây."
          icon={<FolderOpen className="h-6 w-6" />}
          actionLabel="Xem trang Môn học"
          actionHref="/subjects"
        />
      ) : (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          {filteredSubjects.map((subj) => {
            const masteryPct = Math.round(subj.mastery_score * 100);
            return (
              <Card
                key={subj.id}
                className="flex flex-col justify-between rounded-[24px]"
              >
                <CardHeader className="pb-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex min-w-0 items-start gap-2.5">
                      <span
                        className="mt-1.5 h-3 w-3 shrink-0 rounded-full"
                        style={{ backgroundColor: subj.color }}
                      />
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <CardTitle className="truncate text-lg">
                            {subj.name}
                          </CardTitle>
                          {subj.is_system && (
                            <Badge variant="secondary" className="text-[11px]">
                              Kho chung
                            </Badge>
                          )}
                        </div>
                        <CardDescription className="mt-1 flex flex-wrap items-center gap-2 text-xs">
                          {subj.code && (
                            <span className="rounded-full bg-[var(--bg-surface-muted)] px-2 py-0.5 font-mono text-[11px] font-medium text-[var(--text-primary)]">
                              {subj.code}
                            </span>
                          )}
                          <span>
                            Ngày thi:{" "}
                            <strong className="font-mono tabular-nums">
                              {subj.exam_date}
                            </strong>
                          </span>
                        </CardDescription>
                      </div>
                    </div>

                    <Badge
                      variant={subj.days_left <= 14 ? "warning" : "info"}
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
                        Tiến độ cá nhân của bạn
                      </span>
                      <span className="font-mono font-semibold text-[var(--text-primary)] tabular-nums">
                        {masteryPct}%
                      </span>
                    </div>
                    <Progress value={masteryPct} />
                  </div>

                  <div className="grid grid-cols-2 gap-2.5 rounded-[18px] bg-[var(--bg-surface-muted)] p-3.5 text-center text-xs sm:grid-cols-4">
                    <div>
                      <p className="text-[11px] text-[var(--text-muted)]">
                        Đoạn RAG
                      </p>
                      <p className="mt-0.5 font-mono font-semibold text-[var(--text-primary)] tabular-nums">
                        {subj.counts.chunks}
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] text-[var(--text-muted)]">
                        Trắc nghiệm
                      </p>
                      <p className="mt-0.5 font-mono font-semibold text-[var(--text-primary)] tabular-nums">
                        {subj.counts.mcq}
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] text-[var(--text-muted)]">
                        Tự luận
                      </p>
                      <p className="mt-0.5 font-mono font-semibold text-[var(--text-primary)] tabular-nums">
                        {subj.counts.essay}
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] text-[var(--text-muted)]">
                        SQL Lab
                      </p>
                      <p className="mt-0.5 font-mono font-semibold text-[var(--text-primary)] tabular-nums">
                        {subj.counts.sql}
                      </p>
                    </div>
                  </div>

                  <div className="space-y-2">
                    <p className="text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                      Tài liệu đã biên soạn ({subj.documents.length})
                    </p>
                    {subj.documents.length === 0 ? (
                      <p className="rounded-[14px] border border-dashed border-[var(--border-default)] px-3 py-2.5 text-xs text-[var(--text-muted)]">
                        Môn học này hiện có câu hỏi thực hành trực tiếp (chưa
                        kèm tài liệu văn bản).
                      </p>
                    ) : (
                      <div className="space-y-2">
                        {subj.documents.map((doc) => (
                          <div
                            key={doc.id}
                            className="flex flex-wrap items-center justify-between gap-2 rounded-[16px] border border-[var(--border-default)] bg-[var(--bg-surface)] px-3.5 py-2.5"
                          >
                            <div className="min-w-0 flex-1">
                              <p className="truncate text-sm font-medium text-[var(--text-primary)]">
                                {doc.title}
                              </p>
                              <p className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] text-[var(--text-muted)]">
                                <span className="font-mono uppercase">
                                  {doc.source_type}
                                </span>
                                <span>
                                  {doc.total_pages} trang · {doc.chunks_count}{" "}
                                  đoạn kiến thức
                                </span>
                              </p>
                            </div>
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={() =>
                                void openDocumentReader(subj.name, doc)
                              }
                            >
                              <BookOpen className="h-3.5 w-3.5" />
                              <span>Đọc tài liệu</span>
                            </Button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 border-t border-[var(--border-default)] pt-3">
                    {subj.counts.mcq > 0 && (
                      <>
                        <Link
                          href={`/quiz?subject_id=${encodeURIComponent(subj.id)}`}
                          prefetch={false}
                          className="inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-full bg-[var(--brand-primary)] px-3.5 text-xs font-medium text-white transition-[background-color,transform] duration-150 hover:bg-[var(--brand-primary-hover)] active:scale-[0.98]"
                        >
                          <FileQuestion className="h-3.5 w-3.5 shrink-0" />
                          <span>Trắc nghiệm</span>
                        </Link>
                        <Link
                          href="/cbt"
                          prefetch={false}
                          className="inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-full border border-[var(--border-default)] bg-[var(--bg-surface-muted)] px-3.5 text-xs font-medium text-[var(--text-primary)] transition-[background-color,transform] duration-150 hover:bg-[var(--bg-surface)] active:scale-[0.98]"
                        >
                          <Shuffle className="h-3.5 w-3.5 shrink-0" />
                          <span>Thi CBT</span>
                        </Link>
                      </>
                    )}
                    {subj.counts.essay > 0 && (
                      <Link
                        href="/essay"
                        prefetch={false}
                        className="inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-full border border-[var(--border-default)] bg-[var(--bg-surface-muted)] px-3.5 text-xs font-medium text-[var(--text-primary)] transition-[background-color,transform] duration-150 hover:bg-[var(--bg-surface)] active:scale-[0.98]"
                      >
                        <FileText className="h-3.5 w-3.5 shrink-0" />
                        <span>Tự luận</span>
                      </Link>
                    )}
                    {subj.counts.sql > 0 && (
                      <Link
                        href="/sql-lab"
                        prefetch={false}
                        className="inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-full border border-[var(--border-default)] bg-[var(--bg-surface-muted)] px-3.5 text-xs font-medium text-[var(--text-primary)] transition-[background-color,transform] duration-150 hover:bg-[var(--bg-surface)] active:scale-[0.98]"
                      >
                        <Database className="h-3.5 w-3.5 shrink-0" />
                        <span>SQL Lab</span>
                      </Link>
                    )}
                    <Link
                      href="/subjects"
                      prefetch={false}
                      className="ml-auto inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-full px-3 text-xs font-medium text-[var(--text-secondary)] transition-[background-color,color] duration-150 hover:bg-[var(--bg-surface-muted)] hover:text-[var(--text-primary)]"
                    >
                      <Layers className="h-3.5 w-3.5 shrink-0" />
                      <span>Chỉnh ngày thi</span>
                    </Link>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {/* Document Reader Modal */}
      <Dialog
        open={Boolean(activeDoc)}
        onOpenChange={(open) => {
          if (!open) setActiveDoc(null);
        }}
      >
        <DialogContent className="flex max-h-[85vh] max-w-3xl flex-col overflow-hidden">
          <DialogHeader>
            <DialogTitle className="pr-6 text-lg">
              {activeDoc?.doc.title}
            </DialogTitle>
            <DialogDescription>
              Môn học: {activeDoc?.subjectName} · {activeDoc?.doc.total_pages}{" "}
              trang · {chunksTotal} đoạn tri thức
            </DialogDescription>
          </DialogHeader>

          <div className="mt-2 flex-1 space-y-3 overflow-y-auto pr-1">
            {chunksLoading ? (
              <div className="flex items-center justify-center gap-2 py-10 text-sm text-[var(--text-secondary)]">
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Đang tải nội dung tài liệu...</span>
              </div>
            ) : chunksError ? (
              <Alert variant="danger">
                <AlertDescription>{chunksError}</AlertDescription>
              </Alert>
            ) : chunks.length === 0 ? (
              <p className="py-8 text-center text-sm text-[var(--text-muted)]">
                Tài liệu này chưa có đoạn nội dung chi tiết.
              </p>
            ) : (
              chunks.map((chunk) => (
                <div
                  key={chunk.id}
                  className="rounded-[18px] border border-[var(--border-default)] bg-[var(--bg-surface-muted)]/40 p-4"
                >
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-[var(--brand-primary)]">
                      {chunk.heading_path || `Đoạn #${chunk.chunk_index + 1}`}
                    </span>
                    <Badge variant="secondary" className="font-mono">
                      Trang {chunk.page_number}
                    </Badge>
                  </div>
                  <KatexRenderer content={chunk.content} />
                </div>
              ))
            )}
          </div>

          {activeDoc && chunksTotalPages > 1 && (
            <div className="flex items-center justify-between gap-2 border-t border-[var(--border-default)] pt-3">
              <span className="font-mono text-xs text-[var(--text-secondary)] tabular-nums">
                Trang {chunksPage} / {chunksTotalPages}
              </span>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={chunksLoading || chunksPage <= 1}
                  onClick={() =>
                    void loadDocumentChunksPage(activeDoc.doc.id, chunksPage - 1)
                  }
                >
                  Trước
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={chunksLoading || chunksPage >= chunksTotalPages}
                  onClick={() =>
                    void loadDocumentChunksPage(activeDoc.doc.id, chunksPage + 1)
                  }
                >
                  Sau
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
      </TabsContent>
    </Tabs>
  );
}
