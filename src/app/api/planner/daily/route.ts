import crypto from "node:crypto";
import { and, eq, inArray } from "drizzle-orm";
import type { NextRequest } from "next/server";
import { z } from "zod";
import { AppError, handleApiError, ok } from "@/lib/api-response";
import { requireSession } from "@/lib/auth/session";
import {
  ensureUserFsrsCards,
  getEffectiveSubjectsForUser,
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
  type PomodoroBlock,
} from "@/lib/db/schema";
import { env } from "@/lib/env";
import {
  buildSchedulerInputsFromRecords,
  computeDailySchedule,
  getVietnamDateString,
  type RecoveryMode,
} from "@/lib/fsrs/scheduler";

const patchDailySchema = z.object({
  subject_id: z.string().min(1),
  block_index: z.number().int().min(0),
  done: z.boolean(),
});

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
        .from(subjects);

      const userIds = activeSubjectUsers.map((row) => row.userId);
      const fallbackUsers =
        userIds.length > 0
          ? userIds
          : (await appDb.select({ id: users.id }).from(users)).map(
              (u) => u.id
            );

      const existingUsers =
        fallbackUsers.length > 0
          ? await appDb
              .select({ id: users.id })
              .from(users)
              .where(inArray(users.id, fallbackUsers))
          : [];

      const plans = [];
      for (const u of existingUsers) {
        plans.push(await computeAndPersistUserPlan(u.id, now));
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

export async function PATCH(request: NextRequest) {
  try {
    const session = await requireSession();
    const body = await request.json();
    const parsed = patchDailySchema.parse(body);

    const now = new Date();
    const planDate = getVietnamDateString(now);

    const existingRows = await appDb
      .select()
      .from(studyPlansDaily)
      .where(
        and(
          eq(studyPlansDaily.userId, session.user.id),
          eq(studyPlansDaily.planDate, planDate)
        )
      )
      .limit(1);

    const plan = existingRows[0];
    if (!plan) {
      throw new AppError(
        "NOT_FOUND",
        "Không tìm thấy kế hoạch học ngày hôm nay.",
        404
      );
    }

    let foundBlock = false;
    const updatedAllocations = (plan.allocationsJson ?? []).map((alloc) => {
      if (alloc.subject_id !== parsed.subject_id) {
        return alloc;
      }

      const blocks = Array.isArray(alloc.pomodoro_blocks)
        ? alloc.pomodoro_blocks.map((block, index) => {
            if (index === parsed.block_index) {
              foundBlock = true;
              return { ...block, done: parsed.done };
            }
            return block;
          })
        : [];

      const subjectCompletedMins = blocks
        .filter((b) => b.done)
        .reduce((sum, b) => sum + b.minutes, 0);

      return {
        ...alloc,
        completed_mins: subjectCompletedMins,
        pomodoro_blocks: blocks,
      };
    });

    if (!foundBlock) {
      throw new AppError(
        "NOT_FOUND",
        "Không tìm thấy phiên Pomodoro cần cập nhật.",
        404
      );
    }

    const totalCompletedMins = updatedAllocations.reduce(
      (sum, alloc) => sum + (alloc.completed_mins ?? 0),
      0
    );

    await appDb
      .update(studyPlansDaily)
      .set({
        allocationsJson: updatedAllocations,
        completedMins: totalCompletedMins,
        updatedAt: now,
      })
      .where(eq(studyPlansDaily.id, plan.id));

    return ok({
      plan_date: planDate,
      completed_mins: totalCompletedMins,
      allocations: updatedAllocations,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
