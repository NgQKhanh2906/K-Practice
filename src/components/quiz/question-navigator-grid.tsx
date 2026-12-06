"use client";

import * as React from "react";
import { Flag } from "lucide-react";
import { cn } from "@/lib/utils";

export interface NavigatorQuestionItem {
  study_item_id: string;
}

export interface NavigatorAnswerState {
  selected_index: number | null;
  flagged: boolean;
}

export interface NavigatorResultState {
  is_correct: boolean;
  feynman_locked: boolean;
}

interface QuestionNavigatorGridProps {
  questions: NavigatorQuestionItem[];
  currentIndex: number;
  onSelectQuestion: (index: number) => void;
  answers: Record<string, NavigatorAnswerState>;
  resultsByItemId?: Record<string, NavigatorResultState>;
  className?: string;
}

export const QuestionNavigatorGrid = React.memo(function QuestionNavigatorGrid({
  questions,
  currentIndex,
  onSelectQuestion,
  answers,
  resultsByItemId,
  className,
}: QuestionNavigatorGridProps) {
  let answeredCount = 0;
  let flaggedCount = 0;

  for (const q of questions) {
    const state = answers[q.study_item_id];
    if (state && state.selected_index !== null) {
      answeredCount += 1;
    }
    if (state?.flagged) {
      flaggedCount += 1;
    }
  }

  const unansweredCount = questions.length - answeredCount;

  return (
    <div
      className={cn(
        "rounded-[22px] border border-[var(--border-default)] bg-[var(--bg-surface)] p-4 shadow-[var(--shadow-bento-card)]",
        className
      )}
    >
      <div className="mb-3 flex items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-[var(--text-primary)]">
          Bảng điều hướng câu hỏi
        </h3>
        <span className="rounded-full bg-[var(--bg-surface-muted)] px-2.5 py-0.5 font-mono text-xs font-medium text-[var(--text-secondary)] tabular-nums">
          {answeredCount}/{questions.length}
        </span>
      </div>

      <div className="grid max-h-[320px] grid-cols-5 gap-2 overflow-y-auto p-2.5 pr-3 scroll-py-2">
        {questions.map((q, idx) => {
          const ans = answers[q.study_item_id];
          const isAnswered = ans !== undefined && ans.selected_index !== null;
          const isFlagged = Boolean(ans?.flagged);
          const isCurrent = idx === currentIndex;
          const result = resultsByItemId?.[q.study_item_id];

          let stateClasses =
            "border-[var(--border-default)] bg-[var(--bg-surface-muted)]/45 text-[var(--text-secondary)] hover:bg-[var(--bg-surface-muted)]";

          if (result) {
            stateClasses = result.is_correct
              ? "border-[var(--status-success)] bg-[var(--status-success-bg)] text-[var(--status-success)]"
              : "border-[var(--status-danger)] bg-[var(--status-danger-bg)] text-[var(--status-danger)]";
          } else if (isAnswered) {
            stateClasses =
              "border-[var(--brand-primary)] bg-[var(--brand-primary)] text-white hover:bg-[var(--brand-primary-hover)]";
          }

          return (
            <button
              key={q.study_item_id}
              type="button"
              onClick={() => onSelectQuestion(idx)}
              aria-label={`Câu ${idx + 1}${isAnswered ? ", đã trả lời" : ", chưa làm"}${isFlagged ? ", đã gắn cờ" : ""}`}
              aria-current={isCurrent ? "step" : undefined}
              className={cn(
                "relative mx-auto flex h-9 w-10 items-center justify-center rounded-[12px] border font-mono text-xs font-semibold tabular-nums transition-[background-color,border-color,color,box-shadow] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)]",
                stateClasses,
                isCurrent &&
                  "ring-2 ring-[var(--border-focus)] ring-offset-2 ring-offset-[var(--bg-surface)]"
              )}
            >
              <span>{idx + 1}</span>
              {isFlagged && (
                <Flag
                  aria-hidden="true"
                  className={cn(
                    "absolute -right-1 -top-1 h-3.5 w-3.5 rounded-full bg-[var(--bg-surface)] p-0.5 text-[var(--status-warning)] shadow-sm",
                    isAnswered && !result && "text-[var(--status-warning)]"
                  )}
                />
              )}
            </button>
          );
        })}
      </div>

      <div className="mt-4 grid grid-cols-2 gap-2 border-t border-[var(--border-default)] pt-3 text-xs text-[var(--text-secondary)]">
        <div className="flex items-center gap-1.5">
          <span className="inline-block h-2.5 w-2.5 rounded-full bg-[var(--brand-primary)]" />
          <span className="tabular-nums">Đã chọn ({answeredCount})</span>
        </div>
        <div className="flex items-center gap-1.5">
          <span className="inline-block h-2.5 w-2.5 rounded-full border border-[var(--border-default)] bg-[var(--bg-surface-muted)]" />
          <span className="tabular-nums">Chưa làm ({unansweredCount})</span>
        </div>
        <div className="flex items-center gap-1.5">
          <Flag
            aria-hidden="true"
            className="h-3 w-3 text-[var(--status-warning)]"
          />
          <span className="tabular-nums">Gắn cờ ({flaggedCount})</span>
        </div>
        {resultsByItemId && Object.keys(resultsByItemId).length > 0 && (
          <div className="flex items-center gap-1.5">
            <span className="inline-block h-2.5 w-2.5 rounded-full bg-[var(--status-success)]" />
            <span>Đã chấm</span>
          </div>
        )}
      </div>
    </div>
  );
});
