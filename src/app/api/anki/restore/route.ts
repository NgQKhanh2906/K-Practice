import crypto from "node:crypto";
import { eq, inArray } from "drizzle-orm";
import { AppError, handleApiError, ok } from "@/lib/api-response";
import { backupPayloadSchema } from "@/lib/anki/backup-schema";
import { requireSession } from "@/lib/auth/session";
import { appDb } from "@/lib/db";
import {
  type AiFeedbackJson,
  type StudyItemContent,
  documents,
  examAttempts,
  fsrsCards,
  reviewLogs,
  studyItems,
  subjects,
} from "@/lib/db/schema";

function toDate(value: string | Date | null | undefined, fallback: Date): Date {
  if (!value) return fallback;
  const parsed = value instanceof Date ? value : new Date(value);
  return Number.isNaN(parsed.getTime()) ? fallback : parsed;
}

function toFixedDecimal(
  value: number | string,
  digits: number,
  fallback: string
): string {
  const num = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(num)) return fallback;
  return num.toFixed(digits);
}

function deterministicUuid(seed: string): string {
  const hex = crypto.createHash("sha256").update(seed).digest("hex");
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    `4${hex.slice(13, 16)}`,
    `8${hex.slice(17, 20)}`,
    hex.slice(20, 32),
  ].join("-");
}

function buildIdMap(
  ids: string[],
  existingOwners: Array<{ id: string; userId: string }>,
  userId: string,
  namespace: string
): Map<string, string> {
  const ownerById = new Map(existingOwners.map((row) => [row.id, row.userId]));
  const map = new Map<string, string>();
  for (const id of ids) {
    const owner = ownerById.get(id);
    if (owner && owner !== userId) {
      map.set(id, deterministicUuid(`${userId}:${namespace}:${id}`));
    } else {
      map.set(id, id);
    }
  }
  return map;
}

export async function POST(request: Request) {
  try {
    const session = await requireSession();
    const userId = session.user.id;
    const rawBody: unknown = await request.json();
    const payload = backupPayloadSchema.parse(rawBody);
    const now = new Date();

    const result = await appDb.transaction(async (tx) => {
      // 1. Resolve IDs safely to prevent overwriting another user's primary keys
      const subjectIds = payload.subjects.map((s) => s.id);
      const existingSubjects = subjectIds.length
        ? await tx
            .select({ id: subjects.id, userId: subjects.userId })
            .from(subjects)
            .where(inArray(subjects.id, subjectIds))
        : [];
      const subjectIdMap = buildIdMap(
        subjectIds,
        existingSubjects,
        userId,
        "subjects"
      );

      // Include existing user subjects for FK checks when restoring partial sets
      const userOwnedSubjects = await tx
        .select({ id: subjects.id })
        .from(subjects)
        .where(eq(subjects.userId, userId));
      const validSubjectIds = new Set<string>(
        userOwnedSubjects.map((s) => s.id)
      );

      for (const subj of payload.subjects) {
        const targetId = subjectIdMap.get(subj.id) ?? subj.id;
        validSubjectIds.add(targetId);

        const severityWeight = toFixedDecimal(subj.severity_weight, 2, "1.00");
        const targetRetention = toFixedDecimal(
          subj.target_retention,
          2,
          "0.90"
        );
        const masteryScore = toFixedDecimal(subj.mastery_score, 3, "0.000");

        await tx
          .insert(subjects)
          .values({
            id: targetId,
            userId,
            name: subj.name,
            code: subj.code,
            examDate: subj.exam_date,
            bufferDays: subj.buffer_days,
            severityWeight,
            dailyUnitMinutes: subj.daily_unit_minutes,
            targetRetention,
            masteryScore,
            color: subj.color,
            createdAt: toDate(subj.created_at, now),
            updatedAt: toDate(subj.updated_at, now),
          })
          .onDuplicateKeyUpdate({
            set: {
              userId,
              name: subj.name,
              code: subj.code,
              examDate: subj.exam_date,
              bufferDays: subj.buffer_days,
              severityWeight,
              dailyUnitMinutes: subj.daily_unit_minutes,
              targetRetention,
              masteryScore,
              color: subj.color,
              updatedAt: now,
            },
          });
      }

      // 2. Restore documents
      const docIds = payload.documents.map((d) => d.id);
      const existingDocs = docIds.length
        ? await tx
            .select({ id: documents.id, userId: documents.userId })
            .from(documents)
            .where(inArray(documents.id, docIds))
        : [];
      const docIdMap = buildIdMap(docIds, existingDocs, userId, "documents");

      const userOwnedDocs = await tx
        .select({
          id: documents.id,
          subjectId: documents.subjectId,
          contentHash: documents.contentHash,
        })
        .from(documents)
        .where(eq(documents.userId, userId));
      const validDocIds = new Set<string>(userOwnedDocs.map((d) => d.id));
      const docBySubjectHash = new Map<string, string>(
        userOwnedDocs.map((d) => [`${d.subjectId}:${d.contentHash}`, d.id])
      );

      for (const doc of payload.documents) {
        const resolvedSubjectId =
          subjectIdMap.get(doc.subject_id) ?? doc.subject_id;
        if (!validSubjectIds.has(resolvedSubjectId)) {
          throw new AppError(
            "VALIDATION_ERROR",
            `Tài liệu "${doc.title}" tham chiếu môn học không tồn tại.`,
            400
          );
        }

        const existingHashDocId = docBySubjectHash.get(
          `${resolvedSubjectId}:${doc.content_hash}`
        );
        const targetDocId =
          existingHashDocId ?? docIdMap.get(doc.id) ?? doc.id;
        docIdMap.set(doc.id, targetDocId);
        validDocIds.add(targetDocId);

        await tx
          .insert(documents)
          .values({
            id: targetDocId,
            userId,
            subjectId: resolvedSubjectId,
            title: doc.title,
            sourceType: doc.source_type,
            storageKey: doc.storage_key,
            externalId: doc.external_id,
            contentHash: doc.content_hash,
            parseStatus: doc.parse_status,
            totalPages: doc.total_pages,
            processedPages: doc.processed_pages,
            rawMarkdown: doc.raw_markdown,
            errorMessage: doc.error_message,
            createdAt: toDate(doc.created_at, now),
            updatedAt: toDate(doc.updated_at, now),
          })
          .onDuplicateKeyUpdate({
            set: {
              userId,
              title: doc.title,
              parseStatus: doc.parse_status,
              totalPages: doc.total_pages,
              processedPages: doc.processed_pages,
              rawMarkdown: doc.raw_markdown,
              errorMessage: doc.error_message,
              updatedAt: now,
            },
          });
      }

      // 3. Restore study_items
      const itemIds = payload.study_items.map((item) => item.id);
      const existingItems = itemIds.length
        ? await tx
            .select({ id: studyItems.id, userId: studyItems.userId })
            .from(studyItems)
            .where(inArray(studyItems.id, itemIds))
        : [];
      const itemIdMap = buildIdMap(
        itemIds,
        existingItems,
        userId,
        "study_items"
      );

      const userOwnedItems = await tx
        .select({ id: studyItems.id })
        .from(studyItems)
        .where(eq(studyItems.userId, userId));
      const validItemIds = new Set<string>(userOwnedItems.map((i) => i.id));

      for (const item of payload.study_items) {
        const resolvedSubjectId =
          subjectIdMap.get(item.subject_id) ?? item.subject_id;
        if (!validSubjectIds.has(resolvedSubjectId)) {
          throw new AppError(
            "VALIDATION_ERROR",
            `Câu hỏi "${item.id}" tham chiếu môn học không tồn tại.`,
            400
          );
        }

        const resolvedDocIdRaw = item.document_id
          ? (docIdMap.get(item.document_id) ?? item.document_id)
          : null;
        const resolvedDocId =
          resolvedDocIdRaw && validDocIds.has(resolvedDocIdRaw)
            ? resolvedDocIdRaw
            : null;

        const targetItemId = itemIdMap.get(item.id) ?? item.id;
        validItemIds.add(targetItemId);
        const confidenceScore = toFixedDecimal(
          item.confidence_score,
          2,
          "1.00"
        );
        const contentJson = item.content_json as unknown as StudyItemContent;

        await tx
          .insert(studyItems)
          .values({
            id: targetItemId,
            userId,
            subjectId: resolvedSubjectId,
            documentId: resolvedDocId,
            itemType: item.item_type,
            topicTag: item.topic_tag,
            taxonomyTag: item.taxonomy_tag,
            difficultyLevel: item.difficulty_level,
            confidenceScore,
            contentJson,
            sourceChunkIds: item.source_chunk_ids,
            isVerified: item.is_verified,
            createdAt: toDate(item.created_at, now),
            updatedAt: toDate(item.updated_at, now),
          })
          .onDuplicateKeyUpdate({
            set: {
              userId,
              subjectId: resolvedSubjectId,
              documentId: resolvedDocId,
              itemType: item.item_type,
              topicTag: item.topic_tag,
              taxonomyTag: item.taxonomy_tag,
              difficultyLevel: item.difficulty_level,
              confidenceScore,
              contentJson,
              sourceChunkIds: item.source_chunk_ids,
              isVerified: item.is_verified,
              updatedAt: now,
            },
          });
      }

      // 4. Restore fsrs_cards
      const cardIds = payload.fsrs_cards.map((c) => c.id);
      const existingCards = cardIds.length
        ? await tx
            .select({ id: fsrsCards.id, userId: fsrsCards.userId })
            .from(fsrsCards)
            .where(inArray(fsrsCards.id, cardIds))
        : [];
      const cardIdMap = buildIdMap(cardIds, existingCards, userId, "fsrs_cards");

      const userOwnedCards = await tx
        .select({ id: fsrsCards.id, studyItemId: fsrsCards.studyItemId })
        .from(fsrsCards)
        .where(eq(fsrsCards.userId, userId));
      const validCardIds = new Set<string>(userOwnedCards.map((c) => c.id));
      const cardByStudyItemId = new Map<string, string>(
        userOwnedCards.map((c) => [c.studyItemId, c.id])
      );

      for (const card of payload.fsrs_cards) {
        const resolvedItemId =
          itemIdMap.get(card.study_item_id) ?? card.study_item_id;
        if (!validItemIds.has(resolvedItemId)) {
          throw new AppError(
            "VALIDATION_ERROR",
            `Thẻ FSRS "${card.id}" tham chiếu câu hỏi không tồn tại.`,
            400
          );
        }

        const existingCardForItem = cardByStudyItemId.get(resolvedItemId);
        const targetCardId =
          existingCardForItem ?? cardIdMap.get(card.id) ?? card.id;
        cardIdMap.set(card.id, targetCardId);
        validCardIds.add(targetCardId);
        cardByStudyItemId.set(resolvedItemId, targetCardId);

        const dueDate = toDate(card.due, now);
        const lastReviewDate = card.last_review
          ? toDate(card.last_review, now)
          : null;

        await tx
          .insert(fsrsCards)
          .values({
            id: targetCardId,
            userId,
            studyItemId: resolvedItemId,
            state: card.state,
            due: dueDate,
            stability: card.stability,
            difficulty: card.difficulty,
            elapsedDays: card.elapsed_days,
            scheduledDays: card.scheduled_days,
            reps: card.reps,
            lapses: card.lapses,
            consecutiveAgain: card.consecutive_again,
            lastReview: lastReviewDate,
            createdAt: toDate(card.created_at, now),
            updatedAt: toDate(card.updated_at, now),
          })
          .onDuplicateKeyUpdate({
            set: {
              userId,
              state: card.state,
              due: dueDate,
              stability: card.stability,
              difficulty: card.difficulty,
              elapsedDays: card.elapsed_days,
              scheduledDays: card.scheduled_days,
              reps: card.reps,
              lapses: card.lapses,
              consecutiveAgain: card.consecutive_again,
              lastReview: lastReviewDate,
              updatedAt: now,
            },
          });
      }

      // 5. Restore review_logs
      const logIds = payload.review_logs.map((l) => l.id);
      const existingLogs = logIds.length
        ? await tx
            .select({ id: reviewLogs.id, userId: reviewLogs.userId })
            .from(reviewLogs)
            .where(inArray(reviewLogs.id, logIds))
        : [];
      const logIdMap = buildIdMap(logIds, existingLogs, userId, "review_logs");

      for (const log of payload.review_logs) {
        const resolvedCardId = cardIdMap.get(log.card_id) ?? log.card_id;
        if (!validCardIds.has(resolvedCardId)) {
          throw new AppError(
            "VALIDATION_ERROR",
            `Nhật ký ôn tập "${log.id}" tham chiếu thẻ FSRS không tồn tại.`,
            400
          );
        }

        const targetLogId = logIdMap.get(log.id) ?? log.id;
        const aiFeedback =
          log.ai_feedback_json as unknown as AiFeedbackJson | null;

        await tx
          .insert(reviewLogs)
          .values({
            id: targetLogId,
            cardId: resolvedCardId,
            userId,
            rating: log.rating,
            stateBefore: log.state_before,
            elapsedDays: log.elapsed_days,
            scheduledDays: log.scheduled_days,
            durationMs: log.duration_ms,
            feynmanExplanation: log.feynman_explanation,
            aiFeedbackJson: aiFeedback,
            reviewedAt: toDate(log.reviewed_at, now),
          })
          .onDuplicateKeyUpdate({
            set: {
              userId,
              cardId: resolvedCardId,
              rating: log.rating,
              stateBefore: log.state_before,
              elapsedDays: log.elapsed_days,
              scheduledDays: log.scheduled_days,
              durationMs: log.duration_ms,
              feynmanExplanation: log.feynman_explanation,
              aiFeedbackJson: aiFeedback,
            },
          });
      }

      // 6. Restore exam_attempts
      const attemptIds = payload.exam_attempts.map((a) => a.id);
      const existingAttempts = attemptIds.length
        ? await tx
            .select({ id: examAttempts.id, userId: examAttempts.userId })
            .from(examAttempts)
            .where(inArray(examAttempts.id, attemptIds))
        : [];
      const attemptIdMap = buildIdMap(
        attemptIds,
        existingAttempts,
        userId,
        "exam_attempts"
      );

      for (const attempt of payload.exam_attempts) {
        const resolvedSubjectId =
          subjectIdMap.get(attempt.subject_id) ?? attempt.subject_id;
        if (!validSubjectIds.has(resolvedSubjectId)) {
          throw new AppError(
            "VALIDATION_ERROR",
            `Lịch sử bài thi "${attempt.id}" tham chiếu môn học không tồn tại.`,
            400
          );
        }

        const targetAttemptId = attemptIdMap.get(attempt.id) ?? attempt.id;
        const mappedItemIds = attempt.item_ids.map(
          (id) => itemIdMap.get(id) ?? id
        );
        const formattedScore =
          attempt.score !== null && attempt.score !== undefined
            ? toFixedDecimal(attempt.score, 2, "0.00")
            : null;
        const startedAt = toDate(attempt.started_at, now);
        const completedAt = attempt.completed_at
          ? toDate(attempt.completed_at, now)
          : null;

        await tx
          .insert(examAttempts)
          .values({
            id: targetAttemptId,
            userId,
            subjectId: resolvedSubjectId,
            mode: attempt.mode,
            configJson: attempt.config_json,
            itemIds: mappedItemIds,
            answersJson: attempt.answers_json,
            score: formattedScore,
            correctCount: attempt.correct_count,
            totalCount: attempt.total_count,
            timeSpentSec: attempt.time_spent_sec,
            startedAt,
            completedAt,
          })
          .onDuplicateKeyUpdate({
            set: {
              userId,
              subjectId: resolvedSubjectId,
              mode: attempt.mode,
              configJson: attempt.config_json,
              itemIds: mappedItemIds,
              answersJson: attempt.answers_json,
              score: formattedScore,
              correctCount: attempt.correct_count,
              totalCount: attempt.total_count,
              timeSpentSec: attempt.time_spent_sec,
              completedAt,
            },
          });
      }

      return {
        restored_subjects: payload.subjects.length,
        restored_documents: payload.documents.length,
        restored_items: payload.study_items.length,
        restored_cards: payload.fsrs_cards.length,
        restored_logs: payload.review_logs.length,
        restored_attempts: payload.exam_attempts.length,
      };
    });

    return ok(result);
  } catch (error) {
    return handleApiError(error);
  }
}
