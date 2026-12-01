import { NextResponse } from "next/server";
import { asc, eq } from "drizzle-orm";
import { handleApiError } from "@/lib/api-response";
import { requireSession } from "@/lib/auth/session";
import { appDb } from "@/lib/db";
import {
  documents,
  examAttempts,
  fsrsCards,
  reviewLogs,
  studyItems,
  subjects,
} from "@/lib/db/schema";

function getBackupDateSuffix(): string {
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Ho_Chi_Minh",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  return formatter.format(new Date());
}

export async function GET() {
  try {
    const session = await requireSession();
    const userId = session.user.id;

    const [
      subjectRows,
      documentRows,
      studyItemRows,
      fsrsCardRows,
      reviewLogRows,
      examAttemptRows,
    ] = await Promise.all([
      appDb
        .select()
        .from(subjects)
        .where(eq(subjects.userId, userId))
        .orderBy(asc(subjects.createdAt)),
      appDb
        .select({
          id: documents.id,
          subjectId: documents.subjectId,
          title: documents.title,
          sourceType: documents.sourceType,
          storageKey: documents.storageKey,
          externalId: documents.externalId,
          contentHash: documents.contentHash,
          parseStatus: documents.parseStatus,
          totalPages: documents.totalPages,
          processedPages: documents.processedPages,
          rawMarkdown: documents.rawMarkdown,
          errorMessage: documents.errorMessage,
          createdAt: documents.createdAt,
          updatedAt: documents.updatedAt,
        })
        .from(documents)
        .where(eq(documents.userId, userId))
        .orderBy(asc(documents.createdAt)),
      appDb
        .select()
        .from(studyItems)
        .where(eq(studyItems.userId, userId))
        .orderBy(asc(studyItems.createdAt)),
      appDb
        .select()
        .from(fsrsCards)
        .where(eq(fsrsCards.userId, userId))
        .orderBy(asc(fsrsCards.createdAt)),
      appDb
        .select()
        .from(reviewLogs)
        .where(eq(reviewLogs.userId, userId))
        .orderBy(asc(reviewLogs.reviewedAt)),
      appDb
        .select()
        .from(examAttempts)
        .where(eq(examAttempts.userId, userId))
        .orderBy(asc(examAttempts.startedAt)),
    ]);

    const payload = {
      version: "1.0",
      exported_at: new Date().toISOString(),
      subjects: subjectRows.map((row) => ({
        id: row.id,
        name: row.name,
        code: row.code,
        exam_date: row.examDate,
        buffer_days: row.bufferDays,
        severity_weight: row.severityWeight,
        daily_unit_minutes: row.dailyUnitMinutes,
        target_retention: row.targetRetention,
        mastery_score: row.masteryScore,
        color: row.color,
        created_at: row.createdAt.toISOString(),
        updated_at: row.updatedAt.toISOString(),
      })),
      documents: documentRows.map((row) => ({
        id: row.id,
        subject_id: row.subjectId,
        title: row.title,
        source_type: row.sourceType,
        storage_key: row.storageKey,
        external_id: row.externalId,
        content_hash: row.contentHash,
        parse_status: row.parseStatus,
        total_pages: row.totalPages,
        processed_pages: row.processedPages,
        raw_markdown: row.rawMarkdown,
        error_message: row.errorMessage,
        created_at: row.createdAt.toISOString(),
        updated_at: row.updatedAt.toISOString(),
      })),
      study_items: studyItemRows.map((row) => ({
        id: row.id,
        subject_id: row.subjectId,
        document_id: row.documentId,
        item_type: row.itemType,
        topic_tag: row.topicTag,
        taxonomy_tag: row.taxonomyTag,
        difficulty_level: row.difficultyLevel,
        confidence_score: row.confidenceScore,
        content_json: row.contentJson,
        source_chunk_ids: row.sourceChunkIds,
        is_verified: row.isVerified,
        created_at: row.createdAt.toISOString(),
        updated_at: row.updatedAt.toISOString(),
      })),
      fsrs_cards: fsrsCardRows.map((row) => ({
        id: row.id,
        study_item_id: row.studyItemId,
        state: row.state,
        due: row.due.toISOString(),
        stability: row.stability,
        difficulty: row.difficulty,
        elapsed_days: row.elapsedDays,
        scheduled_days: row.scheduledDays,
        reps: row.reps,
        lapses: row.lapses,
        consecutive_again: row.consecutiveAgain,
        last_review: row.lastReview ? row.lastReview.toISOString() : null,
        created_at: row.createdAt.toISOString(),
        updated_at: row.updatedAt.toISOString(),
      })),
      review_logs: reviewLogRows.map((row) => ({
        id: row.id,
        card_id: row.cardId,
        rating: row.rating,
        state_before: row.stateBefore,
        elapsed_days: row.elapsedDays,
        scheduled_days: row.scheduledDays,
        duration_ms: row.durationMs,
        feynman_explanation: row.feynmanExplanation,
        ai_feedback_json: row.aiFeedbackJson,
        reviewed_at: row.reviewedAt.toISOString(),
      })),
      exam_attempts: examAttemptRows.map((row) => ({
        id: row.id,
        subject_id: row.subjectId,
        mode: row.mode,
        config_json: row.configJson,
        item_ids: row.itemIds,
        answers_json: row.answersJson,
        score: row.score,
        correct_count: row.correctCount,
        total_count: row.totalCount,
        time_spent_sec: row.timeSpentSec,
        started_at: row.startedAt.toISOString(),
        completed_at: row.completedAt ? row.completedAt.toISOString() : null,
      })),
    };

    const filename = `kpractice-backup-${getBackupDateSuffix()}.json`;
    return new NextResponse(JSON.stringify(payload, null, 2), {
      status: 200,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": `attachment; filename="${filename}"`,
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}
