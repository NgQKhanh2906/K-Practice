"use client";

import * as React from "react";
import {
  Check,
  Loader2,
  Pause,
  Play,
  RotateCcw,
  Timer,
  Volume2,
  VolumeX,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";

export interface PomodoroBlockItem {
  label: string;
  minutes: number;
  focus_task: string;
  done: boolean;
}

export interface SubjectPomodoroAllocation {
  subject_id: string;
  subject_name: string;
  color: string;
  allocated_mins: number;
  completed_mins: number;
  pomodoro_blocks: PomodoroBlockItem[];
}

export interface PomodoroActionListProps {
  allocations: SubjectPomodoroAllocation[];
  dailyBudgetMins: number;
  totalCompletedMins: number;
  onCompletedMinsChange?: (completedMins: number) => void;
}

interface ActiveTimerTarget {
  subjectId: string;
  subjectName: string;
  color: string;
  blockIndex: number;
  label: string;
  focusTask: string;
  minutes: number;
}

const MUTE_STORAGE_KEY = "kpractice_pomodoro_muted";
const MUTE_CHANGE_EVENT = "kpractice-mute-change";
const FOCUS_PRESETS = [15, 25, 45] as const;

function subscribeMutePreference(onStoreChange: () => void): () => void {
  if (typeof window === "undefined") {
    return () => {};
  }
  const handler = () => onStoreChange();
  window.addEventListener("storage", handler);
  window.addEventListener(MUTE_CHANGE_EVENT, handler);
  return () => {
    window.removeEventListener("storage", handler);
    window.removeEventListener(MUTE_CHANGE_EVENT, handler);
  };
}

function getMutePreferenceSnapshot(): boolean {
  if (typeof window === "undefined") {
    return false;
  }
  try {
    return window.localStorage.getItem(MUTE_STORAGE_KEY) === "true";
  } catch {
    return false;
  }
}

function getMutePreferenceServerSnapshot(): boolean {
  return false;
}

/**
 * Plays a gentle 2-note chime (523.25 Hz C5 and 659.25 Hz E5, 300 ms total)
 * using Web Audio API with zero external audio files.
 */
function playTwoNoteChime() {
  if (typeof window === "undefined") {
    return;
  }
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;
  if (!AudioCtx) {
    return;
  }

  try {
    const ctx = new AudioCtx();
    const startTime = ctx.currentTime;

    const triggerNote = (freq: number, offsetSec: number, durationSec: number) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, startTime + offsetSec);
      gain.gain.setValueAtTime(0.001, startTime + offsetSec);
      gain.gain.exponentialRampToValueAtTime(0.14, startTime + offsetSec + 0.02);
      gain.gain.exponentialRampToValueAtTime(
        0.001,
        startTime + offsetSec + durationSec
      );
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(startTime + offsetSec);
      osc.stop(startTime + offsetSec + durationSec);
    };

    triggerNote(523.25, 0, 0.15);
    triggerNote(659.25, 0.15, 0.15);

    window.setTimeout(() => {
      void ctx.close().catch(() => {});
    }, 450);
  } catch {
    // Ignore autoplay restriction errors silently
  }
}

function formatSecondsMmSs(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

function findFirstPendingTarget(
  allocations: SubjectPomodoroAllocation[]
): ActiveTimerTarget | null {
  for (const alloc of allocations) {
    const idx = alloc.pomodoro_blocks.findIndex((b) => !b.done);
    if (idx >= 0) {
      const blk = alloc.pomodoro_blocks[idx];
      return {
        subjectId: alloc.subject_id,
        subjectName: alloc.subject_name,
        color: alloc.color || "#1B6B74",
        blockIndex: idx,
        label: blk.label,
        focusTask: blk.focus_task,
        minutes: blk.minutes,
      };
    }
  }
  const firstAlloc = allocations.find((a) => a.pomodoro_blocks.length > 0);
  if (!firstAlloc) {
    return null;
  }
  const blk = firstAlloc.pomodoro_blocks[0];
  return {
    subjectId: firstAlloc.subject_id,
    subjectName: firstAlloc.subject_name,
    color: firstAlloc.color || "#1B6B74",
    blockIndex: 0,
    label: blk.label,
    focusTask: blk.focus_task,
    minutes: blk.minutes,
  };
}

interface PomodoroClockSectionProps {
  activeTarget: ActiveTimerTarget | null;
  customMinutes: number | null;
  isRunning: boolean;
  isMuted: boolean;
  activeBlockDone: boolean;
  isActivePending: boolean;
  onToggleRun: () => void;
  onReset: () => void;
  onToggleBlockDone: () => void;
  onTimerComplete: () => void;
}

const PomodoroClockSection = React.memo(function PomodoroClockSection({
  activeTarget,
  customMinutes,
  isRunning,
  isMuted,
  activeBlockDone,
  isActivePending,
  onToggleRun,
  onReset,
  onToggleBlockDone,
  onTimerComplete,
}: PomodoroClockSectionProps) {
  const targetMinutes = customMinutes ?? activeTarget?.minutes ?? 25;
  const activeDurationSeconds = targetMinutes * 60;
  const [secondsLeft, setSecondsLeft] = React.useState(activeDurationSeconds);
  const onCompleteRef = React.useRef(onTimerComplete);
  const isMutedRef = React.useRef(isMuted);

  React.useEffect(() => {
    onCompleteRef.current = onTimerComplete;
  }, [onTimerComplete]);

  React.useEffect(() => {
    isMutedRef.current = isMuted;
  }, [isMuted]);

  React.useEffect(() => {
    if (!isRunning) return;
    const intervalId = window.setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          window.clearInterval(intervalId);
          if (!isMutedRef.current) {
            playTwoNoteChime();
          }
          queueMicrotask(() => onCompleteRef.current());
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(intervalId);
  }, [isRunning]);

  const elapsedPct =
    activeDurationSeconds > 0
      ? Math.min(
          100,
          Math.max(
            0,
            ((activeDurationSeconds - secondsLeft) / activeDurationSeconds) * 100
          )
        )
      : 0;

  return (
    <>
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0 flex-1 space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            {activeTarget ? (
              <>
                <span
                  className="h-2.5 w-2.5 shrink-0 rounded-full"
                  style={{ backgroundColor: activeTarget.color }}
                />
                <span className="truncate text-xs font-semibold text-[var(--text-primary)]">
                  {activeTarget.subjectName}: {activeTarget.label}
                </span>
              </>
            ) : (
              <span className="text-xs font-semibold text-[var(--text-primary)]">
                Chế độ tập trung tự do
              </span>
            )}
          </div>

          <p className="font-mono text-4xl font-bold tracking-tight text-[var(--text-primary)] tabular-nums sm:text-5xl">
            {formatSecondsMmSs(secondsLeft)}
          </p>

          {activeTarget && (
            <p className="truncate text-xs text-[var(--text-secondary)]">
              {activeTarget.focusTask}
            </p>
          )}
        </div>

        {/* Center circular transport controls */}
        <div className="flex shrink-0 items-center gap-2.5 self-start sm:self-center">
          <button
            type="button"
            onClick={onReset}
            aria-label="Đặt lại đồng hồ Pomodoro"
            title="Đặt lại"
            className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-[var(--bg-surface)] text-[var(--text-secondary)] shadow-[var(--shadow-bento-card)] transition-[background-color,color,transform] duration-150 hover:text-[var(--text-primary)] active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)]"
          >
            <RotateCcw className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={onToggleRun}
            aria-label={isRunning ? "Tạm dừng đồng hồ" : "Bắt đầu đồng hồ"}
            className="inline-flex h-14 w-14 items-center justify-center rounded-full bg-[var(--brand-primary)] text-white shadow-[var(--shadow-brand-pill)] transition-[background-color,transform] duration-150 hover:bg-[var(--brand-primary-hover)] active:scale-[0.96] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)] focus-visible:ring-offset-2"
          >
            {isRunning ? (
              <Pause className="h-5 w-5" />
            ) : (
              <Play className="ml-0.5 h-5 w-5" />
            )}
          </button>

          {activeTarget && (
            <button
              type="button"
              disabled={isActivePending}
              aria-busy={isActivePending ? "true" : undefined}
              onClick={onToggleBlockDone}
              aria-label={
                activeBlockDone
                  ? "Bỏ đánh dấu hoàn thành phiên đang chọn"
                  : "Đánh dấu hoàn thành phiên đang chọn"
              }
              title={activeBlockDone ? "Đã hoàn thành" : "Đánh dấu hoàn thành"}
              className={cn(
                "inline-flex h-10 w-10 items-center justify-center rounded-full shadow-[var(--shadow-bento-card)] transition-[background-color,color,transform] duration-150 active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)] disabled:cursor-wait disabled:opacity-70",
                activeBlockDone
                  ? "bg-[var(--status-success)] text-white"
                  : "bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-surface-muted)] hover:text-[var(--brand-primary)]"
              )}
            >
              {isActivePending ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Check className="h-4 w-4" />
              )}
            </button>
          )}
        </div>
      </div>

      <div className="mt-4 h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-surface)]">
        <div
          className="h-full rounded-full bg-[var(--brand-primary)] transition-[width] duration-300"
          style={{ width: `${elapsedPct}%` }}
        />
      </div>
    </>
  );
});

export function PomodoroActionList({
  allocations,
  dailyBudgetMins,
  totalCompletedMins,
  onCompletedMinsChange,
}: PomodoroActionListProps) {
  const { toast } = useToast();
  const [optimisticDone, setOptimisticDone] = React.useState<
    Record<string, boolean>
  >({});
  const [pendingKey, setPendingKey] = React.useState<string | null>(null);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);

  const isMuted = React.useSyncExternalStore(
    subscribeMutePreference,
    getMutePreferenceSnapshot,
    getMutePreferenceServerSnapshot
  );

  const items = React.useMemo<SubjectPomodoroAllocation[]>(() => {
    return allocations.map((alloc) => {
      const blocks = alloc.pomodoro_blocks.map((blk, idx) => {
        const key = `${alloc.subject_id}:${idx}`;
        const done =
          key in optimisticDone ? optimisticDone[key] : blk.done;
        return { ...blk, done };
      });
      const completed = blocks
        .filter((b) => b.done)
        .reduce((sum, b) => sum + b.minutes, 0);
      return {
        ...alloc,
        completed_mins: completed,
        pomodoro_blocks: blocks,
      };
    });
  }, [allocations, optimisticDone]);

  const [activeTarget, setActiveTarget] = React.useState<ActiveTimerTarget | null>(
    () => findFirstPendingTarget(allocations)
  );
  const [customMinutes, setCustomMinutes] = React.useState<number | null>(null);
  const [isRunning, setIsRunning] = React.useState(false);
  const [resetToken, setResetToken] = React.useState(0);

  const toggleMute = () => {
    if (typeof window === "undefined") {
      return;
    }
    try {
      window.localStorage.setItem(MUTE_STORAGE_KEY, String(!isMuted));
      window.dispatchEvent(new Event(MUTE_CHANGE_EVENT));
    } catch {
      // Ignore storage errors
    }
  };

  const toggleBlockDone = React.useCallback(
    async (subjectId: string, blockIndex: number, nextDone: boolean) => {
      const key = `${subjectId}:${blockIndex}`;
      setPendingKey(key);
      setErrorMsg(null);
      setOptimisticDone((prev) => ({ ...prev, [key]: nextDone }));

      try {
        const res = await fetch("/api/planner/daily", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            subject_id: subjectId,
            block_index: blockIndex,
            done: nextDone,
          }),
        });
        if (!res.ok) {
          setOptimisticDone((prev) => {
            const copy = { ...prev };
            delete copy[key];
            return copy;
          });
          const msg = "Không thể lưu trạng thái phiên Pomodoro.";
          setErrorMsg(msg);
          toast.error("Chưa lưu được phiên học", msg);
          return;
        }
        toast.success(
          nextDone ? "Đã hoàn thành phiên Pomodoro" : "Đã mở lại phiên Pomodoro"
        );
      } catch {
        setOptimisticDone((prev) => {
          const copy = { ...prev };
          delete copy[key];
          return copy;
        });
        const msg = "Mất kết nối khi lưu trạng thái phiên học.";
        setErrorMsg(msg);
        toast.error("Mất kết nối máy chủ", msg);
      } finally {
        setPendingKey(null);
      }
    },
    [toast]
  );

  const handleTimerComplete = React.useCallback(() => {
    setIsRunning(false);
    if (activeTarget) {
      void toggleBlockDone(
        activeTarget.subjectId,
        activeTarget.blockIndex,
        true
      );
    }
  }, [activeTarget, toggleBlockDone]);

  const handleSelectBlockForTimer = (
    alloc: SubjectPomodoroAllocation,
    block: PomodoroBlockItem,
    blockIndex: number
  ) => {
    setIsRunning(false);
    setCustomMinutes(null);
    setActiveTarget({
      subjectId: alloc.subject_id,
      subjectName: alloc.subject_name,
      color: alloc.color || "#1B6B74",
      blockIndex,
      label: block.label,
      focusTask: block.focus_task,
      minutes: block.minutes,
    });
    setResetToken((n) => n + 1);
  };

  const handleSelectPresetMinutes = (mins: number) => {
    setIsRunning(false);
    setCustomMinutes(mins);
    setResetToken((n) => n + 1);
  };

  const handleResetTimer = React.useCallback(() => {
    setIsRunning(false);
    setResetToken((n) => n + 1);
  }, []);

  const handleToggleRun = React.useCallback(() => {
    setIsRunning((prev) => !prev);
  }, []);

  const computedCompleted = items.reduce(
    (sum, a) => sum + a.completed_mins,
    0
  );
  const displayCompleted =
    Object.keys(optimisticDone).length > 0
      ? computedCompleted
      : Math.max(computedCompleted, totalCompletedMins);

  React.useEffect(() => {
    onCompletedMinsChange?.(displayCompleted);
  }, [displayCompleted, onCompletedMinsChange]);

  const flatPillTasks = React.useMemo(() => {
    const pills: Array<{
      alloc: SubjectPomodoroAllocation;
      block: PomodoroBlockItem;
      idx: number;
    }> = [];
    for (const alloc of items) {
      for (let idx = 0; idx < alloc.pomodoro_blocks.length; idx += 1) {
        pills.push({
          alloc,
          block: alloc.pomodoro_blocks[idx],
          idx,
        });
      }
    }
    return pills;
  }, [items]);

  const activeBlockDone = activeTarget
    ? (items
        .find((a) => a.subject_id === activeTarget.subjectId)
        ?.pomodoro_blocks[activeTarget.blockIndex]?.done ?? false)
    : false;

  return (
    <section
      aria-label="Phòng tập trung Pomodoro"
      className="rounded-[24px] border border-[var(--border-default)] bg-[var(--bg-surface)] p-5 shadow-[var(--shadow-bento-card)] md:p-6"
    >
      {/* Header row */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-[var(--bg-surface-muted)] text-[var(--brand-primary)]">
              <Timer className="h-4 w-4" />
            </span>
            <h2 className="text-lg font-semibold tracking-tight text-[var(--text-primary)]">
              Phòng tập trung Pomodoro
            </h2>
            <Badge variant="secondary" className="font-mono tabular-nums">
              {displayCompleted}/{dailyBudgetMins} phút
            </Badge>
          </div>
          <p className="text-xs text-[var(--text-secondary)]">
            Chọn phiên học hoặc tự thiết lập thời lượng, bấm phát để bắt đầu đếm
            giờ và đồng bộ tiến độ trong ngày.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={toggleMute}
            aria-label={isMuted ? "Bật âm báo Pomodoro" : "Tắt âm báo Pomodoro"}
          >
            {isMuted ? (
              <>
                <VolumeX className="h-3.5 w-3.5 text-[var(--text-muted)]" />
                <span>Tắt âm</span>
              </>
            ) : (
              <>
                <Volume2 className="h-3.5 w-3.5 text-[var(--brand-primary)]" />
                <span>Chuông 2 nốt</span>
              </>
            )}
          </Button>
          {!isMuted && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={playTwoNoteChime}
            >
              Thử chuông
            </Button>
          )}
        </div>
      </div>

      {/* Media-Controller Bento Focus Studio */}
      <div className="mt-4 rounded-[22px] bg-[var(--bg-surface-muted)] p-4 md:p-5">
        <PomodoroClockSection
          key={`${activeTarget?.subjectId ?? "free"}:${activeTarget?.blockIndex ?? 0}:${customMinutes ?? activeTarget?.minutes ?? 25}:${resetToken}`}
          activeTarget={activeTarget}
          customMinutes={customMinutes}
          isRunning={isRunning}
          isMuted={isMuted}
          activeBlockDone={activeBlockDone}
          isActivePending={
            activeTarget !== null &&
            pendingKey === `${activeTarget.subjectId}:${activeTarget.blockIndex}`
          }
          onToggleRun={handleToggleRun}
          onReset={handleResetTimer}
          onToggleBlockDone={() => {
            if (activeTarget) {
              void toggleBlockDone(
                activeTarget.subjectId,
                activeTarget.blockIndex,
                !activeBlockDone
              );
            }
          }}
          onTimerComplete={handleTimerComplete}
        />

        <div className="mt-3 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] font-medium text-[var(--text-secondary)]">
                Nhịp nhanh:
              </span>
              {FOCUS_PRESETS.map((presetMins) => {
                const selected =
                  customMinutes === presetMins ||
                  (customMinutes === null &&
                    (activeTarget?.minutes ?? 25) === presetMins);
                return (
                  <button
                    key={presetMins}
                    type="button"
                    onClick={() => handleSelectPresetMinutes(presetMins)}
                    className={cn(
                      "rounded-full px-3 py-1 font-mono text-xs font-medium transition-[background-color,color] duration-150 tabular-nums",
                      selected
                        ? "bg-[var(--brand-primary)] text-white"
                        : "bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                    )}
                  >
                    {presetMins}p
                  </button>
                );
              })}
            </div>

            {flatPillTasks.length > 0 && (
              <span className="text-[11px] text-[var(--text-muted)]">
                {flatPillTasks.filter((t) => t.block.done).length}/
                {flatPillTasks.length} phiên đã xong
              </span>
            )}
          </div>
        </div>

        {/* Active task pill selector */}
        {flatPillTasks.length > 0 && (
          <div className="mt-3.5 flex flex-wrap gap-1.5 border-t border-[var(--border-default)] pt-3">
            {flatPillTasks.slice(0, 8).map(({ alloc, block, idx }) => {
              const isSelected =
                activeTarget?.subjectId === alloc.subject_id &&
                activeTarget?.blockIndex === idx;
              return (
                <button
                  key={`${alloc.subject_id}-pill-${idx}`}
                  type="button"
                  onClick={() => handleSelectBlockForTimer(alloc, block, idx)}
                  className={cn(
                    "inline-flex max-w-full items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium transition-[background-color,color,border-color] duration-150",
                    isSelected
                      ? "bg-[var(--text-primary)] text-[var(--bg-surface)]"
                      : block.done
                        ? "bg-[var(--bg-surface)]/70 text-[var(--text-muted)] line-through"
                        : "bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                  )}
                >
                  <span
                    className="h-2 w-2 shrink-0 rounded-full"
                    style={{ backgroundColor: alloc.color || "#2563EB" }}
                  />
                  <span className="truncate max-w-[140px]">
                    {alloc.subject_name}
                  </span>
                  <span className="font-mono text-[11px] opacity-80 tabular-nums">
                    {block.minutes}p
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {errorMsg && (
        <p className="mt-4 rounded-[16px] bg-[var(--status-danger-bg)] px-3.5 py-2.5 text-xs font-medium text-[var(--status-danger)]">
          {errorMsg}
        </p>
      )}

      {/* Subject Pomodoro Action List */}
      <div className="mt-5">
        {items.every((alloc) => alloc.pomodoro_blocks.length === 0) ? (
          <p className="rounded-[18px] bg-[var(--bg-surface-muted)] px-4 py-6 text-center text-sm text-[var(--text-secondary)]">
            Hiện chưa có thẻ học mới hoặc thẻ đến hạn ôn nào trong hôm nay.
          </p>
        ) : (
          <div className="space-y-3">
            {items.map((alloc) => (
              <div
                key={alloc.subject_id}
                className="rounded-[20px] bg-[var(--bg-surface-muted)]/65 p-4"
              >
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2">
                    <span
                      className="h-3 w-3 shrink-0 rounded-full"
                      style={{ backgroundColor: alloc.color || "#2563EB" }}
                    />
                    <h3 className="truncate text-sm font-semibold text-[var(--text-primary)]">
                      {alloc.subject_name}
                    </h3>
                  </div>
                  <Badge
                    variant="outline"
                    className="font-mono text-xs tabular-nums"
                  >
                    {alloc.completed_mins}/{alloc.allocated_mins} phút
                  </Badge>
                </div>

                {alloc.pomodoro_blocks.length === 0 ? (
                  <p className="text-xs text-[var(--text-muted)]">
                    Không có khối Pomodoro phân bổ cho môn này hôm nay.
                  </p>
                ) : (
                  <ul className="space-y-2">
                    {alloc.pomodoro_blocks.map((block, idx) => {
                      const isPending =
                        pendingKey === `${alloc.subject_id}:${idx}`;
                      const isActiveInTimer =
                        activeTarget?.subjectId === alloc.subject_id &&
                        activeTarget?.blockIndex === idx;

                      return (
                        <li
                          key={`${alloc.subject_id}-${idx}`}
                          className={cn(
                            "flex flex-wrap items-center justify-between gap-2 rounded-[16px] bg-[var(--bg-surface)] px-3.5 py-2.5 transition-[box-shadow,background-color] duration-150",
                            isActiveInTimer &&
                              "ring-1 ring-[var(--border-focus)]/40"
                          )}
                        >
                          <div className="flex min-w-0 flex-1 items-start gap-2.5">
                            <button
                              type="button"
                              disabled={isPending}
                              aria-busy={isPending ? "true" : undefined}
                              onClick={() =>
                                void toggleBlockDone(
                                  alloc.subject_id,
                                  idx,
                                  !block.done
                                )
                              }
                              aria-label={`Đánh dấu hoàn thành ${block.label}`}
                              className={cn(
                                "mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border transition-[background-color,border-color,color] duration-150 disabled:cursor-wait disabled:opacity-70",
                                block.done
                                  ? "border-[var(--status-success)] bg-[var(--status-success)] text-white"
                                  : "border-[var(--border-default)] bg-[var(--bg-surface-muted)] hover:border-[var(--brand-primary)]"
                              )}
                            >
                              {isPending ? (
                                <Loader2 className="h-3 w-3 animate-spin" />
                              ) : (
                                block.done && <Check className="h-3 w-3" />
                              )}
                            </button>

                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <span
                                  className={cn(
                                    "text-sm font-medium",
                                    block.done
                                      ? "text-[var(--text-muted)] line-through"
                                      : "text-[var(--text-primary)]"
                                  )}
                                >
                                  {block.label}
                                </span>
                                <span className="rounded-full bg-[var(--bg-surface-muted)] px-2 py-0.5 font-mono text-[11px] text-[var(--text-secondary)] tabular-nums">
                                  {block.minutes} phút
                                </span>
                              </div>
                              <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                                {block.focus_task}
                              </p>
                            </div>
                          </div>

                          <Button
                            type="button"
                            variant={isActiveInTimer ? "default" : "secondary"}
                            size="sm"
                            onClick={() =>
                              handleSelectBlockForTimer(alloc, block, idx)
                            }
                            className="shrink-0 text-xs"
                          >
                            <Timer className="h-3.5 w-3.5" />
                            <span>
                              {isActiveInTimer ? "Đang chọn" : "Bấm giờ"}
                            </span>
                          </Button>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
