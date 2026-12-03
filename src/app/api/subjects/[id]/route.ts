import { and, eq, lte, sql } from "drizzle-orm";
import { AppError, handleApiError, ok } from "@/lib/api-response";
import { requireSession } from "@/lib/auth/session";
import {
  updateSubjectForUser,
  visibleStudyItemsWhere,
  visibleSubjectsWhere,
} from "@/lib/catalog/shared-catalog";
import { appDb } from "@/lib/db";
import { fsrsCards, studyItems, subjects } from "@/lib/db/schema";
import {
  getTodayHcmDateString,
  serializeSubject,
  updateSubjectSchema,
} from "@/lib/subjects/helpers";

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function PATCH(request: Request, context: RouteContext) {
  try {
    const session = await requireSession();
    const { id } = await context.params;
    const rawBody: unknown = await request.json();
    const parsed = updateSubjectSchema.parse(rawBody);

    const updated = await updateSubjectForUser(session.user.id, id, parsed);
    const todayStr = getTodayHcmDateString();
    const now = new Date();

    const [dueRows, pendingRows] = await Promise.all([
      appDb
        .select({ cnt: sql<number>`COUNT(*)` })
        .from(fsrsCards)
        .innerJoin(studyItems, eq(fsrsCards.studyItemId, studyItems.id))
        .where(
          and(
            eq(fsrsCards.userId, session.user.id),
            visibleStudyItemsWhere(session.user.id),
            eq(studyItems.subjectId, id),
            eq(studyItems.isVerified, true),
            lte(fsrsCards.due, now)
          )
        ),
      appDb
        .select({ cnt: sql<number>`COUNT(*)` })
        .from(studyItems)
        .where(
          and(
            visibleStudyItemsWhere(session.user.id),
            eq(studyItems.subjectId, id),
            eq(studyItems.isVerified, false)
          )
        ),
    ]);

    return ok(
      serializeSubject(
        updated,
        Number(dueRows[0]?.cnt ?? 0),
        Number(pendingRows[0]?.cnt ?? 0),
        todayStr
      )
    );
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(_request: Request, context: RouteContext) {
  try {
    const session = await requireSession();
    const { id } = await context.params;

    const existingRows = await appDb
      .select({
        id: subjects.id,
        userId: subjects.userId,
        isSystem: subjects.isSystem,
      })
      .from(subjects)
      .where(and(eq(subjects.id, id), visibleSubjectsWhere(session.user.id)))
      .limit(1);

    const existing = existingRows[0];
    if (!existing) {
      throw new AppError("NOT_FOUND", "Không tìm thấy môn học.", 404);
    }

    if (existing.isSystem) {
      throw new AppError(
        "FORBIDDEN",
        "Không thể xóa môn học dùng chung của hệ thống.",
        403
      );
    }

    await appDb
      .delete(subjects)
      .where(and(eq(subjects.id, id), eq(subjects.userId, session.user.id)));

    return ok({ deleted: true, id });
  } catch (error) {
    return handleApiError(error);
  }
}
