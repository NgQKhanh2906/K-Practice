"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, CheckCircle2, RefreshCw } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";

export type RecoveryModeValue =
  | "none"
  | "increase_budget"
  | "compress_buffer"
  | "core_80_20";

export interface RecoveryOptionItem {
  mode: Exclude<RecoveryModeValue, "none">;
  label: string;
  suggested_budget_mins?: number;
  extra_mins?: number;
  target_subject_id?: string;
}

export interface BacklogRecoveryBannerProps {
  overloadRatio: number;
  recoveryMode: RecoveryModeValue;
  recoveryOptions: RecoveryOptionItem[];
  dailyBudgetMins: number;
  onRecovered?: () => void;
}

const RECOVERY_MODE_LABELS: Record<Exclude<RecoveryModeValue, "none">, string> = {
  increase_budget: "Tăng quỹ thời gian học hôm nay",
  compress_buffer: "Nén ngày đệm trước kỳ thi",
  core_80_20: "Chế độ cốt lõi 80/20",
};

export function BacklogRecoveryBanner({
  overloadRatio,
  recoveryMode,
  recoveryOptions,
  dailyBudgetMins,
  onRecovered,
}: BacklogRecoveryBannerProps) {
  const router = useRouter();
  const [submittingMode, setSubmittingMode] = React.useState<string | null>(null);
  const [errorMessage, setErrorMessage] = React.useState<string | null>(null);

  const handleApplyRecovery = async (option: RecoveryOptionItem) => {
    setSubmittingMode(option.mode);
    setErrorMessage(null);
    try {
      const response = await fetch("/api/planner/recover", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          recovery_mode: option.mode,
          ...(option.suggested_budget_mins !== undefined
            ? { new_budget_mins: option.suggested_budget_mins }
            : {}),
        }),
      });

      const payload = (await response.json()) as {
        error?: { message?: string };
      };

      if (!response.ok) {
        setErrorMessage(
          payload.error?.message || "Không thể áp dụng phương án cứu nguy."
        );
        return;
      }

      onRecovered?.();
      router.refresh();
    } catch {
      setErrorMessage("Lỗi kết nối máy chủ khi cập nhật lịch học.");
    } finally {
      setSubmittingMode(null);
    }
  };

  if (overloadRatio <= 1.0 && recoveryMode === "none") {
    return null;
  }

  if (overloadRatio <= 1.0 && recoveryMode !== "none") {
    return (
      <Alert variant="success">
        <div className="flex items-start gap-3">
          <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" />
          <div className="min-w-0 flex-1">
            <AlertTitle>Đã kích hoạt chế độ cân bằng tải học tập</AlertTitle>
            <AlertDescription>
              Đang áp dụng phương án:{" "}
              <span className="font-semibold">
                {RECOVERY_MODE_LABELS[recoveryMode]}
              </span>
              . Tỷ lệ áp lực hiện tại:{" "}
              <span className="font-mono font-semibold tabular-nums">
                {overloadRatio.toFixed(2)}x
              </span>{" "}
              (quỹ {dailyBudgetMins} phút/ngày).
            </AlertDescription>
          </div>
        </div>
      </Alert>
    );
  }

  return (
    <Alert variant="danger" className="space-y-3">
      <div className="flex items-start gap-3">
        <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" />
        <div className="min-w-0 flex-1 space-y-1">
          <AlertTitle className="flex flex-wrap items-center gap-2">
            <span>Cảnh báo quá tải lịch học</span>
            <span className="rounded bg-[var(--status-danger)] px-2 py-0.5 font-mono text-xs font-semibold text-white tabular-nums">
              Overload {overloadRatio.toFixed(2)}x
            </span>
          </AlertTitle>
          <AlertDescription>
            Khối lượng bài tồn đọng đang vượt quá quỹ{" "}
            <span className="font-mono font-semibold tabular-nums">
              {dailyBudgetMins}
            </span>{" "}
            phút/ngày. Chọn một phương án cứu nguy dưới đây để tự động phân bổ
            lại các phiên Pomodoro:
          </AlertDescription>
        </div>
      </div>

      {errorMessage && (
        <p className="rounded-md bg-[var(--bg-surface)] px-3 py-2 text-xs font-medium text-[var(--status-danger)]">
          {errorMessage}
        </p>
      )}

      <div className="flex flex-wrap gap-2">
        {recoveryOptions.map((option) => {
          const isLoading = submittingMode === option.mode;
          return (
            <Button
              key={option.mode}
              type="button"
              variant="outline"
              size="sm"
              disabled={submittingMode !== null}
              onClick={() => void handleApplyRecovery(option)}
              className="h-auto whitespace-normal border-[var(--status-danger)]/40 bg-[var(--bg-surface)] py-2 text-left text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-surface-muted)]"
            >
              {isLoading && (
                <RefreshCw className="h-3.5 w-3.5 shrink-0 animate-spin" />
              )}
              <span>{option.label}</span>
            </Button>
          );
        })}
      </div>
    </Alert>
  );
}
