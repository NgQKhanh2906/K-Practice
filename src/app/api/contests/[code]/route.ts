import crypto from "node:crypto";
import { and, asc, desc, eq, inArray } from "drizzle-orm";
import { AppError, handleApiError, ok } from "@/lib/api-response";
import { requireSession } from "@/lib/auth/session";
import { ensureSharedCatalogReady } from "@/lib/catalog/bootstrap";
import { appDb } from "@/lib/db";
import {
  examAttempts,
  mockContestEntries,
  mockContests,
  studyItems,
  subjects,
  users,
  type McqContent,
} from "@/lib/db/schema";

interface RouteContext {
  params: Promise<{ code: string }>;
}

function buildOptionPermutation(length: number, shouldShuffle: boolean): number[] {
  const arr = Array.from({ length }, (_, idx) => idx);
  if (!shouldShuffle) return arr;
  for (let i = arr.length - 1; i > 0; i--) {
    const j = crypto.randomInt(0, i + 1);
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

export async function GET(_request: Request, context: RouteContext) {
  try {
    await ensureSharedCatalogReady();
    const session = await requireSession();
    const userId = session.user.id;
    const { code } = await context.params;
    const normalizedCode = code.trim().toUpperCase();

    const contestRows = await appDb
      .select({
        contest: mockContests,
        subjectName: subjects.name,
        subjectCode: subjects.code,
        creatorName: users.name,
      })
      .from(mockContests)
      .innerJoin(subjects, eq(mockContests.subjectId, subjects.id))
      .innerJoin(users, eq(mockContests.creatorUserId, users.id))
      .where(eq(mockContests.shareCode, normalizedCode))
      .limit(1);

    const found = contestRows[0];
    if (!found) {
      throw new AppError(
        "NOT_FOUND",
        "Không tìm thấy phòng thi thử với mã này.",
        404
      );
    }

    if (!found.contest.isPublic && found.contest.creatorUserId !== userId) {
      throw new AppError(
        "FORBIDDEN",
        "Phòng thi này ở chế độ riêng tư.",
        403
      );
    }

    const entryRows = await appDb
      .select({
        entry: mockContestEntries,
        userName: users.name,
        classCode: users.classCode,
      })
      .from(mockContestEntries)
      .innerJoin(users, eq(mockContestEntries.userId, users.id))
      .where(eq(mockContestEntries.contestId, found.contest.id))
      .orderBy(
        desc(mockContestEntries.score),
        asc(mockContestEntries.timeSpentSec),
        asc(mockContestEntries.submittedAt)
      )
      .limit(100);

    const rankings = entryRows.map((r, idx) => ({
      rank: idx + 1,
      user_id: r.entry.userId,
      is_me: r.entry.userId === userId,
      name: r.userName,
      class_code: r.classCode ?? null,
      score: Number(r.entry.score),
      correct_count: r.entry.correctCount,
      total_count: r.entry.totalCount,
      time_spent_sec: r.entry.timeSpentSec,
      submitted_at: r.entry.submittedAt
        ? r.entry.submittedAt.toISOString()
        : null,
      attempt_id: r.entry.userId === userId ? r.entry.examAttemptId : null,
    }));

    const myEntry = rankings.find((r) => r.is_me) ?? null;

    return ok({
      id: found.contest.id,
      share_code: found.contest.shareCode,
      title: found.contest.title,
      subject_id: found.contest.subjectId,
      subject_name: found.subjectName,
      subject_code: found.subjectCode,
      creator_name: found.creatorName,
      question_count: Array.isArray(found.contest.itemIds)
        ? found.contest.itemIds.length
        : 0,
      duration_mins: found.contest.durationMins,
      shuffle_options: found.contest.shuffleOptions,
      created_at: found.contest.createdAt.toISOString(),
      my_entry: myEntry,
      rankings,
    });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(_request: Request, context: RouteContext) {
  try {
    await ensureSharedCatalogReady();
    const session = await requireSession();
    const userId = session.user.id;
    const { code } = await context.params;
    const normalizedCode = code.trim().toUpperCase();

    const contestRows = await appDb
      .select()
      .from(mockContests)
      .where(eq(mockContests.shareCode, normalizedCode))
      .limit(1);

    const contest = contestRows[0];
    if (!contest) {
      throw new AppError(
        "NOT_FOUND",
        "Không tìm thấy phòng thi thử với mã này.",
        404
      );
    }

    if (!contest.isPublic && contest.creatorUserId !== userId) {
      throw new AppError(
        "FORBIDDEN",
        "Phòng thi này ở chế độ riêng tư.",
        403
      );
    }

    // Check if current user already joined
    const existingEntryRows = await appDb
      .select()
      .from(mockContestEntries)
      .where(
        and(
          eq(mockContestEntries.contestId, contest.id),
          eq(mockContestEntries.userId, userId)
        )
      )
      .limit(1);

    if (existingEntryRows[0]) {
      return ok({
        attempt_id: existingEntryRows[0].examAttemptId,
        already_joined: true,
      });
    }

    const itemIds = Array.isArray(contest.itemIds) ? contest.itemIds : [];
    if (itemIds.length === 0) {
      throw new AppError(
        "VALIDATION_ERROR",
        "Phòng thi không có câu hỏi hợp lệ.",
        400
      );
    }

    const itemRows = await appDb
      .select({
        id: studyItems.id,
        contentJson: studyItems.contentJson,
      })
      .from(studyItems)
      .where(inArray(studyItems.id, itemIds));

    const permutations: Record<string, number[]> = {};
    for (const row of itemRows) {
      const content = row.contentJson as McqContent;
      const optLen = Array.isArray(content.options) ? content.options.length : 4;
      permutations[row.id] = buildOptionPermutation(
        optLen,
        contest.shuffleOptions
      );
    }

    const attemptId = crypto.randomUUID();
    const now = new Date();

    await appDb.transaction(async (tx) => {
      await tx.insert(examAttempts).values({
        id: attemptId,
        userId,
        subjectId: contest.subjectId,
        mode: "mock",
        configJson: {
          contest_id: contest.id,
          contest_code: contest.shareCode,
          shuffle_options: contest.shuffleOptions,
          time_limit_sec: contest.durationMins * 60,
          question_count: itemIds.length,
          permutations,
        },
        itemIds,
        answersJson: null,
        score: null,
        correctCount: 0,
        totalCount: itemIds.length,
        timeSpentSec: 0,
        startedAt: now,
        completedAt: null,
      });

      await tx.insert(mockContestEntries).values({
        id: crypto.randomUUID(),
        contestId: contest.id,
        userId,
        examAttemptId: attemptId,
        score: "0.00",
        correctCount: 0,
        totalCount: itemIds.length,
        timeSpentSec: 0,
        submittedAt: null,
        createdAt: now,
      });
    });

    return ok({ attempt_id: attemptId, already_joined: false }, undefined, 201);
  } catch (error) {
    return handleApiError(error);
  }
}
