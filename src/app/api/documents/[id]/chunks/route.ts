import { and, asc, eq } from "drizzle-orm";
import { AppError, handleApiError, ok } from "@/lib/api-response";
import { requireSession } from "@/lib/auth/session";
import {
  visibleChunksWhere,
  visibleDocumentsWhere,
} from "@/lib/catalog/shared-catalog";
import { appDb } from "@/lib/db";
import { documentChunks, documents } from "@/lib/db/schema";

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function GET(request: Request, context: RouteContext) {
  try {
    const session = await requireSession();
    const { id } = await context.params;
    const { searchParams } = new URL(request.url);
    const chunkId = searchParams.get("chunk_id")?.trim() || null;

    const docRows = await appDb
      .select({
        id: documents.id,
        title: documents.title,
        rawMarkdown: documents.rawMarkdown,
      })
      .from(documents)
      .where(and(eq(documents.id, id), visibleDocumentsWhere(session.user.id)))
      .limit(1);

    const doc = docRows[0];
    if (!doc) {
      throw new AppError("NOT_FOUND", "Không tìm thấy tài liệu.", 404);
    }

    const conditions = [
      eq(documentChunks.documentId, doc.id),
      visibleChunksWhere(session.user.id),
    ];
    if (chunkId) {
      conditions.push(eq(documentChunks.id, chunkId));
    }

    const rows = await appDb
      .select({
        id: documentChunks.id,
        chunkIndex: documentChunks.chunkIndex,
        pageNumber: documentChunks.pageNumber,
        headingPath: documentChunks.headingPath,
        content: documentChunks.content,
      })
      .from(documentChunks)
      .where(and(...conditions))
      .orderBy(asc(documentChunks.chunkIndex));

    return ok(
      rows.map((row) => ({
        id: row.id,
        chunk_index: row.chunkIndex,
        page_number: row.pageNumber,
        heading_path: row.headingPath,
        content: row.content,
      }))
    );
  } catch (error) {
    return handleApiError(error);
  }
}
