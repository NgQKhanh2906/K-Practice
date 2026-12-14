import crypto from "node:crypto";
import { and, eq, inArray, isNull, sql } from "drizzle-orm";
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
  examAttempts,
  fsrsCards,
  mockContestEntries,
  reviewLogs,
  studyItems,
  users,
  type McqContent,
} from "@/lib/db/schema";
import {
  isFeynmanLockActive,
  isLeechCard,
  scheduleCardReview,
} from "@/lib/fsrs/fsrs-engine";
import { calculateDaysLeft } from "@/lib/fsrs/scheduler";

const submitAnswerSchema = z.object({
  study_item_id: z.string().min(1),
  selected_index: z.number().int().min(0).max(10).nullable(),
  flagged: z.boolean().optional().default(false),
  duration_ms: z.number().int().min(0).max(3_600_000).optional().default(0),
});

const submitQuizSchema = z.object({
  attempt_id: z.string().min(1),
  time_spent_sec: z.number().int().min(0).max(86400),
  answers: z.array(submitAnswerSchema).min(1),
  check_only: z.boolean().optional().default(false),
});

interface QuizConfigPayload {
  permutations?: Record<string, number[]>;
  time_limit_sec?: number | null;
}

interface StoredAnswerItem {
  study_item_id: string;
  selected_index: number | null;
  flagged: boolean;
  duration_ms: number;
  is_correct: boolean;
  correct_index: number | null;
  feynman_locked: boolean;
}

interface StoredAnswersPayload {
  items?: StoredAnswerItem[];
  partial_checked?: Record<
    string,
    {
      selected_index: number | null;
      is_correct: boolean;
      correct_index: number | null;
      explanation: string | null;
      feynman_locked: boolean;
    }
  >;
}

export async function POST(request: NextRequest) {
  try {
    await ensureSharedCatalogReady();
    const session = await requireSession();
    const userId = session.user.id;
    const rawBody: unknown = await request.json();
    const parsed = submitQuizSchema.parse(rawBody);

    const attemptRows = await appDb
      .select()
      .from(examAttempts)
      .where(
        and(
          eq(examAttempts.id, parsed.attempt_id),
          eq(examAttempts.userId, userId)
        )
      )
      .limit(1);

    const attempt = attemptRows[0];
    if (!attempt) {
      throw new AppError("NOT_FOUND", "Không tìm thấy phiên thi.", 404);
    }

    const effectiveSubject = await getEffectiveSubjectForUser(
      userId,
      attempt.subjectId
    );
    if (!effectiveSubject) {
      throw new AppError("NOT_FOUND", "Không tìm thấy môn học.", 404);
    }
    const examDate = effectiveSubject.examDate;
    if (attempt.completedAt !== null) {
      throw new AppError(
        "VALIDATION_ERROR",
        "Phiên thi này đã được nộp bài trước đó.",
        400
      );
    }

    if (parsed.check_only && attempt.mode !== "chapter") {
      throw new AppError(
        "VALIDATION_ERROR",
        "Chỉ chế độ luyện theo chương mới hỗ trợ kiểm tra đáp án tức thì từng câu.",
        400
      );
    }

    const itemIds = Array.isArray(attempt.itemIds) ? attempt.itemIds : [];
    if (itemIds.length === 0) {
      throw new AppError(
        "VALIDATION_ERROR",
        "Phiên thi không có câu hỏi hợp lệ.",
        400
      );
    }

    const config = (attempt.configJson ?? {}) as QuizConfigPayload;
    const permutations = config.permutations ?? {};

    const [itemRows, cardRows, userRows] = await Promise.all([
      appDb
        .select({
          id: studyItems.id,
          contentJson: studyItems.contentJson,
        })
        .from(studyItems)
        .where(
          and(visibleStudyItemsWhere(userId), inArray(studyItems.id, itemIds))
        ),
      appDb
        .select()
        .from(fsrsCards)
        .where(
          and(
            eq(fsrsCards.userId, userId),
            inArray(fsrsCards.studyItemId, itemIds)
          )
        ),
      appDb
        .select({
          feynmanGateEnabled: users.feynmanGateEnabled,
        })
        .from(users)
        .where(eq(users.id, userId))
        .limit(1),
    ]);

    const itemMap = new Map(itemRows.map((r) => [r.id, r]));
    const cardMap = new Map(cardRows.map((c) => [c.studyItemId, c]));
    const feynmanGateEnabled = Boolean(userRows[0]?.feynmanGateEnabled);
    const submittedMap = new Map(
      parsed.answers.map((a) => [a.study_item_id, a])
    );

    const now = new Date();
    const daysLeft = calculateDaysLeft(examDate, now);

    // Instant single/partial check for chapter mode (does not finalize attempt or mutate FSRS yet)
    if (parsed.check_only) {
      const existingPayload = (attempt.answersJson ??
        {}) as StoredAnswersPayload;
      const nextPartialChecked = { ...(existingPayload.partial_checked ?? {}) };
      const checkResults: Array<{
        study_item_id: string;
        is_correct: boolean;
        correct_index: number | null;
        explanation: string | null;
        feynman_locked: boolean;
      }> = [];

      for (const ans of parsed.answers) {
        const item = itemMap.get(ans.study_item_id);
        if (!item) continue;
        const content = item.contentJson as McqContent;
        const rawOptions = Array.isArray(content.options)
          ? content.options
          : [];
        const perm =
          permutations[item.id] ??
          Array.from({ length: rawOptions.length }, (_, idx) => idx);
        const correctDisplayIdx = perm.indexOf(content.correct_answer);
        const origSelected =
          ans.selected_index !== null &&
          ans.selected_index >= 0 &&
          ans.selected_index < perm.length
            ? perm[ans.selected_index]
            : null;
        const isCorrect =
          origSelected !== null && origSelected === content.correct_answer;

        const existingCard = cardMap.get(item.id);
        const projectedLeech = existingCard
          ? isLeechCard(
              existingCard.lapses + (existingCard.state === "review" ? 1 : 0),
              existingCard.consecutiveAgain + 1
            )
          : false;
        const feynmanLocked =
          !isCorrect && isFeynmanLockActive(projectedLeech, feynmanGateEnabled);

        const resultEntry = {
          study_item_id: item.id,
          is_correct: isCorrect,
          correct_index: feynmanLocked ? null : correctDisplayIdx,
          explanation: feynmanLocked ? null : content.explanation,
          feynman_locked: feynmanLocked,
        };

        nextPartialChecked[item.id] = {
          selected_index: ans.selected_index,
          is_correct: isCorrect,
          correct_index: resultEntry.correct_index,
          explanation: resultEntry.explanation,
          feynman_locked: feynmanLocked,
        };
        checkResults.push(resultEntry);
      }

      await appDb
        .update(examAttempts)
        .set({
          timeSpentSec: parsed.time_spent_sec,
          answersJson: {
            ...existingPayload,
            partial_checked: nextPartialChecked,
          } as unknown as Record<string, unknown>,
        })
        .where(
          and(eq(examAttempts.id, attempt.id), eq(examAttempts.userId, userId))
        );

      const correctChecked = checkResults.filter((r) => r.is_correct).length;
      return ok({
        attempt_id: attempt.id,
        score:
          checkResults.length > 0
            ? Number(((correctChecked / checkResults.length) * 10).toFixed(2))
            : 0,
        correct_count: correctChecked,
        total_count: checkResults.length,
        results: checkResults,
      });
    }

    // Full exam grading + FSRS update + review_logs insert inside transaction
    let correctCount = 0;
    const storedAnswerItems: StoredAnswerItem[] = [];
    const responseResults: Array<{
      study_item_id: string;
      is_correct: boolean;
      correct_index: number | null;
      explanation: string | null;
      feynman_locked: boolean;
    }> = [];

    const fsrsOps: Array<{
      isNewCard: boolean;
      cardId: string;
      studyItemId: string;
      updatedCard: ReturnType<typeof scheduleCardReview>["updatedCard"];
      reviewLog: ReturnType<typeof scheduleCardReview>["reviewLog"];
    }> = [];

    for (const itemId of itemIds) {
      const item = itemMap.get(itemId);
      if (!item) continue;

      const content = item.contentJson as McqContent;
      const rawOptions = Array.isArray(content.options) ? content.options : [];
      const perm =
        permutations[itemId] ??
        Array.from({ length: rawOptions.length }, (_, idx) => idx);
      const correctDisplayIdx = perm.indexOf(content.correct_answer);

      const submitted = submittedMap.get(itemId);
      const selectedIndex = submitted?.selected_index ?? null;
      const flagged = submitted?.flagged ?? false;
      const durationMs = submitted?.duration_ms ?? 0;

      const originalSelected =
        selectedIndex !== null &&
        selectedIndex >= 0 &&
        selectedIndex < perm.length
          ? perm[selectedIndex]
          : null;
      const isCorrect =
        originalSelected !== null && originalSelected === content.correct_answer;

      if (isCorrect) {
        correctCount += 1;
      }

      const existingCard = cardMap.get(itemId);
      const cardId = existingCard?.id ?? crypto.randomUUID();
      const cardRecord = existingCard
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
            studyItemId: itemId,
            state: "new" as const,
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

      const rating: 1 | 3 = isCorrect ? 3 : 1;
      const scheduleResult = scheduleCardReview(cardRecord, rating, {
        daysLeft,
        now,
        durationMs,
      });

      const feynmanLocked =
        !isCorrect &&
        isFeynmanLockActive(scheduleResult.isLeech, feynmanGateEnabled);

      fsrsOps.push({
        isNewCard: !existingCard,
        cardId,
        studyItemId: itemId,
        updatedCard: scheduleResult.updatedCard,
        reviewLog: scheduleResult.reviewLog,
      });

      storedAnswerItems.push({
        study_item_id: itemId,
        selected_index: selectedIndex,
        flagged,
        duration_ms: durationMs,
        is_correct: isCorrect,
        correct_index: feynmanLocked ? null : correctDisplayIdx,
        feynman_locked: feynmanLocked,
      });

      responseResults.push({
        study_item_id: itemId,
        is_correct: isCorrect,
        correct_index: feynmanLocked ? null : correctDisplayIdx,
        explanation: feynmanLocked ? null : content.explanation,
        feynman_locked: feynmanLocked,
      });
    }

    const totalCount = itemIds.length;
    const score =
      totalCount > 0
        ? Number(((correctCount / totalCount) * 10).toFixed(2))
        : 0;
    const scoreStr = score.toFixed(2);

    const existingPayload = (attempt.answersJson ??
      {}) as StoredAnswersPayload;

    await appDb.transaction(async (tx) => {
      const updateRes = await tx
        .update(examAttempts)
        .set({
          answersJson: {
            ...existingPayload,
            items: storedAnswerItems,
          } as unknown as Record<string, unknown>,
          score: scoreStr,
          correctCount,
          totalCount,
          timeSpentSec: parsed.time_spent_sec,
          completedAt: now,
        })
        .where(
          and(
            eq(examAttempts.id, attempt.id),
            eq(examAttempts.userId, userId),
            isNull(examAttempts.completedAt)
          )
        );

      const header = Array.isArray(updateRes) ? updateRes[0] : updateRes;
      if (
        header &&
        typeof header === "object" &&
        "affectedRows" in header &&
        Number(header.affectedRows) === 0
      ) {
        throw new AppError(
          "VALIDATION_ERROR",
          "Phiên thi này đã được nộp bài trước đó.",
          400
        );
      }

      const FSRS_UPSERT_BATCH_SIZE = 200;
      for (let i = 0; i < fsrsOps.length; i += FSRS_UPSERT_BATCH_SIZE) {
        const chunk = fsrsOps.slice(i, i + FSRS_UPSERT_BATCH_SIZE);
        await tx
          .insert(fsrsCards)
          .values(
            chunk.map((op) => ({
              id: op.cardId,
              userId,
              studyItemId: op.studyItemId,
              state: op.updatedCard.state,
              due: op.updatedCard.due,
              stability: op.updatedCard.stability,
              difficulty: op.updatedCard.difficulty,
              elapsedDays: op.updatedCard.elapsedDays,
              scheduledDays: op.updatedCard.scheduledDays,
              reps: op.updatedCard.reps,
              lapses: op.updatedCard.lapses,
              consecutiveAgain: op.updatedCard.consecutiveAgain,
              learningSteps: op.updatedCard.learningSteps,
              lastReview: op.updatedCard.lastReview,
              createdAt: now,
              updatedAt: now,
            }))
          )
          .onDuplicateKeyUpdate({
            set: {
              state: sql`VALUES(\`state\`)`,
              due: sql`VALUES(\`due\`)`,
              stability: sql`VALUES(\`stability\`)`,
              difficulty: sql`VALUES(\`difficulty\`)`,
              elapsedDays: sql`VALUES(\`elapsed_days\`)`,
              scheduledDays: sql`VALUES(\`scheduled_days\`)`,
              reps: sql`VALUES(\`reps\`)`,
              lapses: sql`VALUES(\`lapses\`)`,
              consecutiveAgain: sql`VALUES(\`consecutive_again\`)`,
              learningSteps: sql`VALUES(\`learning_steps\`)`,
              lastReview: sql`VALUES(\`last_review\`)`,
              updatedAt: sql`VALUES(\`updated_at\`)`,
            },
          });

        await tx.insert(reviewLogs).values(
          chunk.map((op) => ({
            id: op.reviewLog.id,
            cardId: op.reviewLog.cardId,
            userId: op.reviewLog.userId,
            rating: op.reviewLog.rating,
            stateBefore: op.reviewLog.stateBefore,
            elapsedDays: op.reviewLog.elapsedDays,
            scheduledDays: op.reviewLog.scheduledDays,
            durationMs: op.reviewLog.durationMs,
            feynmanExplanation: op.reviewLog.feynmanExplanation,
            aiFeedbackJson: op.reviewLog.aiFeedbackJson,
            reviewedAt: op.reviewLog.reviewedAt,
          }))
        );
      }

      // Recompute subject mastery_score and target_retention
      await recomputeAndSaveSubjectMastery(
        tx,
        userId,
        attempt.subjectId,
        examDate,
        now,
        effectiveSubject
      );

      // Sync linked shared mock contest entry if this attempt belongs to a contest
      await tx
        .update(mockContestEntries)
        .set({
          score: score.toFixed(2),
          correctCount,
          totalCount,
          timeSpentSec: parsed.time_spent_sec,
          submittedAt: now,
        })
        .where(
          and(
            eq(mockContestEntries.examAttemptId, attempt.id),
            eq(mockContestEntries.userId, userId)
          )
        );
    });

    return ok({
      attempt_id: attempt.id,
      score,
      correct_count: correctCount,
      total_count: totalCount,
      results: responseResults,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
