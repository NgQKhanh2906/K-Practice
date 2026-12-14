import crypto from "node:crypto";
import { and, eq } from "drizzle-orm";
import type { NextRequest } from "next/server";
import { z } from "zod";
import { AppError, handleApiError, ok } from "@/lib/api-response";
import { requireSession } from "@/lib/auth/session";
import { ensureSharedCatalogReady } from "@/lib/catalog/bootstrap";
import {
  getEffectiveSubjectForUser,
  recomputeAndSaveSubjectMastery,
  visibleStudyItemsWhere,
} from "@/lib/catalog/shared-catalog";
import { appDb } from "@/lib/db";
import {
  fsrsCards,
  reviewLogs,
  studyItems,
  users,
  type AiFeedbackJson,
  type SqlContent,
} from "@/lib/db/schema";
import {
  isFeynmanLockActive,
  scheduleCardReview,
  type FsrsCardRecord,
} from "@/lib/fsrs/fsrs-engine";
import { calculateDaysLeft } from "@/lib/fsrs/scheduler";
import { enforceUserRateLimit } from "@/lib/server/rate-limit";
import { judgeSqlSubmission } from "@/lib/sql-judge/comparator";
import { validateUserSql } from "@/lib/sql-judge/guard";

const judgeSqlSchema = z.object({
  study_item_id: z.string().trim().min(1, "Thiếu study_item_id."),
  attempt_mode: z
    .enum(["parsons", "faded", "free_coding"])
    .optional()
    .default("free_coding"),
  user_sql: z.string(),
  duration_ms: z.number().int().min(0).max(3_600_000).optional().default(0),
});

export async function POST(request: NextRequest) {
  try {
    await ensureSharedCatalogReady();
    const session = await requireSession();
    const userId = session.user.id;
    enforceUserRateLimit(userId, {
      namespace: "sql-sandbox",
      maxRequests: 30,
      windowMs: 60_000,
    });
    const rawBody: unknown = await request.json();
    const parsed = judgeSqlSchema.parse(rawBody);

    const itemRows = await appDb
      .select()
      .from(studyItems)
      .where(
        and(
          eq(studyItems.id, parsed.study_item_id),
          visibleStudyItemsWhere(userId)
        )
      )
      .limit(1);

    const sqlItem = itemRows[0];
    if (!sqlItem || sqlItem.itemType !== "sql") {
      throw new AppError("NOT_FOUND", "Không tìm thấy bài tập SQL.", 404);
    }

    const content = sqlItem.contentJson as SqlContent;
    validateUserSql(parsed.user_sql, content.grading_mode);

    const [effectiveSubject, existingCardRows, userRows, judgeResult] =
      await Promise.all([
        getEffectiveSubjectForUser(userId, sqlItem.subjectId),
        appDb
          .select()
          .from(fsrsCards)
          .where(
            and(
              eq(fsrsCards.studyItemId, sqlItem.id),
              eq(fsrsCards.userId, userId)
            )
          )
          .limit(1),
        appDb
          .select({ feynmanGateEnabled: users.feynmanGateEnabled })
          .from(users)
          .where(eq(users.id, userId))
          .limit(1),
        judgeSqlSubmission({
          userSql: parsed.user_sql,
          content,
          timeoutMs: 3000,
          deferCleanup: true,
        }),
      ]);

    if (!effectiveSubject) {
      throw new AppError("NOT_FOUND", "Không tìm thấy môn học.", 404);
    }

    const now = new Date();
    const daysLeft = calculateDaysLeft(effectiveSubject.examDate, now);

    const existingCard = existingCardRows[0];
    const cardId = existingCard?.id ?? crypto.randomUUID();

    const cardRecord: FsrsCardRecord = existingCard
      ? {
          id: existingCard.id,
          userId: existingCard.userId,
          studyItemId: existingCard.studyItemId,
          state: existingCard.state,
          due: existingCard.due,
          stability: existingCard.stability,
          difficulty: existingCard.difficulty,
          elapsedDays: existingCard.elapsedDays,
          scheduledDays: existingCard.scheduledDays,
          reps: existingCard.reps,
          lapses: existingCard.lapses,
          consecutiveAgain: existingCard.consecutiveAgain,
          learningSteps: existingCard.learningSteps ?? 0,
          lastReview: existingCard.lastReview,
        }
      : {
          id: cardId,
          userId,
          studyItemId: sqlItem.id,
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

    const ratingApplied: 1 | 3 = judgeResult.verdict === "Accepted" ? 3 : 1;

    const aiFeedbackJson: AiFeedbackJson = {
      feedback_type: "sql_diff",
      verdict: judgeResult.verdict,
      summary:
        judgeResult.verdict === "Accepted"
          ? `Đạt (${content.grading_mode.toUpperCase()}, ${parsed.attempt_mode}) trong ${judgeResult.execution_time_ms} ms.`
          : judgeResult.diff?.summary ?? "Kết quả SQL chưa khớp đáp án chuẩn.",
    };

    const scheduleResult = scheduleCardReview(cardRecord, ratingApplied, {
      daysLeft,
      now,
      durationMs: parsed.duration_ms,
      aiFeedbackJson,
    });

    const feynmanGateEnabled = Boolean(userRows[0]?.feynmanGateEnabled);
    const feynmanLocked =
      judgeResult.verdict === "Wrong Answer" &&
      isFeynmanLockActive(scheduleResult.isLeech, feynmanGateEnabled);

    await appDb.transaction(async (tx) => {
      if (!existingCard) {
        await tx.insert(fsrsCards).values({
          id: cardId,
          userId,
          studyItemId: sqlItem.id,
          state: scheduleResult.updatedCard.state,
          due: scheduleResult.updatedCard.due,
          stability: scheduleResult.updatedCard.stability,
          difficulty: scheduleResult.updatedCard.difficulty,
          elapsedDays: scheduleResult.updatedCard.elapsedDays,
          scheduledDays: scheduleResult.updatedCard.scheduledDays,
          reps: scheduleResult.updatedCard.reps,
          lapses: scheduleResult.updatedCard.lapses,
          consecutiveAgain: scheduleResult.updatedCard.consecutiveAgain,
          learningSteps: scheduleResult.updatedCard.learningSteps,
          lastReview: scheduleResult.updatedCard.lastReview,
          createdAt: now,
          updatedAt: now,
        });
      } else {
        await tx
          .update(fsrsCards)
          .set({
            state: scheduleResult.updatedCard.state,
            due: scheduleResult.updatedCard.due,
            stability: scheduleResult.updatedCard.stability,
            difficulty: scheduleResult.updatedCard.difficulty,
            elapsedDays: scheduleResult.updatedCard.elapsedDays,
            scheduledDays: scheduleResult.updatedCard.scheduledDays,
            reps: scheduleResult.updatedCard.reps,
            lapses: scheduleResult.updatedCard.lapses,
            consecutiveAgain: scheduleResult.updatedCard.consecutiveAgain,
            learningSteps: scheduleResult.updatedCard.learningSteps,
            lastReview: scheduleResult.updatedCard.lastReview,
            updatedAt: now,
          })
          .where(
            and(eq(fsrsCards.id, cardId), eq(fsrsCards.userId, userId))
          );
      }

      // Append-only insert into immutable review_logs
      await tx.insert(reviewLogs).values({
        id: scheduleResult.reviewLog.id,
        cardId: scheduleResult.reviewLog.cardId,
        userId: scheduleResult.reviewLog.userId,
        rating: scheduleResult.reviewLog.rating,
        stateBefore: scheduleResult.reviewLog.stateBefore,
        elapsedDays: scheduleResult.reviewLog.elapsedDays,
        scheduledDays: scheduleResult.reviewLog.scheduledDays,
        durationMs: scheduleResult.reviewLog.durationMs,
        feynmanExplanation: scheduleResult.reviewLog.feynmanExplanation,
        aiFeedbackJson: scheduleResult.reviewLog.aiFeedbackJson,
        reviewedAt: scheduleResult.reviewLog.reviewedAt,
      });

      await recomputeAndSaveSubjectMastery(
        tx,
        userId,
        sqlItem.subjectId,
        effectiveSubject.examDate,
        now,
        effectiveSubject
      );
    });

    return ok({
      verdict: judgeResult.verdict,
      grading_mode: judgeResult.grading_mode,
      execution_time_ms: judgeResult.execution_time_ms,
      feynman_locked: feynmanLocked,
      diff: judgeResult.diff,
      ...(judgeResult.verdict === "Accepted"
        ? {
            reference_sql: content.reference_sql,
            explanation: content.explanation,
          }
        : {}),
      fsrs_update: {
        rating_applied: ratingApplied,
        next_due: scheduleResult.updatedCard.due.toISOString(),
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}
