import crypto from "node:crypto";
import { and, eq } from "drizzle-orm";
import type { NextRequest } from "next/server";
import { z } from "zod";
import { AppError, handleApiError, ok } from "@/lib/api-response";
import { requireSession } from "@/lib/auth/session";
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
import {
  buildSchedulerInputsFromRecords,
  computeDailySchedule,
  findLowestPrioritySubject,
  getVietnamDateString,
  type RecoveryMode,
} from "@/lib/fsrs/scheduler";

const recoverRequestSchema = z.object({
  recovery_mode: z.enum(["increase_budget", "compress_buffer", "core_80_20"]),
  new_budget_mins: z.number().int().min(30).max(960).optional(),
});

export async function POST(request: NextRequest) {
  try {
    const session = await requireSession();
    const body = await request.json();
    const parsed = recoverRequestSchema.parse(body);

    const userId = session.user.id;
    const now = new Date();
    const planDate = getVietnamDateString(now);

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
        appDb
          .select({
            id: subjects.id,
            name: subjects.name,
            code: subjects.code,
            examDate: subjects.examDate,
            bufferDays: subjects.bufferDays,
            severityWeight: subjects.severityWeight,
            dailyUnitMinutes: subjects.dailyUnitMinutes,
            masteryScore: subjects.masteryScore,
            color: subjects.color,
          })
          .from(subjects)
          .where(eq(subjects.userId, userId)),
        appDb
          .select({
            id: studyItems.id,
            subjectId: studyItems.subjectId,
            itemType: studyItems.itemType,
            taxonomyTag: studyItems.taxonomyTag,
          })
          .from(studyItems)
          .where(
            and(eq(studyItems.userId, userId), eq(studyItems.isVerified, true))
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

    let effectiveBudget = user.dailyBudgetMins;
    const schedulerInputs = buildSchedulerInputsFromRecords(
      subjectRows,
      itemRows,
      cardRows,
      now
    );

    const baseline = computeDailySchedule(schedulerInputs, effectiveBudget, {
      planDate,
      recoveryMode: "none",
    });

    if (parsed.recovery_mode === "increase_budget") {
      const computedTarget =
        effectiveBudget +
        Math.max(1, Math.ceil(baseline.totalDailyPressureP - effectiveBudget));
      effectiveBudget = parsed.new_budget_mins ?? computedTarget;

      await appDb
        .update(users)
        .set({
          dailyBudgetMins: effectiveBudget,
          updatedAt: now,
        })
        .where(eq(users.id, userId));
    } else if (parsed.recovery_mode === "compress_buffer") {
      const target = findLowestPrioritySubject(
        baseline.allocations.map((a) => ({
          subjectId: a.subject_id,
          priorityScorePhi: a.priority_score_phi,
          severityWeight: a.severity_weight,
          daysLeft: a.days_left,
          bufferDays: a.buffer_days,
        })),
        true
      );

      if (target && target.bufferDays > 0) {
        const nextBuffer = target.bufferDays >= 2 ? target.bufferDays - 2 : 0;
        await appDb
          .update(subjects)
          .set({
            bufferDays: nextBuffer,
            updatedAt: now,
          })
          .where(
            and(eq(subjects.id, target.subjectId), eq(subjects.userId, userId))
          );

        for (const inp of schedulerInputs) {
          if (inp.subjectId === target.subjectId) {
            inp.bufferDays = nextBuffer;
          }
        }
      }
    }

    const recoveryMode: RecoveryMode = parsed.recovery_mode;
    const recomputed = computeDailySchedule(schedulerInputs, effectiveBudget, {
      planDate,
      recoveryMode,
      previousBlocksBySubject,
    });

    const totalCompletedMins = recomputed.allocations.reduce(
      (sum, item) => sum + item.completed_mins,
      0
    );
    const clampedOverloadRatio = Math.min(
      99.999,
      recomputed.overloadRatio
    ).toFixed(3);
    const planId = existingPlan?.id ?? crypto.randomUUID();

    await appDb
      .insert(studyPlansDaily)
      .values({
        id: planId,
        userId,
        planDate,
        dailyBudgetMins: recomputed.dailyBudgetMins,
        overloadRatio: clampedOverloadRatio,
        recoveryMode: recomputed.recoveryMode,
        allocationsJson: recomputed.allocations as AllocationItem[],
        completedMins: totalCompletedMins,
      })
      .onDuplicateKeyUpdate({
        set: {
          dailyBudgetMins: recomputed.dailyBudgetMins,
          overloadRatio: clampedOverloadRatio,
          recoveryMode: recomputed.recoveryMode,
          allocationsJson: recomputed.allocations as AllocationItem[],
          completedMins: totalCompletedMins,
          updatedAt: now,
        },
      });

    return ok({
      id: planId,
      user_id: userId,
      plan_date: recomputed.planDate,
      daily_budget_mins: recomputed.dailyBudgetMins,
      completed_mins: totalCompletedMins,
      overload_ratio: recomputed.overloadRatio,
      total_daily_pressure_p: recomputed.totalDailyPressureP,
      recovery_mode: recomputed.recoveryMode,
      recovery_options: recomputed.recoveryOptions,
      allocations: recomputed.allocations,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
