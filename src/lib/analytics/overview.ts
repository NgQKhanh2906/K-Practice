import type { SqlTaxonomyTag } from "@/lib/db/schema";
import { isLeechCard, type CardStateName } from "@/lib/fsrs/fsrs-engine";

const VN_OFFSET_MS = 7 * 60 * 60 * 1000;

export interface DailyActivityPoint {
  date: string;
  label: string;
  count: number;
}

export interface AnalyticsSubjectInput {
  id: string;
  name: string;
  color: string;
  code?: string | null;
  examDate?: string;
  masteryScore?: string | number;
}

export interface AnalyticsItemInput {
  id: string;
  subjectId: string;
  itemType: "mcq" | "essay" | "sql";
  topicTag: string;
  taxonomyTag?: SqlTaxonomyTag | null;
  isVerified: boolean;
}

export interface AnalyticsCardInput {
  id: string;
  studyItemId: string;
  state: CardStateName;
  due: Date | string;
  lapses: number;
  consecutiveAgain: number;
}

export interface AnalyticsLogInput {
  id?: string;
  cardId?: string;
  rating?: number;
  reviewedAt: Date | string;
  durationMs?: number;
}

export interface AnalyticsLogBucketInput {
  vnDate: string;
  count: number;
}

export interface AnalyticsAttemptInput {
  id: string;
  subjectId: string;
  mode: "chapter" | "mock" | "weakness" | "interleaved";
  score: string | number | null;
  correctCount: number;
  totalCount: number;
  timeSpentSec: number;
  startedAt: Date | string;
  completedAt: Date | string | null;
}

export interface WeakTopicSummary {
  subject_id: string;
  subject_name: string;
  subject_color: string;
  topic_tag: string;
  total_cards: number;
  weak_cards_count: number;
  leech_count: number;
  due_count: number;
  total_lapses: number;
}

export interface RecentExamAttemptSummary {
  id: string;
  subject_id: string;
  subject_name: string;
  subject_color: string;
  mode: "chapter" | "mock" | "weakness" | "interleaved";
  score: number | null;
  correct_count: number;
  total_count: number;
  time_spent_sec: number;
  started_at: string;
  completed_at: string | null;
}

export interface AnalyticsOverviewSummary {
  study_streak_days: number;
  reviews_today: number;
  reviews_last_7_days: DailyActivityPoint[];
  fsrs_distribution: {
    new: number;
    learning: number;
    review: number;
    relearning: number;
  };
  due_now_count: number;
  leech_count: number;
  pending_verify_count: number;
  weak_topics: WeakTopicSummary[];
  recent_exam_attempts: RecentExamAttemptSummary[];
  totals: {
    subjects: number;
    study_items: number;
    verified_items: number;
    mcq_items: number;
    essay_items: number;
    sql_items: number;
    fsrs_cards: number;
    total_reviews: number;
    completed_exams: number;
  };
}

/**
 * Chuyển mốc thời gian bất kỳ sang chuỗi ngày YYYY-MM-DD theo múi giờ Asia/Ho_Chi_Minh (UTC+7).
 */
export function toVietnamCalendarDate(input: Date | string): string | null {
  const date = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(date.getTime())) {
    return null;
  }
  const vnTime = new Date(date.getTime() + VN_OFFSET_MS);
  const year = vnTime.getUTCFullYear();
  const month = String(vnTime.getUTCMonth() + 1).padStart(2, "0");
  const day = String(vnTime.getUTCDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function shiftCalendarDate(dateStr: string, deltaDays: number): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  const shifted = new Date(Date.UTC(y, m - 1, d + deltaDays));
  const year = shifted.getUTCFullYear();
  const month = String(shifted.getUTCMonth() + 1).padStart(2, "0");
  const day = String(shifted.getUTCDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

/**
 * Tính chuỗi ngày học liên tiếp (study streak) theo múi giờ Asia/Ho_Chi_Minh (UTC+7).
 * Chuỗi được giữ nếu hôm nay đã học hoặc hôm qua đã học (chưa đứt qua nửa đêm).
 */
export function computeStudyStreak(
  reviewedDates: ReadonlyArray<Date | string>,
  now: Date = new Date()
): number {
  const todayStr = toVietnamCalendarDate(now);
  if (!todayStr) {
    return 0;
  }

  const activeDays = new Set<string>();
  for (const raw of reviewedDates) {
    const dayStr = toVietnamCalendarDate(raw);
    if (dayStr && dayStr <= todayStr) {
      activeDays.add(dayStr);
    }
  }

  if (activeDays.size === 0) {
    return 0;
  }

  const yesterdayStr = shiftCalendarDate(todayStr, -1);
  let cursor: string | null = null;
  if (activeDays.has(todayStr)) {
    cursor = todayStr;
  } else if (activeDays.has(yesterdayStr)) {
    cursor = yesterdayStr;
  } else {
    return 0;
  }

  let streak = 0;
  while (activeDays.has(cursor)) {
    streak += 1;
    cursor = shiftCalendarDate(cursor, -1);
  }

  return streak;
}

/**
 * Tạo biểu đồ hoạt động 7 ngày gần nhất (từ cũ nhất -> hôm nay) theo múi giờ Asia/Ho_Chi_Minh (UTC+7).
 */
export function buildLast7DaysActivity(
  reviewedDates: ReadonlyArray<Date | string>,
  now: Date = new Date()
): DailyActivityPoint[] {
  const todayStr = toVietnamCalendarDate(now);
  if (!todayStr) {
    return [];
  }

  const countsByDate = new Map<string, number>();
  for (const raw of reviewedDates) {
    const dayStr = toVietnamCalendarDate(raw);
    if (!dayStr) continue;
    countsByDate.set(dayStr, (countsByDate.get(dayStr) ?? 0) + 1);
  }

  const points: DailyActivityPoint[] = [];
  for (let offset = -6; offset <= 0; offset += 1) {
    const dateStr = shiftCalendarDate(todayStr, offset);
    const [, mm, dd] = dateStr.split("-");
    points.push({
      date: dateStr,
      label: `${dd}/${mm}`,
      count: countsByDate.get(dateStr) ?? 0,
    });
  }

  return points;
}

/**
 * Tổng hợp toàn bộ số liệu phân tích Dashboard từ các bảng nghiệp vụ.
 */
export function computeAnalyticsSummary(params: {
  subjects: ReadonlyArray<AnalyticsSubjectInput>;
  items: ReadonlyArray<AnalyticsItemInput>;
  cards: ReadonlyArray<AnalyticsCardInput>;
  logs: ReadonlyArray<AnalyticsLogInput>;
  logBuckets?: ReadonlyArray<AnalyticsLogBucketInput>;
  totalReviewsCount?: number;
  attempts: ReadonlyArray<AnalyticsAttemptInput>;
  now?: Date;
}): AnalyticsOverviewSummary {
  const now = params.now ?? new Date();
  const nowMs = now.getTime();

  let studyStreakDays = 0;
  let reviewsLast7Days: DailyActivityPoint[];

  if (params.logBuckets) {
    const todayStr = toVietnamCalendarDate(now);
    const countsByDate = new Map<string, number>();
    const activeDays = new Set<string>();
    for (const bucket of params.logBuckets) {
      if (bucket.count > 0 && bucket.vnDate) {
        countsByDate.set(bucket.vnDate, bucket.count);
        if (todayStr && bucket.vnDate <= todayStr) {
          activeDays.add(bucket.vnDate);
        }
      }
    }
    if (todayStr && activeDays.size > 0) {
      const yesterdayStr = shiftCalendarDate(todayStr, -1);
      let cursor: string | null = activeDays.has(todayStr)
        ? todayStr
        : activeDays.has(yesterdayStr)
          ? yesterdayStr
          : null;
      while (cursor && activeDays.has(cursor)) {
        studyStreakDays += 1;
        cursor = shiftCalendarDate(cursor, -1);
      }
    }
    reviewsLast7Days = [];
    if (todayStr) {
      for (let offset = -6; offset <= 0; offset += 1) {
        const dateStr = shiftCalendarDate(todayStr, offset);
        const [, mm, dd] = dateStr.split("-");
        reviewsLast7Days.push({
          date: dateStr,
          label: `${dd}/${mm}`,
          count: countsByDate.get(dateStr) ?? 0,
        });
      }
    }
  } else {
    const reviewedDates = params.logs.map((log) => log.reviewedAt);
    studyStreakDays = computeStudyStreak(reviewedDates, now);
    reviewsLast7Days = buildLast7DaysActivity(reviewedDates, now);
  }

  const reviewsToday =
    reviewsLast7Days.length > 0
      ? reviewsLast7Days[reviewsLast7Days.length - 1].count
      : 0;

  const subjectMap = new Map<string, AnalyticsSubjectInput>();
  for (const subj of params.subjects) {
    subjectMap.set(subj.id, subj);
  }

  const itemMap = new Map<string, AnalyticsItemInput>();
  let verifiedItemsCount = 0;
  let pendingVerifyCount = 0;
  let mcqItemsCount = 0;
  let essayItemsCount = 0;
  let sqlItemsCount = 0;

  for (const item of params.items) {
    itemMap.set(item.id, item);
    if (item.isVerified) {
      verifiedItemsCount += 1;
    } else {
      pendingVerifyCount += 1;
    }
    if (item.itemType === "mcq") mcqItemsCount += 1;
    else if (item.itemType === "essay") essayItemsCount += 1;
    else if (item.itemType === "sql") sqlItemsCount += 1;
  }

  const fsrsDistribution = {
    new: 0,
    learning: 0,
    review: 0,
    relearning: 0,
  };

  let dueNowCount = 0;
  let leechCount = 0;
  let activeCardsCount = 0;

  const topicMap = new Map<string, WeakTopicSummary>();

  for (const card of params.cards) {
    const item = itemMap.get(card.studyItemId);
    if (item && !item.isVerified) {
      continue;
    }

    activeCardsCount += 1;
    fsrsDistribution[card.state] += 1;

    const dueDate = card.due instanceof Date ? card.due : new Date(card.due);
    const isDue = !Number.isNaN(dueDate.getTime()) && dueDate.getTime() <= nowMs;
    if (isDue) {
      dueNowCount += 1;
    }

    const leech = isLeechCard(card.lapses, card.consecutiveAgain);
    if (leech) {
      leechCount += 1;
    }

    if (item) {
      const subj = subjectMap.get(item.subjectId);
      const topicKey = `${item.subjectId}::${item.topicTag}`;
      let entry = topicMap.get(topicKey);
      if (!entry) {
        entry = {
          subject_id: item.subjectId,
          subject_name: subj?.name ?? "Môn học",
          subject_color: subj?.color ?? "#2563EB",
          topic_tag: item.topicTag,
          total_cards: 0,
          weak_cards_count: 0,
          leech_count: 0,
          due_count: 0,
          total_lapses: 0,
        };
        topicMap.set(topicKey, entry);
      }

      entry.total_cards += 1;
      entry.total_lapses += card.lapses;
      if (isDue) {
        entry.due_count += 1;
      }
      if (leech) {
        entry.leech_count += 1;
      }
      if (
        card.lapses > 0 ||
        card.consecutiveAgain > 0 ||
        card.state === "relearning"
      ) {
        entry.weak_cards_count += 1;
      }
    }
  }

  const weakTopics = Array.from(topicMap.values())
    .filter(
      (topic) =>
        topic.total_lapses > 0 ||
        topic.leech_count > 0 ||
        topic.weak_cards_count > 0
    )
    .sort((a, b) => {
      if (b.total_lapses !== a.total_lapses) {
        return b.total_lapses - a.total_lapses;
      }
      if (b.leech_count !== a.leech_count) {
        return b.leech_count - a.leech_count;
      }
      if (b.weak_cards_count !== a.weak_cards_count) {
        return b.weak_cards_count - a.weak_cards_count;
      }
      return b.due_count - a.due_count;
    })
    .slice(0, 8);

  const sortedAttempts = [...params.attempts].sort((a, b) => {
    const aTime = new Date(a.completedAt ?? a.startedAt).getTime();
    const bTime = new Date(b.completedAt ?? b.startedAt).getTime();
    return bTime - aTime;
  });

  const completedExamsCount = params.attempts.filter(
    (a) => a.completedAt !== null
  ).length;

  const recentExamAttempts: RecentExamAttemptSummary[] = sortedAttempts
    .slice(0, 8)
    .map((attempt) => {
      const subj = subjectMap.get(attempt.subjectId);
      const startedIso =
        attempt.startedAt instanceof Date
          ? attempt.startedAt.toISOString()
          : new Date(attempt.startedAt).toISOString();
      const completedIso = attempt.completedAt
        ? attempt.completedAt instanceof Date
          ? attempt.completedAt.toISOString()
          : new Date(attempt.completedAt).toISOString()
        : null;

      return {
        id: attempt.id,
        subject_id: attempt.subjectId,
        subject_name: subj?.name ?? "Môn học",
        subject_color: subj?.color ?? "#2563EB",
        mode: attempt.mode,
        score: attempt.score !== null ? Number(attempt.score) : null,
        correct_count: attempt.correctCount,
        total_count: attempt.totalCount,
        time_spent_sec: attempt.timeSpentSec,
        started_at: startedIso,
        completed_at: completedIso,
      };
    });

  return {
    study_streak_days: studyStreakDays,
    reviews_today: reviewsToday,
    reviews_last_7_days: reviewsLast7Days,
    fsrs_distribution: fsrsDistribution,
    due_now_count: dueNowCount,
    leech_count: leechCount,
    pending_verify_count: pendingVerifyCount,
    weak_topics: weakTopics,
    recent_exam_attempts: recentExamAttempts,
    totals: {
      subjects: params.subjects.length,
      study_items: params.items.length,
      verified_items: verifiedItemsCount,
      mcq_items: mcqItemsCount,
      essay_items: essayItemsCount,
      sql_items: sqlItemsCount,
      fsrs_cards: activeCardsCount,
      total_reviews: params.totalReviewsCount ?? params.logs.length,
      completed_exams: completedExamsCount,
    },
  };
}
