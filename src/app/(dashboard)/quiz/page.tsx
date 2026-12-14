import Link from "next/link";
import { redirect } from "next/navigation";
import { and, desc, eq, sql } from "drizzle-orm";
import { FileQuestion, Shuffle } from "lucide-react";
import {
  QuizStudioTabs,
  type BuilderSubjectOption,
} from "@/components/quiz/exam-builder-form";
import {
  QuizBankBrowser,
  type QuizBankItem,
} from "@/components/quiz/quiz-bank-browser";
import { EmptyState } from "@/components/shared/empty-state";
import { getServerSession } from "@/lib/auth/session";
import {
  ensureUserFsrsCards,
  getEffectiveSubjectsForUser,
  visibleStudyItemsWhere,
} from "@/lib/catalog/shared-catalog";
import { appDb } from "@/lib/db";
import {
  fsrsCards,
  studyItems,
  type McqContent,
} from "@/lib/db/schema";

export const dynamic = "force-dynamic";

const QUIZ_BANK_PAGE_SIZE = 20;

interface QuizPageProps {
  searchParams: Promise<{ subject_id?: string }>;
}

export default async function QuizPage({ searchParams }: QuizPageProps) {
  const session = await getServerSession();
  if (!session) {
    redirect("/login");
  }
  const { subject_id: requestedSubjectId } = await searchParams;
  const userId = session.user.id;
  await ensureUserFsrsCards(userId);

  const visibleMcqWhere = and(
    visibleStudyItemsWhere(userId),
    eq(studyItems.itemType, "mcq")
  );

  const [subjectRows, verifiedTopicStats, allTopicRows, totalCountRows, mcqPageRows] =
    await Promise.all([
      getEffectiveSubjectsForUser(userId),
      appDb
        .select({
          subjectId: studyItems.subjectId,
          topicTag: studyItems.topicTag,
          verifiedCount: sql<number>`COUNT(*)`,
          weakCount: sql<number>`SUM(CASE WHEN COALESCE(${fsrsCards.lapses}, 0) >= 1 OR COALESCE(${fsrsCards.consecutiveAgain}, 0) >= 1 THEN 1 ELSE 0 END)`,
        })
        .from(studyItems)
        .leftJoin(
          fsrsCards,
          and(
            eq(fsrsCards.studyItemId, studyItems.id),
            eq(fsrsCards.userId, userId)
          )
        )
        .where(and(visibleMcqWhere, eq(studyItems.isVerified, true)))
        .groupBy(studyItems.subjectId, studyItems.topicTag),
      appDb
        .selectDistinct({
          subjectId: studyItems.subjectId,
          topicTag: studyItems.topicTag,
        })
        .from(studyItems)
        .where(visibleMcqWhere),
      appDb
        .select({ total: sql<number>`COUNT(*)` })
        .from(studyItems)
        .where(visibleMcqWhere),
      appDb
        .select({
          id: studyItems.id,
          subjectId: studyItems.subjectId,
          topicTag: studyItems.topicTag,
          difficultyLevel: studyItems.difficultyLevel,
          isVerified: studyItems.isVerified,
          contentJson: studyItems.contentJson,
          cardState: fsrsCards.state,
          cardLapses: fsrsCards.lapses,
        })
        .from(studyItems)
        .leftJoin(
          fsrsCards,
          and(
            eq(fsrsCards.studyItemId, studyItems.id),
            eq(fsrsCards.userId, userId)
          )
        )
        .where(visibleMcqWhere)
        .orderBy(desc(studyItems.createdAt))
        .limit(QUIZ_BANK_PAGE_SIZE),
    ]);

  const subjectMap = new Map(subjectRows.map((s) => [s.id, s]));

  // Aggregate topic stats per subject for ExamBuilderForm (verified MCQs only)
  const topicStatsBySubject = new Map<
    string,
    Map<string, { verifiedCount: number; weakCount: number }>
  >();

  for (const row of verifiedTopicStats) {
    let subjTopics = topicStatsBySubject.get(row.subjectId);
    if (!subjTopics) {
      subjTopics = new Map();
      topicStatsBySubject.set(row.subjectId, subjTopics);
    }
    subjTopics.set(row.topicTag, {
      verifiedCount: Number(row.verifiedCount ?? 0),
      weakCount: Number(row.weakCount ?? 0),
    });
  }

  const topicsBySubject: Record<string, string[]> = {};
  for (const row of allTopicRows) {
    if (!topicsBySubject[row.subjectId]) {
      topicsBySubject[row.subjectId] = [];
    }
    topicsBySubject[row.subjectId].push(row.topicTag);
  }
  for (const list of Object.values(topicsBySubject)) {
    list.sort((a, b) => a.localeCompare(b, "vi"));
  }

  const builderSubjects: BuilderSubjectOption[] = subjectRows.map((subj) => {
    const tMap = topicStatsBySubject.get(subj.id);
    const topics = tMap
      ? Array.from(tMap.entries())
          .map(([tag, counts]) => ({
            tag,
            verifiedCount: counts.verifiedCount,
            weakCount: counts.weakCount,
          }))
          .sort((a, b) => a.tag.localeCompare(b.tag, "vi"))
      : [];
    return {
      id: subj.id,
      name: subj.name,
      code: subj.code,
      color: subj.color,
      topics,
    };
  });

  const bankItems: QuizBankItem[] = mcqPageRows.map((row) => {
    const subj = subjectMap.get(row.subjectId);
    const content = row.contentJson as McqContent;
    return {
      id: row.id,
      subjectId: row.subjectId,
      subjectName: subj?.name ?? "Môn học",
      subjectColor: subj?.color ?? "#2563EB",
      topicTag: row.topicTag,
      difficultyLevel: row.difficultyLevel,
      isVerified: row.isVerified,
      fsrsState: row.cardState ?? "new",
      lapses: row.cardLapses ?? 0,
      questionMarkdown: content.question_markdown,
      options: Array.isArray(content.options) ? content.options : [],
      correctAnswer:
        typeof content.correct_answer === "number" ? content.correct_answer : 0,
      explanation: content.explanation ?? "",
    };
  });

  const totalMcqCount = Number(totalCountRows[0]?.total ?? bankItems.length);
  const totalPages = Math.max(1, Math.ceil(totalMcqCount / QUIZ_BANK_PAGE_SIZE));
  const matchedSubjectId =
    requestedSubjectId &&
    builderSubjects.some((s) => s.id === requestedSubjectId)
      ? requestedSubjectId
      : undefined;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">
            Trắc nghiệm & Phòng thi CBT
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Quản lý ngân hàng câu hỏi KaTeX, tạo đề luyện chương, đề thi thử,
            đề đánh điểm yếu và Interleaved CBT.
          </p>
        </div>

        <Link
          href="/cbt"
          prefetch={false}
          className="inline-flex h-10 items-center gap-2 rounded-full bg-[var(--brand-primary)] px-5 text-sm font-semibold text-white shadow-[var(--shadow-brand-pill)] transition-[background-color] duration-150 hover:bg-[var(--brand-primary-hover)]"
        >
          <Shuffle className="h-4 w-4" />
          Phòng thi Interleaved CBT
        </Link>
      </div>

      {subjectRows.length === 0 ? (
        <EmptyState
          icon={<FileQuestion className="h-6 w-6" />}
          title="Chưa có môn học nào"
          description="Bạn cần tạo ít nhất 1 môn học và nhập câu hỏi trắc nghiệm trước khi bắt đầu luyện đề."
          actionLabel="Tạo môn học ngay"
          actionHref="/subjects"
        />
      ) : (
        <>
          <QuizStudioTabs
            subjects={builderSubjects}
            defaultMode="chapter"
            defaultSubjectId={matchedSubjectId}
          />

          <QuizBankBrowser
            subjects={subjectRows.map((s) => ({
              id: s.id,
              name: s.name,
              color: s.color,
            }))}
            initialItems={bankItems}
            initialTotal={totalMcqCount}
            initialTotalPages={totalPages}
            pageSize={QUIZ_BANK_PAGE_SIZE}
            topicsBySubject={topicsBySubject}
            defaultSubjectId={matchedSubjectId}
          />
        </>
      )}
    </div>
  );
}
