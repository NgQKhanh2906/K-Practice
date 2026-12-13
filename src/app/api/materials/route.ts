import { and, asc, desc, eq, sql } from "drizzle-orm";
import { handleApiError, ok } from "@/lib/api-response";
import { requireSession } from "@/lib/auth/session";
import {
  getEffectiveSubjectsForUser,
  visibleChunksWhere,
  visibleDocumentsWhere,
  visibleStudyItemsWhere,
} from "@/lib/catalog/shared-catalog";
import { appDb } from "@/lib/db";
import { documentChunks, documents, studyItems } from "@/lib/db/schema";
import { computeDaysLeft, getTodayHcmDateString } from "@/lib/subjects/helpers";

export async function GET() {
  try {
    const session = await requireSession();
    const userId = session.user.id;
    const todayStr = getTodayHcmDateString();

    const [subjectRows, docRows, chunkCountRows, itemCountRows] =
      await Promise.all([
        getEffectiveSubjectsForUser(userId),
        appDb
          .select({
            id: documents.id,
            subjectId: documents.subjectId,
            isSystem: documents.isSystem,
            title: documents.title,
            sourceType: documents.sourceType,
            parseStatus: documents.parseStatus,
            totalPages: documents.totalPages,
            processedPages: documents.processedPages,
            createdAt: documents.createdAt,
            updatedAt: documents.updatedAt,
          })
          .from(documents)
          .where(visibleDocumentsWhere(userId))
          .orderBy(desc(documents.isSystem), asc(documents.title))
          .limit(500),
        appDb
          .select({
            documentId: documentChunks.documentId,
            cnt: sql<number>`COUNT(*)`,
          })
          .from(documentChunks)
          .where(visibleChunksWhere(userId))
          .groupBy(documentChunks.documentId),
        appDb
          .select({
            subjectId: studyItems.subjectId,
            itemType: studyItems.itemType,
            cnt: sql<number>`COUNT(*)`,
          })
          .from(studyItems)
          .where(
            and(
              visibleStudyItemsWhere(userId),
              eq(studyItems.isVerified, true)
            )
          )
          .groupBy(studyItems.subjectId, studyItems.itemType),
      ]);

    const chunksByDoc = new Map<string, number>();
    for (const row of chunkCountRows) {
      chunksByDoc.set(row.documentId, Number(row.cnt));
    }

    const countsBySubject = new Map<
      string,
      { mcq: number; essay: number; sql: number }
    >();
    for (const row of itemCountRows) {
      const entry = countsBySubject.get(row.subjectId) ?? {
        mcq: 0,
        essay: 0,
        sql: 0,
      };
      entry[row.itemType] = Number(row.cnt);
      countsBySubject.set(row.subjectId, entry);
    }

    const docsBySubject = new Map<
      string,
      Array<{
        id: string;
        title: string;
        source_type: string;
        is_system: boolean;
        parse_status: string;
        total_pages: number;
        processed_pages: number;
        chunks_count: number;
        updated_at: string;
      }>
    >();

    for (const doc of docRows) {
      const list = docsBySubject.get(doc.subjectId) ?? [];
      list.push({
        id: doc.id,
        title: doc.title,
        source_type: doc.sourceType,
        is_system: doc.isSystem,
        parse_status: doc.parseStatus,
        total_pages: doc.totalPages,
        processed_pages: doc.processedPages,
        chunks_count: chunksByDoc.get(doc.id) ?? 0,
        updated_at: doc.updatedAt.toISOString(),
      });
      docsBySubject.set(doc.subjectId, list);
    }

    const payload = subjectRows.map((subj) => {
      const itemCounts = countsBySubject.get(subj.id) ?? {
        mcq: 0,
        essay: 0,
        sql: 0,
      };
      const docs = docsBySubject.get(subj.id) ?? [];
      return {
        id: subj.id,
        is_system: subj.isSystem,
        name: subj.name,
        code: subj.code,
        color: subj.color,
        exam_date: subj.examDate,
        days_left: computeDaysLeft(subj.examDate, todayStr),
        mastery_score: Number(subj.masteryScore),
        counts: {
          documents: docs.length,
          chunks: docs.reduce((sum, d) => sum + d.chunks_count, 0),
          mcq: itemCounts.mcq,
          essay: itemCounts.essay,
          sql: itemCounts.sql,
        },
        documents: docs,
      };
    });

    return ok(payload);
  } catch (error) {
    return handleApiError(error);
  }
}
