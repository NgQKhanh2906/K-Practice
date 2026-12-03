import { and, desc, eq, isNotNull, isNull, sql } from "drizzle-orm";
import type { NextRequest } from "next/server";
import { z } from "zod";
import { handleApiError, ok } from "@/lib/api-response";
import { requireSession } from "@/lib/auth/session";
import {
  ensureSharedCatalogReady,
  visibleSubjectsWhere,
} from "@/lib/catalog/shared-catalog";
import { appDb } from "@/lib/db";
import { examAttempts, subjects } from "@/lib/db/schema";

const listAttemptsQuerySchema = z.object({
  subject_id: z.string().trim().min(1).optional(),
  mode: z.enum(["chapter", "mock", "weakness", "interleaved"]).optional(),
  status: z.enum(["completed", "in_progress"]).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional().default(20),
});

export async function GET(request: NextRequest) {
  try {
    const session = await requireSession();
    const userId = session.user.id;
    await ensureSharedCatalogReady();
    const { searchParams } = request.nextUrl;

    const query = listAttemptsQuerySchema.parse({
      subject_id: searchParams.get("subject_id") ?? undefined,
      mode: searchParams.get("mode") ?? undefined,
      status: searchParams.get("status") ?? undefined,
      limit: searchParams.get("limit") ?? undefined,
    });

    const conditions = [
      eq(examAttempts.userId, userId),
      visibleSubjectsWhere(userId),
    ];

    if (query.subject_id) {
      conditions.push(eq(examAttempts.subjectId, query.subject_id));
    }
    if (query.mode) {
      conditions.push(eq(examAttempts.mode, query.mode));
    }
    if (query.status === "completed") {
      conditions.push(isNotNull(examAttempts.completedAt));
    } else if (query.status === "in_progress") {
      conditions.push(isNull(examAttempts.completedAt));
    }

    const [rows, totalRows] = await Promise.all([
      appDb
        .select({
          id: examAttempts.id,
          subjectId: examAttempts.subjectId,
          subjectName: subjects.name,
          subjectColor: subjects.color,
          mode: examAttempts.mode,
          score: examAttempts.score,
          correctCount: examAttempts.correctCount,
          totalCount: examAttempts.totalCount,
          timeSpentSec: examAttempts.timeSpentSec,
          startedAt: examAttempts.startedAt,
          completedAt: examAttempts.completedAt,
        })
        .from(examAttempts)
        .innerJoin(subjects, eq(examAttempts.subjectId, subjects.id))
        .where(and(...conditions))
        .orderBy(desc(examAttempts.startedAt))
        .limit(query.limit),
      appDb
        .select({ cnt: sql<number>`COUNT(*)` })
        .from(examAttempts)
        .innerJoin(subjects, eq(examAttempts.subjectId, subjects.id))
        .where(and(...conditions)),
    ]);

    const data = rows.map((row) => ({
      id: row.id,
      subject_id: row.subjectId,
      subject_name: row.subjectName,
      subject_color: row.subjectColor,
      mode: row.mode,
      score: row.score !== null ? Number(row.score) : null,
      correct_count: row.correctCount,
      total_count: row.totalCount,
      time_spent_sec: row.timeSpentSec,
      started_at: row.startedAt.toISOString(),
      completed_at: row.completedAt ? row.completedAt.toISOString() : null,
      href: `/cbt/session/${row.id}`,
    }));

    return ok(data, {
      total: Number(totalRows[0]?.cnt ?? data.length),
      limit: query.limit,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
