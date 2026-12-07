import Link from "next/link";
import { redirect } from "next/navigation";
import { and, eq, inArray } from "drizzle-orm";
import { ArrowLeft } from "lucide-react";
import {
  CbtExamWorkspace,
  type CbtPartialCheckedEntry,
  type CbtQuestionItem,
  type CbtQuestionResult,
  type QuizMode,
} from "@/components/quiz/cbt-exam-workspace";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { getServerSession } from "@/lib/auth/session";
import {
  ensureSharedCatalogReady,
  visibleStudyItemsWhere,
  visibleSubjectsWhere,
} from "@/lib/catalog/shared-catalog";
import { appDb } from "@/lib/db";
import {
  examAttempts,
  fsrsCards,
  studyItems,
  subjects,
  users,
  type McqContent,
} from "@/lib/db/schema";
import {
  applyFeynmanUnlocksToPartialChecked,
  findFeynmanUnlockedCardIds,
} from "@/lib/quiz/attempt-loader";
import { resolveDisplayedCorrectIndex } from "@/lib/quiz/cbt-helpers";

export const dynamic = "force-dynamic";

interface SessionPageProps {
  params: Promise<{ id: string }>;
}

interface QuizConfigPayload {
  time_limit_sec?: number | null;
  permutations?: Record<string, number[]>;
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
  partial_checked?: Record<string, CbtPartialCheckedEntry>;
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

async function loadSessionData(attemptId: string, userId: string) {
  await ensureSharedCatalogReady();

  const attemptRows = await appDb
    .select({
      attempt: examAttempts,
      subjectName: subjects.name,
      subjectColor: subjects.color,
    })
    .from(examAttempts)
    .innerJoin(subjects, eq(examAttempts.subjectId, subjects.id))
    .where(
      and(
        eq(examAttempts.id, attemptId),
        eq(examAttempts.userId, userId),
        visibleSubjectsWhere(userId)
      )
    )
    .limit(1);

  const found = attemptRows[0];
  if (!found) {
    return null;
  }

  const { attempt, subjectName, subjectColor } = found;
  const itemIds = Array.isArray(attempt.itemIds) ? attempt.itemIds : [];
  const config = (attempt.configJson ?? {}) as QuizConfigPayload;
  const permutations = config.permutations ?? {};

  const [itemRows, userRows] = await Promise.all([
    itemIds.length > 0
      ? appDb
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
      : Promise.resolve([]),
    appDb
      .select({ feynmanGateEnabled: users.feynmanGateEnabled })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1),
  ]);

  const feynmanGateEnabled = Boolean(userRows[0]?.feynmanGateEnabled);

  const itemMap = new Map(itemRows.map((r) => [r.id, r]));

  const questions: CbtQuestionItem[] = itemIds
    .map((itemId) => {
      const row = itemMap.get(itemId);
      if (!row) return null;
      const content = row.contentJson as McqContent;
      const rawOptions = Array.isArray(content.options) ? content.options : [];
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
    .filter((q): q is CbtQuestionItem => q !== null);

  const answersPayload = (attempt.answersJson ??
    null) as StoredAnswersPayload | null;

  let initialResults: CbtQuestionResult[] | null = null;
  let initialPartialChecked = answersPayload?.partial_checked ?? null;

  const cardIds = itemRows
    .map((r) => r.cardId)
    .filter((cid): cid is string => Boolean(cid));

  const needsFeynmanHydration =
    feynmanGateEnabled &&
    (Boolean(attempt.completedAt && answersPayload?.items) ||
      Boolean(!attempt.completedAt && initialPartialChecked));

  const unlockedCardIds = needsFeynmanHydration
    ? await findFeynmanUnlockedCardIds({
        userId,
        cardIds,
        sinceDate: attempt.startedAt,
      })
    : new Set<string>();

  if (attempt.completedAt && answersPayload?.items) {
    initialResults = answersPayload.items.map((ans) => {
      const row = itemMap.get(ans.study_item_id);
      const content = row?.contentJson as McqContent | undefined;
      const perm =
        permutations[ans.study_item_id] ??
        Array.from({ length: content?.options?.length ?? 4 }, (_, idx) => idx);
      const isUnlockedByFeynman = row?.cardId
        ? unlockedCardIds.has(row.cardId)
        : false;
      const stillLocked =
        feynmanGateEnabled && ans.feynman_locked && !isUnlockedByFeynman;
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
  } else if (!attempt.completedAt && initialPartialChecked) {
    initialPartialChecked = applyFeynmanUnlocksToPartialChecked({
      partialChecked: initialPartialChecked,
      itemMap,
      permutations,
      unlockedCardIds,
      unlockAll: !feynmanGateEnabled,
    });
  }

  const initialTimeSpentSec = attempt.completedAt
    ? attempt.timeSpentSec
    : Math.max(
        0,
        Math.floor((Date.now() - attempt.startedAt.getTime()) / 1000)
      );

  return {
    attemptId: attempt.id,
    subjectName,
    subjectColor,
    mode: attempt.mode as QuizMode,
    timeLimitSec: config.time_limit_sec ?? null,
    questions,
    initialCompleted: Boolean(attempt.completedAt),
    initialScore: attempt.score !== null ? Number(attempt.score) : null,
    initialCorrectCount: attempt.correctCount,
    initialTotalCount: attempt.totalCount,
    initialTimeSpentSec,
    initialResults,
    initialPartialChecked,
    feynmanGateEnabled,
  };
}

export default async function CbtSessionPage({ params }: SessionPageProps) {
  const [session, { id: attemptId }] = await Promise.all([
    getServerSession(),
    params,
  ]);
  if (!session) {
    redirect("/login");
  }
  const userId = session.user.id;

  const data = await loadSessionData(attemptId, userId);
  if (!data) {
    return (
      <div className="mx-auto max-w-2xl p-6">
        <Alert variant="danger">
          <AlertTitle>Không tìm thấy phiên thi</AlertTitle>
          <AlertDescription>
            Phiên thi không tồn tại hoặc không thuộc tài khoản của bạn.
          </AlertDescription>
        </Alert>
        <div className="mt-4">
          <Link
            href="/quiz"
            className="inline-flex h-10 items-center gap-2 rounded-md bg-[var(--brand-primary)] px-4 text-sm font-medium text-white"
          >
            <ArrowLeft className="h-4 w-4" />
            Quay lại Trắc nghiệm & CBT
          </Link>
        </div>
      </div>
    );
  }

  return (
    <CbtExamWorkspace
      attemptId={data.attemptId}
      subjectName={data.subjectName}
      subjectColor={data.subjectColor}
      mode={data.mode}
      timeLimitSec={data.timeLimitSec}
      questions={data.questions}
      initialCompleted={data.initialCompleted}
      initialScore={data.initialScore}
      initialCorrectCount={data.initialCorrectCount}
      initialTotalCount={data.initialTotalCount}
      initialTimeSpentSec={data.initialTimeSpentSec}
      initialResults={data.initialResults}
      initialPartialChecked={data.initialPartialChecked}
      feynmanGateEnabled={data.feynmanGateEnabled}
    />
  );
}
