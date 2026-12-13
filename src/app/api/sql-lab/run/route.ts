import { and, eq } from "drizzle-orm";
import type { NextRequest } from "next/server";
import { z } from "zod";
import { AppError, handleApiError, ok } from "@/lib/api-response";
import { requireSession } from "@/lib/auth/session";
import { visibleStudyItemsWhere } from "@/lib/catalog/shared-catalog";
import { appDb } from "@/lib/db";
import { studyItems, type SqlContent } from "@/lib/db/schema";
import { enforceUserRateLimit } from "@/lib/server/rate-limit";
import { validateUserSql } from "@/lib/sql-judge/guard";
import { runInSandbox } from "@/lib/sql-judge/runner";

const runSqlSchema = z.object({
  study_item_id: z.string().trim().min(1, "Thiếu study_item_id."),
  user_sql: z.string(),
});

export async function POST(request: NextRequest) {
  try {
    const session = await requireSession();
    enforceUserRateLimit(session.user.id, {
      namespace: "sql-sandbox",
      maxRequests: 30,
      windowMs: 60_000,
    });
    const rawBody: unknown = await request.json();
    const parsed = runSqlSchema.parse(rawBody);

    validateUserSql(parsed.user_sql, "run");

    const rows = await appDb
      .select({
        id: studyItems.id,
        itemType: studyItems.itemType,
        contentJson: studyItems.contentJson,
      })
      .from(studyItems)
      .where(
        and(
          eq(studyItems.id, parsed.study_item_id),
          visibleStudyItemsWhere(session.user.id)
        )
      )
      .limit(1);

    const item = rows[0];
    if (!item || item.itemType !== "sql") {
      throw new AppError("NOT_FOUND", "Không tìm thấy bài tập SQL.", 404);
    }

    const content = item.contentJson as SqlContent;

    const result = await runInSandbox({
      setupDdlSql: content.setup_ddl_sql ?? "",
      seedDmlSql: content.seed_dml_sql ?? "",
      querySql: parsed.user_sql,
      gradingMode: "run",
      timeoutMs: 3000,
      deferCleanup: true,
    });

    return ok({
      columns: result.columns,
      rows: result.rows,
      row_count: result.row_count,
      execution_time_ms: result.execution_time_ms,
      truncated: result.truncated,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
