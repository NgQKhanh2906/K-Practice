import crypto from "node:crypto";
import { and, eq, lte, sql } from "drizzle-orm";
import { handleApiError, ok } from "@/lib/api-response";
import { requireSession } from "@/lib/auth/session";
import {
  ensureUserFsrsCards,
  getEffectiveSubjectsForUser,
  visibleStudyItemsWhere,
} from "@/lib/catalog/shared-catalog";
import { appDb } from "@/lib/db";
import { documents, fsrsCards, studyItems, subjects } from "@/lib/db/schema";
import {
  buildSubjectSlug,
  computeDaysLeft,
  createSubjectSchema,
  deriveDepartmentPrefix,
  getTodayHcmDateString,
  serializeSubject,
} from "@/lib/subjects/helpers";

export async function GET() {
  try {
    const session = await requireSession();
    const userId = session.user.id;
    const todayStr = getTodayHcmDateString();
    const now = new Date();

    await ensureUserFsrsCards(userId);

    const [subjectRows, dueRows, pendingRows, itemBreakdownRows, docCountRows] =
      await Promise.all([
        getEffectiveSubjectsForUser(userId),
        appDb
          .select({
            subjectId: studyItems.subjectId,
            cnt: sql<number>`COUNT(*)`,
          })
          .from(fsrsCards)
          .innerJoin(studyItems, eq(fsrsCards.studyItemId, studyItems.id))
          .where(
            and(
              eq(fsrsCards.userId, userId),
              visibleStudyItemsWhere(userId),
              eq(studyItems.isVerified, true),
              lte(fsrsCards.due, now)
            )
          )
          .groupBy(studyItems.subjectId),
        appDb
          .select({
            subjectId: studyItems.subjectId,
            cnt: sql<number>`COUNT(*)`,
          })
          .from(studyItems)
          .where(
            and(
              visibleStudyItemsWhere(userId),
              eq(studyItems.isVerified, false)
            )
          )
          .groupBy(studyItems.subjectId),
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
        appDb
          .select({
            subjectId: documents.subjectId,
            cnt: sql<number>`COUNT(*)`,
          })
          .from(documents)
          .where(
            sql`(${documents.userId} = ${userId} OR ${documents.isSystem} = 1)`
          )
          .groupBy(documents.subjectId),
      ]);

    const dueMap = new Map<string, number>();
    for (const r of dueRows) {
      dueMap.set(r.subjectId, Number(r.cnt));
    }

    const pendingMap = new Map<string, number>();
    for (const r of pendingRows) {
      pendingMap.set(r.subjectId, Number(r.cnt));
    }

    const breakdownMap = new Map<
      string,
      { mcq: number; essay: number; sql: number; documents: number }
    >();
    const ensureBreakdown = (subjectId: string) => {
      let entry = breakdownMap.get(subjectId);
      if (!entry) {
        entry = { mcq: 0, essay: 0, sql: 0, documents: 0 };
        breakdownMap.set(subjectId, entry);
      }
      return entry;
    };
    for (const r of itemBreakdownRows) {
      const entry = ensureBreakdown(r.subjectId);
      if (r.itemType === "mcq") entry.mcq = Number(r.cnt);
      else if (r.itemType === "essay") entry.essay = Number(r.cnt);
      else if (r.itemType === "sql") entry.sql = Number(r.cnt);
    }
    for (const r of docCountRows) {
      const entry = ensureBreakdown(r.subjectId);
      entry.documents = Number(r.cnt);
    }

    const data = subjectRows.map((row) => ({
      ...serializeSubject(
        row,
        dueMap.get(row.id) ?? 0,
        pendingMap.get(row.id) ?? 0,
        todayStr
      ),
      item_counts: breakdownMap.get(row.id) ?? {
        mcq: 0,
        essay: 0,
        sql: 0,
        documents: 0,
      },
    }));

    return ok(data);
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: Request) {
  try {
    const session = await requireSession();
    const rawBody: unknown = await request.json();
    const parsed = createSubjectSchema.parse(rawBody);

    const todayStr = getTodayHcmDateString();
    const daysLeft = computeDaysLeft(parsed.exam_date, todayStr);
    const targetRetention = daysLeft <= 14 ? "0.95" : "0.90";
    const id = crypto.randomUUID();
    const now = new Date();

    await appDb.insert(subjects).values({
      id,
      userId: session.user.id,
      name: parsed.name,
      code: parsed.code ? parsed.code : null,
      slug: buildSubjectSlug(parsed.name, id),
      departmentPrefix: deriveDepartmentPrefix(parsed.code, parsed.name),
      examDate: parsed.exam_date,
      bufferDays: parsed.buffer_days,
      severityWeight: parsed.severity_weight.toFixed(2),
      dailyUnitMinutes: parsed.daily_unit_minutes,
      targetRetention,
      masteryScore: "0.000",
      color: parsed.color,
      createdAt: now,
      updatedAt: now,
    });

    const created = await appDb
      .select()
      .from(subjects)
      .where(and(eq(subjects.id, id), eq(subjects.userId, session.user.id)))
      .limit(1);

    return ok(serializeSubject(created[0], 0, 0, todayStr), undefined, 201);
  } catch (error) {
    return handleApiError(error);
  }
}
