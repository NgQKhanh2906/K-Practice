"use client";

import * as React from "react";
import Link from "next/link";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Eye,
  FileText,
  Loader2,
  Play,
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
import { Progress } from "@/components/ui/progress";

export interface TrackedDocumentItem {
  id: string;
  subject_id: string;
  subject_name?: string;
  title: string;
  source_type: string;
  parse_status:
    | "pending"
    | "processing"
    | "paused_rate_limit"
    | "completed"
    | "failed";
  total_pages: number;
  processed_pages: number;
  extracted_items_count?: number;
  unverified_items_count?: number;
  error_message?: string | null;
  created_at?: string;
}

interface BatchRunStats {
  chunksCreated: number;
  itemsExtracted: number;
  itemsNeedingVerification: number;
}

interface BatchProgressTrackerProps {
  documents: TrackedDocumentItem[];
  onRefreshDocuments: () => Promise<void>;
  onDocumentDeleted?: (documentId: string) => void;
}

const STATUS_BADGE_MAP: Record<
  TrackedDocumentItem["parse_status"],
  {
    label: string;
    variant: "secondary" | "info" | "warning" | "success" | "danger";
  }
> = {
  pending: { label: "Chờ xử lý", variant: "secondary" },
  processing: { label: "Đang xử lý", variant: "info" },
  paused_rate_limit: { label: "Tạm dừng (429)", variant: "warning" },
  completed: { label: "Hoàn tất", variant: "success" },
  failed: { label: "Lỗi xử lý", variant: "danger" },
};

export function BatchProgressTracker({
  documents,
  onRefreshDocuments,
  onDocumentDeleted,
}: BatchProgressTrackerProps) {
  const [activeDocId, setActiveDocId] = React.useState<string | null>(null);
  const [cooldownSeconds, setCooldownSeconds] = React.useState<number>(0);
  const [statsByDocId, setStatsByDocId] = React.useState<
    Record<string, BatchRunStats>
  >({});
  const [batchError, setBatchError] = React.useState<{
    docId: string;
    code?: string;
    message: string;
  } | null>(null);
  const [confirmDeleteDoc, setConfirmDeleteDoc] =
    React.useState<TrackedDocumentItem | null>(null);
  const [deletingDocId, setDeletingDocId] = React.useState<string | null>(null);
  const [deleteError, setDeleteError] = React.useState<string | null>(null);
  const cancelledRef = React.useRef(false);

  React.useEffect(() => {
    return () => {
      cancelledRef.current = true;
    };
  }, []);

  const sleepWithCountdown = async (ms: number) => {
    if (ms <= 0) return;
    let remainingSec = Math.ceil(ms / 1000);
    setCooldownSeconds(remainingSec);
    while (remainingSec > 0 && !cancelledRef.current) {
      await new Promise((resolve) => setTimeout(resolve, 1000));
      remainingSec -= 1;
      if (!cancelledRef.current) {
        setCooldownSeconds(remainingSec);
      }
    }
    if (!cancelledRef.current) {
      setCooldownSeconds(0);
    }
  };

  const runBatchesForDocument = async (doc: TrackedDocumentItem) => {
    cancelledRef.current = false;
    setActiveDocId(doc.id);
    setBatchError(null);
    setDeleteError(null);
    setCooldownSeconds(0);

    try {
      let keepGoing = true;
      while (keepGoing && !cancelledRef.current) {
        const res = await fetch(`/api/documents/${doc.id}/process`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            extract_items: true,
            build_rag: true,
            cooldown_ms: 5000,
          }),
        });

        const payload = (await res.json()) as {
          data?: {
            document_id: string;
            parse_status: TrackedDocumentItem["parse_status"];
            processed_pages: number;
            total_pages: number;
            chunks_created: number;
            items_extracted: number;
            items_needing_verification: number;
            next_cooldown_ms: number;
          };
          error?: { code?: string; message?: string };
        };

        if (!res.ok || !payload.data) {
          setBatchError({
            docId: doc.id,
            code: payload.error?.code,
            message:
              payload.error?.message ||
              "Quá trình xử lý lô bị gián đoạn. Vui lòng thử lại.",
          });
          await onRefreshDocuments();
          break;
        }

        const result = payload.data;
        setStatsByDocId((prev) => {
          const current = prev[doc.id] ?? {
            chunksCreated: 0,
            itemsExtracted: 0,
            itemsNeedingVerification: 0,
          };
          return {
            ...prev,
            [doc.id]: {
              chunksCreated: current.chunksCreated + result.chunks_created,
              itemsExtracted: current.itemsExtracted + result.items_extracted,
              itemsNeedingVerification:
                current.itemsNeedingVerification +
                result.items_needing_verification,
            },
          };
        });

        await onRefreshDocuments();

        if (
          result.parse_status === "completed" ||
          result.processed_pages >= result.total_pages
        ) {
          keepGoing = false;
        } else if (result.next_cooldown_ms > 0) {
          await sleepWithCountdown(result.next_cooldown_ms);
        }
      }
    } catch (err) {
      setBatchError({
        docId: doc.id,
        message:
          err instanceof Error
            ? err.message
            : "Lỗi kết nối khi xử lý lô tài liệu.",
      });
    } finally {
      if (!cancelledRef.current) {
        setActiveDocId(null);
        setCooldownSeconds(0);
      }
    }
  };

  const handleConfirmDelete = async () => {
    if (!confirmDeleteDoc) return;
    const targetDoc = confirmDeleteDoc;
    setDeletingDocId(targetDoc.id);
    setDeleteError(null);

    try {
      const res = await fetch(
        `/api/documents/${encodeURIComponent(targetDoc.id)}`,
        {
          method: "DELETE",
        }
      );

      const payload = (await res.json().catch(() => ({}))) as {
        error?: { message?: string };
      };

      if (!res.ok) {
        setDeleteError(
          payload.error?.message || `Không thể xóa tài liệu "${targetDoc.title}".`
        );
        return;
      }

      setConfirmDeleteDoc(null);
      if (batchError?.docId === targetDoc.id) {
        setBatchError(null);
      }
      onDocumentDeleted?.(targetDoc.id);
      await onRefreshDocuments();
    } catch {
      setDeleteError("Lỗi kết nối máy chủ khi xóa tài liệu.");
    } finally {
      setDeletingDocId(null);
    }
  };

  if (documents.length === 0) {
    return null;
  }

  return (
    <>
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle className="flex items-center gap-2 text-lg">
                <FileText className="h-5 w-5 text-[var(--brand-primary)]" />
                <span>Hàng đợi xử lý tài liệu theo lô (12 trang/lượt)</span>
              </CardTitle>
              <CardDescription className="mt-1">
                Tiến độ được lưu sau mỗi lô. Nếu chạm giới hạn Gemini Free (429), hệ thống tự tạm dừng để tiếp tục từ trang kế tiếp mà không trùng câu.
              </CardDescription>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => void onRefreshDocuments()}
              disabled={activeDocId !== null || deletingDocId !== null}
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>Làm mới</span>
            </Button>
          </div>
        </CardHeader>

        <CardContent className="space-y-4">
          {batchError && (
            <Alert variant="warning">
              <AlertTitle className="flex items-center gap-2">
                <AlertTriangle className="h-4 w-4" />
                <span>
                  {batchError.code === "GEMINI_RATE_LIMITED"
                    ? "Tạm dừng do chạm giới hạn Gemini Free (HTTP 429)"
                    : "Xử lý lô gặp lỗi"}
                </span>
              </AlertTitle>
              <AlertDescription className="space-y-2">
                <p>{batchError.message}</p>
                <div className="flex flex-wrap gap-2">
                  <Link
                    href="/settings"
                    className="inline-flex h-8 items-center rounded-full border border-[var(--border-default)] bg-[var(--bg-surface)] px-3.5 text-xs font-medium text-[var(--text-primary)] transition-[background-color] duration-150 hover:bg-[var(--bg-surface-muted)]"
                  >
                    Thêm Gemini Key BYOK tại Cài đặt
                  </Link>
                </div>
              </AlertDescription>
            </Alert>
          )}

          {deleteError && (
            <Alert variant="danger">
              <AlertTitle className="flex items-center gap-2">
                <AlertTriangle className="h-4 w-4" />
                <span>Không thể xóa tài liệu</span>
              </AlertTitle>
              <AlertDescription>{deleteError}</AlertDescription>
            </Alert>
          )}

          <div className="space-y-3">
            {documents.map((doc) => {
              const badge = STATUS_BADGE_MAP[doc.parse_status];
              const pct =
                doc.total_pages > 0
                  ? Math.round((doc.processed_pages / doc.total_pages) * 100)
                  : 0;
              const isRunning = activeDocId === doc.id;
              const isDeleting = deletingDocId === doc.id;
              const stats = statsByDocId[doc.id];

              return (
                <div
                  key={doc.id}
                  className="rounded-[20px] border border-[var(--border-default)] bg-[var(--bg-surface-muted)]/45 p-4 transition-[border-color,background-color] duration-150 hover:border-[var(--border-focus)]/40"
                >
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="truncate text-sm font-semibold text-[var(--text-primary)]">
                          {doc.title}
                        </span>
                        <Badge variant={badge.variant}>{badge.label}</Badge>
                        <Badge variant="outline" className="uppercase">
                          {doc.source_type}
                        </Badge>
                      </div>
                      <p className="text-xs text-[var(--text-secondary)]">
                        {doc.subject_name ? `${doc.subject_name} | ` : ""}
                        Tiến độ:{" "}
                        <span className="font-mono font-medium tabular-nums">
                          {doc.processed_pages}/{doc.total_pages}
                        </span>{" "}
                        trang (<span className="font-mono tabular-nums">{pct}%</span>)
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {doc.parse_status !== "completed" && (
                        <Button
                          type="button"
                          size="sm"
                          onClick={() => void runBatchesForDocument(doc)}
                          disabled={activeDocId !== null || deletingDocId !== null}
                        >
                          <Play className="h-3.5 w-3.5" />
                          <span>
                            {isRunning
                              ? cooldownSeconds > 0
                                ? `Chờ cooldown ${cooldownSeconds}s...`
                                : "Đang chạy lô..."
                              : doc.processed_pages > 0 ||
                                  doc.parse_status === "paused_rate_limit"
                                ? "Tiếp tục lô còn lại"
                                : doc.parse_status === "failed"
                                  ? "Thử lại"
                                  : "Bắt đầu xử lý"}
                          </span>
                        </Button>
                      )}

                      {doc.parse_status === "completed" && (() => {
                        const extractedCount =
                          stats?.itemsExtracted ?? doc.extracted_items_count ?? 0;
                        const unverifiedCount =
                          stats?.itemsNeedingVerification ??
                          doc.unverified_items_count ??
                          0;

                        if (unverifiedCount > 0) {
                          return (
                            <Link
                              href={`/verify?subject_id=${encodeURIComponent(doc.subject_id)}`}
                              prefetch={false}
                              className="inline-flex h-8 items-center gap-1.5 rounded-full border border-[var(--status-warning)]/45 bg-[var(--status-warning-bg)]/50 px-3.5 text-xs font-medium text-[var(--text-primary)] transition-[background-color] duration-150 hover:bg-[var(--status-warning-bg)]"
                            >
                              <Eye className="h-3.5 w-3.5 text-[var(--status-warning)]" />
                              <span>Cần hậu kiểm ({unverifiedCount})</span>
                            </Link>
                          );
                        }

                        return (
                          <>
                            {extractedCount > 0 && (
                              <Link
                                href="/quiz"
                                prefetch={false}
                                className="inline-flex h-8 items-center gap-1.5 rounded-full bg-[var(--brand-primary)] px-3.5 text-xs font-medium text-white transition-[background-color] duration-150 hover:bg-[var(--brand-primary-hover)]"
                              >
                                <Play className="h-3.5 w-3.5" />
                                <span>Vào học ngay</span>
                              </Link>
                            )}
                            <Link
                              href={`/verify?subject_id=${encodeURIComponent(doc.subject_id)}&status=all`}
                              prefetch={false}
                              className="inline-flex h-8 items-center gap-1.5 rounded-full border border-[var(--border-default)] bg-[var(--bg-surface)] px-3.5 text-xs font-medium text-[var(--text-primary)] transition-[background-color] duration-150 hover:bg-[var(--bg-surface-muted)]"
                            >
                              <Eye className="h-3.5 w-3.5 text-[var(--brand-primary)]" />
                              <span>
                                {extractedCount > 0
                                  ? `Xem lại (${extractedCount} câu)`
                                  : "Mở Hậu kiểm"}
                              </span>
                            </Link>
                          </>
                        );
                      })()}

                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        disabled={isRunning || activeDocId !== null || isDeleting}
                        onClick={() => {
                          setDeleteError(null);
                          setConfirmDeleteDoc(doc);
                        }}
                        aria-label={`Xóa tài liệu ${doc.title}`}
                        title="Xóa tài liệu"
                        className="h-8 w-8 text-[var(--text-muted)] hover:bg-[var(--status-danger-bg)] hover:text-[var(--status-danger)]"
                      >
                        {isDeleting ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Trash2 className="h-3.5 w-3.5" />
                        )}
                      </Button>
                    </div>
                  </div>

                  <Progress
                    value={doc.processed_pages}
                    max={doc.total_pages}
                    className="mt-3"
                  />

                  {isRunning && cooldownSeconds > 0 && (
                    <div className="mt-2 flex items-center gap-1.5 text-xs text-[var(--status-info)]">
                      <Clock className="h-3.5 w-3.5" />
                      <span className="tabular-nums">
                        Đang nghỉ {cooldownSeconds} giây giữa các lô để tuân thủ giới hạn RPM Gemini Free...
                      </span>
                    </div>
                  )}

                  {(stats ||
                    (doc.parse_status === "completed" &&
                      (doc.extracted_items_count ?? 0) > 0)) && (
                    <div className="mt-2.5 flex flex-wrap items-center gap-3 text-xs text-[var(--text-secondary)]">
                      {stats && (
                        <span className="inline-flex items-center gap-1">
                          <CheckCircle2 className="h-3.5 w-3.5 text-[var(--status-success)]" />
                          Chunks RAG:{" "}
                          <strong className="font-mono tabular-nums">
                            {stats.chunksCreated}
                          </strong>
                        </span>
                      )}
                      <span>
                        Câu đã trích:{" "}
                        <strong className="font-mono tabular-nums">
                          {stats?.itemsExtracted ?? doc.extracted_items_count ?? 0}
                        </strong>
                      </span>
                      {(stats?.itemsNeedingVerification ??
                        doc.unverified_items_count ??
                        0) > 0 ? (
                        <Link
                          href={`/verify?subject_id=${encodeURIComponent(doc.subject_id)}`}
                          prefetch={false}
                          className="font-medium text-[var(--status-warning)] underline-offset-2 hover:underline"
                        >
                          Cần hậu kiểm:{" "}
                          {stats?.itemsNeedingVerification ??
                            doc.unverified_items_count}{" "}
                          câu
                        </Link>
                      ) : (
                        (stats?.itemsExtracted ??
                          doc.extracted_items_count ??
                          0) > 0 && (
                          <span className="font-medium text-[var(--status-success)]">
                            Đã tự động duyệt vào kho ôn tập
                          </span>
                        )
                      )}
                    </div>
                  )}

                  {doc.error_message && doc.parse_status !== "completed" && (
                    <p className="mt-2 rounded-[14px] bg-[var(--status-danger-bg)]/55 px-3 py-1.5 text-xs text-[var(--status-danger)]">
                      {doc.error_message}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        </CardContent>
      </Card>

      <Dialog
        open={Boolean(confirmDeleteDoc)}
        onOpenChange={(open) => {
          if (!open && deletingDocId === null) {
            setConfirmDeleteDoc(null);
          }
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base">
              <Trash2 className="h-5 w-5 text-[var(--status-danger)]" />
              Xác nhận xóa tài liệu
            </DialogTitle>
            <DialogDescription>
              Tài liệu sẽ bị gỡ khỏi hàng đợi và cơ sở dữ liệu cùng các đoạn RAG liên quan. Hành động này không thể hoàn tác.
            </DialogDescription>
          </DialogHeader>

          {confirmDeleteDoc && (
            <div className="my-2 rounded-[18px] border border-[var(--border-default)] bg-[var(--bg-surface-muted)]/60 p-3.5 text-xs">
              <p className="font-semibold text-[var(--text-primary)]">
                {confirmDeleteDoc.title}
              </p>
              <p className="mt-1 text-[var(--text-secondary)]">
                Trạng thái: {STATUS_BADGE_MAP[confirmDeleteDoc.parse_status].label} |{" "}
                <span className="font-mono tabular-nums">
                  {confirmDeleteDoc.processed_pages}/{confirmDeleteDoc.total_pages}
                </span>{" "}
                trang
              </p>
            </div>
          )}

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={deletingDocId !== null}
              onClick={() => setConfirmDeleteDoc(null)}
            >
              Hủy
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={deletingDocId !== null}
              onClick={() => void handleConfirmDelete()}
            >
              {deletingDocId !== null ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Đang xóa...
                </>
              ) : (
                <>
                  <Trash2 className="h-4 w-4" />
                  Xóa tài liệu
                </>
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
