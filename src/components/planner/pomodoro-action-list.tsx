"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  Check,
  Pause,
  Play,
  RotateCcw,
  Timer,
  Volume2,
  VolumeX,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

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
}

interface ActiveTimerTarget {
  subjectId: string;
  subjectName: string;
  blockIndex: number;
  label: string;
  minutes: number;
}

const MUTE_STORAGE_KEY = "kpractice_pomodoro_muted";
const MUTE_CHANGE_EVENT = "kpractice-mute-change";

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
        blockIndex: idx,
        label: blk.label,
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
    blockIndex: 0,
    label: blk.label,
    minutes: blk.minutes,
  };
}

export function PomodoroActionList({
  allocations,
  dailyBudgetMins,
  totalCompletedMins,
}: PomodoroActionListProps) {
  const router = useRouter();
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
  const [secondsLeft, setSecondsLeft] = React.useState<number>(() => {
    const initial = findFirstPendingTarget(allocations);
    return (initial?.minutes ?? 25) * 60;
  });
  const [isRunning, setIsRunning] = React.useState(false);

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
          setErrorMsg("Không thể lưu trạng thái phiên Pomodoro.");
          return;
        }
        router.refresh();
      } catch {
        setOptimisticDone((prev) => {
          const copy = { ...prev };
          delete copy[key];
          return copy;
        });
        setErrorMsg("Mất kết nối khi lưu trạng thái phiên học.");
      } finally {
        setPendingKey(null);
      }
    },
    [router]
  );

  React.useEffect(() => {
    if (!isRunning) {
      return;
    }
    const intervalId = window.setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          window.clearInterval(intervalId);
          setIsRunning(false);
          if (!isMuted) {
            playTwoNoteChime();
          }
          if (activeTarget) {
            void toggleBlockDone(
              activeTarget.subjectId,
              activeTarget.blockIndex,
              true
            );
          }
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => window.clearInterval(intervalId);
  }, [isRunning, isMuted, activeTarget, toggleBlockDone]);

  const handleSelectBlockForTimer = (
    alloc: SubjectPomodoroAllocation,
    block: PomodoroBlockItem,
    blockIndex: number
  ) => {
    setIsRunning(false);
    setActiveTarget({
      subjectId: alloc.subject_id,
      subjectName: alloc.subject_name,
      blockIndex,
      label: block.label,
      minutes: block.minutes,
    });
    setSecondsLeft(block.minutes * 60);
  };

  const handleResetTimer = () => {
    setIsRunning(false);
    setSecondsLeft((activeTarget?.minutes ?? 25) * 60);
  };

  const computedCompleted = items.reduce(
    (sum, a) => sum + a.completed_mins,
    0
  );
  const displayCompleted =
    Object.keys(optimisticDone).length > 0
      ? computedCompleted
      : Math.max(computedCompleted, totalCompletedMins);

  return (
    <Card>
      <CardHeader className="gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <CardTitle className="flex items-center gap-2 text-lg">
              <Timer className="h-5 w-5 text-[var(--brand-primary)]" />
              Kế hoạch Pomodoro 25 phút hôm nay
            </CardTitle>
            <CardDescription className="mt-1">
              Hoàn thành{" "}
              <span className="font-mono font-semibold text-[var(--text-primary)] tabular-nums">
                {displayCompleted}/{dailyBudgetMins}
              </span>{" "}
              phút phân bổ bằng phương pháp phần dư lớn nhất.
            </CardDescription>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={toggleMute}
              aria-label={isMuted ? "Bật âm báo Pomodoro" : "Tắt âm báo Pomodoro"}
            >
              {isMuted ? (
                <>
                  <VolumeX className="h-4 w-4 text-[var(--text-muted)]" />
                  <span>Đang tắt âm</span>
                </>
              ) : (
                <>
                  <Volume2 className="h-4 w-4 text-[var(--brand-secondary)]" />
                  <span>Âm báo bật</span>
                </>
              )}
            </Button>
            {!isMuted && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={playTwoNoteChime}
              >
                Thử chuông
              </Button>
            )}
          </div>
        </div>

        {activeTarget && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface-muted)] p-3">
            <div className="min-w-0 flex-1">
              <p className="truncate text-xs font-medium text-[var(--text-secondary)]">
                Đang chọn: {activeTarget.subjectName} — {activeTarget.label}
              </p>
              <p className="font-mono text-2xl font-bold text-[var(--text-primary)] tabular-nums">
                {formatSecondsMmSs(secondsLeft)}
              </p>
            </div>

            <div className="flex items-center gap-2">
              <Button
                type="button"
                size="sm"
                onClick={() => setIsRunning((prev) => !prev)}
              >
                {isRunning ? (
                  <>
                    <Pause className="h-4 w-4" />
                    <span>Tạm dừng</span>
                  </>
                ) : (
                  <>
                    <Play className="h-4 w-4" />
                    <span>Bắt đầu</span>
                  </>
                )}
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleResetTimer}
                aria-label="Đặt lại đồng hồ Pomodoro"
              >
                <RotateCcw className="h-4 w-4" />
                <span>Đặt lại</span>
              </Button>
            </div>
          </div>
        )}
      </CardHeader>

      <CardContent className="space-y-5">
        {errorMsg && (
          <p className="rounded-md border border-[var(--status-danger)]/30 bg-[var(--status-danger-bg)] px-3 py-2 text-xs text-[var(--status-danger)]">
            {errorMsg}
          </p>
        )}

        {items.every((alloc) => alloc.pomodoro_blocks.length === 0) ? (
          <p className="rounded-md bg-[var(--bg-surface-muted)] px-4 py-6 text-center text-sm text-[var(--text-secondary)]">
            Hiện chưa có thẻ học mới hoặc thẻ đến hạn ôn nào trong hôm nay.
          </p>
        ) : (
          <div className="space-y-4">
            {items.map((alloc) => (
              <div
                key={alloc.subject_id}
                className="rounded-lg border border-[var(--border-default)] bg-[var(--bg-surface)] p-4"
              >
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2">
                    <span
                      className="h-3 w-3 shrink-0 rounded-full"
                      style={{ backgroundColor: alloc.color || "#2563EB" }}
                    />
                    <h4 className="truncate text-sm font-semibold text-[var(--text-primary)]">
                      {alloc.subject_name}
                    </h4>
                  </div>
                  <Badge variant="secondary" className="font-mono tabular-nums">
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
                          className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-[var(--border-default)] bg-[var(--bg-surface-muted)]/60 px-3 py-2"
                        >
                          <div className="flex min-w-0 flex-1 items-start gap-2.5">
                            <button
                              type="button"
                              disabled={isPending}
                              onClick={() =>
                                void toggleBlockDone(
                                  alloc.subject_id,
                                  idx,
                                  !block.done
                                )
                              }
                              aria-label={`Đánh dấu hoàn thành ${block.label}`}
                              className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded border transition-colors ${
                                block.done
                                  ? "border-[var(--status-success)] bg-[var(--status-success)] text-white"
                                  : "border-[var(--border-default)] bg-[var(--bg-surface)] hover:border-[var(--brand-primary)]"
                              }`}
                            >
                              {block.done && <Check className="h-3.5 w-3.5" />}
                            </button>

                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <span
                                  className={`text-sm font-medium ${
                                    block.done
                                      ? "text-[var(--text-muted)] line-through"
                                      : "text-[var(--text-primary)]"
                                  }`}
                                >
                                  {block.label}
                                </span>
                                <span className="font-mono text-xs text-[var(--text-secondary)] tabular-nums">
                                  ({block.minutes} phút)
                                </span>
                              </div>
                              <p className="text-xs text-[var(--text-secondary)]">
                                {block.focus_task}
                              </p>
                            </div>
                          </div>

                          <Button
                            type="button"
                            variant={isActiveInTimer ? "secondary" : "ghost"}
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
      </CardContent>
    </Card>
  );
}
