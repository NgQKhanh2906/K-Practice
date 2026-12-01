"use client";

import * as React from "react";
import Link from "next/link";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Eye,
  FileText,
  Play,
  RefreshCw,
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
}

const STATUS_BADGE_MAP: Record<
  TrackedDocumentItem["parse_status"],
  { label: string; variant: "secondary" | "info" | "warning" | "success" | "danger" }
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

  if (documents.length === 0) {
    return null;
  }

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <CardTitle className="flex items-center gap-2">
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
            disabled={activeDocId !== null}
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
                  className="inline-flex h-8 items-center rounded-md border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-surface-muted)]"
                >
                  Thêm Gemini Key BYOK tại Cài đặt
                </Link>
              </div>
            </AlertDescription>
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
            const stats = statsByDocId[doc.id];

            return (
              <div
                key={doc.id}
                className="rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] p-4"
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
                      <span className="font-mono font-medium">
                        {doc.processed_pages}/{doc.total_pages}
                      </span>{" "}
                      trang ({pct}%)
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {doc.parse_status !== "completed" && (
                      <Button
                        type="button"
                        size="sm"
                        onClick={() => void runBatchesForDocument(doc)}
                        disabled={activeDocId !== null}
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

                    {doc.parse_status === "completed" && (
                      <Link
                        href={`/verify?subject_id=${encodeURIComponent(doc.subject_id)}`}
                        className="inline-flex h-8 items-center gap-1.5 rounded-md border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-surface-muted)]"
                      >
                        <Eye className="h-3.5 w-3.5" />
                        <span>Mở Hậu kiểm</span>
                      </Link>
                    )}
                  </div>
                </div>

                <Progress value={doc.processed_pages} max={doc.total_pages} className="mt-3" />

                {isRunning && cooldownSeconds > 0 && (
                  <div className="mt-2 flex items-center gap-1.5 text-xs text-[var(--status-info)]">
                    <Clock className="h-3.5 w-3.5" />
                    <span>
                      Đang nghỉ {cooldownSeconds} giây giữa các lô để tuân thủ giới hạn RPM Gemini Free...
                    </span>
                  </div>
                )}

                {stats && (
                  <div className="mt-2.5 flex flex-wrap items-center gap-3 text-xs text-[var(--text-secondary)]">
                    <span className="inline-flex items-center gap-1">
                      <CheckCircle2 className="h-3.5 w-3.5 text-[var(--status-success)]" />
                      Chunks RAG: <strong className="font-mono">{stats.chunksCreated}</strong>
                    </span>
                    <span>
                      Câu đã trích: <strong className="font-mono">{stats.itemsExtracted}</strong>
                    </span>
                    {stats.itemsNeedingVerification > 0 && (
                      <Link
                        href={`/verify?subject_id=${encodeURIComponent(doc.subject_id)}`}
                        className="font-medium text-[var(--status-warning)] underline-offset-2 hover:underline"
                      >
                        Cần hậu kiểm: {stats.itemsNeedingVerification} câu
                      </Link>
                    )}
                  </div>
                )}

                {doc.error_message && doc.parse_status !== "completed" && (
                  <p className="mt-2 text-xs text-[var(--status-danger)]">
                    {doc.error_message}
                  </p>
                )}
              </div>
            );
          })}
        </div>
      </CardContent>
    </Card>
  );
}
