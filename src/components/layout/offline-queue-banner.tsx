"use client";

import * as React from "react";
import { CloudOff, RefreshCw, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import {
  flushPendingSubmissions,
  readPendingSubmissions,
  removePendingSubmission,
  type PendingQuizSubmission,
} from "@/lib/quiz/offline-submit-queue";

export function OfflineQueueBanner() {
  const { toast } = useToast();
  const [pending, setPending] = React.useState<PendingQuizSubmission[]>([]);
  const [syncing, setSyncing] = React.useState(false);

  const syncNow = React.useCallback(
    async (silentIfEmpty = true) => {
      const current = readPendingSubmissions();
      setPending(current);
      if (current.length === 0) {
        if (!silentIfEmpty) {
          toast.info("Không còn bài làm nào đang chờ đồng bộ.");
        }
        return;
      }
      if (typeof navigator !== "undefined" && !navigator.onLine) {
        return;
      }
      setSyncing(true);
      try {
        const result = await flushPendingSubmissions();
        setPending(result.remaining);
        if (result.submittedAttemptIds.length > 0) {
          toast.success(
            `Đã đồng bộ ${result.submittedAttemptIds.length} bài thi chờ nộp`,
            "Điểm số và lịch ôn tập FSRS đã được cập nhật lên máy chủ."
          );
        }
      } finally {
        setSyncing(false);
      }
    },
    [toast]
  );

  React.useEffect(() => {
    let active = true;
    const hydrateAndSync = async () => {
      const current = readPendingSubmissions();
      if (!active) return;
      setPending(current);
      if (
        current.length > 0 &&
        (typeof navigator === "undefined" || navigator.onLine)
      ) {
        const result = await flushPendingSubmissions();
        if (!active) return;
        setPending(result.remaining);
        if (result.submittedAttemptIds.length > 0) {
          toast.success(
            `Đã đồng bộ ${result.submittedAttemptIds.length} bài thi chờ nộp`,
            "Điểm số và lịch ôn tập FSRS đã được cập nhật lên máy chủ."
          );
        }
      }
    };
    void hydrateAndSync();

    const onOnline = () => {
      void syncNow(true);
    };
    const onStorage = () => {
      setPending(readPendingSubmissions());
    };
    window.addEventListener("online", onOnline);
    window.addEventListener("storage", onStorage);
    return () => {
      active = false;
      window.removeEventListener("online", onOnline);
      window.removeEventListener("storage", onStorage);
    };
  }, [syncNow, toast]);

  if (pending.length === 0) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-[22px] border border-[var(--status-warning)] bg-[var(--status-warning-bg)] px-4 py-3 text-sm text-[var(--status-warning)] shadow-sm"
    >
      <div className="flex min-w-0 items-start gap-2.5">
        <CloudOff
          aria-hidden="true"
          className="mt-0.5 h-4 w-4 shrink-0"
        />
        <div className="min-w-0">
          <p className="font-semibold">
            Có {pending.length} bài thi đang lưu tạm trên trình duyệt chờ nộp
          </p>
          <p className="text-xs opacity-90">
            Môn gần nhất: {pending[0]?.subject_name ?? "Bài thi trắc nghiệm"}
            {pending[0]?.last_error ? ` · ${pending[0].last_error}` : ""}
          </p>
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-2">
        <Button
          type="button"
          size="sm"
          variant="outline"
          loading={syncing}
          loadingText="Đang đồng bộ..."
          onClick={() => void syncNow(false)}
          className="border-[var(--status-warning)]/40 bg-white/85 text-[var(--status-warning)] hover:bg-white"
        >
          <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Đồng bộ ngay</span>
        </Button>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          aria-label="Xóa bài chờ gần nhất khỏi hàng đợi"
          onClick={() => {
            if (!pending[0]) return;
            const next = removePendingSubmission(pending[0].attempt_id);
            setPending(next);
          }}
          className="text-[var(--status-warning)] hover:bg-white/60"
        >
          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
        </Button>
      </div>
    </div>
  );
}
