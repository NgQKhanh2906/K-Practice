import Link from "next/link";
import { redirect } from "next/navigation";
import { and, asc, desc, eq } from "drizzle-orm";
import { Clock, FileQuestion, Play, Shuffle } from "lucide-react";
import {
  ExamBuilderForm,
  QuizBankBrowser,
  type BuilderSubjectOption,
  type QuizBankItem,
} from "@/components/quiz/exam-builder-form";
import { EmptyState } from "@/components/shared/empty-state";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { getServerSession } from "@/lib/auth/session";
import { appDb } from "@/lib/db";
import {
  examAttempts,
  fsrsCards,
  studyItems,
  subjects,
  type McqContent,
} from "@/lib/db/schema";

export const dynamic = "force-dynamic";

const MODE_LABELS: Record<string, string> = {
  chapter: "Luyện theo chương",
  mock: "Đề thi thử",
  weakness: "Đánh điểm yếu",
  interleaved: "Interleaved CBT",
};

export default async function QuizPage() {
  const session = await getServerSession();
  if (!session) {
    redirect("/login");
  }
  const userId = session.user.id;

  const [subjectRows, mcqRows, recentAttemptRows] = await Promise.all([
    appDb
      .select()
      .from(subjects)
      .where(eq(subjects.userId, userId))
      .orderBy(asc(subjects.examDate), asc(subjects.name)),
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
      .where(and(eq(studyItems.userId, userId), eq(studyItems.itemType, "mcq")))
      .orderBy(desc(studyItems.createdAt)),
    appDb
      .select({
        id: examAttempts.id,
        mode: examAttempts.mode,
        score: examAttempts.score,
        correctCount: examAttempts.correctCount,
        totalCount: examAttempts.totalCount,
        startedAt: examAttempts.startedAt,
        completedAt: examAttempts.completedAt,
        subjectName: subjects.name,
      })
      .from(examAttempts)
      .innerJoin(subjects, eq(examAttempts.subjectId, subjects.id))
      .where(eq(examAttempts.userId, userId))
      .orderBy(desc(examAttempts.startedAt))
      .limit(5),
  ]);

  const subjectMap = new Map(subjectRows.map((s) => [s.id, s]));

  // Aggregate topic stats per subject for ExamBuilderForm (verified MCQs only)
  const topicStatsBySubject = new Map<
    string,
    Map<string, { verifiedCount: number; weakCount: number }>
  >();

  for (const row of mcqRows) {
    if (!row.isVerified) continue;
    let subjTopics = topicStatsBySubject.get(row.subjectId);
    if (!subjTopics) {
      subjTopics = new Map();
      topicStatsBySubject.set(row.subjectId, subjTopics);
    }
    const existing = subjTopics.get(row.topicTag) ?? {
      verifiedCount: 0,
      weakCount: 0,
    };
    existing.verifiedCount += 1;
    if ((row.cardLapses ?? 0) >= 1 || (row.cardConsecutiveAgain ?? 0) >= 1) {
      existing.weakCount += 1;
    }
    subjTopics.set(row.topicTag, existing);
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

  const bankItems: QuizBankItem[] = mcqRows.map((row) => {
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
          className="inline-flex h-10 items-center gap-2 rounded-md bg-[var(--brand-primary)] px-4 text-sm font-medium text-white transition-colors hover:bg-[var(--brand-primary-hover)]"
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
          <ExamBuilderForm subjects={builderSubjects} defaultMode="chapter" />

          {recentAttemptRows.length > 0 && (
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="flex items-center gap-2 text-base">
                  <Clock className="h-4 w-4 text-[var(--brand-primary)]" />
                  Phiên làm bài gần đây
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="divide-y divide-[var(--border-default)]">
                  {recentAttemptRows.map((att) => (
                    <div
                      key={att.id}
                      className="flex flex-wrap items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-medium text-[var(--text-primary)]">
                            {att.subjectName}
                          </span>
                          <Badge variant="outline">
                            {MODE_LABELS[att.mode] ?? att.mode}
                          </Badge>
                          {att.completedAt ? (
                            <Badge variant="success" className="font-mono">
                              {att.score !== null
                                ? `${Number(att.score).toFixed(2)} / 10`
                                : "Đã nộp"}{" "}
                              ({att.correctCount}/{att.totalCount})
                            </Badge>
                          ) : (
                            <Badge variant="warning">Đang làm dở</Badge>
                          )}
                        </div>
                      </div>
                      <Link
                        href={`/cbt/session/${att.id}`}
                        className="inline-flex h-8 items-center gap-1.5 rounded-md border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-surface-muted)]"
                      >
                        <Play className="h-3.5 w-3.5" />
                        {att.completedAt ? "Xem lại bài làm" : "Tiếp tục làm"}
                      </Link>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>
          )}

          <QuizBankBrowser
            subjects={subjectRows.map((s) => ({
              id: s.id,
              name: s.name,
              color: s.color,
            }))}
            items={bankItems}
          />
        </>
      )}
    </div>
  );
}
