import crypto from "node:crypto";
import {
  dateDiffInDays,
  fsrs,
  Rating,
  State,
  type Card as TsFsrsCard,
  type Grade,
} from "ts-fsrs";
import type { AiFeedbackJson } from "@/lib/db/schema";

export type CardStateName = "new" | "learning" | "review" | "relearning";
export type FsrsRatingValue = 1 | 2 | 3 | 4;

export interface FsrsCardRecord {
  id: string;
  userId: string;
  studyItemId: string;
  state: CardStateName;
  due: Date;
  stability: number;
  difficulty: number;
  elapsedDays: number;
  scheduledDays: number;
  reps: number;
  lapses: number;
  consecutiveAgain: number;
  lastReview: Date | null;
  learningSteps?: number;
}

export interface ScheduleReviewOptions {
  daysLeft: number;
  now?: Date;
  durationMs?: number;
  enableFuzz?: boolean;
  customRetention?: number;
  feynmanExplanation?: string | null;
  aiFeedbackJson?: AiFeedbackJson | null;
}

export interface UpdatedFsrsCardFields {
  state: CardStateName;
  due: Date;
  stability: number;
  difficulty: number;
  elapsedDays: number;
  scheduledDays: number;
  reps: number;
  lapses: number;
  consecutiveAgain: number;
  learningSteps: number;
  lastReview: Date;
}

export interface NewReviewLogRecord {
  id: string;
  cardId: string;
  userId: string;
  rating: FsrsRatingValue;
  stateBefore: CardStateName;
  elapsedDays: number;
  scheduledDays: number;
  durationMs: number;
  feynmanExplanation: string | null;
  aiFeedbackJson: AiFeedbackJson | null;
  reviewedAt: Date;
}

export interface ScheduleReviewResult {
  updatedCard: UpdatedFsrsCardFields;
  reviewLog: NewReviewLogRecord;
  isLeech: boolean;
  effectiveTargetRetention: number;
  maximumInterval: number;
}

export interface DueQueuesResult<T extends { state: CardStateName; due: Date | string }> {
  learning_queue: T[];
  review_queue: T[];
}

const VN_OFFSET_MS = 7 * 60 * 60 * 1000;
const MAX_TARGET_RETENTION = 0.97;
const NORMAL_TARGET_RETENTION = 0.90;
const EXAM_CRUNCH_TARGET_RETENTION = 0.95;
const EXAM_CRUNCH_THRESHOLD_DAYS = 14;
const GLOBAL_MAX_INTERVAL_DAYS = 180;

const STATE_TO_FSRS: Record<CardStateName, State> = {
  new: State.New,
  learning: State.Learning,
  review: State.Review,
  relearning: State.Relearning,
};

const FSRS_TO_STATE: Record<State, CardStateName> = {
  [State.New]: "new",
  [State.Learning]: "learning",
  [State.Review]: "review",
  [State.Relearning]: "relearning",
};

const RATING_TO_GRADE: Record<FsrsRatingValue, Grade> = {
  1: Rating.Again,
  2: Rating.Hard,
  3: Rating.Good,
  4: Rating.Easy,
};

/**
 * Returns target retention per FR-06.2:
 * 0.90 normally, 0.95 when daysLeft <= 14, strictly capped at 0.97.
 */
export function getEffectiveRetention(
  daysLeft: number,
  customRetention?: number
): number {
  const base =
    customRetention !== undefined
      ? customRetention
      : daysLeft <= EXAM_CRUNCH_THRESHOLD_DAYS
        ? EXAM_CRUNCH_TARGET_RETENTION
        : NORMAL_TARGET_RETENTION;
  return Math.min(MAX_TARGET_RETENTION, Math.max(0.7, base));
}

/**
 * Returns maximum FSRS interval in days: min(180, max(1, daysLeft - 1)).
 */
export function getMaxInterval(daysLeft: number): number {
  const safeDaysLeft = Math.floor(daysLeft);
  return Math.min(GLOBAL_MAX_INTERVAL_DAYS, Math.max(1, safeDaysLeft - 1));
}

/**
 * Shifts any due timestamp falling inside the sleep window (22:00 - 07:59 Asia/Ho_Chi_Minh, UTC+7)
 * forward to 08:00:00.000 (+07:00) of the next morning.
 * - 23:30 (+07:00) -> 08:00 (+07:00) next calendar day
 * - 03:15 (+07:00) -> 08:00 (+07:00) same calendar day
 */
export function shiftOutOfSleepWindow(date: Date): Date {
  const vnTime = new Date(date.getTime() + VN_OFFSET_MS);
  const vnHour = vnTime.getUTCHours();

  if (vnHour >= 22) {
    const nextMorningVnUtc = Date.UTC(
      vnTime.getUTCFullYear(),
      vnTime.getUTCMonth(),
      vnTime.getUTCDate() + 1,
      8,
      0,
      0,
      0
    );
    return new Date(nextMorningVnUtc - VN_OFFSET_MS);
  }

  if (vnHour < 8) {
    const sameMorningVnUtc = Date.UTC(
      vnTime.getUTCFullYear(),
      vnTime.getUTCMonth(),
      vnTime.getUTCDate(),
      8,
      0,
      0,
      0
    );
    return new Date(sameMorningVnUtc - VN_OFFSET_MS);
  }

  return new Date(date.getTime());
}

/**
 * Evaluates whether a card qualifies as a leech (Feynman Gate trigger).
 */
export function isLeechCard(lapses: number, consecutiveAgain: number): boolean {
  return lapses >= 2 || consecutiveAgain >= 2;
}

/**
 * Determines whether Feynman Gate answer-locking is active for a card
 * based on the user's `feynman_gate_enabled` preference.
 */
export function isFeynmanLockActive(
  isLeech: boolean,
  feynmanGateEnabled: boolean
): boolean {
  return feynmanGateEnabled && isLeech;
}

/**
 * Schedules a single review using ts-fsrs with exam-proximity retention, max interval cap,
 * sleep-window shifting, leech tracking, and immutable review_log payload generation.
 */
export function scheduleCardReview(
  card: FsrsCardRecord,
  rating: FsrsRatingValue,
  options: ScheduleReviewOptions
): ScheduleReviewResult {
  const now = options.now ? new Date(options.now.getTime()) : new Date();
  const effectiveTargetRetention = getEffectiveRetention(
    options.daysLeft,
    options.customRetention
  );
  const maximumInterval = getMaxInterval(options.daysLeft);

  const scheduler = fsrs({
    request_retention: effectiveTargetRetention,
    maximum_interval: maximumInterval,
    enable_fuzz: options.enableFuzz ?? false,
    enable_short_term: true,
    learning_steps: ["1m", "10m"],
    relearning_steps: ["10m"],
  });

  const tsCard: TsFsrsCard = {
    due: new Date(card.due.getTime()),
    stability: card.stability,
    difficulty: card.difficulty,
    scheduled_days: card.scheduledDays,
    learning_steps: card.learningSteps ?? 0,
    reps: card.reps,
    lapses: card.lapses,
    state: STATE_TO_FSRS[card.state],
    last_review: card.lastReview ? new Date(card.lastReview.getTime()) : undefined,
  };

  const elapsedDays =
    card.state !== "new" && card.lastReview
      ? Math.max(0, dateDiffInDays(card.lastReview, now))
      : 0;

  const grade = RATING_TO_GRADE[rating];
  const result = scheduler.next(tsCard, now, grade);
  const nextCard = result.card;

  const shiftedDue =
    nextCard.scheduled_days >= 1
      ? shiftOutOfSleepWindow(nextCard.due)
      : new Date(nextCard.due.getTime());
  const nextState = FSRS_TO_STATE[nextCard.state];
  const nextConsecutiveAgain =
    rating === 1 ? card.consecutiveAgain + 1 : 0;
  const isLeech = isLeechCard(nextCard.lapses, nextConsecutiveAgain);

  const updatedCard: UpdatedFsrsCardFields = {
    state: nextState,
    due: shiftedDue,
    stability: Number(nextCard.stability.toFixed(6)),
    difficulty: Number(nextCard.difficulty.toFixed(6)),
    elapsedDays,
    scheduledDays: Math.max(0, Math.round(nextCard.scheduled_days)),
    reps: nextCard.reps,
    lapses: nextCard.lapses,
    consecutiveAgain: nextConsecutiveAgain,
    learningSteps: Math.max(0, Math.round(nextCard.learning_steps ?? 0)),
    lastReview: now,
  };

  const reviewLog: NewReviewLogRecord = {
    id: crypto.randomUUID(),
    cardId: card.id,
    userId: card.userId,
    rating,
    stateBefore: card.state,
    elapsedDays,
    scheduledDays: updatedCard.scheduledDays,
    durationMs: Math.max(0, Math.round(options.durationMs ?? 0)),
    feynmanExplanation: options.feynmanExplanation ?? null,
    aiFeedbackJson: options.aiFeedbackJson ?? null,
    reviewedAt: now,
  };

  return {
    updatedCard,
    reviewLog,
    isLeech,
    effectiveTargetRetention,
    maximumInterval,
  };
}

/**
 * Partitions due cards (new cards or due <= now) into separate learning_queue (new/learning)
 * and review_queue (review/relearning), ordered by due ascending.
 */
export function partitionDueQueues<
  T extends { state: CardStateName; due: Date | string },
>(cards: T[], now: Date = new Date()): DueQueuesResult<T> {
  const nowMs = now.getTime();
  const dueCards = cards
    .filter((card) => {
      if (card.state === "new") {
        return true;
      }
      const dueMs =
        card.due instanceof Date
          ? card.due.getTime()
          : new Date(card.due).getTime();
      return !Number.isNaN(dueMs) && dueMs <= nowMs;
    })
    .sort((a, b) => {
      const aMs =
        a.due instanceof Date ? a.due.getTime() : new Date(a.due).getTime();
      const bMs =
        b.due instanceof Date ? b.due.getTime() : new Date(b.due).getTime();
      if (Number.isNaN(aMs) && Number.isNaN(bMs)) return 0;
      if (Number.isNaN(aMs)) return 1;
      if (Number.isNaN(bMs)) return -1;
      return aMs - bMs;
    });

  const learning_queue: T[] = [];
  const review_queue: T[] = [];

  for (const card of dueCards) {
    if (card.state === "new" || card.state === "learning") {
      learning_queue.push(card);
    } else {
      review_queue.push(card);
    }
  }

  return {
    learning_queue,
    review_queue,
  };
}
