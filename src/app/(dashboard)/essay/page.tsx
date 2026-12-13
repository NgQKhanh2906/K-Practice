import { redirect } from "next/navigation";
import { and, desc, eq, inArray } from "drizzle-orm";
import {
  EssayPracticePane,
  type EssayChunkSourceMeta,
  type EssayStudyItemDTO,
  type EssaySubjectOption,
} from "@/components/essay/essay-practice-pane";
import { getServerSession } from "@/lib/auth/session";
import {
  ensureUserFsrsCards,
  getEffectiveSubjectsForUser,
  visibleChunksWhere,
  visibleStudyItemsWhere,
} from "@/lib/catalog/shared-catalog";
import { appDb } from "@/lib/db";
import {
  documentChunks,
  documents,
  fsrsCards,
  studyItems,
  type EssayContent,
} from "@/lib/db/schema";

export const dynamic = "force-dynamic";

export default async function EssayPage() {
  const session = await getServerSession();
  if (!session) {
    redirect("/login");
  }
  const userId = session.user.id;
  await ensureUserFsrsCards(userId);

  const [subjectRows, essayRows] = await Promise.all([
    getEffectiveSubjectsForUser(userId),
    appDb
      .select({
        id: studyItems.id,
        subjectId: studyItems.subjectId,
        documentId: studyItems.documentId,
        topicTag: studyItems.topicTag,
        difficultyLevel: studyItems.difficultyLevel,
        isVerified: studyItems.isVerified,
        contentJson: studyItems.contentJson,
        createdAt: studyItems.createdAt,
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
        and(visibleStudyItemsWhere(userId), eq(studyItems.itemType, "essay"))
      )
      .orderBy(desc(studyItems.createdAt))
      .limit(100),
  ]);

  const subjectMap = new Map(subjectRows.map((s) => [s.id, s]));

  const chunkIds = new Set<string>();
  for (const row of essayRows) {
    const content = row.contentJson as EssayContent;
    if (Array.isArray(content.rubric_checklist)) {
      for (const chk of content.rubric_checklist) {
        if (chk.source_chunk_id) {
          chunkIds.add(chk.source_chunk_id);
        }
      }
    }
  }

  const chunkMetaRows =
    chunkIds.size > 0
      ? await appDb
          .select({
            id: documentChunks.id,
            documentId: documentChunks.documentId,
            documentTitle: documents.title,
            headingPath: documentChunks.headingPath,
            pageNumber: documentChunks.pageNumber,
          })
          .from(documentChunks)
          .innerJoin(documents, eq(documentChunks.documentId, documents.id))
          .where(
            and(
              visibleChunksWhere(userId),
              inArray(documentChunks.id, Array.from(chunkIds))
            )
          )
      : [];

  const chunkMetaMap = new Map<string, EssayChunkSourceMeta>();
  for (const meta of chunkMetaRows) {
    chunkMetaMap.set(meta.id, {
      document_id: meta.documentId,
      document_title: meta.documentTitle,
      heading_path: meta.headingPath,
      page_number: meta.pageNumber,
    });
  }

  const subjectOptions: EssaySubjectOption[] = subjectRows.map((s) => ({
    id: s.id,
    name: s.name,
    code: s.code,
    color: s.color,
  }));

  const initialEssays: EssayStudyItemDTO[] = essayRows.map((row) => {
    const subj = subjectMap.get(row.subjectId);
    const content = row.contentJson as EssayContent;
    const checklist = Array.isArray(content.rubric_checklist)
      ? content.rubric_checklist
      : [];

    const chunkSources: Record<string, EssayChunkSourceMeta> = {};
    for (const chk of checklist) {
      const meta = chunkMetaMap.get(chk.source_chunk_id);
      if (meta) {
        chunkSources[chk.source_chunk_id] = meta;
      }
    }

    return {
      id: row.id,
      subject_id: row.subjectId,
      subject_name: subj?.name ?? "Môn học",
      subject_color: subj?.color ?? "#2563EB",
      document_id: row.documentId,
      topic_tag: row.topicTag,
      difficulty_level: row.difficultyLevel,
      is_verified: row.isVerified,
      prompt_markdown: content.prompt_markdown ?? "",
      model_answer_markdown: content.model_answer_markdown ?? "",
      rubric_checklist: checklist,
      point_tier: content.point_tier ?? null,
      question_code: content.question_code ?? null,
      source_origin: content.source_origin ?? null,
      chapter: content.chapter ?? null,
      key_takeaways: Array.isArray(content.key_takeaways)
        ? content.key_takeaways
        : [],
      source_page: content.source_page ?? null,
      card_id: row.cardId ?? null,
      fsrs_state: row.cardState ?? "new",
      fsrs_lapses: row.cardLapses ?? 0,
      fsrs_consecutive_again: row.cardConsecutiveAgain ?? 0,
      chunk_sources: chunkSources,
      created_at: row.createdAt.toISOString(),
    };
  });

  return (
    <EssayPracticePane subjects={subjectOptions} initialEssays={initialEssays} />
  );
}
