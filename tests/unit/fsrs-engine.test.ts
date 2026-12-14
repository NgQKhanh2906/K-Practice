import { describe, expect, it } from "vitest";
import {
  getEffectiveRetention,
  getMaxInterval,
  isFeynmanLockActive,
  partitionDueQueues,
  scheduleCardReview,
  shiftOutOfSleepWindow,
  type FsrsCardRecord,
} from "@/lib/fsrs/fsrs-engine";

describe("fsrs-engine - Retention, Sleep Window, Leech & Queues", () => {
  it("computes effective retention (0.90 normal, 0.95 <= 14 days, max 0.97) and max interval", () => {
    expect(getEffectiveRetention(21)).toBe(0.9);
    expect(getEffectiveRetention(15)).toBe(0.9);
    expect(getEffectiveRetention(14)).toBe(0.95);
    expect(getEffectiveRetention(5)).toBe(0.95);
    expect(getEffectiveRetention(10, 0.99)).toBe(0.97);

    expect(getMaxInterval(1)).toBe(1);
    expect(getMaxInterval(10)).toBe(9);
    expect(getMaxInterval(35)).toBe(34);
    expect(getMaxInterval(365)).toBe(180);
  });

  it("shortens scheduled interval for S=10 card when retention increases from 0.90 to 0.95", () => {
    const now = new Date("2026-12-01T07:00:00.000Z"); // 14:00 (+07:00)
    const tenDaysAgo = new Date(now.getTime() - 10 * 86_400_000);

    const reviewCard: FsrsCardRecord = {
      id: "card_s10",
      userId: "user_1",
      studyItemId: "item_1",
      state: "review",
      due: now,
      stability: 10,
      difficulty: 5,
      elapsedDays: 10,
      scheduledDays: 10,
      reps: 3,
      lapses: 0,
      consecutiveAgain: 0,
      lastReview: tenDaysAgo,
    };

    const normalPlan = scheduleCardReview(reviewCard, 3, {
      daysLeft: 30,
      now,
    });
    const crunchPlan = scheduleCardReview(reviewCard, 3, {
      daysLeft: 14,
      now,
    });

    expect(normalPlan.effectiveTargetRetention).toBe(0.9);
    expect(crunchPlan.effectiveTargetRetention).toBe(0.95);
    expect(crunchPlan.updatedCard.scheduledDays).toBeLessThan(
      normalPlan.updatedCard.scheduledDays
    );

    // When daysLeft = 10, maxInterval = 9 caps the scheduled interval
    const urgentPlan = scheduleCardReview(reviewCard, 4, {
      daysLeft: 10,
      now,
    });
    expect(urgentPlan.maximumInterval).toBe(9);
    expect(urgentPlan.updatedCard.scheduledDays).toBeLessThanOrEqual(9);
  });

  it("shifts sleep-window due dates (22:00-07:59 Asia/Ho_Chi_Minh) to 08:00 morning", () => {
    // 23:30 (+07:00) on 2026-12-01 = 2026-12-01T16:30:00.000Z
    // Expected: 08:00 (+07:00) on 2026-12-02 = 2026-12-02T01:00:00.000Z
    const lateNight = new Date("2026-12-01T16:30:00.000Z");
    const shiftedLateNight = shiftOutOfSleepWindow(lateNight);
    expect(shiftedLateNight.toISOString()).toBe("2026-12-02T01:00:00.000Z");

    // 22:00 (+07:00) boundary on 2026-12-01 = 2026-12-01T15:00:00.000Z
    const tenPm = new Date("2026-12-01T15:00:00.000Z");
    expect(shiftOutOfSleepWindow(tenPm).toISOString()).toBe(
      "2026-12-02T01:00:00.000Z"
    );

    // 03:15 (+07:00) on 2026-12-02 = 2026-12-01T20:15:00.000Z
    // Expected: 08:00 (+07:00) same calendar day 2026-12-02 = 2026-12-02T01:00:00.000Z
    const earlyMorning = new Date("2026-12-01T20:15:00.000Z");
    const shiftedEarlyMorning = shiftOutOfSleepWindow(earlyMorning);
    expect(shiftedEarlyMorning.toISOString()).toBe("2026-12-02T01:00:00.000Z");

    // 08:00 (+07:00) is outside sleep window -> unchanged
    const eightAm = new Date("2026-12-02T01:00:00.000Z");
    expect(shiftOutOfSleepWindow(eightAm).toISOString()).toBe(
      "2026-12-02T01:00:00.000Z"
    );

    // 14:30 (+07:00) = 07:30Z -> unchanged
    const afternoon = new Date("2026-12-01T07:30:00.000Z");
    expect(shiftOutOfSleepWindow(afternoon).toISOString()).toBe(
      "2026-12-01T07:30:00.000Z"
    );
  });

  it("detects leech cards (lapses >= 2 or consecutiveAgain >= 2) and emits append-only review_log", () => {
    const now = new Date("2026-12-01T07:00:00.000Z"); // 14:00 (+07:00)
    const newCard: FsrsCardRecord = {
      id: "card_leech",
      userId: "user_demo",
      studyItemId: "item_sql",
      state: "new",
      due: now,
      stability: 0,
      difficulty: 0,
      elapsedDays: 0,
      scheduledDays: 0,
      reps: 0,
      lapses: 0,
      consecutiveAgain: 0,
      lastReview: null,
    };

    const firstAgain = scheduleCardReview(newCard, 1, {
      daysLeft: 10,
      now,
      durationMs: 12000,
    });
    expect(firstAgain.updatedCard.consecutiveAgain).toBe(1);
    expect(firstAgain.isLeech).toBe(false);
    expect(firstAgain.reviewLog.stateBefore).toBe("new");
    expect(firstAgain.reviewLog.rating).toBe(1);
    expect(firstAgain.reviewLog.durationMs).toBe(12000);

    const secondReviewAt = new Date(now.getTime() + 60_000);
    const secondAgain = scheduleCardReview(
      {
        ...newCard,
        ...firstAgain.updatedCard,
      },
      1,
      {
        daysLeft: 10,
        now: secondReviewAt,
        durationMs: 15000,
        feynmanExplanation: "Em hiểu nhầm phép chia quan hệ với phép nối trong.",
      }
    );
    expect(secondAgain.updatedCard.consecutiveAgain).toBe(2);
    expect(secondAgain.isLeech).toBe(true);
    expect(secondAgain.reviewLog.id).not.toBe(firstAgain.reviewLog.id);
    expect(secondAgain.reviewLog.feynmanExplanation).toContain("phép chia");

    // Rating Good resets consecutiveAgain to 0
    const recovered = scheduleCardReview(
      {
        ...newCard,
        ...secondAgain.updatedCard,
      },
      3,
      { daysLeft: 10, now: new Date(secondReviewAt.getTime() + 60_000) }
    );
    expect(recovered.updatedCard.consecutiveAgain).toBe(0);

    // Review card reaching lapses >= 2 is also marked as leech
    const reviewWith1Lapse: FsrsCardRecord = {
      ...newCard,
      state: "review",
      stability: 8,
      difficulty: 6,
      reps: 4,
      lapses: 1,
      consecutiveAgain: 0,
      lastReview: new Date(now.getTime() - 5 * 86_400_000),
    };
    const lapsedAgain = scheduleCardReview(reviewWith1Lapse, 1, {
      daysLeft: 20,
      now,
    });
    expect(lapsedAgain.updatedCard.lapses).toBe(2);
    expect(lapsedAgain.isLeech).toBe(true);
  });

  it("partitions due cards into learning_queue and review_queue sorted by due", () => {
    const now = new Date("2026-12-01T08:00:00.000Z");
    const cards = [
      {
        id: "c_future",
        state: "review" as const,
        due: new Date("2026-12-02T08:00:00.000Z"),
      },
      {
        id: "c_learning_later",
        state: "learning" as const,
        due: new Date("2026-12-01T07:50:00.000Z"),
      },
      {
        id: "c_new_earlier",
        state: "new" as const,
        due: new Date("2026-12-01T06:00:00.000Z"),
      },
      {
        id: "c_relearning",
        state: "relearning" as const,
        due: new Date("2026-12-01T07:00:00.000Z"),
      },
      {
        id: "c_review_earlier",
        state: "review" as const,
        due: new Date("2026-12-01T05:00:00.000Z"),
      },
    ];

    const queues = partitionDueQueues(cards, now);

    expect(queues.learning_queue.map((c) => c.id)).toEqual([
      "c_new_earlier",
      "c_learning_later",
    ]);
    expect(queues.review_queue.map((c) => c.id)).toEqual([
      "c_review_earlier",
      "c_relearning",
    ]);
  });

  it("gates Feynman answer locking behind feynmanGateEnabled preference", () => {
    expect(isFeynmanLockActive(true, false)).toBe(false);
    expect(isFeynmanLockActive(false, false)).toBe(false);
    expect(isFeynmanLockActive(false, true)).toBe(false);
    expect(isFeynmanLockActive(true, true)).toBe(true);
  });

  it("persists and advances learningSteps across intra-day steps until graduation", () => {
    const now = new Date("2026-12-01T07:00:00.000Z"); // 14:00 (+07:00)
    const baseCard: FsrsCardRecord = {
      id: "card_steps",
      userId: "user_1",
      studyItemId: "item_steps",
      state: "new",
      due: now,
      stability: 0,
      difficulty: 0,
      elapsedDays: 0,
      scheduledDays: 0,
      reps: 0,
      lapses: 0,
      consecutiveAgain: 0,
      learningSteps: 0,
      lastReview: null,
    };

    // Step 0 -> Good (3): stays in learning with 10m step (learningSteps = 1)
    const firstGood = scheduleCardReview(baseCard, 3, {
      daysLeft: 20,
      now,
    });
    expect(firstGood.updatedCard.state).toBe("learning");
    expect(firstGood.updatedCard.scheduledDays).toBe(0);
    expect(firstGood.updatedCard.learningSteps).toBe(1);

    // Step 1 -> Again (1): resets learningSteps back to 0
    const stepOneNow = new Date(now.getTime() + 10 * 60_000);
    const lapsedStep = scheduleCardReview(
      {
        ...baseCard,
        ...firstGood.updatedCard,
      },
      1,
      {
        daysLeft: 20,
        now: stepOneNow,
      }
    );
    expect(lapsedStep.updatedCard.state).toBe("learning");
    expect(lapsedStep.updatedCard.scheduledDays).toBe(0);
    expect(lapsedStep.updatedCard.learningSteps).toBe(0);

    // Step 0 -> Good (3) -> Step 1 -> Good (3): graduates to review with scheduledDays >= 1
    const reGood = scheduleCardReview(
      {
        ...baseCard,
        ...lapsedStep.updatedCard,
      },
      3,
      {
        daysLeft: 20,
        now: new Date(stepOneNow.getTime() + 60_000),
      }
    );
    expect(reGood.updatedCard.state).toBe("learning");
    expect(reGood.updatedCard.learningSteps).toBe(1);

    const graduated = scheduleCardReview(
      {
        ...baseCard,
        ...reGood.updatedCard,
      },
      3,
      {
        daysLeft: 20,
        now: new Date(stepOneNow.getTime() + 11 * 60_000),
      }
    );
    expect(graduated.updatedCard.state).toBe("review");
    expect(graduated.updatedCard.scheduledDays).toBeGreaterThanOrEqual(1);
    expect(graduated.updatedCard.learningSteps).toBe(0);
  });

  it("does NOT shift intra-session 1m/10m cards at 23:30 (+07:00) to 08:00 next morning", () => {
    // 23:30:00 (+07:00) on 2026-12-01 = 2026-12-01T16:30:00.000Z
    const lateNightNow = new Date("2026-12-01T16:30:00.000Z");
    const newCard: FsrsCardRecord = {
      id: "card_night",
      userId: "user_1",
      studyItemId: "item_night",
      state: "new",
      due: lateNightNow,
      stability: 0,
      difficulty: 0,
      elapsedDays: 0,
      scheduledDays: 0,
      reps: 0,
      lapses: 0,
      consecutiveAgain: 0,
      learningSteps: 0,
      lastReview: null,
    };

    const againRes = scheduleCardReview(newCard, 1, {
      daysLeft: 20,
      now: lateNightNow,
    });
    expect(againRes.updatedCard.scheduledDays).toBe(0);
    expect(againRes.updatedCard.due.toISOString()).toBe(
      "2026-12-01T16:31:00.000Z"
    );

    const goodRes = scheduleCardReview(newCard, 3, {
      daysLeft: 20,
      now: lateNightNow,
    });
    expect(goodRes.updatedCard.scheduledDays).toBe(0);
    expect(goodRes.updatedCard.due.toISOString()).toBe(
      "2026-12-01T16:40:00.000Z"
    );

    // Day-scale scheduled_days >= 1 still shifts out of the sleep window to 08:00 (+07:00)
    const reviewCard: FsrsCardRecord = {
      ...newCard,
      state: "review",
      stability: 5,
      difficulty: 5,
      elapsedDays: 5,
      scheduledDays: 5,
      reps: 3,
      lastReview: new Date(lateNightNow.getTime() - 5 * 86_400_000),
    };
    const reviewRes = scheduleCardReview(reviewCard, 3, {
      daysLeft: 30,
      now: lateNightNow,
    });
    expect(reviewRes.updatedCard.scheduledDays).toBeGreaterThanOrEqual(1);
    const vnHourAfterShift = new Date(
      reviewRes.updatedCard.due.getTime() + 7 * 60 * 60 * 1000
    ).getUTCHours();
    expect(vnHourAfterShift).toBe(8);
  });

  it("treats new cards with future due as always due in partitionDueQueues", () => {
    const now = new Date("2026-12-01T08:00:00.000Z");
    const cards = [
      {
        id: "c_new_future",
        state: "new" as const,
        due: new Date("2026-12-05T08:00:00.000Z"),
      },
      {
        id: "c_review_future",
        state: "review" as const,
        due: new Date("2026-12-02T08:00:00.000Z"),
      },
      {
        id: "c_learning_due",
        state: "learning" as const,
        due: new Date("2026-12-01T07:55:00.000Z"),
      },
    ];

    const queues = partitionDueQueues(cards, now);
    expect(queues.learning_queue.map((c) => c.id)).toEqual([
      "c_learning_due",
      "c_new_future",
    ]);
    expect(queues.review_queue).toEqual([]);
  });
});
