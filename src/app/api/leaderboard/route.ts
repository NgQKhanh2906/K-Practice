import { and, desc, eq, gte, isNotNull, lte, sql } from "drizzle-orm";
import type { NextRequest } from "next/server";
import { handleApiError, ok } from "@/lib/api-response";
import { requireSession } from "@/lib/auth/session";
import { ensureSharedCatalogReady } from "@/lib/catalog/bootstrap";
import { appDb } from "@/lib/db";
import {
  examAttempts,
  fsrsCards,
  reviewLogs,
  studyItems,
  users,
} from "@/lib/db/schema";
import {
  resolveLeaderboardPeriodWindow,
  type LeaderboardPeriod,
} from "@/lib/leaderboard/week-range";

export async function GET(request: NextRequest) {
  try {
    await ensureSharedCatalogReady();
    const session = await requireSession();
    const userId = session.user.id;

    const rawPeriod = request.nextUrl.searchParams.get("period") ?? "this_week";
    const period: LeaderboardPeriod =
      rawPeriod === "last_week" || rawPeriod === "all"
        ? rawPeriod
        : "this_week";
    const rawBoard = request.nextUrl.searchParams.get("board") ?? "quiz";
    const board = rawBoard === "sql" ? "sql" : "quiz";

    const window = resolveLeaderboardPeriodWindow(period);

    const meRows = await appDb
      .select({
        classCode: users.classCode,
        leaderboardOptIn: users.leaderboardOptIn,
      })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1);

    const currentUserOptIn = Boolean(meRows[0]?.leaderboardOptIn);
    const currentUserClassCode = meRows[0]?.classCode ?? null;

    if (board === "quiz") {
      const conditions = [
        eq(users.leaderboardOptIn, true),
        isNotNull(examAttempts.completedAt),
      ];
      if (window.start) {
        conditions.push(gte(examAttempts.completedAt, window.start));
      }
      if (window.end) {
        conditions.push(lte(examAttempts.completedAt, window.end));
      }

      const rows = await appDb
        .select({
          userId: users.id,
          name: users.name,
          classCode: users.classCode,
          attemptCount: sql<number>`COUNT(${examAttempts.id})`,
          avgScore: sql<number>`ROUND(AVG(${examAttempts.score}), 2)`,
          totalCorrect: sql<number>`SUM(${examAttempts.correctCount})`,
          points: sql<number>`ROUND(SUM(COALESCE(${examAttempts.score}, 0) * 10 + ${examAttempts.correctCount}), 0)`,
        })
        .from(examAttempts)
        .innerJoin(users, eq(examAttempts.userId, users.id))
        .where(and(...conditions))
        .groupBy(users.id, users.name, users.classCode)
        .orderBy(
          desc(
            sql`ROUND(SUM(COALESCE(${examAttempts.score}, 0) * 10 + ${examAttempts.correctCount}), 0)`
          ),
          desc(sql`AVG(${examAttempts.score})`)
        )
        .limit(50);

      const entries = rows.map((row, idx) => ({
        rank: idx + 1,
        user_id: row.userId,
        is_me: row.userId === userId,
        name: row.name,
        class_code: row.classCode ?? null,
        avg_score: Number(row.avgScore ?? 0),
        attempt_count: Number(row.attemptCount ?? 0),
        total_correct: Number(row.totalCorrect ?? 0),
        points: Number(row.points ?? 0),
      }));

      const myEntry = entries.find((e) => e.is_me) ?? null;

      return ok({
        board: "quiz",
        period,
        period_label: window.label,
        current_user_opt_in: currentUserOptIn,
        current_user_class_code: currentUserClassCode,
        my_rank: myEntry?.rank ?? null,
        entries,
      });
    }

    // SQL board: counts accepted SQL reviews & mastered SQL cards
    const sqlConditions = [
      eq(users.leaderboardOptIn, true),
      eq(studyItems.itemType, "sql"),
      gte(reviewLogs.rating, 3),
    ];
    if (window.start) {
      sqlConditions.push(gte(reviewLogs.reviewedAt, window.start));
    }
    if (window.end) {
      sqlConditions.push(lte(reviewLogs.reviewedAt, window.end));
    }

    const sqlRows = await appDb
      .select({
        userId: users.id,
        name: users.name,
        classCode: users.classCode,
        acProblems: sql<number>`COUNT(DISTINCT ${fsrsCards.studyItemId})`,
        acSubmissions: sql<number>`COUNT(${reviewLogs.id})`,
      })
      .from(reviewLogs)
      .innerJoin(users, eq(reviewLogs.userId, users.id))
      .innerJoin(fsrsCards, eq(reviewLogs.cardId, fsrsCards.id))
      .innerJoin(studyItems, eq(fsrsCards.studyItemId, studyItems.id))
      .where(and(...sqlConditions))
      .groupBy(users.id, users.name, users.classCode)
      .orderBy(
        desc(sql`COUNT(DISTINCT ${fsrsCards.studyItemId})`),
        desc(sql`COUNT(${reviewLogs.id})`)
      )
      .limit(50);

    const entries = sqlRows.map((row, idx) => ({
      rank: idx + 1,
      user_id: row.userId,
      is_me: row.userId === userId,
      name: row.name,
      class_code: row.classCode ?? null,
      ac_problems: Number(row.acProblems ?? 0),
      ac_submissions: Number(row.acSubmissions ?? 0),
      points: Number(row.acProblems ?? 0) * 100 + Number(row.acSubmissions ?? 0) * 10,
    }));

    const myEntry = entries.find((e) => e.is_me) ?? null;

    return ok({
      board: "sql",
      period,
      period_label: window.label,
      current_user_opt_in: currentUserOptIn,
      current_user_class_code: currentUserClassCode,
      my_rank: myEntry?.rank ?? null,
      entries,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
