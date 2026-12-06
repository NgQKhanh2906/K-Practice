import crypto from "node:crypto";
import { and, eq, inArray } from "drizzle-orm";
import type { NextRequest } from "next/server";
import { z } from "zod";
import { AppError, handleApiError, ok } from "@/lib/api-response";
import { requireSession } from "@/lib/auth/session";
import {
  ensureUserFsrsCards,
  getEffectiveSubjectForUser,
  visibleStudyItemsWhere,
} from "@/lib/catalog/shared-catalog";
import { appDb } from "@/lib/db";
import {
  examAttempts,
  fsrsCards,
  studyItems,
  subjects,
  type McqContent,
} from "@/lib/db/schema";
import {
  applyFeynmanUnlocksToPartialChecked,
  findFeynmanUnlockedCardIds,
} from "@/lib/quiz/attempt-loader";
import { resolveDisplayedCorrectIndex } from "@/lib/quiz/cbt-helpers";

const generateQuizSchema = z.object({
  subject_id: z.string().min(1, "Vui lòng chọn môn học."),
  mode: z.enum(["chapter", "mock", "weakness", "interleaved"]),
  question_count: z.number().int().min(1).max(10000),
  topic_tags: z.array(z.string().min(1)).optional(),
  time_limit_sec: z.number().int().min(60).max(14400).nullable().optional(),
  shuffle_options: z.boolean().optional().default(true),
});

interface QuizConfigPayload {
  topic_tags: string[];
  shuffle_options: boolean;
  time_limit_sec: number | null;
  question_count: number;
  permutations: Record<string, number[]>;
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

function fisherYatesShuffle<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = crypto.randomInt(0, i + 1);
    const temp = copy[i];
    copy[i] = copy[j];
    copy[j] = temp;
  }
  return copy;
}

function buildOptionPermutation(length: number, shouldShuffle: boolean): number[] {
  const indices = Array.from({ length }, (_, idx) => idx);
  return shouldShuffle ? fisherYatesShuffle(indices) : indices;
}

function selectInterleavedItems<T extends { id: string; topicTag: string }>(
  candidates: T[],
  count: number
): T[] {
  const byTopic = new Map<string, T[]>();
  for (const item of fisherYatesShuffle(candidates)) {
    const list = byTopic.get(item.topicTag) ?? [];
    list.push(item);
    byTopic.set(item.topicTag, list);
  }

  const topicKeys = fisherYatesShuffle(Array.from(byTopic.keys()));
  const selected: T[] = [];
  let round = 0;

  while (selected.length < count) {
    let addedInRound = false;
    for (const topic of topicKeys) {
      const bucket = byTopic.get(topic);
      if (bucket && round < bucket.length) {
        selected.push(bucket[round]);
        addedInRound = true;
        if (selected.length >= count) break;
      }
    }
    if (!addedInRound) break;
    round += 1;
  }

  // Shuffle while avoiding consecutive items from the same topic when possible
  const shuffled = fisherYatesShuffle(selected);
  for (let i = 1; i < shuffled.length; i++) {
    if (shuffled[i].topicTag === shuffled[i - 1].topicTag) {
      const swapIdx = shuffled.findIndex(
        (cand, idx) =>
          idx > i && cand.topicTag !== shuffled[i - 1].topicTag
      );
      if (swapIdx !== -1) {
        const tmp = shuffled[i];
        shuffled[i] = shuffled[swapIdx];
        shuffled[swapIdx] = tmp;
      }
    }
  }

  return shuffled;
}

function requiresFeynmanOnWrong(card?: {
  state: "new" | "learning" | "review" | "relearning";
  lapses: number;
  consecutiveAgain: number;
}): boolean {
  if (!card) return false;
  return (
    card.lapses >= 2 ||
    card.consecutiveAgain >= 1 ||
    (card.state === "review" && card.lapses >= 1)
  );
}

export async function POST(request: NextRequest) {
  try {
    const session = await requireSession();
    const userId = session.user.id;
    const rawBody: unknown = await request.json();
    const parsed = generateQuizSchema.parse(rawBody);

    const [subject] = await Promise.all([
      getEffectiveSubjectForUser(userId, parsed.subject_id),
      ensureUserFsrsCards(userId),
    ]);
    if (!subject) {
      throw new AppError("NOT_FOUND", "Không tìm thấy môn học.", 404);
    }

    const requestedTopics = Array.from(
      new Set((parsed.topic_tags ?? []).map((t) => t.trim()).filter(Boolean))
    );

    if (
      parsed.mode === "interleaved" &&
      requestedTopics.length > 0 &&
      requestedTopics.length < 2
    ) {
      throw new AppError(
        "VALIDATION_ERROR",
        "Chế độ Interleaved CBT bắt buộc chọn tối thiểu 2 chủ đề khác nhau.",
        400
      );
    }

    const conditions = [
      visibleStudyItemsWhere(userId),
      eq(studyItems.subjectId, parsed.subject_id),
      eq(studyItems.itemType, "mcq"),
      eq(studyItems.isVerified, true),
    ];

    if (requestedTopics.length > 0) {
      conditions.push(inArray(studyItems.topicTag, requestedTopics));
    }

    const rows = await appDb
      .select({
        id: studyItems.id,
        topicTag: studyItems.topicTag,
        contentJson: studyItems.contentJson,
        cardId: fsrsCards.id,
        cardState: fsrsCards.state,
        cardDue: fsrsCards.due,
        cardLapses: fsrsCards.lapses,
        cardConsecutiveAgain: fsrsCards.consecutiveAgain,
      })
      .from(studyItems)
      .leftJoin(
        fsrsCards,
        and(
          eq(fsrsCards.studyItemId, studyItems.id),
          eq(fsrsCards.userId, userId)
        )
      )
      .where(and(...conditions));

    if (rows.length === 0) {
      throw new AppError(
        "VALIDATION_ERROR",
        "Chưa có câu hỏi trắc nghiệm nào đã duyệt phù hợp với bộ lọc đã chọn.",
        400
      );
    }

    let selectedRows = rows;

    if (parsed.mode === "interleaved") {
      const distinctCandidateTopics = new Set(rows.map((r) => r.topicTag));
      if (distinctCandidateTopics.size < 2) {
        throw new AppError(
          "VALIDATION_ERROR",
          "Chế độ Interleaved CBT yêu cầu tối thiểu 2 chủ đề khác nhau trong môn học đã chọn.",
          400
        );
      }
      if (parsed.question_count < 2) {
        throw new AppError(
          "VALIDATION_ERROR",
          "Đề Interleaved CBT phải có tối thiểu 2 câu hỏi để trộn đa chương.",
          400
        );
      }
      selectedRows = selectInterleavedItems(rows, parsed.question_count);
      const selectedTopics = new Set(selectedRows.map((r) => r.topicTag));
      if (selectedTopics.size < 2) {
        throw new AppError(
          "VALIDATION_ERROR",
          "Không đủ câu hỏi thuộc ít nhất 2 chủ đề khác nhau để tạo đề Interleaved CBT.",
          400
        );
      }
    } else if (parsed.mode === "weakness") {
      const shuffled = fisherYatesShuffle(rows);
      shuffled.sort((a, b) => {
        const lapsesDiff = (b.cardLapses ?? 0) - (a.cardLapses ?? 0);
        if (lapsesDiff !== 0) return lapsesDiff;
        const consecDiff =
          (b.cardConsecutiveAgain ?? 0) - (a.cardConsecutiveAgain ?? 0);
        if (consecDiff !== 0) return consecDiff;
        const aDue = a.cardDue ? a.cardDue.getTime() : 0;
        const bDue = b.cardDue ? b.cardDue.getTime() : 0;
        return aDue - bDue;
      });
      selectedRows = shuffled.slice(0, parsed.question_count);
    } else if (parsed.mode === "mock") {
      selectedRows = fisherYatesShuffle(rows).slice(0, parsed.question_count);
    } else {
      // chapter mode
      selectedRows = fisherYatesShuffle(rows).slice(0, parsed.question_count);
    }

    const permutations: Record<string, number[]> = {};
    const questions = selectedRows.map((row) => {
      const content = row.contentJson as McqContent;
      const rawOptions = Array.isArray(content.options) ? content.options : [];
      const perm = buildOptionPermutation(
        rawOptions.length,
        parsed.shuffle_options
      );
      permutations[row.id] = perm;
      const shuffledOptions = perm.map((origIdx) => rawOptions[origIdx] ?? "");

      return {
        study_item_id: row.id,
        topic_tag: row.topicTag,
        question_markdown: content.question_markdown,
        options: shuffledOptions,
        option_permutation: perm,
        requires_feynman_on_wrong: row.cardId
          ? requiresFeynmanOnWrong({
              state: row.cardState ?? "new",
              lapses: row.cardLapses ?? 0,
              consecutiveAgain: row.cardConsecutiveAgain ?? 0,
            })
          : false,
      };
    });

    const defaultTimeLimit =
      parsed.mode === "mock" || parsed.mode === "interleaved"
        ? questions.length * 60
        : null;
    const effectiveTimeLimitSec =
      parsed.time_limit_sec !== undefined
        ? parsed.time_limit_sec
        : defaultTimeLimit;

    const attemptId = crypto.randomUUID();
    const now = new Date();
    const configPayload: QuizConfigPayload = {
      topic_tags: requestedTopics,
      shuffle_options: parsed.shuffle_options,
      time_limit_sec: effectiveTimeLimitSec,
      question_count: questions.length,
      permutations,
    };

    await appDb.insert(examAttempts).values({
      id: attemptId,
      userId,
      subjectId: parsed.subject_id,
      mode: parsed.mode,
      configJson: configPayload as unknown as Record<string, unknown>,
      itemIds: questions.map((q) => q.study_item_id),
      answersJson: null,
      score: null,
      correctCount: 0,
      totalCount: questions.length,
      timeSpentSec: 0,
      startedAt: now,
      completedAt: null,
    });

    return ok(
      {
        attempt_id: attemptId,
        mode: parsed.mode,
        time_limit_sec: effectiveTimeLimitSec,
        questions,
      },
      undefined,
      201
    );
  } catch (error) {
    return handleApiError(error);
  }
}

export async function GET(request: NextRequest) {
  try {
    const session = await requireSession();
    const userId = session.user.id;
    const attemptId = request.nextUrl.searchParams.get("attempt_id")?.trim();

    if (!attemptId) {
      throw new AppError(
        "VALIDATION_ERROR",
        "Thiếu tham số attempt_id.",
        400
      );
    }

    const attemptRows = await appDb
      .select({
        attempt: examAttempts,
        subjectName: subjects.name,
        subjectColor: subjects.color,
      })
      .from(examAttempts)
      .innerJoin(subjects, eq(examAttempts.subjectId, subjects.id))
      .where(
        and(eq(examAttempts.id, attemptId), eq(examAttempts.userId, userId))
      )
      .limit(1);

    const found = attemptRows[0];
    if (!found) {
      throw new AppError("NOT_FOUND", "Không tìm thấy phiên thi.", 404);
    }

    const { attempt } = found;
    const itemIds = Array.isArray(attempt.itemIds) ? attempt.itemIds : [];
    const config = (attempt.configJson ?? {}) as Partial<QuizConfigPayload>;
    const permutations = config.permutations ?? {};

    const itemRows =
      itemIds.length > 0
        ? await appDb
            .select({
              id: studyItems.id,
              topicTag: studyItems.topicTag,
              contentJson: studyItems.contentJson,
              cardId: fsrsCards.id,
              cardState: fsrsCards.state,
              cardLapses: fsrsCards.lapses,
              cardConsecutiveAgain: fsrsCards.consecutiveAgain,
            })
            .from(studyItems)
            .leftJoin(
              fsrsCards,
              and(
                eq(fsrsCards.studyItemId, studyItems.id),
                eq(fsrsCards.userId, userId)
              )
            )
            .where(
              and(
                visibleStudyItemsWhere(userId),
                inArray(studyItems.id, itemIds)
              )
            )
        : [];

    const itemMap = new Map(itemRows.map((row) => [row.id, row]));

    const questions = itemIds
      .map((itemId) => {
        const row = itemMap.get(itemId);
        if (!row) return null;
        const content = row.contentJson as McqContent;
        const rawOptions = Array.isArray(content.options)
          ? content.options
          : [];
        const perm =
          permutations[itemId] ??
          Array.from({ length: rawOptions.length }, (_, idx) => idx);
        const shuffledOptions = perm.map((origIdx) => rawOptions[origIdx] ?? "");

        return {
          study_item_id: row.id,
          topic_tag: row.topicTag,
          question_markdown: content.question_markdown,
          options: shuffledOptions,
          option_permutation: perm,
          requires_feynman_on_wrong: row.cardId
            ? requiresFeynmanOnWrong({
                state: row.cardState ?? "new",
                lapses: row.cardLapses ?? 0,
                consecutiveAgain: row.cardConsecutiveAgain ?? 0,
              })
            : false,
        };
      })
      .filter((q): q is NonNullable<typeof q> => q !== null);

    const answersPayload = (attempt.answersJson ??
      null) as StoredAnswersPayload | null;

    let completedResults: Array<{
      study_item_id: string;
      selected_index: number | null;
      flagged: boolean;
      is_correct: boolean;
      correct_index: number | null;
      explanation: string | null;
      feynman_locked: boolean;
    }> | null = null;

    let hydratedPartialChecked = answersPayload?.partial_checked ?? null;
    const cardIds = itemRows
      .map((r) => r.cardId)
      .filter((id): id is string => Boolean(id));

    const needsFeynmanHydration =
      Boolean(attempt.completedAt && answersPayload?.items) ||
      Boolean(!attempt.completedAt && hydratedPartialChecked);

    const unlockedCardIds = needsFeynmanHydration
      ? await findFeynmanUnlockedCardIds({
          userId,
          cardIds,
          sinceDate: attempt.startedAt,
        })
      : new Set<string>();

    if (attempt.completedAt && answersPayload?.items) {
      completedResults = answersPayload.items.map((ans) => {
        const row = itemMap.get(ans.study_item_id);
        const content = row?.contentJson as McqContent | undefined;
        const perm =
          permutations[ans.study_item_id] ??
          Array.from(
            { length: content?.options?.length ?? 4 },
            (_, idx) => idx
          );
        const isUnlockedByFeynman = row?.cardId
          ? unlockedCardIds.has(row.cardId)
          : false;
        const stillLocked = ans.feynman_locked && !isUnlockedByFeynman;
        const correctDisplayIdx =
          content !== undefined
            ? resolveDisplayedCorrectIndex(content.correct_answer, perm)
            : null;

        return {
          study_item_id: ans.study_item_id,
          selected_index: ans.selected_index,
          flagged: ans.flagged,
          is_correct: ans.is_correct,
          correct_index: stillLocked ? null : correctDisplayIdx,
          explanation: stillLocked ? null : (content?.explanation ?? null),
          feynman_locked: stillLocked,
        };
      });
    } else if (!attempt.completedAt && hydratedPartialChecked) {
      hydratedPartialChecked = applyFeynmanUnlocksToPartialChecked({
        partialChecked: hydratedPartialChecked,
        itemMap,
        permutations,
        unlockedCardIds,
      });
    }

    return ok({
      attempt_id: attempt.id,
      subject_id: attempt.subjectId,
      subject_name: found.subjectName,
      subject_color: found.subjectColor,
      mode: attempt.mode,
      time_limit_sec: config.time_limit_sec ?? null,
      started_at: attempt.startedAt.toISOString(),
      completed_at: attempt.completedAt
        ? attempt.completedAt.toISOString()
        : null,
      score: attempt.score !== null ? Number(attempt.score) : null,
      correct_count: attempt.correctCount,
      total_count: attempt.totalCount,
      time_spent_sec: attempt.timeSpentSec,
      questions,
      partial_checked: hydratedPartialChecked,
      results: completedResults,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
