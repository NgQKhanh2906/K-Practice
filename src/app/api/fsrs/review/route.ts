import { and, eq } from "drizzle-orm";
import type { NextRequest } from "next/server";
import { z } from "zod";
import { AppError, handleApiError, ok } from "@/lib/api-response";
import { requireSession } from "@/lib/auth/session";
import {
  getEffectiveSubjectForUser,
  recomputeAndSaveSubjectMastery,
} from "@/lib/catalog/shared-catalog";
import { appDb } from "@/lib/db";
import {
  fsrsCards,
  reviewLogs,
  studyItems,
} from "@/lib/db/schema";
import { scheduleCardReview } from "@/lib/fsrs/fsrs-engine";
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
        subjectId: studyItems.subjectId,
      })
      .from(fsrsCards)
      .innerJoin(studyItems, eq(fsrsCards.studyItemId, studyItems.id))
      .where(
        and(eq(fsrsCards.id, parsed.card_id), eq(fsrsCards.userId, userId))
      )
      .limit(1);

    const found = cardRows[0];
    if (!found) {
      throw new AppError("NOT_FOUND", "Không tìm thấy thẻ FSRS.", 404);
    }

    const effectiveSubject = await getEffectiveSubjectForUser(
      userId,
      found.subjectId
    );
    if (!effectiveSubject) {
      throw new AppError("NOT_FOUND", "Không tìm thấy môn học.", 404);
    }

    const now = new Date();
    const daysLeft = calculateDaysLeft(effectiveSubject.examDate, now);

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
        learningSteps: found.card.learningSteps ?? 0,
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
          learningSteps: scheduleResult.updatedCard.learningSteps,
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

      return recomputeAndSaveSubjectMastery(
        tx,
        userId,
        found.subjectId,
        effectiveSubject.examDate,
        now,
        effectiveSubject
      );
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
        learning_steps: scheduleResult.updatedCard.learningSteps,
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
