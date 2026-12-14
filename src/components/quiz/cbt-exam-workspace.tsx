"use client";

import * as React from "react";
import Link from "next/link";
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  Brain,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  CloudOff,
  Flag,
  Loader2,
  Lock,
  Maximize2,
  Minimize2,
  RotateCcw,
  Send,
  Shuffle,
  Unlock,
  XCircle,
} from "lucide-react";
import { KatexRenderer } from "@/components/shared/katex-renderer";
import { ReportQuestionDialog } from "@/components/shared/report-question-dialog";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { InfoTooltip } from "@/components/ui/info-tooltip";
import { useToast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";
import {
  resolveDisplayedCorrectIndex,
  tryAcquireInstantSelectionLock,
} from "@/lib/quiz/cbt-helpers";
import {
  enqueuePendingSubmission,
  isRetryableSubmissionStatus,
  removePendingSubmission,
} from "@/lib/quiz/offline-submit-queue";
import { validateFeynmanExplanation } from "@/lib/rag/feynman-validation";
import { QuestionNavigatorGrid } from "./question-navigator-grid";

export type QuizMode = "chapter" | "mock" | "weakness" | "interleaved";

export interface CbtQuestionItem {
  study_item_id: string;
  topic_tag: string;
  question_markdown: string;
  options: string[];
  option_permutation: number[];
  requires_feynman_on_wrong: boolean;
}

export interface CbtAnswerState {
  selected_index: number | null;
  flagged: boolean;
  duration_ms: number;
}

export interface CbtQuestionResult {
  study_item_id: string;
  is_correct: boolean;
  correct_index: number | null;
  explanation: string | null;
  feynman_locked: boolean;
  selected_index?: number | null;
  flagged?: boolean;
}

export interface CbtPartialCheckedEntry {
  selected_index: number | null;
  is_correct: boolean;
  correct_index: number | null;
  explanation: string | null;
  feynman_locked: boolean;
}

export interface CbtExamWorkspaceProps {
  attemptId: string;
  subjectName: string;
  subjectColor: string;
  mode: QuizMode;
  timeLimitSec: number | null;
  questions: CbtQuestionItem[];
  initialCompleted: boolean;
  initialScore: number | null;
  initialCorrectCount: number;
  initialTotalCount: number;
  initialTimeSpentSec: number;
  initialResults: CbtQuestionResult[] | null;
  initialPartialChecked: Record<string, CbtPartialCheckedEntry> | null;
  feynmanGateEnabled?: boolean;
}

interface CbtDraftStorage {
  answers: Record<string, CbtAnswerState>;
  currentIndex: number;
  elapsedSec: number;
  updatedAt: number;
}

const MODE_LABELS: Record<QuizMode, string> = {
  chapter: "Luyện theo chương",
  mock: "Đề thi thử chuẩn",
  weakness: "Đề đánh điểm yếu",
  interleaved: "Interleaved CBT",
};

const OPTION_LETTERS = ["A", "B", "C", "D", "E", "F"];

function formatSecondsClock(totalSec: number): string {
  const safe = Math.max(0, Math.floor(totalSec));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hrs > 0) {
    return `${String(hrs).padStart(2, "0")}:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  }
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

interface ExamTimerClockProps {
  initialElapsedSec: number;
  timeLimitSec: number | null;
  isPaused: boolean;
  isCompleted: boolean;
  onTickElapsed: (elapsedSec: number) => void;
  onExpire: () => void;
}

const ExamTimerClock = React.memo(function ExamTimerClock({
  initialElapsedSec,
  timeLimitSec,
  isPaused,
  isCompleted,
  onTickElapsed,
  onExpire,
}: ExamTimerClockProps) {
  const [elapsedSec, setElapsedSec] = React.useState(initialElapsedSec);
  const onTickRef = React.useRef(onTickElapsed);
  const onExpireRef = React.useRef(onExpire);
  const expiredFiredRef = React.useRef(false);

  React.useEffect(() => {
    onTickRef.current = onTickElapsed;
  }, [onTickElapsed]);

  React.useEffect(() => {
    onExpireRef.current = onExpire;
  }, [onExpire]);

  React.useEffect(() => {
    if (isPaused || isCompleted) return;
    const timer = window.setInterval(() => {
      setElapsedSec((prev) => {
        const next = prev + 1;
        onTickRef.current(next);
        if (
          timeLimitSec !== null &&
          next >= timeLimitSec &&
          !expiredFiredRef.current
        ) {
          expiredFiredRef.current = true;
          queueMicrotask(() => onExpireRef.current());
        }
        return next;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [isPaused, isCompleted, timeLimitSec]);

  const remainingSec =
    timeLimitSec !== null ? Math.max(0, timeLimitSec - elapsedSec) : null;
  const isLowTime = remainingSec !== null && remainingSec <= 120;
  const isCriticalTime = remainingSec !== null && remainingSec <= 30;

  return (
    <div
      className={cn(
        "flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 font-mono text-sm font-semibold tabular-nums shadow-sm",
        isCriticalTime && !isCompleted
          ? "border-[var(--status-danger)] bg-[var(--status-danger-bg)] text-[var(--status-danger)]"
          : isLowTime && !isCompleted
            ? "border-[var(--status-warning)] bg-[var(--status-warning-bg)] text-[var(--status-warning)]"
            : "border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-primary)]"
      )}
      title={
        timeLimitSec !== null ? "Thời gian còn lại" : "Thời gian đã làm"
      }
    >
      <Clock className="h-4 w-4 shrink-0" />
      <span>
        {remainingSec !== null && !isCompleted
          ? formatSecondsClock(remainingSec)
          : formatSecondsClock(elapsedSec)}
      </span>
    </div>
  );
});

function buildInitialAnswers(
  questions: CbtQuestionItem[],
  initialResults: CbtQuestionResult[] | null,
  initialPartialChecked: Record<string, CbtPartialCheckedEntry> | null
): Record<string, CbtAnswerState> {
  const map: Record<string, CbtAnswerState> = {};
  const resultMap = new Map(
    (initialResults ?? []).map((r) => [r.study_item_id, r])
  );

  for (const q of questions) {
    const res = resultMap.get(q.study_item_id);
    const partial = initialPartialChecked?.[q.study_item_id];
    map[q.study_item_id] = {
      selected_index: res?.selected_index ?? partial?.selected_index ?? null,
      flagged: res?.flagged ?? false,
      duration_ms: 0,
    };
  }
  return map;
}

function buildInitialResultsMap(
  initialResults: CbtQuestionResult[] | null,
  initialPartialChecked: Record<string, CbtPartialCheckedEntry> | null
): Record<string, CbtQuestionResult> {
  const map: Record<string, CbtQuestionResult> = {};
  if (initialResults) {
    for (const r of initialResults) {
      map[r.study_item_id] = r;
    }
    return map;
  }
  if (initialPartialChecked) {
    for (const [itemId, entry] of Object.entries(initialPartialChecked)) {
      map[itemId] = {
        study_item_id: itemId,
        is_correct: entry.is_correct,
        correct_index: entry.correct_index,
        explanation: entry.explanation,
        feynman_locked: entry.feynman_locked,
      };
    }
  }
  return map;
}

export function CbtExamWorkspace({
  attemptId,
  subjectName,
  subjectColor,
  mode,
  timeLimitSec,
  questions,
  initialCompleted,
  initialScore,
  initialCorrectCount,
  initialTotalCount,
  initialTimeSpentSec,
  initialResults,
  initialPartialChecked,
  feynmanGateEnabled = false,
}: CbtExamWorkspaceProps) {
  const { toast } = useToast();
  const draftKey = `kpractice_cbt_${attemptId}`;

  const [answers, setAnswers] = React.useState<Record<string, CbtAnswerState>>(
    () => buildInitialAnswers(questions, initialResults, initialPartialChecked)
  );
  const [resultsByItemId, setResultsByItemId] = React.useState<
    Record<string, CbtQuestionResult>
  >(() => buildInitialResultsMap(initialResults, initialPartialChecked));
  const [currentIndex, setCurrentIndex] = React.useState(0);
  const [hydratedElapsedSec, setHydratedElapsedSec] =
    React.useState(initialTimeSpentSec);
  const [finalTimeSpentSec, setFinalTimeSpentSec] =
    React.useState(initialTimeSpentSec);
  const [isCompleted, setIsCompleted] = React.useState(initialCompleted);
  const [score, setScore] = React.useState<number | null>(initialScore);
  const [correctCount, setCorrectCount] = React.useState(initialCorrectCount);
  const [totalCount, setTotalCount] = React.useState(
    initialTotalCount || questions.length
  );

  const [draftHydrated, setDraftHydrated] = React.useState(initialCompleted);
  const [isSubmitting, setIsSubmitting] = React.useState(false);
  const [checkingItemId, setCheckingItemId] = React.useState<string | null>(
    null
  );
  const [confirmSubmitOpen, setConfirmSubmitOpen] = React.useState(false);
  const [reportDialogOpen, setReportDialogOpen] = React.useState(false);
  const [queuedOffline, setQueuedOffline] = React.useState(false);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);
  const [isFullscreen, setIsFullscreen] = React.useState(false);
  const [reviewFilter, setReviewFilter] = React.useState<
    "all" | "wrong" | "flagged"
  >("all");

  // Feynman inline unlock state
  const [feynmanInputs, setFeynmanInputs] = React.useState<
    Record<string, string>
  >({});
  const [feynmanSubmittingId, setFeynmanSubmittingId] = React.useState<
    string | null
  >(null);
  const [feynmanFeedback, setFeynmanFeedback] = React.useState<
    Record<string, { message: string; isFallbackNotice?: boolean }>
  >({});

  const autoSubmittedRef = React.useRef(false);
  const instantCheckLockRef = React.useRef<Set<string>>(new Set());
  const elapsedSecRef = React.useRef<number>(initialTimeSpentSec);
  const answersRef = React.useRef(answers);
  const resultsRef = React.useRef(resultsByItemId);
  const currentIndexRef = React.useRef(currentIndex);
  const durationMapRef = React.useRef<Record<string, number>>({});
  const activeItemIdRef = React.useRef<string | undefined>(
    questions[0]?.study_item_id
  );
  const questionStartMsRef = React.useRef<number>(0);

  React.useEffect(() => {
    answersRef.current = answers;
  }, [answers]);

  React.useEffect(() => {
    resultsRef.current = resultsByItemId;
  }, [resultsByItemId]);

  React.useEffect(() => {
    currentIndexRef.current = currentIndex;
  }, [currentIndex]);

  const persistDraftNowRef = React.useRef<() => void>(() => {});
  const draftHydratedRef = React.useRef(draftHydrated);
  const isCompletedRef = React.useRef(isCompleted);

  const flushCurrentQuestionDuration = React.useCallback(() => {
    const nowMs = Date.now();
    const prevId = activeItemIdRef.current;
    if (prevId && questionStartMsRef.current > 0) {
      const delta = Math.max(0, nowMs - questionStartMsRef.current);
      durationMapRef.current[prevId] =
        (durationMapRef.current[prevId] ?? 0) + delta;
    }
    questionStartMsRef.current = nowMs;
  }, []);

  const persistDraftNow = React.useCallback(() => {
    if (!draftHydrated || isCompleted) return;
    flushCurrentQuestionDuration();
    try {
      const mergedAnswers: Record<string, CbtAnswerState> = {};
      for (const [id, st] of Object.entries(answersRef.current)) {
        mergedAnswers[id] = {
          ...st,
          duration_ms: durationMapRef.current[id] ?? st.duration_ms,
        };
      }
      const payload: CbtDraftStorage = {
        answers: mergedAnswers,
        currentIndex: currentIndexRef.current,
        elapsedSec: elapsedSecRef.current,
        updatedAt: Date.now(),
      };
      window.localStorage.setItem(draftKey, JSON.stringify(payload));
    } catch {
      // Ignore storage quota errors
    }
  }, [draftHydrated, draftKey, flushCurrentQuestionDuration, isCompleted]);

  React.useEffect(() => {
    persistDraftNowRef.current = persistDraftNow;
    draftHydratedRef.current = draftHydrated;
    isCompletedRef.current = isCompleted;
  }, [draftHydrated, isCompleted, persistDraftNow]);

  React.useEffect(() => {
    return () => {
      if (draftHydratedRef.current && !isCompletedRef.current) {
        persistDraftNowRef.current();
      }
    };
  }, []);

  // Hydrate draft from localStorage on mount when exam is still active
  React.useEffect(() => {
    questionStartMsRef.current = Date.now();
    if (initialCompleted) {
      return;
    }

    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled) return;
      try {
        const raw = window.localStorage.getItem(draftKey);
        if (raw) {
          const parsed = JSON.parse(raw) as Partial<CbtDraftStorage>;
          if (parsed.answers && typeof parsed.answers === "object") {
            setAnswers((prev) => {
              const merged = { ...prev };
              for (const q of questions) {
                const saved = parsed.answers?.[q.study_item_id];
                if (saved) {
                  const savedDur =
                    typeof saved.duration_ms === "number" ? saved.duration_ms : 0;
                  durationMapRef.current[q.study_item_id] = savedDur;
                  merged[q.study_item_id] = {
                    selected_index:
                      typeof saved.selected_index === "number"
                        ? saved.selected_index
                        : null,
                    flagged: Boolean(saved.flagged),
                    duration_ms: savedDur,
                  };
                }
              }
              return merged;
            });
          }
          if (
            typeof parsed.currentIndex === "number" &&
            parsed.currentIndex >= 0 &&
            parsed.currentIndex < questions.length
          ) {
            setCurrentIndex(parsed.currentIndex);
            activeItemIdRef.current =
              questions[parsed.currentIndex]?.study_item_id;
          }
          if (typeof parsed.elapsedSec === "number" && parsed.elapsedSec >= 0) {
            const resolvedElapsed = Math.max(
              initialTimeSpentSec,
              parsed.elapsedSec
            );
            elapsedSecRef.current = resolvedElapsed;
            setHydratedElapsedSec(resolvedElapsed);
            setFinalTimeSpentSec(resolvedElapsed);
          }
        }
      } catch {
        // Ignore malformed localStorage draft
      } finally {
        questionStartMsRef.current = Date.now();
        setDraftHydrated(true);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [draftKey, initialCompleted, initialTimeSpentSec, questions]);

  // Debounced draft persistence on answer/question change + flush on tab hide/unload
  React.useEffect(() => {
    if (!draftHydrated || isCompleted) return;
    const timer = window.setTimeout(persistDraftNow, 1500);
    return () => window.clearTimeout(timer);
  }, [answers, currentIndex, draftHydrated, isCompleted, persistDraftNow]);

  React.useEffect(() => {
    if (!draftHydrated || isCompleted) return;
    const onVisibility = () => {
      if (document.visibilityState === "hidden") {
        persistDraftNow();
      }
    };
    window.addEventListener("beforeunload", persistDraftNow);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.removeEventListener("beforeunload", persistDraftNow);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [draftHydrated, isCompleted, persistDraftNow]);

  // Sync fullscreen status listener
  React.useEffect(() => {
    const handleFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener("fullscreenchange", handleFsChange);
    return () =>
      document.removeEventListener("fullscreenchange", handleFsChange);
  }, []);

  const currentQuestion = questions[currentIndex];

  // Track active question timing via ref without triggering 1s state re-renders
  React.useEffect(() => {
    if (!draftHydrated || isCompleted) return;
    flushCurrentQuestionDuration();
    activeItemIdRef.current = currentQuestion?.study_item_id;
  }, [currentQuestion?.study_item_id, draftHydrated, flushCurrentQuestionDuration, isCompleted]);

  const handleTickElapsed = React.useCallback((sec: number) => {
    elapsedSecRef.current = sec;
  }, []);

  const handleSubmitExam = React.useCallback(async () => {
    if (isSubmitting || isCompleted) return;
    flushCurrentQuestionDuration();
    const spentSec = elapsedSecRef.current;
    setConfirmSubmitOpen(false);
    setErrorMsg(null);
    setIsSubmitting(true);

    try {
      const latestAnswers = answersRef.current;
      const payload = {
        attempt_id: attemptId,
        time_spent_sec: spentSec,
        answers: questions.map((q) => {
          const st = latestAnswers[q.study_item_id] ?? {
            selected_index: null,
            flagged: false,
            duration_ms: 0,
          };
          return {
            study_item_id: q.study_item_id,
            selected_index: st.selected_index,
            flagged: st.flagged,
            duration_ms:
              durationMapRef.current[q.study_item_id] ?? st.duration_ms,
          };
        }),
      };

      const res = await fetch("/api/quiz/submit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const json = (await res.json().catch(() => ({}))) as {
        data?: {
          attempt_id: string;
          score: number;
          correct_count: number;
          total_count: number;
          results: CbtQuestionResult[];
        };
        error?: { message?: string };
      };

      if (!res.ok || !json.data) {
        const msg =
          json.error?.message ?? "Không thể nộp bài lúc này. Vui lòng thử lại.";
        if (isRetryableSubmissionStatus(res.status)) {
          enqueuePendingSubmission({
            attempt_id: attemptId,
            subject_name: subjectName,
            time_spent_sec: spentSec,
            answers: payload.answers,
            last_error: msg,
          });
          setQueuedOffline(true);
        }
        setErrorMsg(msg);
        toast.error("Nộp bài tạm hoãn", msg);
        autoSubmittedRef.current = false;
        return;
      }

      removePendingSubmission(attemptId);
      setQueuedOffline(false);

      const nextMap: Record<string, CbtQuestionResult> = {};
      for (const r of json.data.results) {
        nextMap[r.study_item_id] = r;
      }

      setResultsByItemId(nextMap);
      setScore(json.data.score);
      setCorrectCount(json.data.correct_count);
      setTotalCount(json.data.total_count);
      setFinalTimeSpentSec(spentSec);
      setIsCompleted(true);
      setCurrentIndex(0);
      toast.success(
        `Đã nộp bài (${json.data.score.toFixed(2)}/10)`,
        `Đúng ${json.data.correct_count}/${json.data.total_count} câu và đã lưu tiến độ ôn tập.`
      );

      try {
        window.localStorage.removeItem(draftKey);
      } catch {
        // Ignore
      }
    } catch {
      const latestAnswers = answersRef.current;
      const queuedAnswers = questions.map((q) => {
        const st = latestAnswers[q.study_item_id] ?? {
          selected_index: null,
          flagged: false,
          duration_ms: 0,
        };
        return {
          study_item_id: q.study_item_id,
          selected_index: st.selected_index,
          flagged: st.flagged,
          duration_ms:
            durationMapRef.current[q.study_item_id] ?? st.duration_ms,
        };
      });
      enqueuePendingSubmission({
        attempt_id: attemptId,
        subject_name: subjectName,
        time_spent_sec: spentSec,
        answers: queuedAnswers,
        last_error: "Mất kết nối mạng hoặc máy chủ đang khởi động lại.",
      });
      setQueuedOffline(true);
      const msg =
        "Mất kết nối khi nộp bài. Bài làm đã được lưu vào hàng đợi Offline và sẽ tự động gửi lại khi có mạng.";
      setErrorMsg(msg);
      toast.error("Đã lưu vào hàng đợi Offline", msg);
      autoSubmittedRef.current = false;
    } finally {
      setIsSubmitting(false);
    }
  }, [
    attemptId,
    draftKey,
    flushCurrentQuestionDuration,
    isCompleted,
    isSubmitting,
    questions,
    subjectName,
    toast,
  ]);

  React.useEffect(() => {
    if (!queuedOffline || isCompleted) return;
    const onOnline = () => {
      void handleSubmitExam();
    };
    window.addEventListener("online", onOnline);
    return () => window.removeEventListener("online", onOnline);
  }, [handleSubmitExam, isCompleted, queuedOffline]);

  const handleTimerExpire = React.useCallback(() => {
    if (!draftHydrated || isCompleted || autoSubmittedRef.current) return;
    autoSubmittedRef.current = true;
    void handleSubmitExam();
  }, [draftHydrated, handleSubmitExam, isCompleted]);

  const handleInstantCheckQuestion = React.useCallback(
    async (itemId: string, selectedIndex: number) => {
      if (mode !== "chapter" || isCompleted) return;
      flushCurrentQuestionDuration();
      setCheckingItemId(itemId);
      setErrorMsg(null);

      try {
        const cur = answersRef.current[itemId] ?? {
          selected_index: selectedIndex,
          flagged: false,
          duration_ms: 0,
        };
        const res = await fetch("/api/quiz/submit", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            attempt_id: attemptId,
            time_spent_sec: elapsedSecRef.current,
            check_only: true,
            answers: [
              {
                study_item_id: itemId,
                selected_index: selectedIndex,
                flagged: cur.flagged,
                duration_ms: durationMapRef.current[itemId] ?? cur.duration_ms,
              },
            ],
          }),
        });

        const json = (await res.json()) as {
          data?: { results?: CbtQuestionResult[] };
          error?: { message?: string };
        };

        if (!res.ok || !json.data?.results?.[0]) {
          instantCheckLockRef.current.delete(itemId);
          setAnswers((prev) => {
            const existing = prev[itemId];
            if (!existing) return prev;
            return {
              ...prev,
              [itemId]: { ...existing, selected_index: null },
            };
          });
          const msg =
            json.error?.message ?? "Không thể kiểm tra đáp án câu này.";
          setErrorMsg(msg);
          toast.error("Không thể kiểm tra đáp án", msg);
          return;
        }

        const checkedResult = json.data.results[0];
        setResultsByItemId((prev) => ({
          ...prev,
          [itemId]: checkedResult,
        }));
      } catch {
        instantCheckLockRef.current.delete(itemId);
        setAnswers((prev) => {
          const existing = prev[itemId];
          if (!existing) return prev;
          return {
            ...prev,
            [itemId]: { ...existing, selected_index: null },
          };
        });
        const msg = "Lỗi kết nối khi kiểm tra đáp án.";
        setErrorMsg(msg);
        toast.error("Mất kết nối khi kiểm tra", msg);
      } finally {
        setCheckingItemId(null);
      }
    },
    [attemptId, flushCurrentQuestionDuration, isCompleted, mode, toast]
  );

  const handleSelectOption = React.useCallback(
    (optionIndex: number) => {
      if (!currentQuestion || isCompleted) return;
      const itemId = currentQuestion.study_item_id;
      if (
        !tryAcquireInstantSelectionLock({
          mode,
          itemId,
          hasExistingResult: Boolean(resultsRef.current[itemId]),
          lockedItemIds: instantCheckLockRef.current,
        })
      ) {
        return;
      }

      setAnswers((prev) => {
        const cur = prev[itemId] ?? {
          selected_index: null,
          flagged: false,
          duration_ms: 0,
        };
        return {
          ...prev,
          [itemId]: {
            ...cur,
            selected_index: optionIndex,
          },
        };
      });

      if (mode === "chapter") {
        void handleInstantCheckQuestion(itemId, optionIndex);
      }
    },
    [currentQuestion, handleInstantCheckQuestion, isCompleted, mode]
  );

  const handleToggleFlag = React.useCallback(() => {
    if (!currentQuestion || isCompleted) return;
    const itemId = currentQuestion.study_item_id;
    setAnswers((prev) => {
      const cur = prev[itemId] ?? {
        selected_index: null,
        flagged: false,
        duration_ms: 0,
      };
      return {
        ...prev,
        [itemId]: {
          ...cur,
          flagged: !cur.flagged,
        },
      };
    });
  }, [currentQuestion, isCompleted]);

  // Keyboard shortcuts: 1-4 select option, ArrowLeft/ArrowRight navigate
  React.useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.repeat) return;
      if (confirmSubmitOpen || reportDialogOpen) return;
      if (event.metaKey || event.ctrlKey || event.altKey) return;

      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }

      if (event.key === "ArrowLeft") {
        event.preventDefault();
        setCurrentIndex((prev) => Math.max(0, prev - 1));
        return;
      }

      if (event.key === "ArrowRight") {
        event.preventDefault();
        setCurrentIndex((prev) => Math.min(questions.length - 1, prev + 1));
        return;
      }

      if (["1", "2", "3", "4"].includes(event.key) && currentQuestion) {
        const idx = Number(event.key) - 1;
        if (idx >= 0 && idx < currentQuestion.options.length) {
          event.preventDefault();
          handleSelectOption(idx);
        }
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    confirmSubmitOpen,
    currentQuestion,
    handleSelectOption,
    questions.length,
    reportDialogOpen,
  ]);

  const handleToggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      // Browser may block fullscreen if not triggered directly
    }
  };

  const handleUnlockFeynman = async (itemId: string) => {
    const rawExplanation = feynmanInputs[itemId] ?? "";
    const validation = validateFeynmanExplanation(rawExplanation);
    if (!validation.valid) {
      setFeynmanFeedback((prev) => ({
        ...prev,
        [itemId]: {
          message:
            validation.reason ??
            "Vui lòng nhập giải thích tối thiểu 40 ký tự (ít nhất 2 câu rõ ý).",
        },
      }));
      return;
    }
    const explanation = validation.trimmed;

    setFeynmanSubmittingId(itemId);
    try {
      const res = await fetch("/api/essay/feynman", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          study_item_id: itemId,
          explanation,
        }),
      });

      if (res.status === 404) {
        setFeynmanFeedback((prev) => ({
          ...prev,
          [itemId]: {
            message:
              "Không thể xác nhận giải thích lúc này. Giải thích của bạn đã được ghi nhận tạm trên trình duyệt.",
            isFallbackNotice: true,
          },
        }));
        return;
      }

      const json = (await res.json()) as {
        data?: {
          unlocked: boolean;
          ai_feedback?: string;
          unlocked_answer?: {
            model_answer_markdown?: string | null;
            explanation?: string | null;
            correct_index?: number | null;
          };
        };
        error?: { message?: string };
      };

      if (!res.ok || !json.data) {
        setFeynmanFeedback((prev) => ({
          ...prev,
          [itemId]: {
            message:
              json.error?.message ?? "Không thể gửi giải thích lúc này.",
          },
        }));
        return;
      }

      if (json.data.unlocked) {
        setFeynmanFeedback((prev) => ({
          ...prev,
          [itemId]: {
            message:
              json.data?.ai_feedback ??
              "Đã mở khóa lời giải.",
          },
        }));
        const matchedQuestion = questions.find(
          (q) => q.study_item_id === itemId
        );
        const mappedCorrectIndex = resolveDisplayedCorrectIndex(
          json.data?.unlocked_answer?.correct_index,
          matchedQuestion?.option_permutation
        );

        setResultsByItemId((prev) => {
          const existing = prev[itemId];
          if (!existing) return prev;
          return {
            ...prev,
            [itemId]: {
              ...existing,
              feynman_locked: false,
              correct_index: mappedCorrectIndex ?? existing.correct_index,
              explanation:
                json.data?.unlocked_answer?.explanation ??
                json.data?.unlocked_answer?.model_answer_markdown ??
                existing.explanation ??
                "Đã mở khóa câu hỏi này.",
            },
          };
        });
      }
    } catch {
      setFeynmanFeedback((prev) => ({
        ...prev,
        [itemId]: {
          message: "Lỗi kết nối khi gửi giải thích.",
        },
      }));
    } finally {
      setFeynmanSubmittingId(null);
    }
  };

  if (!currentQuestion) {
    return (
      <div className="mx-auto max-w-3xl p-6">
        <Alert variant="warning">
          <AlertTitle>Phiên thi chưa có câu hỏi</AlertTitle>
          <AlertDescription>
            Không tìm thấy câu hỏi nào trong phiên thi này. Vui lòng quay lại để
            tạo đề mới.
          </AlertDescription>
        </Alert>
        <div className="mt-4">
          <Link
            href="/quiz"
            className="inline-flex h-10 items-center gap-2 rounded-full bg-[var(--brand-primary)] px-5 text-sm font-semibold text-white shadow-[var(--shadow-brand-pill)] transition-[background-color] duration-150 hover:bg-[var(--brand-primary-hover)]"
          >
            <ArrowLeft className="h-4 w-4" />
            Quay lại Trắc nghiệm
          </Link>
        </div>
      </div>
    );
  }

  const currentAnswer = answers[currentQuestion.study_item_id] ?? {
    selected_index: null,
    flagged: false,
    duration_ms: 0,
  };
  const currentResult = resultsByItemId[currentQuestion.study_item_id];

  let answeredCount = 0;
  let flaggedCount = 0;
  for (const q of questions) {
    const st = answers[q.study_item_id];
    if (st && st.selected_index !== null) answeredCount += 1;
    if (st?.flagged) flaggedCount += 1;
  }
  const unansweredCount = questions.length - answeredCount;

  const filteredReviewIndices = questions
    .map((q, idx) => ({ q, idx }))
    .filter(({ q }) => {
      if (!isCompleted || reviewFilter === "all") return true;
      if (reviewFilter === "wrong") {
        return resultsByItemId[q.study_item_id]?.is_correct === false;
      }
      if (reviewFilter === "flagged") {
        return Boolean(answers[q.study_item_id]?.flagged);
      }
      return true;
    });

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      {/* Sticky Distraction-Free CBT Header */}
      <header className="sticky top-0 z-30 border-b border-[var(--border-default)] bg-[#FFFFFF]/95 px-3 py-2.5 md:px-6">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <Link
              href={mode === "interleaved" ? "/cbt" : "/quiz"}
              prefetch={false}
              onClick={() => persistDraftNow()}
              className="inline-flex h-9 items-center gap-1.5 rounded-full border border-[var(--border-default)] bg-[var(--bg-surface)] px-3.5 text-xs font-medium text-[var(--text-secondary)] transition-[background-color,color] duration-150 hover:bg-[var(--bg-surface-muted)] hover:text-[var(--text-primary)]"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Thoát</span>
            </Link>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span
                  className="inline-block h-2.5 w-2.5 shrink-0 rounded-full"
                  style={{ backgroundColor: subjectColor }}
                />
                <h1 className="truncate text-sm font-semibold text-[var(--text-primary)] md:text-base">
                  {subjectName}
                </h1>
                <Badge
                  variant={mode === "interleaved" ? "info" : "secondary"}
                  className="hidden shrink-0 sm:inline-flex"
                >
                  {mode === "interleaved" && (
                    <Shuffle className="mr-1 h-3 w-3" />
                  )}
                  {MODE_LABELS[mode]}
                </Badge>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {/* Isolated Countdown or Elapsed Timer */}
            <ExamTimerClock
              key={hydratedElapsedSec}
              initialElapsedSec={hydratedElapsedSec}
              timeLimitSec={timeLimitSec}
              isPaused={!draftHydrated}
              isCompleted={isCompleted}
              onTickElapsed={handleTickElapsed}
              onExpire={handleTimerExpire}
            />

            <Button
              type="button"
              variant="outline"
              size="icon"
              onClick={handleToggleFullscreen}
              aria-label={
                isFullscreen ? "Thoát toàn màn hình" : "Mở toàn màn hình"
              }
              title={isFullscreen ? "Thoát toàn màn hình" : "Mở toàn màn hình"}
              className="hidden h-9 w-9 sm:inline-flex"
            >
              {isFullscreen ? (
                <Minimize2 className="h-4 w-4" />
              ) : (
                <Maximize2 className="h-4 w-4" />
              )}
            </Button>

            {!isCompleted && (
              <Button
                type="button"
                size="sm"
                loading={isSubmitting}
                loadingText="Đang chấm..."
                onClick={() => {
                  if (unansweredCount > 0 || flaggedCount > 0) {
                    setConfirmSubmitOpen(true);
                  } else {
                    void handleSubmitExam();
                  }
                }}
              >
                <Send className="h-3.5 w-3.5" />
                <span>Nộp bài</span>
              </Button>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl space-y-4 p-3 md:p-6">
        {errorMsg && (
          <Alert variant="danger">
            <AlertTitle>Đã xảy ra lỗi</AlertTitle>
            <AlertDescription>{errorMsg}</AlertDescription>
          </Alert>
        )}

        {/* Completion Score Summary */}
        {isCompleted && score !== null && (
          <Card className="border-[var(--brand-primary)]/40">
            <CardContent className="flex flex-col gap-4 p-4 md:flex-row md:items-center md:justify-between md:p-6">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="success">Đã nộp bài &amp; Lưu tiến độ</Badge>
                  <Badge variant="outline">{MODE_LABELS[mode]}</Badge>
                  <InfoTooltip
                    title="Tự động cập nhật lịch ôn"
                    content="Kết quả từng câu được lưu vào mô hình lịch ôn ngắt quãng FSRS để ưu tiên nhắc lại các câu bạn làm sai."
                  />
                </div>
                <h2 className="text-xl font-bold text-[var(--text-primary)]">
                  Kết quả:{" "}
                  <span className="font-mono text-[var(--brand-primary)] tabular-nums">
                    {score.toFixed(2)} / 10
                  </span>
                </h2>
                <p className="text-sm text-[var(--text-secondary)]">
                  Đúng{" "}
                  <span className="font-mono font-semibold text-[var(--text-primary)] tabular-nums">
                    {correctCount}/{totalCount}
                  </span>{" "}
                  câu trong{" "}
                  <span className="font-mono font-semibold text-[var(--text-primary)] tabular-nums">
                    {formatSecondsClock(finalTimeSpentSec)}
                  </span>
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant={reviewFilter === "all" ? "default" : "outline"}
                  onClick={() => setReviewFilter("all")}
                >
                  Tất cả ({questions.length})
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant={reviewFilter === "wrong" ? "default" : "outline"}
                  onClick={() => {
                    setReviewFilter("wrong");
                    const firstWrong = questions.findIndex(
                      (q) => resultsByItemId[q.study_item_id]?.is_correct === false
                    );
                    if (firstWrong >= 0) setCurrentIndex(firstWrong);
                  }}
                >
                  Câu sai ({totalCount - correctCount})
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant={reviewFilter === "flagged" ? "default" : "outline"}
                  onClick={() => {
                    setReviewFilter("flagged");
                    const firstFlagged = questions.findIndex((q) =>
                      Boolean(answers[q.study_item_id]?.flagged)
                    );
                    if (firstFlagged >= 0) setCurrentIndex(firstFlagged);
                  }}
                >
                  Gắn cờ ({flaggedCount})
                </Button>
                <Link
                  href={mode === "interleaved" ? "/cbt" : "/quiz"}
                  className="inline-flex h-8 items-center gap-1.5 rounded-full border border-[var(--border-default)] bg-[var(--bg-surface)] px-3.5 text-xs font-medium text-[var(--text-primary)] transition-[background-color] duration-150 hover:bg-[var(--bg-surface-muted)]"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Làm đề mới
                </Link>
              </div>
            </CardContent>
          </Card>
        )}

        {/* Main 2-Column Exam Workspace */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_300px]">
          {/* Question Area */}
          <div className="min-w-0 space-y-4">
            <Card className="rounded-[22px]">
              <CardHeader className="border-b border-[var(--border-default)] pb-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-full bg-[var(--bg-surface-muted)] px-3 py-1 font-mono text-xs font-semibold text-[var(--text-primary)] tabular-nums">
                      Câu {currentIndex + 1} / {questions.length}
                    </span>
                    <Badge
                      variant="outline"
                      title={currentQuestion.topic_tag}
                      className="max-w-[260px] truncate sm:max-w-sm"
                    >
                      {currentQuestion.topic_tag}
                    </Badge>
                    {currentQuestion.requires_feynman_on_wrong && !isCompleted && (
                      <Badge
                        variant={feynmanGateEnabled ? "warning" : "secondary"}
                        title={
                          feynmanGateEnabled
                            ? "Câu này từng sai nhiều lần. Cổng Feynman đang bật trong Cài đặt."
                            : "Câu này từng sai nhiều lần trước đó. Đáp án đúng vẫn hiển thị ngay sau khi bạn chọn."
                        }
                      >
                        <Brain className="mr-1 h-3 w-3" />
                        Câu hay sai
                      </Badge>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {!isCompleted && (
                      <Button
                        type="button"
                        variant={currentAnswer.flagged ? "secondary" : "outline"}
                        size="sm"
                        onClick={handleToggleFlag}
                        className={cn(
                          currentAnswer.flagged &&
                            "border-[var(--status-warning)] bg-[var(--status-warning-bg)] text-[var(--status-warning)]"
                        )}
                      >
                        <Flag className="h-3.5 w-3.5" />
                        {currentAnswer.flagged ? "Đã gắn cờ" : "Gắn cờ phân vân"}
                      </Button>
                    )}
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => setReportDialogOpen(true)}
                      className="text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                    >
                      <AlertCircle className="h-3.5 w-3.5" />
                      <span>Báo lỗi</span>
                    </Button>
                  </div>
                </div>
              </CardHeader>

              <CardContent className="space-y-5 pt-5">
                {/* Question Prompt with Safe KaTeX Horizontal Scroll */}
                <div className="min-w-0 overflow-x-auto text-[15px] leading-relaxed text-[var(--text-primary)]">
                  <KatexRenderer content={currentQuestion.question_markdown} />
                </div>

                {/* Pill Options List */}
                <div className="space-y-2.5">
                  {currentQuestion.options.map((optionText, optIdx) => {
                    const isSelected = currentAnswer.selected_index === optIdx;
                    const isOptionDisabled =
                      isCompleted ||
                      (mode === "chapter" && Boolean(currentResult)) ||
                      checkingItemId === currentQuestion.study_item_id;

                    let optionStyle =
                      "border-[var(--border-default)] bg-[var(--bg-surface-muted)]/35 hover:border-[var(--border-focus)]/45 hover:bg-[var(--bg-surface-muted)]/75";

                    if (currentResult) {
                      const isCorrectOption =
                        !currentResult.feynman_locked &&
                        currentResult.correct_index === optIdx;
                      if (isCorrectOption) {
                        optionStyle =
                          "border-[var(--status-success)] bg-[var(--status-success-bg)]/60";
                      } else if (isSelected && !currentResult.is_correct) {
                        optionStyle =
                          "border-[var(--status-danger)] bg-[var(--status-danger-bg)]/60";
                      } else if (isSelected) {
                        optionStyle =
                          "border-[var(--brand-primary)] bg-[var(--brand-primary)]/10";
                      }
                    } else if (isSelected) {
                      optionStyle =
                        "border-[var(--brand-primary)] bg-[var(--brand-primary)]/12 shadow-[var(--shadow-bento-card)]";
                    }

                    const isCheckingThis =
                      checkingItemId === currentQuestion.study_item_id &&
                      isSelected;

                    return (
                      <button
                        key={`${currentQuestion.study_item_id}_opt_${optIdx}`}
                        type="button"
                        disabled={isOptionDisabled}
                        aria-busy={isCheckingThis ? "true" : undefined}
                        onClick={() => handleSelectOption(optIdx)}
                        className={cn(
                          "flex w-full items-center gap-3.5 rounded-[22px] border px-4 py-3.5 text-left transition-[background-color,border-color,box-shadow,transform] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)] active:scale-[0.99] disabled:cursor-default",
                          checkingItemId === currentQuestion.study_item_id &&
                            "disabled:cursor-wait",
                          optionStyle
                        )}
                      >
                        <span
                          className={cn(
                            "flex h-7 w-7 shrink-0 items-center justify-center rounded-full border font-mono text-xs font-semibold transition-[background-color,border-color,color] duration-150",
                            isSelected
                              ? "border-[var(--brand-primary)] bg-[var(--brand-primary)] text-white"
                              : "border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-secondary)]"
                          )}
                        >
                          {isCheckingThis ? (
                            <Loader2
                              aria-hidden="true"
                              className="h-3.5 w-3.5 animate-spin"
                            />
                          ) : (
                            (OPTION_LETTERS[optIdx] ?? optIdx + 1)
                          )}
                        </span>
                        <div className="min-w-0 flex-1 overflow-x-auto text-sm leading-relaxed text-[var(--text-primary)]">
                          <KatexRenderer content={optionText} inline />
                        </div>
                        <span className="hidden shrink-0 rounded-full bg-[var(--bg-surface)] px-2 py-0.5 font-mono text-[11px] text-[var(--text-muted)] sm:inline-block">
                          {optIdx + 1}
                        </span>
                      </button>
                    );
                  })}
                </div>

                {checkingItemId === currentQuestion.study_item_id && (
                  <p className="text-xs text-[var(--text-secondary)]">
                    Đang kiểm tra đáp án...
                  </p>
                )}

                {/* Instant Feedback or Graded Result Block */}
                {currentResult && (
                  <div className="space-y-3 border-t border-[var(--border-default)] pt-4">
                    {currentResult.is_correct ? (
                      <Alert variant="success">
                        <div className="flex items-start gap-2.5">
                          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                          <div className="min-w-0 flex-1 space-y-1.5">
                            <AlertTitle>Chính xác</AlertTitle>
                            {currentResult.explanation && (
                              <div className="min-w-0 overflow-x-auto text-sm">
                                <KatexRenderer
                                  content={currentResult.explanation}
                                />
                              </div>
                            )}
                          </div>
                        </div>
                      </Alert>
                    ) : currentResult.feynman_locked ? (
                      <Card className="border-[var(--status-warning)] bg-[var(--status-warning-bg)]/30">
                        <CardHeader className="pb-2">
                          <CardTitle className="flex items-center gap-2 text-sm text-[var(--status-warning)]">
                            <Lock className="h-4 w-4 shrink-0" />
                            <span>Giải thích nhanh để mở đáp án</span>
                            <InfoTooltip
                              title="Cổng Feynman cho câu hay sai"
                              content="Câu này thuộc nhóm hay sai lặp lại (Leech). Tự viết ít nhất 2 câu (tối thiểu 40 ký tự) giải thích lỗi sai giúp bạn hiểu bản chất trước khi xem đáp án."
                            />
                          </CardTitle>
                        </CardHeader>
                        <CardContent className="space-y-3">
                          <p className="text-sm text-[var(--text-primary)]">
                            Câu hỏi này đã sai lặp lại nhiều lần. Trước khi mở
                            khóa đáp án đúng và lời giải chuẩn, hãy trả lời câu
                            hỏi:{" "}
                            <span className="font-medium">
                              &ldquo;Vì sao hướng làm/đáp án vừa chọn lại sai và
                              bản chất đúng ở đây là gì?&rdquo;
                            </span>
                          </p>
                          <Textarea
                            value={
                              feynmanInputs[currentQuestion.study_item_id] ?? ""
                            }
                            onChange={(e) =>
                              setFeynmanInputs((prev) => ({
                                ...prev,
                                [currentQuestion.study_item_id]: e.target.value,
                              }))
                            }
                            placeholder="Nhập tối thiểu 2 câu (tối thiểu 40 ký tự) phân tích nguyên nhân sai và bản chất đúng..."
                            rows={3}
                          />
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-mono text-xs text-[var(--text-secondary)]">
                              {(feynmanInputs[currentQuestion.study_item_id] ?? "").trim().length}
                              /40 ký tự ·{" "}
                              {
                                validateFeynmanExplanation(
                                  feynmanInputs[currentQuestion.study_item_id] ?? ""
                                ).sentenceCount
                              }
                              /2 câu
                            </span>
                            <Button
                              type="button"
                              size="sm"
                              loading={
                                feynmanSubmittingId ===
                                currentQuestion.study_item_id
                              }
                              loadingText="Đang phân tích..."
                              onClick={() =>
                                void handleUnlockFeynman(
                                  currentQuestion.study_item_id
                                )
                              }
                            >
                              <Unlock className="h-3.5 w-3.5" />
                              <span>Gửi giải thích & Mở khóa</span>
                            </Button>
                          </div>

                          {feynmanFeedback[currentQuestion.study_item_id] && (
                            <Alert
                              variant={
                                feynmanFeedback[currentQuestion.study_item_id]
                                  .isFallbackNotice
                                  ? "info"
                                  : "warning"
                              }
                            >
                              <AlertDescription>
                                {
                                  feynmanFeedback[currentQuestion.study_item_id]
                                    .message
                                }
                              </AlertDescription>
                            </Alert>
                          )}
                        </CardContent>
                      </Card>
                    ) : (
                      <Alert variant="danger">
                        <div className="flex items-start gap-2.5">
                          <XCircle className="mt-0.5 h-4 w-4 shrink-0" />
                          <div className="min-w-0 flex-1 space-y-1.5">
                            <AlertTitle className="flex flex-wrap items-center gap-2">
                              <span>
                                Chưa chính xác
                                {currentResult.correct_index !== null &&
                                  `: Đáp án đúng là ${OPTION_LETTERS[currentResult.correct_index] ?? currentResult.correct_index + 1}`}
                              </span>
                              {currentQuestion.requires_feynman_on_wrong && (
                                <Badge variant="secondary" className="text-[10px]">
                                  Câu hay sai
                                </Badge>
                              )}
                            </AlertTitle>
                            {currentResult.explanation && (
                              <div className="min-w-0 overflow-x-auto text-sm">
                                <KatexRenderer
                                  content={currentResult.explanation}
                                />
                              </div>
                            )}
                            {feynmanFeedback[currentQuestion.study_item_id] && (
                              <p className="pt-1 text-xs font-medium text-[var(--status-success)]">
                                Nhận xét:{" "}
                                {
                                  feynmanFeedback[currentQuestion.study_item_id]
                                    .message
                                }
                              </p>
                            )}
                          </div>
                        </div>
                      </Alert>
                    )}
                  </div>
                )}

                {/* Prev / Next Navigation Footer */}
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-default)] pt-4">
                  <Button
                    type="button"
                    variant="outline"
                    disabled={currentIndex === 0}
                    onClick={() =>
                      setCurrentIndex((prev) => Math.max(0, prev - 1))
                    }
                  >
                    <ChevronLeft className="h-4 w-4" />
                    Câu trước
                  </Button>

                  <div className="hidden items-center gap-2 text-xs text-[var(--text-muted)] md:flex">
                    <span className="rounded-full bg-[var(--bg-surface-muted)] px-2.5 py-1 font-mono text-[11px]">
                      1-4: Chọn đáp án
                    </span>
                    <span className="rounded-full bg-[var(--bg-surface-muted)] px-2.5 py-1 font-mono text-[11px]">
                      Left / Right: Chuyển câu
                    </span>
                  </div>

                  {currentIndex < questions.length - 1 ? (
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() =>
                        setCurrentIndex((prev) =>
                          Math.min(questions.length - 1, prev + 1)
                        )
                      }
                    >
                      Câu tiếp
                      <ChevronRight className="h-4 w-4" />
                    </Button>
                  ) : !isCompleted ? (
                    <Button
                      type="button"
                      loading={isSubmitting}
                      loadingText="Đang nộp..."
                      onClick={() => {
                        if (unansweredCount > 0 || flaggedCount > 0) {
                          setConfirmSubmitOpen(true);
                        } else {
                          void handleSubmitExam();
                        }
                      }}
                    >
                      <Send className="h-4 w-4" />
                      <span>
                        {mode === "chapter" ? "Hoàn thành & Lưu" : "Nộp bài"}
                      </span>
                    </Button>
                  ) : (
                    <Button type="button" variant="outline" disabled>
                      Đã đến câu cuối
                    </Button>
                  )}
                </div>
              </CardContent>
            </Card>

            {isCompleted && reviewFilter !== "all" && (
              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm">
                    Danh sách câu theo bộ lọc ({filteredReviewIndices.length})
                  </CardTitle>
                </CardHeader>
                <CardContent className="flex flex-wrap gap-2">
                  {filteredReviewIndices.length === 0 ? (
                    <p className="text-sm text-[var(--text-secondary)]">
                      Không có câu nào thuộc bộ lọc này.
                    </p>
                  ) : (
                    filteredReviewIndices.map(({ idx, q }) => (
                      <Button
                        key={q.study_item_id}
                        type="button"
                        size="sm"
                        variant={currentIndex === idx ? "default" : "outline"}
                        onClick={() => setCurrentIndex(idx)}
                      >
                        Câu {idx + 1}
                      </Button>
                    ))
                  )}
                </CardContent>
              </Card>
            )}
          </div>

          {/* Sidebar Question Navigator Grid */}
          <aside className="space-y-4">
            <QuestionNavigatorGrid
              questions={questions}
              currentIndex={currentIndex}
              onSelectQuestion={(idx) => setCurrentIndex(idx)}
              answers={answers}
              resultsByItemId={
                Object.keys(resultsByItemId).length > 0
                  ? resultsByItemId
                  : undefined
              }
            />

            <Card>
              <CardContent className="space-y-2.5 p-4 text-xs text-[var(--text-secondary)]">
                <div className="flex items-center justify-between">
                  <span>Tiến độ làm bài</span>
                  <span className="font-mono font-semibold text-[var(--text-primary)] tabular-nums">
                    {answeredCount}/{questions.length}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span>Chế độ thi</span>
                  <span className="font-medium text-[var(--text-primary)]">
                    {MODE_LABELS[mode]}
                  </span>
                </div>
                <div className="border-t border-[var(--border-default)] pt-2">
                  <p>
                    Bản nháp bài làm tự động lưu trên trình duyệt. Tải lại trang
                    không làm mất lựa chọn hiện tại.
                  </p>
                </div>
              </CardContent>
            </Card>
          </aside>
        </div>
      </main>

      {/* Confirm Submit Dialog */}
      {queuedOffline && !isCompleted && (
        <div className="fixed inset-x-4 bottom-4 z-40 mx-auto flex max-w-2xl flex-wrap items-center justify-between gap-3 rounded-[22px] border border-[var(--status-warning)] bg-[var(--status-warning-bg)] px-4 py-3 text-sm text-[var(--status-warning)] shadow-lg">
          <div className="flex items-center gap-2">
            <CloudOff className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span className="font-medium">
              Bài nộp đang nằm trong hàng đợi Offline. Sẽ tự gửi khi có mạng.
            </span>
          </div>
          <Button
            type="button"
            size="sm"
            variant="outline"
            loading={isSubmitting}
            loadingText="Đang thử lại..."
            onClick={() => void handleSubmitExam()}
            className="border-[var(--status-warning)]/40 bg-white text-[var(--status-warning)]"
          >
            Thử nộp lại ngay
          </Button>
        </div>
      )}

      <ReportQuestionDialog
        open={reportDialogOpen}
        onOpenChange={setReportDialogOpen}
        studyItemId={currentQuestion.study_item_id}
        itemLabel={`Câu ${currentIndex + 1} · ${subjectName}`}
      />

      <Dialog open={confirmSubmitOpen} onOpenChange={setConfirmSubmitOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <AlertTriangle className="h-5 w-5 text-[var(--status-warning)]" />
              Xác nhận nộp bài
            </DialogTitle>
            <DialogDescription>
              Hãy kiểm tra lại trước khi chốt điểm và cập nhật lịch ôn tập FSRS.
            </DialogDescription>
          </DialogHeader>

          <div className="my-3 space-y-2 rounded-[18px] border border-[var(--border-default)] bg-[var(--bg-surface-muted)] p-4 text-sm">
            <div className="flex justify-between">
              <span className="text-[var(--text-secondary)]">Đã trả lời:</span>
              <span className="font-mono font-semibold tabular-nums">
                {answeredCount} / {questions.length}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-[var(--text-secondary)]">Chưa làm:</span>
              <span className="font-mono font-semibold text-[var(--status-danger)] tabular-nums">
                {unansweredCount}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-[var(--text-secondary)]">
                Đang gắn cờ phân vân:
              </span>
              <span className="font-mono font-semibold text-[var(--status-warning)] tabular-nums">
                {flaggedCount}
              </span>
            </div>
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setConfirmSubmitOpen(false)}
            >
              Tiếp tục làm bài
            </Button>
            <Button
              type="button"
              loading={isSubmitting}
              loadingText="Đang nộp bài..."
              onClick={() => void handleSubmitExam()}
            >
              <Send className="h-4 w-4" />
              <span>Xác nhận nộp bài</span>
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
