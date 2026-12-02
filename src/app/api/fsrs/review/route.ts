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
} from "@/lib/db/schema";
import {
  getEffectiveRetention,
  scheduleCardReview,
} from "@/lib/fsrs/fsrs-engine";
import { calculateDaysLeft } from "@/lib/fsrs/scheduler";

const reviewRequestSchema = z.object({
  card_id: z.string().min(1),
  rating: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]),
  duration_ms: z.number().int().min(0).max(3_600_000).default(0),
  feynman_explanation: z.string().max(5000).optional().nullable(),
});

export async function POST(request: NextRequest) {
  try {
    const session = await requireSession();
    const userId = session.user.id;
    const body = await request.json();
    const parsed = reviewRequestSchema.parse(body);

    const cardRows = await appDb
      .select({
        card: fsrsCards,
        subjectId: subjects.id,
        examDate: subjects.examDate,
      })
      .from(fsrsCards)
      .innerJoin(studyItems, eq(fsrsCards.studyItemId, studyItems.id))
      .innerJoin(subjects, eq(studyItems.subjectId, subjects.id))
      .where(
        and(eq(fsrsCards.id, parsed.card_id), eq(fsrsCards.userId, userId))
      )
      .limit(1);

    const found = cardRows[0];
    if (!found) {
      throw new AppError("NOT_FOUND", "Không tìm thấy thẻ FSRS.", 404);
    }

    const now = new Date();
    const daysLeft = calculateDaysLeft(found.examDate, now);

    const scheduleResult = scheduleCardReview(
      {
        id: found.card.id,
        userId: found.card.userId,
        studyItemId: found.card.studyItemId,
        state: found.card.state,
        due: found.card.due,
        stability: found.card.stability,
        difficulty: found.card.difficulty,
        elapsedDays: found.card.elapsedDays,
        scheduledDays: found.card.scheduledDays,
        reps: found.card.reps,
        lapses: found.card.lapses,
        consecutiveAgain: found.card.consecutiveAgain,
        lastReview: found.card.lastReview,
      },
      parsed.rating,
      {
        daysLeft,
        now,
        durationMs: parsed.duration_ms,
        feynmanExplanation: parsed.feynman_explanation ?? null,
      }
    );

    const masteryScoreStr = await appDb.transaction(async (tx) => {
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
          and(eq(fsrsCards.id, found.card.id), eq(fsrsCards.userId, userId))
        );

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
            eq(studyItems.subjectId, found.subjectId),
            eq(studyItems.isVerified, true)
          )
        );

      let scoreSum = 0;
      for (const item of subjectItems) {
        if (item.state === "review") {
          scoreSum +=
            (item.lapses ?? 0) === 0 || (item.stability ?? 0) >= 5 ? 1.0 : 0.85;
        } else if (item.state === "learning" || item.state === "relearning") {
          scoreSum += 0.35;
        }
      }

      const mastery =
        subjectItems.length > 0
          ? Math.min(1, Math.max(0, scoreSum / subjectItems.length))
          : 0;
      const masteryStr = mastery.toFixed(3);
      const retentionStr = getEffectiveRetention(daysLeft).toFixed(2);

      await tx
        .update(subjects)
        .set({
          masteryScore: masteryStr,
          targetRetention: retentionStr,
          updatedAt: now,
        })
        .where(
          and(eq(subjects.id, found.subjectId), eq(subjects.userId, userId))
        );

      return masteryStr;
    });

    return ok({
      card: {
        id: found.card.id,
        study_item_id: found.card.studyItemId,
        state: scheduleResult.updatedCard.state,
        due: scheduleResult.updatedCard.due.toISOString(),
        stability: scheduleResult.updatedCard.stability,
        difficulty: scheduleResult.updatedCard.difficulty,
        elapsed_days: scheduleResult.updatedCard.elapsedDays,
        scheduled_days: scheduleResult.updatedCard.scheduledDays,
        reps: scheduleResult.updatedCard.reps,
        lapses: scheduleResult.updatedCard.lapses,
        consecutive_again: scheduleResult.updatedCard.consecutiveAgain,
        last_review: scheduleResult.updatedCard.lastReview.toISOString(),
      },
      review_log_id: scheduleResult.reviewLog.id,
      is_leech: scheduleResult.isLeech,
      effective_target_retention: scheduleResult.effectiveTargetRetention,
      subject_mastery_score: Number(masteryScoreStr),
    });
  } catch (error) {
    return handleApiError(error);
  }
}
