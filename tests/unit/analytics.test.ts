import { describe, expect, it } from "vitest";
import {
  buildLast7DaysActivity,
  computeAnalyticsSummary,
  computeStudyStreak,
  toVietnamCalendarDate,
} from "@/lib/analytics/overview";

describe("analytics/overview - UTC+7 streaks, 7-day histogram, and summary", () => {
  it("maps timestamps to Asia/Ho_Chi_Minh (UTC+7) calendar dates across midnight boundary", () => {
    // 2026-12-01T16:59:59.000Z == 2026-12-01 23:59:59 (+07:00)
    expect(toVietnamCalendarDate("2026-12-01T16:59:59.000Z")).toBe(
      "2026-12-01"
    );
    // 2026-12-01T17:00:00.000Z == 2026-12-02 00:00:00 (+07:00)
    expect(toVietnamCalendarDate("2026-12-01T17:00:00.000Z")).toBe(
      "2026-12-02"
    );
  });

  it("computes consecutive study streak in UTC+7 accurately", () => {
    // Now: 2026-12-05 14:00 (+07:00) = 2026-12-05T07:00:00.000Z
    const now = new Date("2026-12-05T07:00:00.000Z");

    expect(computeStudyStreak([], now)).toBe(0);

    // 3 consecutive days ending today (Dec 3, Dec 4, Dec 5 VN), with duplicate on Dec 5
    const activeToday = [
      "2026-12-05T02:00:00.000Z", // Dec 5 09:00 VN
      "2026-12-04T18:00:00.000Z", // Dec 5 01:00 VN (same VN day!)
      "2026-12-04T10:00:00.000Z", // Dec 4 17:00 VN
      "2026-12-03T16:30:00.000Z", // Dec 3 23:30 VN
      "2026-12-01T05:00:00.000Z", // Dec 1 (gap on Dec 2)
    ];
    expect(computeStudyStreak(activeToday, now)).toBe(3);

    // Active yesterday & day before (0 today so far) -> preserves 2-day streak
    const activeYesterday = [
      "2026-12-04T08:00:00.000Z", // Dec 4 15:00 VN
      "2026-12-03T08:00:00.000Z", // Dec 3 15:00 VN
    ];
    expect(computeStudyStreak(activeYesterday, now)).toBe(2);

    // Missed both today (Dec 5) and yesterday (Dec 4) -> streak broken = 0
    const brokenStreak = [
      "2026-12-03T08:00:00.000Z",
      "2026-12-02T08:00:00.000Z",
    ];
    expect(computeStudyStreak(brokenStreak, now)).toBe(0);
  });

  it("builds 7-day activity histogram ordered oldest to today in UTC+7", () => {
    // Now: 2026-12-07 10:00 (+07:00)
    const now = new Date("2026-12-07T03:00:00.000Z");
    const reviewedDates = [
      "2026-11-30T10:00:00.000Z", // Nov 30 VN -> outside 7-day window (Dec 1..Dec 7)
      "2026-12-01T10:00:00.000Z", // Dec 1 VN
      "2026-12-04T17:30:00.000Z", // Dec 5 00:30 VN
      "2026-12-05T10:00:00.000Z", // Dec 5 17:00 VN
      "2026-12-07T01:00:00.000Z", // Dec 7 08:00 VN
      "2026-12-07T02:00:00.000Z", // Dec 7 09:00 VN
      "2026-12-06T18:00:00.000Z", // Dec 7 01:00 VN
    ];

    const histogram = buildLast7DaysActivity(reviewedDates, now);
    expect(histogram).toHaveLength(7);
    expect(histogram.map((d) => d.date)).toEqual([
      "2026-12-01",
      "2026-12-02",
      "2026-12-03",
      "2026-12-04",
      "2026-12-05",
      "2026-12-06",
      "2026-12-07",
    ]);
    expect(histogram.map((d) => d.label)).toEqual([
      "01/12",
      "02/12",
      "03/12",
      "04/12",
      "05/12",
      "06/12",
      "07/12",
    ]);
    expect(histogram.map((d) => d.count)).toEqual([1, 0, 0, 0, 2, 0, 3]);
  });

  it("computes complete analytics summary with FSRS distribution, leeches, weak topics, and recent attempts", () => {
    const now = new Date("2026-12-05T07:00:00.000Z"); // 2026-12-05 14:00 VN

    const summary = computeAnalyticsSummary({
      now,
      subjects: [
        { id: "subj_1", name: "Cơ sở dữ liệu", color: "#2563EB" },
        { id: "subj_2", name: "Mạng máy tính", color: "#0D9488" },
      ],
      items: [
        {
          id: "item_1",
          subjectId: "subj_1",
          itemType: "sql",
          topicTag: "Phép chia quan hệ",
          taxonomyTag: "06_relational_division",
          isVerified: true,
        },
        {
          id: "item_2",
          subjectId: "subj_1",
          itemType: "essay",
          topicTag: "Phép chia quan hệ",
          isVerified: true,
        },
        {
          id: "item_3",
          subjectId: "subj_2",
          itemType: "mcq",
          topicTag: "Chia mạng con IPv4",
          isVerified: true,
        },
        {
          id: "item_4",
          subjectId: "subj_2",
          itemType: "mcq",
          topicTag: "TCP",
          isVerified: true,
        },
        {
          id: "item_5_unverified",
          subjectId: "subj_1",
          itemType: "mcq",
          topicTag: "Chuẩn hóa",
          isVerified: false,
        },
      ],
      cards: [
        {
          id: "card_1",
          studyItemId: "item_1",
          state: "relearning",
          due: new Date("2026-12-05T06:00:00.000Z"), // due
          lapses: 3,
          consecutiveAgain: 2, // leech
        },
        {
          id: "card_2",
          studyItemId: "item_2",
          state: "learning",
          due: new Date("2026-12-05T06:30:00.000Z"), // due
          lapses: 1,
          consecutiveAgain: 0, // weak but not leech
        },
        {
          id: "card_3",
          studyItemId: "item_3",
          state: "review",
          due: new Date("2026-12-08T01:00:00.000Z"), // not due
          lapses: 0,
          consecutiveAgain: 2, // leech via consecutiveAgain >= 2
        },
        {
          id: "card_4",
          studyItemId: "item_4",
          state: "new",
          due: new Date("2026-12-05T07:00:00.000Z"), // due (== now)
          lapses: 0,
          consecutiveAgain: 0, // clean
        },
        {
          id: "card_5_unverified",
          studyItemId: "item_5_unverified",
          state: "new",
          due: new Date("2026-12-05T01:00:00.000Z"),
          lapses: 5,
          consecutiveAgain: 3, // excluded because item_5_unverified is not verified
        },
      ],
      logs: [
        { reviewedAt: "2026-12-05T02:00:00.000Z" }, // today
        { reviewedAt: "2026-12-05T04:00:00.000Z" }, // today
        { reviewedAt: "2026-12-04T08:00:00.000Z" }, // yesterday
      ],
      attempts: [
        {
          id: "att_old",
          subjectId: "subj_2",
          mode: "chapter",
          score: "7.50",
          correctCount: 15,
          totalCount: 20,
          timeSpentSec: 600,
          startedAt: "2026-12-01T08:00:00.000Z",
          completedAt: "2026-12-01T08:10:00.000Z",
        },
        {
          id: "att_new",
          subjectId: "subj_1",
          mode: "interleaved",
          score: "9.00",
          correctCount: 18,
          totalCount: 20,
          timeSpentSec: 720,
          startedAt: "2026-12-05T05:00:00.000Z",
          completedAt: "2026-12-05T05:12:00.000Z",
        },
        {
          id: "att_in_progress",
          subjectId: "subj_1",
          mode: "mock",
          score: null,
          correctCount: 0,
          totalCount: 10,
          timeSpentSec: 0,
          startedAt: "2026-12-04T09:00:00.000Z",
          completedAt: null,
        },
      ],
    });

    expect(summary.study_streak_days).toBe(2);
    expect(summary.reviews_today).toBe(2);
    expect(summary.reviews_last_7_days).toHaveLength(7);
    expect(summary.fsrs_distribution).toEqual({
      new: 1,
      learning: 1,
      review: 1,
      relearning: 1,
    });
    expect(summary.due_now_count).toBe(3);
    expect(summary.leech_count).toBe(2);
    expect(summary.pending_verify_count).toBe(1);

    // Weak topics: "Phép chia quan hệ" (4 lapses) comes before "Chia mạng con IPv4" (0 lapses, 1 leech); "TCP" excluded
    expect(summary.weak_topics).toHaveLength(2);
    expect(summary.weak_topics[0]).toMatchObject({
      subject_id: "subj_1",
      subject_name: "Cơ sở dữ liệu",
      subject_color: "#2563EB",
      topic_tag: "Phép chia quan hệ",
      total_cards: 2,
      weak_cards_count: 2,
      leech_count: 1,
      due_count: 2,
      total_lapses: 4,
    });
    expect(summary.weak_topics[1]).toMatchObject({
      subject_id: "subj_2",
      topic_tag: "Chia mạng con IPv4",
      leech_count: 1,
      weak_cards_count: 1,
    });

    // Recent exam attempts sorted newest first with joined subject metadata
    expect(summary.recent_exam_attempts.map((a) => a.id)).toEqual([
      "att_new",
      "att_in_progress",
      "att_old",
    ]);
    expect(summary.recent_exam_attempts[0]).toMatchObject({
      subject_name: "Cơ sở dữ liệu",
      subject_color: "#2563EB",
      score: 9,
      mode: "interleaved",
    });

    expect(summary.totals).toEqual({
      subjects: 2,
      study_items: 5,
      verified_items: 4,
      mcq_items: 3,
      essay_items: 1,
      sql_items: 1,
      fsrs_cards: 4,
      total_reviews: 3,
      completed_exams: 2,
    });
  });
});
