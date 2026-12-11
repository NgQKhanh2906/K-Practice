import crypto from "node:crypto";
import { and, desc, eq, gte, sql } from "drizzle-orm";
import type { NextRequest } from "next/server";
import { z } from "zod";
import { AppError, handleApiError, ok } from "@/lib/api-response";
import { requireSession } from "@/lib/auth/session";
import {
  ensureSharedCatalogReady,
  visibleStudyItemsWhere,
} from "@/lib/catalog/shared-catalog";
import { appDb } from "@/lib/db";
import { questionReports, studyItems, subjects } from "@/lib/db/schema";

const MAX_REPORTS_PER_HOUR = 15;

const createQuestionReportSchema = z.object({
  study_item_id: z.string().trim().min(1, "Thiếu mã câu hỏi cần báo lỗi."),
  reason: z.enum([
    "wrong_answer",
    "typo_formula",
    "outdated",
    "sql_test_bug",
    "other",
  ]),
  description: z
    .string()
    .trim()
    .min(10, "Vui lòng mô tả lỗi tối thiểu 10 ký tự để dễ kiểm tra.")
    .max(1500, "Mô tả tối đa 1.500 ký tự."),
});

export async function GET() {
  try {
    await ensureSharedCatalogReady();
    const session = await requireSession();
    const userId = session.user.id;

    const rows = await appDb
      .select({
        id: questionReports.id,
        studyItemId: questionReports.studyItemId,
        subjectId: questionReports.subjectId,
        subjectName: subjects.name,
        reason: questionReports.reason,
        description: questionReports.description,
        status: questionReports.status,
        createdAt: questionReports.createdAt,
        resolvedAt: questionReports.resolvedAt,
      })
      .from(questionReports)
      .innerJoin(subjects, eq(questionReports.subjectId, subjects.id))
      .where(eq(questionReports.userId, userId))
      .orderBy(desc(questionReports.createdAt))
      .limit(50);

    return ok(
      rows.map((row) => ({
        id: row.id,
        study_item_id: row.studyItemId,
        subject_id: row.subjectId,
        subject_name: row.subjectName,
        reason: row.reason,
        description: row.description,
        status: row.status,
        created_at: row.createdAt.toISOString(),
        resolved_at: row.resolvedAt ? row.resolvedAt.toISOString() : null,
      }))
    );
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    await ensureSharedCatalogReady();
    const session = await requireSession();
    const userId = session.user.id;

    const rawBody: unknown = await request.json();
    const parsed = createQuestionReportSchema.parse(rawBody);

    const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000);
    const [itemRows, recentCountRows] = await Promise.all([
      appDb
        .select({
          id: studyItems.id,
          subjectId: studyItems.subjectId,
        })
        .from(studyItems)
        .where(
          and(
            eq(studyItems.id, parsed.study_item_id),
            visibleStudyItemsWhere(userId)
          )
        )
        .limit(1),
      appDb
        .select({ cnt: sql<number>`COUNT(*)` })
        .from(questionReports)
        .where(
          and(
            eq(questionReports.userId, userId),
            gte(questionReports.createdAt, oneHourAgo)
          )
        ),
    ]);

    const item = itemRows[0];
    if (!item) {
      throw new AppError(
        "NOT_FOUND",
        "Không tìm thấy câu hỏi hoặc bạn không có quyền báo lỗi mục này.",
        404
      );
    }

    const recentCount = Number(recentCountRows[0]?.cnt ?? 0);
    if (recentCount >= MAX_REPORTS_PER_HOUR) {
      throw new AppError(
        "RATE_LIMITED",
        "Bạn đã gửi quá nhiều báo lỗi trong 1 giờ qua. Vui lòng thử lại sau.",
        429
      );
    }

    const id = crypto.randomUUID();
    const now = new Date();

    await appDb.insert(questionReports).values({
      id,
      userId,
      studyItemId: item.id,
      subjectId: item.subjectId,
      reason: parsed.reason,
      description: parsed.description,
      status: "open",
      createdAt: now,
    });

    return ok(
      {
        id,
        study_item_id: item.id,
        subject_id: item.subjectId,
        reason: parsed.reason,
        description: parsed.description,
        status: "open",
        created_at: now.toISOString(),
      },
      undefined,
      201
    );
  } catch (error) {
    return handleApiError(error);
  }
}
