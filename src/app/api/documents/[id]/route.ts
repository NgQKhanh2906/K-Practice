import { and, eq, sql } from "drizzle-orm";
import { AppError, handleApiError, ok } from "@/lib/api-response";
import { requireSession } from "@/lib/auth/session";
import {
  visibleChunksWhere,
  visibleDocumentsWhere,
  visibleStudyItemsWhere,
} from "@/lib/catalog/shared-catalog";
import { appDb } from "@/lib/db";
import {
  documentChunks,
  documents,
  studyItems,
  subjects,
} from "@/lib/db/schema";

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function GET(_request: Request, context: RouteContext) {
  try {
    const session = await requireSession();
    const userId = session.user.id;
    const { id } = await context.params;

    const docRows = await appDb
      .select({
        id: documents.id,
        subjectId: documents.subjectId,
        isSystem: documents.isSystem,
        subjectName: subjects.name,
        subjectColor: subjects.color,
        title: documents.title,
        sourceType: documents.sourceType,
        storageKey: documents.storageKey,
        externalId: documents.externalId,
        parseStatus: documents.parseStatus,
        totalPages: documents.totalPages,
        processedPages: documents.processedPages,
        errorMessage: documents.errorMessage,
        createdAt: documents.createdAt,
        updatedAt: documents.updatedAt,
      })
      .from(documents)
      .leftJoin(subjects, eq(documents.subjectId, subjects.id))
      .where(and(eq(documents.id, id), visibleDocumentsWhere(userId)))
      .limit(1);

    const doc = docRows[0];
    if (!doc) {
      throw new AppError("NOT_FOUND", "Không tìm thấy tài liệu.", 404);
    }

    const [chunkCountRows, totalItemRows, verifiedItemRows] = await Promise.all([
      appDb
        .select({ cnt: sql<number>`COUNT(*)` })
        .from(documentChunks)
        .where(
          and(
            eq(documentChunks.documentId, doc.id),
            visibleChunksWhere(userId)
          )
        ),
      appDb
        .select({ cnt: sql<number>`COUNT(*)` })
        .from(studyItems)
        .where(
          and(
            eq(studyItems.documentId, doc.id),
            visibleStudyItemsWhere(userId)
          )
        ),
      appDb
        .select({ cnt: sql<number>`COUNT(*)` })
        .from(studyItems)
        .where(
          and(
            eq(studyItems.documentId, doc.id),
            visibleStudyItemsWhere(userId),
            eq(studyItems.isVerified, true)
          )
        ),
    ]);

    const chunksCount = Number(chunkCountRows[0]?.cnt ?? 0);
    const totalItemsCount = Number(totalItemRows[0]?.cnt ?? 0);
    const verifiedItemsCount = Number(verifiedItemRows[0]?.cnt ?? 0);

    return ok({
      id: doc.id,
      subject_id: doc.subjectId,
      is_system: doc.isSystem,
      subject_name: doc.subjectName ?? "Môn học",
      subject_color: doc.subjectColor ?? "#2563EB",
      title: doc.title,
      source_type: doc.sourceType,
      storage_key: doc.storageKey,
      external_id: doc.externalId,
      parse_status: doc.parseStatus,
      total_pages: doc.totalPages,
      processed_pages: doc.processedPages,
      error_message: doc.errorMessage,
      chunks_count: chunksCount,
      study_items_count: totalItemsCount,
      verified_items_count: verifiedItemsCount,
      pending_verify_count: Math.max(0, totalItemsCount - verifiedItemsCount),
      created_at: doc.createdAt.toISOString(),
      updated_at: doc.updatedAt.toISOString(),
    });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(_request: Request, context: RouteContext) {
  try {
    const session = await requireSession();
    const userId = session.user.id;
    const { id } = await context.params;

    const existingRows = await appDb
      .select({ id: documents.id, isSystem: documents.isSystem })
      .from(documents)
      .where(and(eq(documents.id, id), visibleDocumentsWhere(userId)))
      .limit(1);

    const existing = existingRows[0];
    if (!existing) {
      throw new AppError("NOT_FOUND", "Không tìm thấy tài liệu.", 404);
    }

    if (existing.isSystem) {
      throw new AppError(
        "FORBIDDEN",
        "Không thể xóa tài liệu dùng chung của hệ thống.",
        403
      );
    }

    await appDb
      .delete(documents)
      .where(and(eq(documents.id, id), eq(documents.userId, userId)));

    return ok({ deleted: true, id });
  } catch (error) {
    return handleApiError(error);
  }
}
