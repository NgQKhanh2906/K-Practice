import { desc, eq, sql } from "drizzle-orm";
import { handleApiError, ok } from "@/lib/api-response";
import { computeAnalyticsSummary } from "@/lib/analytics/overview";
import { requireSession } from "@/lib/auth/session";
import {
  ensureUserFsrsCards,
  getEffectiveSubjectsForUser,
  visibleStudyItemsWhere,
} from "@/lib/catalog/shared-catalog";
import { appDb } from "@/lib/db";
import {
  examAttempts,
  fsrsCards,
  reviewLogs,
  studyItems,
} from "@/lib/db/schema";

export async function GET() {
  try {
    const session = await requireSession();
    const userId = session.user.id;
    const now = new Date();

    await ensureUserFsrsCards(userId);
    const vnDateExpr = sql<string>`DATE_FORMAT(DATE_ADD(${reviewLogs.reviewedAt}, INTERVAL 7 HOUR), '%Y-%m-%d')`;

    const [
      subjectRows,
      itemRows,
      cardRows,
      logBucketRows,
      totalReviewCountRows,
      attemptRows,
    ] = await Promise.all([
      getEffectiveSubjectsForUser(userId),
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
        .where(visibleStudyItemsWhere(userId)),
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
          vnDate: vnDateExpr,
          cnt: sql<number>`COUNT(*)`,
        })
        .from(reviewLogs)
        .where(eq(reviewLogs.userId, userId))
        .groupBy(vnDateExpr)
        .orderBy(desc(vnDateExpr))
        .limit(400),
      appDb
        .select({ total: sql<number>`COUNT(*)` })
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
      logs: [],
      logBuckets: logBucketRows.map((row) => ({
        vnDate: String(row.vnDate),
        count: Number(row.cnt),
      })),
      totalReviewsCount: Number(totalReviewCountRows[0]?.total ?? 0),
      attempts: attemptRows,
      now,
    });

    return ok(summary);
  } catch (error) {
    return handleApiError(error);
  }
}
