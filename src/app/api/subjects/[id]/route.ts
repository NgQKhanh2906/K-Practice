import { and, eq, lte, sql } from "drizzle-orm";
import { AppError, handleApiError, ok } from "@/lib/api-response";
import { requireSession } from "@/lib/auth/session";
import { appDb } from "@/lib/db";
import { fsrsCards, studyItems, subjects } from "@/lib/db/schema";
import {
  computeDaysLeft,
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

    const existingRows = await appDb
      .select()
      .from(subjects)
      .where(and(eq(subjects.id, id), eq(subjects.userId, session.user.id)))
      .limit(1);

    const existing = existingRows[0];
    if (!existing) {
      throw new AppError("NOT_FOUND", "Không tìm thấy môn học.", 404);
    }

    const todayStr = getTodayHcmDateString();
    const nextExamDate = parsed.exam_date ?? existing.examDate;
    const daysLeft = computeDaysLeft(nextExamDate, todayStr);
    const nextTargetRetention = daysLeft <= 14 ? "0.95" : "0.90";

    await appDb
      .update(subjects)
      .set({
        name: parsed.name ?? existing.name,
        code:
          parsed.code !== undefined ? parsed.code || null : existing.code,
        examDate: nextExamDate,
        bufferDays: parsed.buffer_days ?? existing.bufferDays,
        severityWeight:
          parsed.severity_weight !== undefined
            ? parsed.severity_weight.toFixed(2)
            : existing.severityWeight,
        dailyUnitMinutes:
          parsed.daily_unit_minutes ?? existing.dailyUnitMinutes,
        targetRetention: nextTargetRetention,
        color: parsed.color ?? existing.color,
        updatedAt: new Date(),
      })
      .where(and(eq(subjects.id, id), eq(subjects.userId, session.user.id)));

    const now = new Date();
    const [updatedRows, dueRows, pendingRows] = await Promise.all([
      appDb
        .select()
        .from(subjects)
        .where(and(eq(subjects.id, id), eq(subjects.userId, session.user.id)))
        .limit(1),
      appDb
        .select({ cnt: sql<number>`COUNT(*)` })
        .from(fsrsCards)
        .innerJoin(studyItems, eq(fsrsCards.studyItemId, studyItems.id))
        .where(
          and(
            eq(fsrsCards.userId, session.user.id),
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
            eq(studyItems.userId, session.user.id),
            eq(studyItems.subjectId, id),
            eq(studyItems.isVerified, false)
          )
        ),
    ]);

    return ok(
      serializeSubject(
        updatedRows[0],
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
      .select({ id: subjects.id })
      .from(subjects)
      .where(and(eq(subjects.id, id), eq(subjects.userId, session.user.id)))
      .limit(1);

    if (!existingRows[0]) {
      throw new AppError("NOT_FOUND", "Không tìm thấy môn học.", 404);
    }

    await appDb
      .delete(subjects)
      .where(and(eq(subjects.id, id), eq(subjects.userId, session.user.id)));

    return ok({ deleted: true, id });
  } catch (error) {
    return handleApiError(error);
  }
}
