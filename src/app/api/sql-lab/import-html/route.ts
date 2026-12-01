import crypto from "node:crypto";
import { generateObject } from "ai";
import { and, eq } from "drizzle-orm";
import type { NextRequest } from "next/server";
import { AppError, handleApiError, ok } from "@/lib/api-response";
import {
  getGeminiModels,
  resolveGeminiKeyChain,
  runWithGeminiRotation,
} from "@/lib/ai/key-manager";
import { buildSqlSandboxGenerationSystemPrompt } from "@/lib/ai/prompts";
import { sqlSandboxGenerationSchema } from "@/lib/ai/schemas";
import { requireSession } from "@/lib/auth/session";
import { appDb } from "@/lib/db";
import {
  fsrsCards,
  studyItems,
  subjects,
  users,
  type SqlContent,
} from "@/lib/db/schema";
import { parseDblabHtml } from "@/lib/parsers/dblab-html-parser";
import { judgeSqlSubmission } from "@/lib/sql-judge/comparator";
import { validateUserSql } from "@/lib/sql-judge/guard";

const MAX_HTML_BYTES = 5 * 1024 * 1024;

function collectHtmlFiles(formData: FormData): File[] {
  const candidates = [
    ...formData.getAll("files[]"),
    ...formData.getAll("files"),
    ...formData.getAll("file"),
  ];
  const files: File[] = [];
  for (const entry of candidates) {
    if (entry instanceof File && entry.size >= 0) {
      files.push(entry);
    }
  }
  return files;
}

export async function POST(request: NextRequest) {
  try {
    const session = await requireSession();
    const userId = session.user.id;
    const formData = await request.formData();

    const subjectIdRaw = formData.get("subject_id");
    const subjectId =
      typeof subjectIdRaw === "string" ? subjectIdRaw.trim() : "";

    if (!subjectId) {
      throw new AppError(
        "VALIDATION_ERROR",
        "Thiếu subject_id khi nhập đề HTML SQL.",
        400
      );
    }

    const files = collectHtmlFiles(formData);
    if (files.length === 0) {
      throw new AppError(
        "VALIDATION_ERROR",
        "Vui lòng chọn ít nhất một tệp .html đề bài SQL.",
        400
      );
    }

    for (const file of files) {
      if (file.size > MAX_HTML_BYTES) {
        throw new AppError(
          "PAYLOAD_TOO_LARGE",
          `Tệp '${file.name}' vượt quá giới hạn 5 MB cho tệp HTML.`,
          413
        );
      }
    }

    const [subjectRows, userRows] = await Promise.all([
      appDb
        .select({ id: subjects.id, name: subjects.name })
        .from(subjects)
        .where(and(eq(subjects.id, subjectId), eq(subjects.userId, userId)))
        .limit(1),
      appDb
        .select({ encryptedGeminiKeys: users.encryptedGeminiKeys })
        .from(users)
        .where(eq(users.id, userId))
        .limit(1),
    ]);

    const subject = subjectRows[0];
    if (!subject) {
      throw new AppError("NOT_FOUND", "Không tìm thấy môn học.", 404);
    }

    const keyChain = resolveGeminiKeyChain({
      userEncryptedKeysJson: userRows[0]?.encryptedGeminiKeys,
      purpose: "sql",
    });

    const systemPrompt = buildSqlSandboxGenerationSystemPrompt({
      subjectName: subject.name,
    });

    const imported: Array<{
      study_item_id: string;
      title: string;
      taxonomy_tag: string;
      grading_mode: "dql" | "dml" | "ddl";
      sandbox_verified: boolean;
    }> = [];

    const failed: Array<{
      filename: string;
      error: string;
    }> = [];

    for (const file of files) {
      const lowerName = file.name.toLowerCase();
      if (!lowerName.endsWith(".html") && !lowerName.endsWith(".htm")) {
        failed.push({
          filename: file.name,
          error: "Chỉ hỗ trợ định dạng tệp .html hoặc .htm.",
        });
        continue;
      }

      try {
        const htmlContent = await file.text();
        const parsedProblem = parseDblabHtml(htmlContent, file.name);

        const tablesSummary = parsedProblem.sampleTables
          .map(
            (tbl) =>
              `Bảng ${tbl.tableName} (${tbl.headers.join(", ")}):\n${tbl.rows
                .slice(0, 10)
                .map((r) => `  - ${r.join(" | ")}`)
                .join("\n")}`
          )
          .join("\n\n");

        const userPrompt = [
          `Mã bài: ${parsedProblem.code}`,
          `Tiêu đề: ${parsedProblem.title}`,
          "",
          "NỘI DUNG ĐỀ BÀI:",
          parsedProblem.promptMarkdown,
          tablesSummary ? `\nDỮ LIỆU BẢNG MẪU:\n${tablesSummary}` : "",
          "",
          "Hãy chuyển đổi đề bài trên thành kịch bản SQL Sandbox MySQL 8.0 hoàn chỉnh theo đúng schema.",
        ]
          .filter(Boolean)
          .join("\n");

        const aiResult = await runWithGeminiRotation(
          keyChain,
          async (apiKey) => {
            const models = getGeminiModels(apiKey);
            return generateObject({
              model: models.standard,
              schema: sqlSandboxGenerationSchema,
              system: systemPrompt,
              prompt: userPrompt,
            });
          }
        );

        const generated = aiResult.object;

        const sqlContent: SqlContent = {
          title: generated.title,
          prompt_markdown: generated.prompt_markdown,
          grading_mode: generated.grading_mode,
          check_order: generated.check_order,
          strict_column_names: generated.strict_column_names,
          target_tables: generated.target_tables,
          setup_ddl_sql: generated.setup_ddl_sql,
          seed_dml_sql: generated.seed_dml_sql,
          ddl_assertions: generated.ddl_assertions,
          reference_sql: generated.reference_sql,
          faded_template: generated.faded_template,
          parsons_blocks: generated.parsons_blocks,
          explanation: generated.explanation,
          sandbox_verified: false,
        };

        validateUserSql(generated.reference_sql, generated.grading_mode);

        const verification = await judgeSqlSubmission({
          userSql: generated.reference_sql,
          content: sqlContent,
          timeoutMs: 3000,
        });

        if (verification.verdict !== "Accepted") {
          failed.push({
            filename: file.name,
            error:
              verification.diff?.summary ??
              "Kịch bản SQL AI sinh không vượt qua kiểm chứng tự động trên Sandbox.",
          });
          continue;
        }

        sqlContent.sandbox_verified = true;

        const studyItemId = crypto.randomUUID();
        const cardId = crypto.randomUUID();
        const now = new Date();

        await appDb.transaction(async (tx) => {
          await tx.insert(studyItems).values({
            id: studyItemId,
            userId,
            subjectId: subject.id,
            documentId: null,
            itemType: "sql",
            topicTag: parsedProblem.code,
            taxonomyTag: generated.taxonomy_tag,
            difficultyLevel: 2,
            confidenceScore: "1.00",
            contentJson: sqlContent,
            sourceChunkIds: null,
            isVerified: true,
            createdAt: now,
            updatedAt: now,
          });

          await tx.insert(fsrsCards).values({
            id: cardId,
            userId,
            studyItemId,
            state: "new",
            due: now,
            stability: 0,
            difficulty: 0,
            elapsedDays: 0,
            scheduledDays: 0,
            reps: 0,
            lapses: 0,
            consecutiveAgain: 0,
            lastReview: null,
            createdAt: now,
            updatedAt: now,
          });
        });

        imported.push({
          study_item_id: studyItemId,
          title: generated.title,
          taxonomy_tag: generated.taxonomy_tag,
          grading_mode: generated.grading_mode,
          sandbox_verified: true,
        });
      } catch (fileError) {
        if (
          fileError instanceof AppError &&
          fileError.code === "GEMINI_RATE_LIMITED" &&
          imported.length === 0 &&
          failed.length === 0
        ) {
          throw fileError;
        }

        const errMessage =
          fileError instanceof Error
            ? fileError.message
            : "Lỗi không xác định khi phân tích đề HTML SQL.";
        failed.push({
          filename: file.name,
          error: errMessage,
        });
      }
    }

    return ok({ imported, failed }, undefined, 201);
  } catch (error) {
    return handleApiError(error);
  }
}
