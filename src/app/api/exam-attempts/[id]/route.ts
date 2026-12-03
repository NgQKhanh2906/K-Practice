import { and, eq } from "drizzle-orm";
import { AppError, handleApiError, ok } from "@/lib/api-response";
import { requireSession } from "@/lib/auth/session";
import {
  ensureSharedCatalogReady,
  visibleSubjectsWhere,
} from "@/lib/catalog/shared-catalog";
import { appDb } from "@/lib/db";
import { examAttempts, subjects } from "@/lib/db/schema";

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function GET(_request: Request, context: RouteContext) {
  try {
    const session = await requireSession();
    await ensureSharedCatalogReady();
    const { id } = await context.params;

    const rows = await appDb
      .select({
        id: examAttempts.id,
        subjectId: examAttempts.subjectId,
        subjectName: subjects.name,
        subjectColor: subjects.color,
        mode: examAttempts.mode,
        configJson: examAttempts.configJson,
        itemIds: examAttempts.itemIds,
        answersJson: examAttempts.answersJson,
        score: examAttempts.score,
        correctCount: examAttempts.correctCount,
        totalCount: examAttempts.totalCount,
        timeSpentSec: examAttempts.timeSpentSec,
        startedAt: examAttempts.startedAt,
        completedAt: examAttempts.completedAt,
      })
      .from(examAttempts)
      .innerJoin(subjects, eq(examAttempts.subjectId, subjects.id))
      .where(
        and(
          eq(examAttempts.id, id),
          eq(examAttempts.userId, session.user.id),
          visibleSubjectsWhere(session.user.id)
        )
      )
      .limit(1);

    const row = rows[0];
    if (!row) {
      throw new AppError("NOT_FOUND", "Không tìm thấy phiên thi.", 404);
    }

    return ok({
      id: row.id,
      subject_id: row.subjectId,
      subject_name: row.subjectName,
      subject_color: row.subjectColor,
      mode: row.mode,
      config_json: row.configJson,
      item_ids: row.itemIds,
      answers_json: row.answersJson,
      score: row.score !== null ? Number(row.score) : null,
      correct_count: row.correctCount,
      total_count: row.totalCount,
      time_spent_sec: row.timeSpentSec,
      started_at: row.startedAt.toISOString(),
      completed_at: row.completedAt ? row.completedAt.toISOString() : null,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
