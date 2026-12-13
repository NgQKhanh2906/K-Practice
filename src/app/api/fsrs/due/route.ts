import { and, asc, eq, inArray, lte, sql } from "drizzle-orm";
import type { NextRequest } from "next/server";
import { z } from "zod";
import { AppError, handleApiError, ok } from "@/lib/api-response";
import { requireSession } from "@/lib/auth/session";
import {
  ensureUserFsrsCards,
  getEffectiveSubjectsForUser,
} from "@/lib/catalog/shared-catalog";
import { appDb } from "@/lib/db";
import { fsrsCards, studyItems, users } from "@/lib/db/schema";
import {
  getFeynmanUnlockedCardIds,
  isCardCurrentlyFeynmanLocked,
  redactContentForFeynmanLock,
} from "@/lib/fsrs/feynman-guard";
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
    const [, effectiveSubjects] = await Promise.all([
      ensureUserFsrsCards(userId),
      getEffectiveSubjectsForUser(userId),
    ]);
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

    const visibleSubjectIds = Array.from(subjectMap.keys());
    if (visibleSubjectIds.length === 0) {
      return ok({
        effective_target_retention: requestedSubjectRetention ?? 0.9,
        total_due: 0,
        learning_due_count: 0,
        review_due_count: 0,
        learning_queue: [],
        review_queue: [],
      });
    }

    const baseConditions = [
      eq(fsrsCards.userId, userId),
      eq(studyItems.isVerified, true),
      lte(fsrsCards.due, now),
      inArray(studyItems.subjectId, visibleSubjectIds),
    ];
    if (query.subject_id) {
      baseConditions.push(eq(studyItems.subjectId, query.subject_id));
    }

    const dueSelectFields = {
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
    };

    const [dueCountRows, learningRows, reviewRows, userRows] = await Promise.all([
      appDb
        .select({
          subjectId: studyItems.subjectId,
          state: fsrsCards.state,
          cnt: sql<number>`COUNT(*)`,
        })
        .from(fsrsCards)
        .innerJoin(studyItems, eq(fsrsCards.studyItemId, studyItems.id))
        .where(and(...baseConditions))
        .groupBy(studyItems.subjectId, fsrsCards.state),
      appDb
        .select(dueSelectFields)
        .from(fsrsCards)
        .innerJoin(studyItems, eq(fsrsCards.studyItemId, studyItems.id))
        .where(
          and(
            ...baseConditions,
            inArray(fsrsCards.state, ["new", "learning"])
          )
        )
        .orderBy(asc(fsrsCards.due))
        .limit(query.limit),
      appDb
        .select(dueSelectFields)
        .from(fsrsCards)
        .innerJoin(studyItems, eq(fsrsCards.studyItemId, studyItems.id))
        .where(
          and(
            ...baseConditions,
            inArray(fsrsCards.state, ["review", "relearning"])
          )
        )
        .orderBy(asc(fsrsCards.due))
        .limit(query.limit),
      appDb
        .select({ feynmanGateEnabled: users.feynmanGateEnabled })
        .from(users)
        .where(eq(users.id, userId))
        .limit(1),
    ]);

    const feynmanGateEnabled = Boolean(userRows[0]?.feynmanGateEnabled);
    const unlockedCardIds = feynmanGateEnabled
      ? await getFeynmanUnlockedCardIds(userId, [
          ...learningRows.map((row) => row.cardId),
          ...reviewRows.map((row) => row.cardId),
        ])
      : new Set<string>();

    let learningDueCount = 0;
    let reviewDueCount = 0;
    let maxRetentionInDue = 0.9;
    for (const row of dueCountRows) {
      const cnt = Number(row.cnt);
      if (row.state === "new" || row.state === "learning") {
        learningDueCount += cnt;
      } else {
        reviewDueCount += cnt;
      }
      const subj = subjectMap.get(row.subjectId);
      if (subj) {
        const ret = getEffectiveRetention(calculateDaysLeft(subj.examDate, now));
        if (ret > maxRetentionInDue) {
          maxRetentionInDue = ret;
        }
      }
    }

    const mapDueRow = (row: (typeof learningRows)[number]) => {
      const subj = subjectMap.get(row.subjectId)!;
      const daysLeft = calculateDaysLeft(subj.examDate, now);
      const effectiveRetention = getEffectiveRetention(daysLeft);
      const feynmanLocked = isCardCurrentlyFeynmanLocked({
        feynmanGateEnabled,
        isVerified: true,
        lapses: row.lapses,
        consecutiveAgain: row.consecutiveAgain,
        hasFeynmanUnlock: unlockedCardIds.has(row.cardId),
      });
      const safeContentJson = feynmanLocked
        ? redactContentForFeynmanLock(row.itemType, row.contentJson)
        : row.contentJson;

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
        feynman_locked: feynmanLocked,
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
          content_json: safeContentJson,
        },
      };
    };

    const { learning_queue } = partitionDueQueues(
      learningRows.map(mapDueRow),
      now
    );
    const { review_queue } = partitionDueQueues(
      reviewRows.map(mapDueRow),
      now
    );

    const effectiveTargetRetention =
      requestedSubjectRetention ?? maxRetentionInDue;

    return ok({
      effective_target_retention: effectiveTargetRetention,
      total_due: learningDueCount + reviewDueCount,
      learning_due_count: learningDueCount,
      review_due_count: reviewDueCount,
      learning_queue: learning_queue.slice(0, query.limit),
      review_queue: review_queue.slice(0, query.limit),
    });
  } catch (error) {
    return handleApiError(error);
  }
}
