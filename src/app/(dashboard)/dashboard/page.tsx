import crypto from "node:crypto";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { and, desc, eq, sql } from "drizzle-orm";
import { AlertTriangle, BookOpen } from "lucide-react";
import {
  BentoDashboardClient,
  type DashboardAnalyticsProp,
  type DashboardScheduleProp,
  type DashboardTaxonomyStatProp,
} from "@/components/planner/bento-dashboard-client";
import { DashboardRetryButton } from "@/components/planner/dashboard-retry-button";
import { EmptyState } from "@/components/shared/empty-state";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Skeleton } from "@/components/ui/skeleton";
import { computeAnalyticsSummary } from "@/lib/analytics/overview";
import { AppError } from "@/lib/api-response";
import { requireSession } from "@/lib/auth/session";
import {
  ensureUserFsrsCards,
  getEffectiveSubjectsForUser,
  visibleStudyItemsWhere,
} from "@/lib/catalog/shared-catalog";
import { appDb } from "@/lib/db";
import { extractDbErrorDiagnostic, withDbRetry } from "@/lib/db/retry";
import {
  examAttempts,
  fsrsCards,
  reviewLogs,
  studyItems,
  studyPlansDaily,
  users,
  type AllocationItem,
  type PomodoroBlock,
} from "@/lib/db/schema";
import {
  buildSchedulerInputsFromRecords,
  computeDailySchedule,
  getVietnamDateString,
  type DailyScheduleResult,
  type RecoveryMode,
} from "@/lib/fsrs/scheduler";
import { SQL_TAXONOMY_LIST } from "@/lib/sql-judge/taxonomy";

export const dynamic = "force-dynamic";

interface LoadedDashboardData {
  hasSubjects: boolean;
  schedule: DailyScheduleResult | null;
  totalCompletedMins: number;
  analytics: DashboardAnalyticsProp;
  sqlTaxonomies: DashboardTaxonomyStatProp[];
}

function DashboardSkeleton() {
  return (
    <div className="grid grid-cols-1 gap-4 md:gap-5 xl:grid-cols-12">
      <div className="flex flex-col gap-4 md:gap-5 xl:col-span-8">
        <Skeleton className="h-60 w-full rounded-[24px]" />
        <Skeleton className="h-80 w-full rounded-[24px]" />
        <Skeleton className="h-64 w-full rounded-[24px]" />
      </div>
      <div className="flex flex-col gap-4 md:gap-5 xl:col-span-4">
        <Skeleton className="h-72 w-full rounded-[24px]" />
        <Skeleton className="h-56 w-full rounded-[24px]" />
        <Skeleton className="h-64 w-full rounded-[24px]" />
      </div>
    </div>
  );
}

function getTaxonomySlug(tagId: string): string {
  return tagId.replace(/_/g, "-");
}

async function loadDashboardData(userId: string): Promise<LoadedDashboardData> {
  const now = new Date();
  const planDate = getVietnamDateString(now);

  await ensureUserFsrsCards(userId);

  const vnDateAlias =
    sql<string>`DATE_FORMAT(DATE_ADD(${reviewLogs.reviewedAt}, INTERVAL 7 HOUR), '%Y-%m-%d')`.as(
      "vn_date"
    );

  const [
    userRows,
    subjectRows,
    allItemRows,
    cardRows,
    existingPlanRows,
    logBucketRows,
    totalReviewCountRows,
    attemptRows,
  ] = await Promise.all([
    appDb
      .select({
        id: users.id,
        dailyBudgetMins: users.dailyBudgetMins,
      })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1),
    getEffectiveSubjectsForUser(userId),
    appDb
      .select({
        id: studyItems.id,
        subjectId: studyItems.subjectId,
        itemType: studyItems.itemType,
        topicTag: studyItems.topicTag,
        taxonomyTag: studyItems.taxonomyTag,
        isVerified: studyItems.isVerified,
      })
      .from(studyItems)
      .where(visibleStudyItemsWhere(userId)),
    appDb
      .select({
        id: fsrsCards.id,
        studyItemId: fsrsCards.studyItemId,
        state: fsrsCards.state,
        due: fsrsCards.due,
        lapses: fsrsCards.lapses,
        consecutiveAgain: fsrsCards.consecutiveAgain,
      })
      .from(fsrsCards)
      .where(eq(fsrsCards.userId, userId)),
    appDb
      .select()
      .from(studyPlansDaily)
      .where(
        and(
          eq(studyPlansDaily.userId, userId),
          eq(studyPlansDaily.planDate, planDate)
        )
      )
      .limit(1),
    appDb
      .select({
        vnDate: vnDateAlias,
        cnt: sql<number>`COUNT(*)`.as("cnt"),
      })
      .from(reviewLogs)
      .where(eq(reviewLogs.userId, userId))
      .groupBy(sql.raw("`vn_date`"))
      .orderBy(desc(sql.raw("`vn_date`")))
      .limit(400),
    appDb
      .select({ total: sql<number>`COUNT(*)` })
      .from(reviewLogs)
      .where(eq(reviewLogs.userId, userId)),
    appDb
      .select({
        id: examAttempts.id,
        subjectId: examAttempts.subjectId,
        mode: examAttempts.mode,
        score: examAttempts.score,
        correctCount: examAttempts.correctCount,
        totalCount: examAttempts.totalCount,
        timeSpentSec: examAttempts.timeSpentSec,
        startedAt: examAttempts.startedAt,
        completedAt: examAttempts.completedAt,
      })
      .from(examAttempts)
      .where(eq(examAttempts.userId, userId))
      .orderBy(desc(examAttempts.startedAt))
      .limit(30),
  ]);

  const analyticsSummary = computeAnalyticsSummary({
    subjects: subjectRows,
    items: allItemRows,
    cards: cardRows,
    logs: [],
    logBuckets: logBucketRows.map((row) => ({
      vnDate: String(row.vnDate),
      count: Number(row.cnt),
    })),
    totalReviewsCount: Number(totalReviewCountRows[0]?.total ?? 0),
    attempts: attemptRows,
    now,
  });

  const analytics: DashboardAnalyticsProp = {
    study_streak_days: analyticsSummary.study_streak_days,
    reviews_today: analyticsSummary.reviews_today,
    reviews_last_7_days: analyticsSummary.reviews_last_7_days,
    fsrs_distribution: analyticsSummary.fsrs_distribution,
    due_now_count: analyticsSummary.due_now_count,
    leech_count: analyticsSummary.leech_count,
    pending_verify_count: analyticsSummary.pending_verify_count,
    weak_topics: analyticsSummary.weak_topics,
    totals: analyticsSummary.totals,
  };

  const taxonomyCounts = new Map<string, number>();
  for (const item of allItemRows) {
    if (item.isVerified && item.itemType === "sql" && item.taxonomyTag) {
      taxonomyCounts.set(
        item.taxonomyTag,
        (taxonomyCounts.get(item.taxonomyTag) ?? 0) + 1
      );
    }
  }

  const sqlTaxonomies: DashboardTaxonomyStatProp[] = [...SQL_TAXONOMY_LIST]
    .map((tax) => ({
      id: tax.id,
      code: tax.code,
      name: tax.name,
      slug: getTaxonomySlug(tax.id),
      count: taxonomyCounts.get(tax.id) ?? 0,
    }))
    .sort((a, b) => b.count - a.count || a.code.localeCompare(b.code));

  if (subjectRows.length === 0) {
    return {
      hasSubjects: false,
      schedule: null,
      totalCompletedMins: 0,
      analytics,
      sqlTaxonomies,
    };
  }

  const verifiedItems = allItemRows.filter((item) => item.isVerified);

  const user = userRows[0];
  const existingPlan = existingPlanRows[0];
  const previousBlocksBySubject = new Map<string, PomodoroBlock[]>();
  if (existingPlan && Array.isArray(existingPlan.allocationsJson)) {
    for (const alloc of existingPlan.allocationsJson) {
      if (alloc?.subject_id && Array.isArray(alloc.pomodoro_blocks)) {
        previousBlocksBySubject.set(alloc.subject_id, alloc.pomodoro_blocks);
      }
    }
  }

  const activeRecoveryMode: RecoveryMode =
    existingPlan?.recoveryMode ?? "none";
  const dailyBudgetMins =
    existingPlan?.dailyBudgetMins && activeRecoveryMode === "increase_budget"
      ? existingPlan.dailyBudgetMins
      : (user?.dailyBudgetMins ?? 240);

  const schedulerInputs = buildSchedulerInputsFromRecords(
    subjectRows,
    verifiedItems,
    cardRows,
    now
  );

  const schedule = computeDailySchedule(schedulerInputs, dailyBudgetMins, {
    planDate,
    recoveryMode: activeRecoveryMode,
    previousBlocksBySubject,
  });

  const totalCompletedMins = schedule.allocations.reduce(
    (sum, item) => sum + item.completed_mins,
    0
  );
  const clampedOverloadRatio = Math.min(99.999, schedule.overloadRatio).toFixed(
    3
  );
  const planId = existingPlan?.id ?? crypto.randomUUID();
  const planUnchanged =
    existingPlan !== undefined &&
    existingPlan.dailyBudgetMins === schedule.dailyBudgetMins &&
    existingPlan.overloadRatio === clampedOverloadRatio &&
    existingPlan.recoveryMode === schedule.recoveryMode &&
    existingPlan.completedMins === totalCompletedMins &&
    JSON.stringify(existingPlan.allocationsJson) ===
      JSON.stringify(schedule.allocations);

  if (!planUnchanged) {
    try {
      await withDbRetry(
        async () => {
          await appDb
            .insert(studyPlansDaily)
            .values({
              id: planId,
              userId,
              planDate,
              dailyBudgetMins: schedule.dailyBudgetMins,
              overloadRatio: clampedOverloadRatio,
              recoveryMode: schedule.recoveryMode,
              allocationsJson: schedule.allocations as AllocationItem[],
              completedMins: totalCompletedMins,
            })
            .onDuplicateKeyUpdate({
              set: {
                dailyBudgetMins: schedule.dailyBudgetMins,
                overloadRatio: clampedOverloadRatio,
                recoveryMode: schedule.recoveryMode,
                allocationsJson: schedule.allocations as AllocationItem[],
                completedMins: totalCompletedMins,
                updatedAt: now,
              },
            });
        },
        { attempts: 2, baseDelayMs: 200 }
      );
    } catch (persistErr) {
      console.warn("[DASHBOARD_PLAN_PERSIST_WARN]", persistErr);
    }
  }

  return {
    hasSubjects: true,
    schedule,
    totalCompletedMins,
    analytics,
    sqlTaxonomies,
  };
}

async function DashboardContent({
  userId,
  userName,
}: {
  userId: string;
  userName: string;
}) {
  let data: LoadedDashboardData | null = null;
  let loadFailed = false;
  let diagnosticCode = "DB_LOAD_FAILED";

  try {
    data = await withDbRetry(() => loadDashboardData(userId), {
      attempts: 2,
      baseDelayMs: 300,
    });
  } catch (error) {
    diagnosticCode = extractDbErrorDiagnostic(error).code;
    console.error("[DASHBOARD_LOAD_ERROR]", error);
    loadFailed = true;
  }

  if (loadFailed || !data) {
    return (
      <Alert variant="danger" className="space-y-3 rounded-[22px]">
        <div className="flex items-start gap-3">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" />
          <div className="min-w-0 flex-1 space-y-1">
            <AlertTitle>Không thể tải kế hoạch học hôm nay</AlertTitle>
            <AlertDescription>
              Hệ thống không kết nối được cơ sở dữ liệu MySQL hoặc gặp lỗi khi
              tính lịch học động. Vui lòng thử tải lại trang.{" "}
              <span className="font-mono text-xs opacity-80">
                (Mã chẩn đoán: {diagnosticCode})
              </span>
            </AlertDescription>
          </div>
        </div>
        <div>
          <DashboardRetryButton />
        </div>
      </Alert>
    );
  }

  if (!data.hasSubjects || !data.schedule) {
    return (
      <EmptyState
        title="Chưa có môn học nào"
        description="Hãy thêm môn học đầu tiên kèm ngày thi để hệ thống tính toán đếm ngược, phân bổ phiên học 25 phút và nhắc ôn đúng lúc."
        icon={<BookOpen className="h-6 w-6" />}
        illustrationSrc="/images/nature/empty-subjects-meadow.png"
        illustrationAlt="Linh vật thiên nhiên đồng hành trên đồi cỏ xanh"
        actionLabel="Thêm môn học đầu tiên"
        actionHref="/subjects"
      />
    );
  }

  const scheduleProp: DashboardScheduleProp = {
    planDate: data.schedule.planDate,
    dailyBudgetMins: data.schedule.dailyBudgetMins,
    overloadRatio: data.schedule.overloadRatio,
    recoveryMode: data.schedule.recoveryMode,
    recoveryOptions: data.schedule.recoveryOptions.map((opt) => ({
      mode: opt.mode,
      label: opt.label,
      suggested_budget_mins: opt.suggested_budget_mins,
      extra_mins: opt.extra_mins,
      target_subject_id: opt.target_subject_id,
    })),
    allocations: data.schedule.allocations.map((alloc) => ({
      subject_id: alloc.subject_id,
      subject_name: alloc.subject_name,
      color: alloc.color,
      code: alloc.code,
      exam_date: alloc.exam_date,
      days_left: alloc.days_left,
      effective_days: alloc.effective_days,
      target_retention: alloc.target_retention,
      allocated_mins: alloc.allocated_mins,
      completed_mins: alloc.completed_mins,
      mastery_score: alloc.mastery_score,
      due_cards_count: alloc.due_cards_count,
      pending_units: alloc.pending_units,
      is_core_80_20: alloc.is_core_80_20,
      pomodoro_blocks: alloc.pomodoro_blocks,
    })),
  };

  return (
    <BentoDashboardClient
      userName={userName}
      schedule={scheduleProp}
      totalCompletedMins={data.totalCompletedMins}
      analytics={data.analytics}
      sqlTaxonomies={data.sqlTaxonomies}
    />
  );
}

export default async function DashboardPage() {
  let userId = "";
  let userName = "";

  try {
    const session = await requireSession();
    userId = session.user.id;
    userName = session.user.name;
  } catch (error) {
    if (error instanceof AppError && error.code === "UNAUTHORIZED") {
      redirect("/login");
    }
    throw error;
  }

  return (
    <div className="mx-auto w-full max-w-7xl">
      <Suspense fallback={<DashboardSkeleton />}>
        <DashboardContent userId={userId} userName={userName} />
      </Suspense>
    </div>
  );
}
