import Link from "next/link";
import { redirect } from "next/navigation";
import { and, desc, eq, sql } from "drizzle-orm";
import { ArrowLeft, Brain, Clock, Play, Shuffle } from "lucide-react";
import {
  ExamBuilderForm,
  type BuilderSubjectOption,
} from "@/components/quiz/exam-builder-form";
import { EmptyState } from "@/components/shared/empty-state";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { InfoTooltip } from "@/components/ui/info-tooltip";
import { getServerSession } from "@/lib/auth/session";
import {
  ensureUserFsrsCards,
  getEffectiveSubjectsForUser,
  visibleStudyItemsWhere,
} from "@/lib/catalog/shared-catalog";
import { appDb } from "@/lib/db";
import { examAttempts, fsrsCards, studyItems, subjects } from "@/lib/db/schema";

export const dynamic = "force-dynamic";

export default async function CbtLauncherPage() {
  const session = await getServerSession();
  if (!session) {
    redirect("/login");
  }
  const userId = session.user.id;
  await ensureUserFsrsCards(userId);

  const [subjectRows, mcqTopicStats, recentInterleaved] = await Promise.all([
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
      .where(
        and(
          visibleStudyItemsWhere(userId),
          eq(studyItems.itemType, "mcq"),
          eq(studyItems.isVerified, true)
        )
      )
      .groupBy(studyItems.subjectId, studyItems.topicTag),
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

  for (const row of mcqTopicStats) {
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
          <div className="mb-2.5">
            <Link
              href="/quiz"
              className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 py-1 text-xs font-medium text-[var(--text-secondary)] transition-[background-color,color] duration-150 hover:bg-[var(--bg-surface-muted)] hover:text-[var(--text-primary)]"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Quay lại Trắc nghiệm
            </Link>
          </div>
          <div className="flex items-center gap-2">
            <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight text-[var(--text-primary)]">
              <Shuffle className="h-6 w-6 text-[var(--brand-primary)]" />
              Phòng thi Trộn chương
            </h1>
            <InfoTooltip
              title="Phòng thi Interleaved CBT"
              content="Chế độ thi toàn màn hình bắt buộc trộn ít nhất 2 chủ đề khác nhau và tráo thứ tự phương án, giúp bạn rèn phản xạ nhận diện dạng bài thay vì làm theo thói quen vị trí chương."
            />
          </div>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Giao diện làm bài tập trung không xao nhãng, kết hợp câu hỏi từ tối
            thiểu 2 chủ đề khác nhau.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <Card>
          <CardContent className="flex items-start gap-3.5 p-5 md:p-5">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[var(--brand-primary)]/12 text-[var(--brand-primary)]">
              <Shuffle className="h-5 w-5" />
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5">
                <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                  Trộn tối thiểu 2 chương
                </h2>
                <InfoTooltip
                  content="Thay vì làm từng chương tách rời dễ đoán công thức, đề trộn nhiều chủ đề buộc bạn tự xác định đúng phương pháp giải cho từng câu."
                />
              </div>
              <p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)]">
                Rèn phản xạ nhận diện dạng bài thay vì đoán theo vị trí chương học.
              </p>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="flex items-start gap-3.5 p-5 md:p-5">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[var(--brand-secondary)]/12 text-[var(--brand-secondary)]">
              <Clock className="h-5 w-5" />
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5">
                <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                  Toàn màn hình &amp; Bấm giờ
                </h2>
                <InfoTooltip
                  content="Ẩn thanh điều hướng phụ trong lúc làm bài; hỗ trợ phím 1-4 chọn phương án và mũi tên trái/phải để chuyển câu nhanh."
                />
              </div>
              <p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)]">
                Không gian làm bài gọn gàng, hỗ trợ phím tắt 1-4 và chuyển câu nhanh.
              </p>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="flex items-start gap-3.5 p-5 md:p-5">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[var(--status-warning-bg)] text-[var(--status-warning)]">
              <Brain className="h-5 w-5" />
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5">
                <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                  Ôn kỹ câu hay sai
                </h2>
                <InfoTooltip
                  title="Cơ chế ghi nhớ & Câu hay sai"
                  content="Kết quả làm bài tự động cập nhật lịch ôn tập ngắt quãng FSRS. Mặc định đáp án đúng luôn hiển thị ngay kèm nhãn Câu hay sai; bạn có thể bật Cổng Feynman trong Cài đặt (/settings) nếu muốn yêu cầu giải thích 2 câu trước khi mở đáp án."
                />
              </div>
              <p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)]">
                Tự động lưu tiến độ ôn, đánh dấu câu hay sai và tùy chọn Cổng Feynman trong Cài đặt.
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
            <div className="space-y-2.5">
              {recentInterleaved.map((att) => (
                <div
                  key={att.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-[18px] border border-[var(--border-default)] bg-[var(--bg-surface-muted)]/45 p-3.5"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-medium text-[var(--text-primary)]">
                      {att.subjectName}
                    </span>
                    {att.completedAt ? (
                      <Badge variant="success" className="font-mono tabular-nums">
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
                    className="inline-flex h-8 items-center gap-1.5 rounded-full border border-[var(--border-default)] bg-[var(--bg-surface)] px-3.5 text-xs font-medium text-[var(--text-primary)] transition-[background-color] duration-150 hover:bg-[var(--bg-surface-muted)]"
                  >
                    <Play className="h-3.5 w-3.5 text-[var(--brand-primary)]" />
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
