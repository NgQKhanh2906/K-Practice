import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";
import { AppError, handleApiError, ok } from "@/lib/api-response";
import { requireSession } from "@/lib/auth/session";
import { visibleDocumentsWhere } from "@/lib/catalog/shared-catalog";
import { appDb } from "@/lib/db";
import { documents, subjects } from "@/lib/db/schema";

export async function GET(request: Request) {
  try {
    const session = await requireSession();
    const { searchParams } = new URL(request.url);
    const subjectId = searchParams.get("subject_id")?.trim() || null;
    const statusParam = searchParams.get("status")?.trim() || null;

    const conditions = [visibleDocumentsWhere(session.user.id)];
    if (subjectId) {
      conditions.push(eq(documents.subjectId, subjectId));
    }
    if (statusParam) {
      const validStatus = z
        .enum([
          "pending",
          "processing",
          "paused_rate_limit",
          "completed",
          "failed",
        ])
        .parse(statusParam);
      conditions.push(eq(documents.parseStatus, validStatus));
    }

    const rows = await appDb
      .select({
        id: documents.id,
        subjectId: documents.subjectId,
        isSystem: documents.isSystem,
        subjectName: subjects.name,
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
      .where(and(...conditions))
      .orderBy(desc(documents.isSystem), desc(documents.createdAt));

    return ok(
      rows.map((row) => ({
        id: row.id,
        subject_id: row.subjectId,
        is_system: row.isSystem,
        subject_name: row.subjectName ?? "Môn học",
        title: row.title,
        source_type: row.sourceType,
        storage_key: row.storageKey,
        external_id: row.externalId,
        parse_status: row.parseStatus,
        total_pages: row.totalPages,
        processed_pages: row.processedPages,
        error_message: row.errorMessage,
        created_at: row.createdAt.toISOString(),
        updated_at: row.updatedAt.toISOString(),
      }))
    );
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST() {
  return handleApiError(
    new AppError(
      "FEATURE_IN_DEVELOPMENT",
      "Tính năng nạp tài liệu cá nhân đang trong quá trình phát triển. Vui lòng sử dụng kho Tài liệu chung có sẵn.",
      501
    )
  );
}
