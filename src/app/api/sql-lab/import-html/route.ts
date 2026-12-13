import crypto from "node:crypto";
import { generateObject } from "ai";
import { and, eq } from "drizzle-orm";
import type { NextRequest } from "next/server";
import { z } from "zod";
import { AppError, handleApiError, ok } from "@/lib/api-response";
import {
  getGeminiModels,
  resolveGeminiKeyChain,
  runWithGeminiRotation,
} from "@/lib/ai/key-manager";
import { buildSqlSandboxGenerationSystemPrompt } from "@/lib/ai/prompts";
import {
  SQL_TAXONOMY_TAGS,
  sqlSandboxGenerationSchema,
} from "@/lib/ai/schemas";
import { requireSession } from "@/lib/auth/session";
import { ensureSharedCatalogReady } from "@/lib/catalog/bootstrap";
import { getEffectiveSubjectForUser } from "@/lib/catalog/shared-catalog";
import { appDb } from "@/lib/db";
import {
  documents,
  fsrsCards,
  studyItems,
  users,
  type SqlContent,
  type SqlTaxonomyTag,
} from "@/lib/db/schema";
import { parseDblabHtml } from "@/lib/parsers/dblab-html-parser";
import { enforceUserRateLimit } from "@/lib/server/rate-limit";
import { judgeSqlSubmission } from "@/lib/sql-judge/comparator";
import {
  sqlContentSchema,
  validateSqlContentScripts,
} from "@/lib/sql-judge/content-schema";
import {
  buildFadedTemplateFromSql,
  buildParsonsBlocksFromSql,
  extractTargetTablesFromSql,
  MAX_DBLAB_HTML_BYTES,
} from "@/lib/sql-judge/import-helpers";

const importJsonSchema = z.object({
  subject_id: z.string().trim().min(1, "Vui lòng chọn môn học.").optional(),
  filename: z.string().trim().max(255).optional(),
  html_content: z.string().min(1, "Nội dung tệp HTML không được để trống."),
  preview_only: z.boolean().optional().default(false),
  mode: z.enum(["ai", "manual"]).optional().default("ai"),
  verify_in_sandbox: z.boolean().optional().default(true),
  difficulty_level: z.number().int().min(1).max(5).optional().default(2),
  // Manual mode fields
  manual_title: z.string().trim().max(200).optional(),
  manual_grading_mode: z.enum(["dql", "dml", "ddl"]).optional().default("dql"),
  manual_taxonomy_tag: z
    .enum(SQL_TAXONOMY_TAGS)
    .optional()
    .default("09_retrieval"),
  manual_setup_ddl: z.string().max(50_000).optional().default(""),
  manual_seed_dml: z.string().max(50_000).optional().default(""),
  manual_reference_sql: z.string().max(50_000).optional().default(""),
  manual_explanation: z.string().max(10_000).optional().default(""),
});

async function extractRequestPayload(
  request: NextRequest
): Promise<z.infer<typeof importJsonSchema>> {
  const contentType = request.headers.get("content-type") ?? "";

  if (contentType.includes("multipart/form-data")) {
    const formData = await request.formData();
    const file = formData.get("file");
    let htmlContent = String(formData.get("html_content") ?? "");
    let filename = String(formData.get("filename") ?? "");

    if (file instanceof File) {
      if (file.size > MAX_DBLAB_HTML_BYTES) {
        throw new AppError(
          "VALIDATION_ERROR",
          "Tệp HTML vượt quá giới hạn cho phép (tối đa 2 MB).",
          400
        );
      }
      const lowerName = file.name.toLowerCase();
      if (!lowerName.endsWith(".html") && !lowerName.endsWith(".htm")) {
        throw new AppError(
          "VALIDATION_ERROR",
          "Chỉ hỗ trợ tệp định dạng .html hoặc .htm từ DBLab.",
          400
        );
      }
      filename = filename || file.name;
      htmlContent = await file.text();
    }

    if (Buffer.byteLength(htmlContent, "utf8") > MAX_DBLAB_HTML_BYTES) {
      throw new AppError(
        "VALIDATION_ERROR",
        "Nội dung HTML vượt quá giới hạn cho phép (tối đa 2 MB).",
        400
      );
    }

    return importJsonSchema.parse({
      subject_id: formData.get("subject_id")
        ? String(formData.get("subject_id"))
        : undefined,
      filename: filename || undefined,
      html_content: htmlContent,
      preview_only: String(formData.get("preview_only") ?? "false") === "true",
      mode: (String(formData.get("mode") ?? "ai") as "ai" | "manual") || "ai",
      verify_in_sandbox:
        String(formData.get("verify_in_sandbox") ?? "true") !== "false",
      difficulty_level: Number(formData.get("difficulty_level") ?? 2) || 2,
      manual_title: formData.get("manual_title")
        ? String(formData.get("manual_title"))
        : undefined,
      manual_grading_mode:
        (String(formData.get("manual_grading_mode") ?? "dql") as
          | "dql"
          | "dml"
          | "ddl") || "dql",
      manual_taxonomy_tag: (String(
        formData.get("manual_taxonomy_tag") ?? "09_retrieval"
      ) as SqlTaxonomyTag),
      manual_setup_ddl: String(formData.get("manual_setup_ddl") ?? ""),
      manual_seed_dml: String(formData.get("manual_seed_dml") ?? ""),
      manual_reference_sql: String(formData.get("manual_reference_sql") ?? ""),
      manual_explanation: String(formData.get("manual_explanation") ?? ""),
    });
  }

  const rawBody: unknown = await request.json();
  const parsed = importJsonSchema.parse(rawBody);
  if (Buffer.byteLength(parsed.html_content, "utf8") > MAX_DBLAB_HTML_BYTES) {
    throw new AppError(
      "VALIDATION_ERROR",
      "Nội dung HTML vượt quá giới hạn cho phép (tối đa 2 MB).",
      400
    );
  }
  return parsed;
}

export async function POST(request: NextRequest) {
  try {
    await ensureSharedCatalogReady();
    const session = await requireSession();
    const userId = session.user.id;
    enforceUserRateLimit(userId, {
      namespace: "ai-sql",
      maxRequests: 20,
      windowMs: 60_000,
    });
    const payload = await extractRequestPayload(request);

    const parsedHtml = parseDblabHtml(payload.html_content, payload.filename);

    if (payload.preview_only) {
      return ok({
        code: parsedHtml.code,
        title: parsedHtml.title,
        prompt_markdown: parsedHtml.promptMarkdown,
        sample_tables: parsedHtml.sampleTables,
      });
    }

    if (!payload.subject_id) {
      throw new AppError(
        "VALIDATION_ERROR",
        "Vui lòng chọn môn học để lưu bài tập SQL.",
        400
      );
    }

    const [effectiveSubject, userRows] = await Promise.all([
      getEffectiveSubjectForUser(userId, payload.subject_id),
      appDb
        .select({ encryptedGeminiKeys: users.encryptedGeminiKeys })
        .from(users)
        .where(eq(users.id, userId))
        .limit(1),
    ]);

    if (!effectiveSubject) {
      throw new AppError("NOT_FOUND", "Không tìm thấy môn học đã chọn.", 404);
    }

    let taxonomyTag: SqlTaxonomyTag = payload.manual_taxonomy_tag;
    let sqlContent: SqlContent;

    if (payload.mode === "manual") {
      const refSql = payload.manual_reference_sql.trim();
      if (!refSql) {
        throw new AppError(
          "VALIDATION_ERROR",
          "Chế độ nhập thủ công yêu cầu cung cấp câu lệnh SQL đáp án mẫu (reference_sql).",
          400
        );
      }
      const targetTables = extractTargetTablesFromSql(
        `${payload.manual_setup_ddl}\n${refSql}`
      );
      sqlContent = {
        title: payload.manual_title?.trim() || parsedHtml.title,
        prompt_markdown: parsedHtml.promptMarkdown,
        grading_mode: payload.manual_grading_mode,
        check_order: /\bORDER\s+BY\b/i.test(refSql),
        strict_column_names: false,
        target_tables:
          targetTables.length > 0
            ? targetTables
            : parsedHtml.sampleTables.map((t) => t.tableName).slice(0, 6),
        setup_ddl_sql: payload.manual_setup_ddl.trim(),
        seed_dml_sql: payload.manual_seed_dml.trim(),
        ddl_assertions:
          payload.manual_grading_mode === "ddl"
            ? {
                expected_tables:
                  targetTables.length > 0 ? targetTables : ["target_table"],
                valid_inserts: [],
                invalid_inserts_must_fail: [],
              }
            : null,
        reference_sql: refSql,
        faded_template: buildFadedTemplateFromSql(refSql),
        parsons_blocks: buildParsonsBlocksFromSql(refSql),
        explanation:
          payload.manual_explanation.trim() ||
          "Bài tập SQL nhập từ đề DBLab HTML.",
        sandbox_verified: false,
      };
    } else {
      const keyChain = resolveGeminiKeyChain({
        userEncryptedKeysJson: userRows[0]?.encryptedGeminiKeys,
        purpose: "sql",
      });
      if (keyChain.length === 0) {
        throw new AppError(
          "VALIDATION_ERROR",
          "Chưa có Gemini API Key. Hãy thêm khóa miễn phí trong Cài đặt hoặc chuyển sang chế độ Nhập thủ công (không cần AI).",
          400
        );
      }

      const systemPrompt = buildSqlSandboxGenerationSystemPrompt({
        subjectName: effectiveSubject.name,
      });
      const userPrompt = [
        `Mã bài: ${parsedHtml.code}`,
        `Tiêu đề trích xuất: ${parsedHtml.title}`,
        "Nội dung đề bài DBLab (Markdown):",
        parsedHtml.promptMarkdown,
      ].join("\n\n");

      const generated = await runWithGeminiRotation(
        keyChain,
        async (apiKey) => {
          const { standard } = getGeminiModels(apiKey);
          const result = await generateObject({
            model: standard,
            schema: sqlSandboxGenerationSchema,
            system: systemPrompt,
            prompt: userPrompt,
            temperature: 0.15,
            abortSignal: AbortSignal.timeout(30_000),
          });
          return result.object;
        }
      );

      taxonomyTag = generated.taxonomy_tag;
      sqlContent = {
        title: generated.title || parsedHtml.title,
        prompt_markdown: generated.prompt_markdown || parsedHtml.promptMarkdown,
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
    }

    sqlContent = sqlContentSchema.parse(sqlContent);
    validateSqlContentScripts(sqlContent);

    // Optional live sandbox verification: self-check reference_sql in isolated sbx_<uuid>
    let sandboxNote: string | null = null;
    if (payload.verify_in_sandbox) {
      try {
        const selfCheck = await judgeSqlSubmission({
          userSql: sqlContent.reference_sql,
          content: sqlContent,
          timeoutMs: 3000,
          deferCleanup: true,
        });
        if (selfCheck.verdict === "Accepted") {
          sqlContent.sandbox_verified = true;
        } else {
          sandboxNote =
            selfCheck.diff?.summary ??
            "Câu lệnh mẫu chạy thử trên sandbox chưa tự khớp hoàn toàn; bạn có thể kiểm tra lại trong phòng Lab.";
        }
      } catch (sandboxErr) {
        if (sandboxErr instanceof AppError) {
          sandboxNote = `Chưa thể xác minh tự động trên SQL Sandbox: ${sandboxErr.message}`;
        } else {
          console.error("[SQL_IMPORT_SANDBOX_VERIFY_ERROR]", sandboxErr);
          sandboxNote = "Chưa thể xác minh tự động trên SQL Sandbox lúc này.";
        }
      }
    }

    const contentHash = crypto
      .createHash("sha256")
      .update(payload.html_content)
      .digest("hex");
    const now = new Date();

    // Upsert source document for traceability
    const existingDocRows = await appDb
      .select({ id: documents.id })
      .from(documents)
      .where(
        and(
          eq(documents.userId, userId),
          eq(documents.subjectId, effectiveSubject.id),
          eq(documents.contentHash, contentHash)
        )
      )
      .limit(1);

    let documentId = existingDocRows[0]?.id;
    if (!documentId) {
      documentId = crypto.randomUUID();
      await appDb.insert(documents).values({
        id: documentId,
        userId,
        subjectId: effectiveSubject.id,
        isSystem: false,
        title: payload.filename || parsedHtml.title,
        sourceType: "html_dblab",
        contentHash,
        parseStatus: "completed",
        totalPages: 1,
        processedPages: 1,
        rawMarkdown: parsedHtml.promptMarkdown,
        createdAt: now,
        updatedAt: now,
      });
    }

    const studyItemId = crypto.randomUUID();
    await appDb.insert(studyItems).values({
      id: studyItemId,
      userId,
      subjectId: effectiveSubject.id,
      documentId,
      isSystem: false,
      itemType: "sql",
      topicTag: parsedHtml.code,
      taxonomyTag,
      difficultyLevel: payload.difficulty_level,
      confidenceScore: sqlContent.sandbox_verified ? "1.00" : "0.85",
      contentJson: sqlContent,
      isVerified: true,
      createdAt: now,
      updatedAt: now,
    });

    await appDb
      .insert(fsrsCards)
      .values({
        id: crypto.randomUUID(),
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
        createdAt: now,
        updatedAt: now,
      })
      .onDuplicateKeyUpdate({
        set: { updatedAt: now },
      });

    return ok(
      {
        study_item_id: studyItemId,
        document_id: documentId,
        title: sqlContent.title,
        grading_mode: sqlContent.grading_mode,
        taxonomy_tag: taxonomyTag,
        sandbox_verified: Boolean(sqlContent.sandbox_verified),
        sandbox_note: sandboxNote,
      },
      undefined,
      201
    );
  } catch (error) {
    return handleApiError(error);
  }
}
