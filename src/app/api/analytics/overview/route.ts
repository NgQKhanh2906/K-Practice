import { desc, eq } from "drizzle-orm";
import { handleApiError, ok } from "@/lib/api-response";
import { computeAnalyticsSummary } from "@/lib/analytics/overview";
import { requireSession } from "@/lib/auth/session";
import { appDb } from "@/lib/db";
import {
  examAttempts,
  fsrsCards,
  reviewLogs,
  studyItems,
  subjects,
} from "@/lib/db/schema";

export async function GET() {
  try {
    const session = await requireSession();
    const userId = session.user.id;
    const now = new Date();

    const [subjectRows, itemRows, cardRows, logRows, attemptRows] =
      await Promise.all([
        appDb
          .select({
            id: subjects.id,
            name: subjects.name,
            color: subjects.color,
            code: subjects.code,
            examDate: subjects.examDate,
            masteryScore: subjects.masteryScore,
          })
          .from(subjects)
          .where(eq(subjects.userId, userId)),
        appDb
          .select({
            id: studyItems.id,
            subjectId: studyItems.subjectId,
            itemType: studyItems.itemType,
            topicTag: studyItems.topicTag,
            taxonomyTag: studyItems.taxonomyTag,
            isVerified: studyItems.isVerified,
          })
          .from(studyItems)
          .where(eq(studyItems.userId, userId)),
        appDb
          .select({
            id: fsrsCards.id,
            studyItemId: fsrsCards.studyItemId,
            state: fsrsCards.state,
            due: fsrsCards.due,
            lapses: fsrsCards.lapses,
            consecutiveAgain: fsrsCards.consecutiveAgain,
          })
          .from(fsrsCards)
          .where(eq(fsrsCards.userId, userId)),
        appDb
          .select({
            id: reviewLogs.id,
            cardId: reviewLogs.cardId,
            rating: reviewLogs.rating,
            reviewedAt: reviewLogs.reviewedAt,
            durationMs: reviewLogs.durationMs,
          })
          .from(reviewLogs)
          .where(eq(reviewLogs.userId, userId)),
        appDb
          .select({
            id: examAttempts.id,
            subjectId: examAttempts.subjectId,
            mode: examAttempts.mode,
            score: examAttempts.score,
            correctCount: examAttempts.correctCount,
            totalCount: examAttempts.totalCount,
            timeSpentSec: examAttempts.timeSpentSec,
            startedAt: examAttempts.startedAt,
            completedAt: examAttempts.completedAt,
          })
          .from(examAttempts)
          .where(eq(examAttempts.userId, userId))
          .orderBy(desc(examAttempts.startedAt))
          .limit(30),
      ]);

    const summary = computeAnalyticsSummary({
      subjects: subjectRows,
      items: itemRows,
      cards: cardRows,
      logs: logRows,
      attempts: attemptRows,
      now,
    });

    return ok(summary);
  } catch (error) {
    return handleApiError(error);
  }
}
