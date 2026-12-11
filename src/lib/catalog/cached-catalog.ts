import { unstable_cache } from "next/cache";
import { and, asc, desc, eq, sql } from "drizzle-orm";
import { ensureSharedCatalogReady } from "@/lib/catalog/bootstrap";
import { appDb } from "@/lib/db";
import {
  documents,
  studyItems,
  subjects,
  type EssayContent,
  type McqContent,
  type SqlContent,
} from "@/lib/db/schema";
import {
  buildSubjectSlug,
  deriveDepartmentPrefix,
} from "@/lib/subjects/helpers";

export interface PublicSubjectSummary {
  id: string;
  slug: string;
  name: string;
  code: string | null;
  departmentPrefix: string | null;
  color: string;
  mcqCount: number;
  essayCount: number;
  sqlCount: number;
  documentCount: number;
  topics: Array<{ tag: string; count: number }>;
}

export interface GuestMcqSample {
  id: string;
  topicTag: string;
  questionMarkdown: string;
  options: string[];
  correctAnswer: number;
  explanation: string;
}

export interface GuestEssaySample {
  id: string;
  topicTag: string;
  promptMarkdown: string;
  modelAnswerMarkdown: string;
  pointTier: number | null;
  questionCode: string | null;
}

export interface GuestSqlSample {
  id: string;
  title: string;
  promptMarkdown: string;
  gradingMode: "dql" | "dml" | "ddl";
  taxonomyTag: string | null;
  difficultyLevel: number;
  setupDdlSql: string;
  referenceSql: string;
  explanation: string;
}

export interface PublicSubjectTrialPayload {
  subject: PublicSubjectSummary;
  mcqSamples: GuestMcqSample[];
  essaySamples: GuestEssaySample[];
  sqlSamples: GuestSqlSample[];
}

async function fetchPublicCatalogSummariesUncached(): Promise<
  PublicSubjectSummary[]
> {
  await ensureSharedCatalogReady();

  const [subjectRows, itemCounts, docCounts, topicCounts] = await Promise.all([
    appDb
      .select({
        id: subjects.id,
        name: subjects.name,
        code: subjects.code,
        slug: subjects.slug,
        departmentPrefix: subjects.departmentPrefix,
        color: subjects.color,
      })
      .from(subjects)
      .where(eq(subjects.isSystem, true))
      .orderBy(asc(subjects.name)),
    appDb
      .select({
        subjectId: studyItems.subjectId,
        itemType: studyItems.itemType,
        cnt: sql<number>`COUNT(*)`,
      })
      .from(studyItems)
      .where(and(eq(studyItems.isSystem, true), eq(studyItems.isVerified, true)))
      .groupBy(studyItems.subjectId, studyItems.itemType),
    appDb
      .select({
        subjectId: documents.subjectId,
        cnt: sql<number>`COUNT(*)`,
      })
      .from(documents)
      .where(eq(documents.isSystem, true))
      .groupBy(documents.subjectId),
    appDb
      .select({
        subjectId: studyItems.subjectId,
        topicTag: studyItems.topicTag,
        cnt: sql<number>`COUNT(*)`,
      })
      .from(studyItems)
      .where(and(eq(studyItems.isSystem, true), eq(studyItems.isVerified, true)))
      .groupBy(studyItems.subjectId, studyItems.topicTag),
  ]);

  const countsMap = new Map<
    string,
    { mcq: number; essay: number; sql: number; docs: number }
  >();
  const ensure = (id: string) => {
    let cur = countsMap.get(id);
    if (!cur) {
      cur = { mcq: 0, essay: 0, sql: 0, docs: 0 };
      countsMap.set(id, cur);
    }
    return cur;
  };

  for (const row of itemCounts) {
    const cur = ensure(row.subjectId);
    if (row.itemType === "mcq") cur.mcq = Number(row.cnt);
    else if (row.itemType === "essay") cur.essay = Number(row.cnt);
    else if (row.itemType === "sql") cur.sql = Number(row.cnt);
  }
  for (const row of docCounts) {
    ensure(row.subjectId).docs = Number(row.cnt);
  }

  const topicsMap = new Map<string, Array<{ tag: string; count: number }>>();
  for (const row of topicCounts) {
    const list = topicsMap.get(row.subjectId) ?? [];
    list.push({ tag: row.topicTag, count: Number(row.cnt) });
    topicsMap.set(row.subjectId, list);
  }
  for (const list of topicsMap.values()) {
    list.sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag, "vi"));
  }

  return subjectRows.map((row) => {
    const stats = ensure(row.id);
    return {
      id: row.id,
      slug: row.slug || buildSubjectSlug(row.name, row.id),
      name: row.name,
      code: row.code,
      departmentPrefix:
        row.departmentPrefix ?? deriveDepartmentPrefix(row.code, row.name),
      color: row.color,
      mcqCount: stats.mcq,
      essayCount: stats.essay,
      sqlCount: stats.sql,
      documentCount: stats.docs,
      topics: (topicsMap.get(row.id) ?? []).slice(0, 12),
    };
  });
}

export const getCachedPublicCatalogSummaries = unstable_cache(
  fetchPublicCatalogSummariesUncached,
  ["kpractice-public-catalog-summaries-v1"],
  {
    revalidate: 600,
    tags: ["shared-catalog"],
  }
);

async function fetchPublicSubjectTrialUncached(
  slug: string
): Promise<PublicSubjectTrialPayload | null> {
  const summaries = await getCachedPublicCatalogSummaries();
  const matched = summaries.find((s) => s.slug === slug);
  if (!matched) return null;

  const [mcqRows, essayRows, sqlRows] = await Promise.all([
    appDb
      .select({
        id: studyItems.id,
        topicTag: studyItems.topicTag,
        contentJson: studyItems.contentJson,
      })
      .from(studyItems)
      .where(
        and(
          eq(studyItems.subjectId, matched.id),
          eq(studyItems.isSystem, true),
          eq(studyItems.isVerified, true),
          eq(studyItems.itemType, "mcq")
        )
      )
      .orderBy(asc(studyItems.id))
      .limit(5),
    appDb
      .select({
        id: studyItems.id,
        topicTag: studyItems.topicTag,
        contentJson: studyItems.contentJson,
      })
      .from(studyItems)
      .where(
        and(
          eq(studyItems.subjectId, matched.id),
          eq(studyItems.isSystem, true),
          eq(studyItems.isVerified, true),
          eq(studyItems.itemType, "essay")
        )
      )
      .orderBy(asc(studyItems.id))
      .limit(2),
    appDb
      .select({
        id: studyItems.id,
        taxonomyTag: studyItems.taxonomyTag,
        difficultyLevel: studyItems.difficultyLevel,
        contentJson: studyItems.contentJson,
      })
      .from(studyItems)
      .where(
        and(
          eq(studyItems.subjectId, matched.id),
          eq(studyItems.isSystem, true),
          eq(studyItems.isVerified, true),
          eq(studyItems.itemType, "sql")
        )
      )
      .orderBy(desc(studyItems.createdAt))
      .limit(2),
  ]);

  const mcqSamples: GuestMcqSample[] = mcqRows.map((r) => {
    const c = r.contentJson as McqContent;
    return {
      id: r.id,
      topicTag: r.topicTag,
      questionMarkdown: c.question_markdown,
      options: Array.isArray(c.options) ? c.options : [],
      correctAnswer: c.correct_answer,
      explanation: c.explanation ?? "",
    };
  });

  const essaySamples: GuestEssaySample[] = essayRows.map((r) => {
    const c = r.contentJson as EssayContent;
    return {
      id: r.id,
      topicTag: r.topicTag,
      promptMarkdown: c.prompt_markdown,
      modelAnswerMarkdown: c.model_answer_markdown,
      pointTier: c.point_tier ?? null,
      questionCode: c.question_code ?? null,
    };
  });

  const sqlSamples: GuestSqlSample[] = sqlRows.map((r) => {
    const c = r.contentJson as SqlContent;
    return {
      id: r.id,
      title: c.title,
      promptMarkdown: c.prompt_markdown,
      gradingMode: c.grading_mode,
      taxonomyTag: r.taxonomyTag,
      difficultyLevel: r.difficultyLevel,
      setupDdlSql: c.setup_ddl_sql,
      referenceSql: c.reference_sql,
      explanation: c.explanation,
    };
  });

  return {
    subject: matched,
    mcqSamples,
    essaySamples,
    sqlSamples,
  };
}

export const getCachedPublicSubjectTrial = unstable_cache(
  fetchPublicSubjectTrialUncached,
  ["kpractice-public-subject-trial-v1"],
  {
    revalidate: 600,
    tags: ["shared-catalog"],
  }
);
