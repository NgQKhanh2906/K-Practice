"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, CheckCircle2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { InfoTooltip } from "@/components/ui/info-tooltip";
import { useToast } from "@/components/ui/toast";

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
  sectionId?: string;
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
  sectionId = "backlog-recovery-banner",
}: BacklogRecoveryBannerProps) {
  const router = useRouter();
  const { toast } = useToast();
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
        const msg =
          payload.error?.message || "Không thể áp dụng phương án cứu nguy.";
        setErrorMessage(msg);
        toast.error("Không thể cập nhật lịch học", msg);
        return;
      }

      toast.success("Đã cập nhật phương án cân bằng tải");
      onRecovered?.();
      router.refresh();
    } catch {
      const msg = "Lỗi kết nối máy chủ khi cập nhật lịch học.";
      setErrorMessage(msg);
      toast.error("Mất kết nối máy chủ", msg);
    } finally {
      setSubmittingMode(null);
    }
  };

  if (overloadRatio <= 1.0 && recoveryMode === "none") {
    return null;
  }

  if (overloadRatio <= 1.0 && recoveryMode !== "none") {
    return (
      <div
        id={sectionId}
        role="status"
        className="flex items-start gap-3 rounded-[22px] border border-[var(--status-success)]/25 bg-[var(--status-success-bg)] p-4 text-sm text-[var(--status-success)] shadow-[var(--shadow-bento-card)]"
      >
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--bg-surface)] text-[var(--status-success)]">
          <CheckCircle2 className="h-4 w-4" />
        </span>
        <div className="min-w-0 flex-1 space-y-1">
          <p className="font-semibold text-[var(--text-primary)]">
            Đã kích hoạt chế độ cân bằng tải học tập
          </p>
          <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
            Đang áp dụng phương án{" "}
            <span className="font-semibold text-[var(--text-primary)]">
              {RECOVERY_MODE_LABELS[recoveryMode]}
            </span>
            . Tỷ lệ áp lực hiện tại là{" "}
            <span className="font-mono font-semibold text-[var(--text-primary)] tabular-nums">
              {overloadRatio.toFixed(2)}x
            </span>{" "}
            với quỹ {dailyBudgetMins} phút/ngày.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div
      id={sectionId}
      role="alert"
      className="space-y-3.5 rounded-[22px] border border-[var(--status-danger)]/25 bg-[var(--status-danger-bg)] p-4 shadow-[var(--shadow-bento-card)] md:p-5"
    >
      <div className="flex items-start gap-3">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--bg-surface)] text-[var(--status-danger)]">
          <AlertTriangle className="h-4 w-4" />
        </span>
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-sm font-semibold text-[var(--text-primary)]">
              Cảnh báo quá tải lịch học
            </h3>
            <Badge variant="danger" className="font-mono tabular-nums">
              Quá tải {overloadRatio.toFixed(2)}x
            </Badge>
            <InfoTooltip
              title="Cách tính quá tải (Overload Ratio)"
              content="Nếu thời lượng ước tính cho các thẻ đến hạn vượt quỹ học mỗi ngày (tỷ lệ > 1.00x), bạn có thể tăng quỹ phút, nén ngày đệm hoặc chỉ lọc 80% kiến thức trọng tâm."
            />
          </div>
          <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
            Khối lượng bài tồn đọng đang vượt quá quỹ{" "}
            <span className="font-mono font-semibold text-[var(--text-primary)] tabular-nums">
              {dailyBudgetMins}
            </span>{" "}
            phút/ngày. Chọn một phương án điều chỉnh trực tiếp để cân bằng lại
            các phiên Pomodoro:
          </p>
        </div>
      </div>

      {errorMessage && (
        <p className="rounded-[16px] bg-[var(--bg-surface)] px-3.5 py-2 text-xs font-medium text-[var(--status-danger)]">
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
              loading={isLoading}
              loadingText="Đang áp dụng..."
              disabled={submittingMode !== null}
              onClick={() => void handleApplyRecovery(option)}
              className="h-auto whitespace-normal rounded-[18px] border-[var(--status-danger)]/30 bg-[var(--bg-surface)] px-4 py-2.5 text-left text-xs font-medium leading-snug text-[var(--text-primary)] hover:bg-[var(--bg-surface-muted)]"
            >
              <span>{option.label}</span>
            </Button>
          );
        })}
      </div>
    </div>
  );
}
