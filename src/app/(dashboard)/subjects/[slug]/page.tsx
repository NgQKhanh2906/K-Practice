import { notFound, redirect } from "next/navigation";
import { and, asc, desc, eq, lte, sql } from "drizzle-orm";
import {
  SubjectHubClient,
  type SubjectHubData,
} from "@/components/subjects/subject-hub-client";
import { getServerSession } from "@/lib/auth/session";
import {
  ensureUserFsrsCards,
  getEffectiveSubjectsForUser,
  visibleDocumentsWhere,
  visibleStudyItemsWhere,
} from "@/lib/catalog/shared-catalog";
import { appDb } from "@/lib/db";
import {
  documents,
  fsrsCards,
  studyItems,
  type EssayContent,
  type SqlContent,
} from "@/lib/db/schema";
import {
  buildSubjectSlug,
  computeDaysLeft,
  deriveDepartmentPrefix,
  getTodayHcmDateString,
} from "@/lib/subjects/helpers";

export const dynamic = "force-dynamic";

interface SubjectHubPageProps {
  params: Promise<{ slug: string }>;
}

export default async function SubjectHubPage({ params }: SubjectHubPageProps) {
  const session = await getServerSession();
  if (!session) {
    redirect("/login");
  }
  const userId = session.user.id;
  const { slug } = await params;

  await ensureUserFsrsCards(userId);
  const allSubjects = await getEffectiveSubjectsForUser(userId);

  const matched = allSubjects.find(
    (s) =>
      s.id === slug ||
      s.slug === slug ||
      buildSubjectSlug(s.name, s.id) === slug
  );

  if (!matched) {
    notFound();
  }

  const now = new Date();
  const todayStr = getTodayHcmDateString();
  const visibleItemWhere = and(
    visibleStudyItemsWhere(userId),
    eq(studyItems.subjectId, matched.id),
    eq(studyItems.isVerified, true)
  );

  const [
    itemBreakdownRows,
    dueRows,
    mcqTopicRows,
    essayRows,
    sqlRows,
    docRows,
  ] = await Promise.all([
    appDb
      .select({
        itemType: studyItems.itemType,
        cnt: sql<number>`COUNT(*)`,
      })
      .from(studyItems)
      .where(visibleItemWhere)
      .groupBy(studyItems.itemType),
    appDb
      .select({ cnt: sql<number>`COUNT(*)` })
      .from(fsrsCards)
      .innerJoin(studyItems, eq(fsrsCards.studyItemId, studyItems.id))
      .where(
        and(
          eq(fsrsCards.userId, userId),
          visibleItemWhere,
          lte(fsrsCards.due, now)
        )
      ),
    appDb
      .select({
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
      .where(and(visibleItemWhere, eq(studyItems.itemType, "mcq")))
      .groupBy(studyItems.topicTag),
    appDb
      .select({
        id: studyItems.id,
        topicTag: studyItems.topicTag,
        contentJson: studyItems.contentJson,
        fsrsState: fsrsCards.state,
      })
      .from(studyItems)
      .leftJoin(
        fsrsCards,
        and(
          eq(fsrsCards.studyItemId, studyItems.id),
          eq(fsrsCards.userId, userId)
        )
      )
      .where(and(visibleItemWhere, eq(studyItems.itemType, "essay")))
      .orderBy(asc(studyItems.topicTag), asc(studyItems.id))
      .limit(80),
    appDb
      .select({
        id: studyItems.id,
        taxonomyTag: studyItems.taxonomyTag,
        difficultyLevel: studyItems.difficultyLevel,
        contentJson: studyItems.contentJson,
        fsrsState: fsrsCards.state,
      })
      .from(studyItems)
      .leftJoin(
        fsrsCards,
        and(
          eq(fsrsCards.studyItemId, studyItems.id),
          eq(fsrsCards.userId, userId)
        )
      )
      .where(and(visibleItemWhere, eq(studyItems.itemType, "sql")))
      .orderBy(desc(studyItems.createdAt))
      .limit(200),
    appDb
      .select({
        id: documents.id,
        title: documents.title,
        sourceType: documents.sourceType,
        totalPages: documents.totalPages,
        isSystem: documents.isSystem,
        createdAt: documents.createdAt,
      })
      .from(documents)
      .where(
        and(visibleDocumentsWhere(userId), eq(documents.subjectId, matched.id))
      )
      .orderBy(desc(documents.createdAt))
      .limit(60),
  ]);

  let mcqCount = 0;
  let essayCount = 0;
  let sqlCount = 0;
  for (const row of itemBreakdownRows) {
    if (row.itemType === "mcq") mcqCount = Number(row.cnt);
    else if (row.itemType === "essay") essayCount = Number(row.cnt);
    else if (row.itemType === "sql") sqlCount = Number(row.cnt);
  }

  const hubData: SubjectHubData = {
    id: matched.id,
    slug: matched.slug || buildSubjectSlug(matched.name, matched.id),
    name: matched.name,
    code: matched.code,
    departmentPrefix:
      matched.departmentPrefix ??
      deriveDepartmentPrefix(matched.code, matched.name),
    isSystem: matched.isSystem,
    color: matched.color,
    examDate: matched.examDate,
    daysLeft: computeDaysLeft(matched.examDate, todayStr),
    masteryScore: Number(matched.masteryScore),
    dueCardsCount: Number(dueRows[0]?.cnt ?? 0),
    mcqCount,
    essayCount,
    sqlCount,
    documentCount: docRows.length,
    topics: mcqTopicRows
      .map((r) => ({
        tag: r.topicTag,
        verifiedCount: Number(r.verifiedCount ?? 0),
        weakCount: Number(r.weakCount ?? 0),
      }))
      .sort((a, b) => a.tag.localeCompare(b.tag, "vi")),
    essays: essayRows.map((row) => {
      const content = row.contentJson as EssayContent;
      const plainPreview = (content.prompt_markdown ?? "")
        .replace(/[#*_`>\[\]]+/g, " ")
        .replace(/\s+/g, " ")
        .trim();
      return {
        id: row.id,
        topicTag: row.topicTag,
        promptPreview: plainPreview.slice(0, 180),
        pointTier: content.point_tier ?? null,
        questionCode: content.question_code ?? null,
        fsrsState: row.fsrsState ?? null,
      };
    }),
    sqlProblems: sqlRows.map((row) => {
      const content = row.contentJson as SqlContent;
      return {
        id: row.id,
        title: content.title,
        gradingMode: content.grading_mode,
        taxonomyTag: row.taxonomyTag,
        difficultyLevel: row.difficultyLevel,
        fsrsState: row.fsrsState ?? null,
      };
    }),
    documents: docRows.map((d) => ({
      id: d.id,
      title: d.title,
      sourceType: d.sourceType,
      totalPages: d.totalPages,
      isSystem: d.isSystem,
      createdAt: d.createdAt.toISOString(),
    })),
  };

  return <SubjectHubClient data={hubData} />;
}
