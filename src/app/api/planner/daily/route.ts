import crypto from "node:crypto";
import { and, eq, inArray, ne } from "drizzle-orm";
import type { NextRequest } from "next/server";
import { AppError, handleApiError, ok } from "@/lib/api-response";
import { requireSession } from "@/lib/auth/session";
import {
  ensureUserFsrsCards,
  getEffectiveSubjectsForUser,
  SYSTEM_CATALOG_USER_ID,
  visibleStudyItemsWhere,
} from "@/lib/catalog/shared-catalog";
import { appDb } from "@/lib/db";
import {
  fsrsCards,
  studyItems,
  studyPlansDaily,
  subjects,
  users,
  type AllocationItem,
} from "@/lib/db/schema";
import { env } from "@/lib/env";
import {
  buildSchedulerInputsFromRecords,
  computeDailySchedule,
  getVietnamDateString,
  type RecoveryMode,
} from "@/lib/fsrs/scheduler";

function timingSafeSecretMatch(provided: string, expected: string): boolean {
  if (!expected) {
    return false;
  }
  const a = crypto.createHash("sha256").update(provided).digest();
  const b = crypto.createHash("sha256").update(expected).digest();
  return crypto.timingSafeEqual(a, b);
}

async function computeAndPersistUserPlan(userId: string, now: Date) {
  const planDate = getVietnamDateString(now);

  await ensureUserFsrsCards(userId);

  const [userRows, subjectRows, itemRows, cardRows, existingPlanRows] =
    await Promise.all([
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
          taxonomyTag: studyItems.taxonomyTag,
        })
        .from(studyItems)
        .where(
          and(visibleStudyItemsWhere(userId), eq(studyItems.isVerified, true))
        ),
      appDb
        .select({
          studyItemId: fsrsCards.studyItemId,
          state: fsrsCards.state,
          due: fsrsCards.due,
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
    ]);

  const user = userRows[0];
  if (!user) {
    throw new AppError("NOT_FOUND", "Không tìm thấy người dùng.", 404);
  }

  const existingPlan = existingPlanRows[0];

  const activeRecoveryMode: RecoveryMode =
    existingPlan?.recoveryMode ?? "none";
  const dailyBudgetMins =
    existingPlan?.dailyBudgetMins && activeRecoveryMode === "increase_budget"
      ? existingPlan.dailyBudgetMins
      : user.dailyBudgetMins;

  const schedulerInputs = buildSchedulerInputsFromRecords(
    subjectRows,
    itemRows,
    cardRows,
    now
  );

  const schedule = computeDailySchedule(schedulerInputs, dailyBudgetMins, {
    planDate,
    recoveryMode: activeRecoveryMode,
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
  }

  return {
    id: planId,
    user_id: userId,
    plan_date: schedule.planDate,
    daily_budget_mins: schedule.dailyBudgetMins,
    completed_mins: totalCompletedMins,
    overload_ratio: schedule.overloadRatio,
    total_daily_pressure_p: schedule.totalDailyPressureP,
    recovery_mode: schedule.recoveryMode,
    recovery_options: schedule.recoveryOptions,
    allocations: schedule.allocations,
  };
}

export async function GET(request: NextRequest) {
  try {
    const now = new Date();
    const cronSecret = request.headers.get("x-cron-secret");

    if (cronSecret !== null) {
      if (!timingSafeSecretMatch(cronSecret, env.CRON_SECRET)) {
        throw new AppError(
          "UNAUTHORIZED",
          "Mã xác thực Cron không hợp lệ.",
          401
        );
      }

      const targetUserId = request.nextUrl.searchParams.get("user_id");
      if (targetUserId) {
        const plan = await computeAndPersistUserPlan(targetUserId, now);
        return ok(plan);
      }

      const activeSubjectUsers = await appDb
        .selectDistinct({ userId: subjects.userId })
        .from(subjects)
        .where(ne(subjects.userId, SYSTEM_CATALOG_USER_ID));

      const userIds = activeSubjectUsers.map((row) => row.userId);
      const fallbackUsers =
        userIds.length > 0
          ? userIds
          : (
              await appDb
                .select({ id: users.id })
                .from(users)
                .where(ne(users.id, SYSTEM_CATALOG_USER_ID))
            ).map((u) => u.id);

      const existingUsers =
        fallbackUsers.length > 0
          ? await appDb
              .select({ id: users.id })
              .from(users)
              .where(
                and(
                  inArray(users.id, fallbackUsers),
                  ne(users.id, SYSTEM_CATALOG_USER_ID)
                )
              )
          : [];

      const plans = [];
      const BATCH_CONCURRENCY = 5;
      for (let i = 0; i < existingUsers.length; i += BATCH_CONCURRENCY) {
        const batch = existingUsers.slice(i, i + BATCH_CONCURRENCY);
        const batchPlans = await Promise.all(
          batch.map((u) => computeAndPersistUserPlan(u.id, now))
        );
        plans.push(...batchPlans);
      }

      return ok({
        plan_date: getVietnamDateString(now),
        recomputed_users: plans.length,
        plans,
      });
    }

    const session = await requireSession();
    const plan = await computeAndPersistUserPlan(session.user.id, now);
    return ok(plan);
  } catch (error) {
    return handleApiError(error);
  }
}
