import { and, eq } from "drizzle-orm";
import type { NextRequest } from "next/server";
import { z } from "zod";
import { AppError, handleApiError, ok } from "@/lib/api-response";
import { requireSession } from "@/lib/auth/session";
import {
  ensureUserFsrsCards,
  getEffectiveSubjectsForUser,
} from "@/lib/catalog/shared-catalog";
import { appDb } from "@/lib/db";
import { fsrsCards, studyItems } from "@/lib/db/schema";
import {
  getEffectiveRetention,
  isLeechCard,
  partitionDueQueues,
} from "@/lib/fsrs/fsrs-engine";
import { calculateDaysLeft } from "@/lib/fsrs/scheduler";

const dueQuerySchema = z.object({
  subject_id: z.string().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export async function GET(request: NextRequest) {
  try {
    const session = await requireSession();
    const userId = session.user.id;
    const rawParams = {
      subject_id: request.nextUrl.searchParams.get("subject_id") ?? undefined,
      limit: request.nextUrl.searchParams.get("limit") ?? undefined,
    };
    const query = dueQuerySchema.parse(rawParams);
    const now = new Date();
    await ensureUserFsrsCards(userId);
    const effectiveSubjects = await getEffectiveSubjectsForUser(userId);
    const subjectMap = new Map(effectiveSubjects.map((s) => [s.id, s]));

    let requestedSubjectRetention: number | null = null;
    if (query.subject_id) {
      const subj = subjectMap.get(query.subject_id);
      if (!subj) {
        throw new AppError("NOT_FOUND", "Không tìm thấy môn học.", 404);
      }

      const daysLeft = calculateDaysLeft(subj.examDate, now);
      requestedSubjectRetention = getEffectiveRetention(daysLeft);
    }

    const conditions = [
      eq(fsrsCards.userId, userId),
      eq(studyItems.isVerified, true),
    ];
    if (query.subject_id) {
      conditions.push(eq(studyItems.subjectId, query.subject_id));
    }

    const rows = await appDb
      .select({
        cardId: fsrsCards.id,
        studyItemId: fsrsCards.studyItemId,
        state: fsrsCards.state,
        due: fsrsCards.due,
        stability: fsrsCards.stability,
        difficulty: fsrsCards.difficulty,
        elapsedDays: fsrsCards.elapsedDays,
        scheduledDays: fsrsCards.scheduledDays,
        reps: fsrsCards.reps,
        lapses: fsrsCards.lapses,
        consecutiveAgain: fsrsCards.consecutiveAgain,
        lastReview: fsrsCards.lastReview,
        subjectId: studyItems.subjectId,
        itemType: studyItems.itemType,
        topicTag: studyItems.topicTag,
        taxonomyTag: studyItems.taxonomyTag,
        difficultyLevel: studyItems.difficultyLevel,
        contentJson: studyItems.contentJson,
      })
      .from(fsrsCards)
      .innerJoin(studyItems, eq(fsrsCards.studyItemId, studyItems.id))
      .where(and(...conditions));

    const enriched = rows
      .filter((row) => subjectMap.has(row.subjectId))
      .map((row) => {
        const subj = subjectMap.get(row.subjectId)!;
        const daysLeft = calculateDaysLeft(subj.examDate, now);
        const effectiveRetention = getEffectiveRetention(daysLeft);
        return {
          card_id: row.cardId,
          study_item_id: row.studyItemId,
          state: row.state,
          due: row.due,
          stability: row.stability,
          difficulty: row.difficulty,
          elapsed_days: row.elapsedDays,
          scheduled_days: row.scheduledDays,
          reps: row.reps,
          lapses: row.lapses,
          consecutive_again: row.consecutiveAgain,
          last_review: row.lastReview,
          is_leech: isLeechCard(row.lapses, row.consecutiveAgain),
          subject: {
            id: subj.id,
            name: subj.name,
            color: subj.color,
            days_left: daysLeft,
            effective_target_retention: effectiveRetention,
          },
          study_item: {
            id: row.studyItemId,
            item_type: row.itemType,
            topic_tag: row.topicTag,
            taxonomy_tag: row.taxonomyTag,
            difficulty_level: row.difficultyLevel,
            content_json: row.contentJson,
          },
        };
      });

    const { learning_queue, review_queue } = partitionDueQueues(enriched, now);

    const maxRetentionInDue = enriched.reduce(
      (maxVal, item) =>
        Math.max(maxVal, item.subject.effective_target_retention),
      0.9
    );

    const effectiveTargetRetention =
      requestedSubjectRetention ?? maxRetentionInDue;

    return ok({
      effective_target_retention: effectiveTargetRetention,
      total_due: learning_queue.length + review_queue.length,
      learning_due_count: learning_queue.length,
      review_due_count: review_queue.length,
      learning_queue: learning_queue.slice(0, query.limit),
      review_queue: review_queue.slice(0, query.limit),
    });
  } catch (error) {
    return handleApiError(error);
  }
}
