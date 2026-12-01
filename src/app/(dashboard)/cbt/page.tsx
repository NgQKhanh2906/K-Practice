import Link from "next/link";
import { redirect } from "next/navigation";
import { and, asc, desc, eq } from "drizzle-orm";
import { ArrowLeft, Brain, Clock, Play, Shuffle } from "lucide-react";
import {
  ExamBuilderForm,
  type BuilderSubjectOption,
} from "@/components/quiz/exam-builder-form";
import { EmptyState } from "@/components/shared/empty-state";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { getServerSession } from "@/lib/auth/session";
import { appDb } from "@/lib/db";
import { examAttempts, fsrsCards, studyItems, subjects } from "@/lib/db/schema";

export const dynamic = "force-dynamic";

export default async function CbtLauncherPage() {
  const session = await getServerSession();
  if (!session) {
    redirect("/login");
  }
  const userId = session.user.id;

  const [subjectRows, mcqRows, recentInterleaved] = await Promise.all([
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
          eq(studyItems.userId, userId),
          eq(studyItems.itemType, "mcq"),
          eq(studyItems.isVerified, true)
        )
      ),
    appDb
      .select({
        id: examAttempts.id,
        score: examAttempts.score,
        correctCount: examAttempts.correctCount,
        totalCount: examAttempts.totalCount,
        timeSpentSec: examAttempts.timeSpentSec,
        completedAt: examAttempts.completedAt,
        subjectName: subjects.name,
      })
      .from(examAttempts)
      .innerJoin(subjects, eq(examAttempts.subjectId, subjects.id))
      .where(
        and(
          eq(examAttempts.userId, userId),
          eq(examAttempts.mode, "interleaved")
        )
      )
      .orderBy(desc(examAttempts.startedAt))
      .limit(5),
  ]);

  const topicStatsBySubject = new Map<
    string,
    Map<string, { verifiedCount: number; weakCount: number }>
  >();

  for (const row of mcqRows) {
    let subjTopics = topicStatsBySubject.get(row.subjectId);
    if (!subjTopics) {
      subjTopics = new Map();
      topicStatsBySubject.set(row.subjectId, subjTopics);
    }
    const cur = subjTopics.get(row.topicTag) ?? {
      verifiedCount: 0,
      weakCount: 0,
    };
    cur.verifiedCount += 1;
    if ((row.cardLapses ?? 0) >= 1 || (row.cardConsecutiveAgain ?? 0) >= 1) {
      cur.weakCount += 1;
    }
    subjTopics.set(row.topicTag, cur);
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

  // Prefer preselecting a subject that already has >= 2 topics if available
  const preferredSubject =
    builderSubjects.find((s) => s.topics.length >= 2) ?? builderSubjects[0];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="mb-2">
            <Link
              href="/quiz"
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Quay lại Trắc nghiệm
            </Link>
          </div>
          <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight text-[var(--text-primary)]">
            <Shuffle className="h-6 w-6 text-[var(--brand-primary)]" />
            Phòng thi Interleaved CBT
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Giao diện toàn màn hình không xao nhãng, bắt buộc trộn câu hỏi từ
            tối thiểu 2 chủ đề khác nhau để rèn phản xạ phân biệt dạng bài.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <Card>
          <CardContent className="flex items-start gap-3 p-4">
            <Shuffle className="mt-0.5 h-5 w-5 shrink-0 text-[var(--brand-primary)]" />
            <div>
              <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                Trộn tối thiểu 2 chương
              </h2>
              <p className="mt-0.5 text-xs leading-relaxed text-[var(--text-secondary)]">
                Ngăn não bộ đoán công thức theo quán tính vị trí chương học.
              </p>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="flex items-start gap-3 p-4">
            <Clock className="mt-0.5 h-5 w-5 shrink-0 text-[var(--brand-secondary)]" />
            <div>
              <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                Toàn màn hình & Bấm giờ
              </h2>
              <p className="mt-0.5 text-xs leading-relaxed text-[var(--text-secondary)]">
                Ẩn thanh điều hướng chính, hỗ trợ phím tắt 1-4 và mũi tên trái/phải.
              </p>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="flex items-start gap-3 p-4">
            <Brain className="mt-0.5 h-5 w-5 shrink-0 text-[var(--status-warning)]" />
            <div>
              <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                Cập nhật FSRS & Cổng Feynman
              </h2>
              <p className="mt-0.5 text-xs leading-relaxed text-[var(--text-secondary)]">
                Câu sai lặp lại từ 2 lần trở lên tự động kích hoạt Cổng Feynman.
              </p>
            </div>
          </CardContent>
        </Card>
      </div>

      {builderSubjects.length === 0 ? (
        <EmptyState
          icon={<Shuffle className="h-6 w-6" />}
          title="Chưa có môn học để mở phòng thi"
          description="Hãy tạo môn học và nhập câu hỏi trắc nghiệm từ ít nhất 2 chủ đề khác nhau."
          actionLabel="Quản lý môn học"
          actionHref="/subjects"
        />
      ) : (
        <ExamBuilderForm
          subjects={builderSubjects}
          lockedMode="interleaved"
          defaultSubjectId={preferredSubject?.id}
        />
      )}

      {recentInterleaved.length > 0 && (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base">
              Lịch sử phòng thi Interleaved CBT gần đây
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="divide-y divide-[var(--border-default)]">
              {recentInterleaved.map((att) => (
                <div
                  key={att.id}
                  className="flex flex-wrap items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-medium text-[var(--text-primary)]">
                      {att.subjectName}
                    </span>
                    {att.completedAt ? (
                      <Badge variant="success" className="font-mono">
                        {att.score !== null
                          ? `${Number(att.score).toFixed(2)} / 10`
                          : "Đã nộp"}{" "}
                        ({att.correctCount}/{att.totalCount})
                      </Badge>
                    ) : (
                      <Badge variant="warning">Đang thi dở</Badge>
                    )}
                  </div>

                  <Link
                    href={`/cbt/session/${att.id}`}
                    className="inline-flex h-8 items-center gap-1.5 rounded-md border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-surface-muted)]"
                  >
                    <Play className="h-3.5 w-3.5" />
                    {att.completedAt ? "Xem kết quả" : "Quay lại phòng thi"}
                  </Link>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
