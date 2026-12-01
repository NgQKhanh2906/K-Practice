import crypto from "node:crypto";
import { and, eq } from "drizzle-orm";
import type { NextRequest } from "next/server";
import { z } from "zod";
import { AppError, handleApiError, ok } from "@/lib/api-response";
import { requireSession } from "@/lib/auth/session";
import { appDb } from "@/lib/db";
import {
  fsrsCards,
  reviewLogs,
  studyItems,
  subjects,
  type AiFeedbackJson,
  type SqlContent,
} from "@/lib/db/schema";
import {
  getEffectiveRetention,
  scheduleCardReview,
  type FsrsCardRecord,
} from "@/lib/fsrs/fsrs-engine";
import { calculateDaysLeft } from "@/lib/fsrs/scheduler";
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
    const session = await requireSession();
    const userId = session.user.id;
    const rawBody: unknown = await request.json();
    const parsed = judgeSqlSchema.parse(rawBody);

    const itemRows = await appDb
      .select({
        item: studyItems,
        examDate: subjects.examDate,
      })
      .from(studyItems)
      .innerJoin(subjects, eq(studyItems.subjectId, subjects.id))
      .where(
        and(
          eq(studyItems.id, parsed.study_item_id),
          eq(studyItems.userId, userId)
        )
      )
      .limit(1);

    const found = itemRows[0];
    if (!found || found.item.itemType !== "sql") {
      throw new AppError("NOT_FOUND", "Không tìm thấy bài tập SQL.", 404);
    }

    const content = found.item.contentJson as SqlContent;
    validateUserSql(parsed.user_sql, content.grading_mode);

    const judgeResult = await judgeSqlSubmission({
      userSql: parsed.user_sql,
      content,
      timeoutMs: 3000,
    });

    const now = new Date();
    const daysLeft = calculateDaysLeft(found.examDate, now);

    const existingCardRows = await appDb
      .select()
      .from(fsrsCards)
      .where(
        and(
          eq(fsrsCards.studyItemId, found.item.id),
          eq(fsrsCards.userId, userId)
        )
      )
      .limit(1);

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
          lastReview: existingCard.lastReview,
        }
      : {
          id: cardId,
          userId,
          studyItemId: found.item.id,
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

    const feynmanLocked =
      judgeResult.verdict === "Wrong Answer" && scheduleResult.isLeech;

    await appDb.transaction(async (tx) => {
      if (!existingCard) {
        await tx.insert(fsrsCards).values({
          id: cardId,
          userId,
          studyItemId: found.item.id,
          state: scheduleResult.updatedCard.state,
          due: scheduleResult.updatedCard.due,
          stability: scheduleResult.updatedCard.stability,
          difficulty: scheduleResult.updatedCard.difficulty,
          elapsedDays: scheduleResult.updatedCard.elapsedDays,
          scheduledDays: scheduleResult.updatedCard.scheduledDays,
          reps: scheduleResult.updatedCard.reps,
          lapses: scheduleResult.updatedCard.lapses,
          consecutiveAgain: scheduleResult.updatedCard.consecutiveAgain,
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

      const subjectItems = await tx
        .select({
          itemId: studyItems.id,
          state: fsrsCards.state,
          lapses: fsrsCards.lapses,
          stability: fsrsCards.stability,
        })
        .from(studyItems)
        .leftJoin(
          fsrsCards,
          and(
            eq(fsrsCards.studyItemId, studyItems.id),
            eq(fsrsCards.userId, userId)
          )
        )
        .where(
          and(
            eq(studyItems.userId, userId),
            eq(studyItems.subjectId, found.item.subjectId),
            eq(studyItems.isVerified, true)
          )
        );

      let scoreSum = 0;
      for (const sItem of subjectItems) {
        if (sItem.state === "review") {
          scoreSum +=
            (sItem.lapses ?? 0) === 0 || (sItem.stability ?? 0) >= 5 ? 1.0 : 0.85;
        } else if (sItem.state === "learning" || sItem.state === "relearning") {
          scoreSum += 0.35;
        }
      }

      const mastery =
        subjectItems.length > 0
          ? Math.min(1, Math.max(0, scoreSum / subjectItems.length))
          : 0;

      await tx
        .update(subjects)
        .set({
          masteryScore: mastery.toFixed(3),
          targetRetention: getEffectiveRetention(daysLeft).toFixed(2),
          updatedAt: now,
        })
        .where(
          and(
            eq(subjects.id, found.item.subjectId),
            eq(subjects.userId, userId)
          )
        );
    });

    return ok({
      verdict: judgeResult.verdict,
      grading_mode: judgeResult.grading_mode,
      execution_time_ms: judgeResult.execution_time_ms,
      feynman_locked: feynmanLocked,
      diff: judgeResult.diff,
      fsrs_update: {
        rating_applied: ratingApplied,
        next_due: scheduleResult.updatedCard.due.toISOString(),
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}
