import crypto from "node:crypto";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { AppError, handleApiError, ok } from "@/lib/api-response";
import { SQL_TAXONOMY_TAGS } from "@/lib/ai/schemas";
import { requireSession } from "@/lib/auth/session";
import {
  visibleStudyItemsWhere,
} from "@/lib/catalog/shared-catalog";
import { appDb } from "@/lib/db";
import {
  fsrsCards,
  studyItems,
  type EssayContent,
  type McqContent,
  type SqlContent,
  type StudyItemContent,
} from "@/lib/db/schema";
import {
  sqlContentSchema,
  validateSqlContentScripts,
} from "@/lib/sql-judge/content-schema";

interface RouteContext {
  params: Promise<{ id: string }>;
}

const mcqPatchContentSchema = z.object({
  question_markdown: z.string().trim().min(1, "Thiếu nội dung câu hỏi."),
  options: z.array(z.string().trim().min(1)).min(2).max(6),
  correct_answer: z.number().int().min(0).max(5),
  explanation: z.string().optional().default(""),
  source_page: z.number().int().min(1).nullable().optional(),
});

const essayPatchContentSchema = z.object({
  prompt_markdown: z.string().trim().min(1, "Thiếu đề tự luận."),
  model_answer_markdown: z.string().optional().default(""),
  rubric_checklist: z
    .array(
      z.object({
        id: z.string().min(1),
        key_concept: z.string().min(1),
        point_weight: z.number().positive().max(1),
        source_chunk_id: z.string().min(1),
        source_page: z.number().int().min(1),
      })
    )
    .default([]),
  point_tier: z
    .union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)])
    .nullable()
    .optional(),
  question_code: z.string().trim().max(120).nullable().optional(),
  source_origin: z.enum(["pdf", "word", "merged"]).nullable().optional(),
  chapter: z.string().trim().max(255).nullable().optional(),
  key_takeaways: z.array(z.string().trim().min(1)).max(50).optional(),
  source_page: z.number().int().min(1).nullable().optional(),
});

const patchStudyItemSchema = z.object({
  is_verified: z.boolean().optional(),
  topic_tag: z.string().trim().min(1).max(120).optional(),
  taxonomy_tag: z.enum(SQL_TAXONOMY_TAGS).nullable().optional(),
  difficulty_level: z.number().int().min(1).max(3).optional(),
  content_json: z.record(z.string(), z.unknown()).optional(),
});

export async function PATCH(request: Request, context: RouteContext) {
  try {
    const session = await requireSession();
    const { id } = await context.params;
    const rawBody: unknown = await request.json();
    const parsed = patchStudyItemSchema.parse(rawBody);

    const existingRows = await appDb
      .select()
      .from(studyItems)
      .where(
        and(eq(studyItems.id, id), visibleStudyItemsWhere(session.user.id))
      )
      .limit(1);

    const existing = existingRows[0];
    if (!existing) {
      throw new AppError("NOT_FOUND", "Không tìm thấy mục học tập.", 404);
    }
    if (existing.isSystem) {
      throw new AppError(
        "FORBIDDEN",
        "Không thể chỉnh sửa nội dung câu hỏi dùng chung của hệ thống.",
        403
      );
    }

    const nextIsVerified = parsed.is_verified ?? existing.isVerified;
    let nextContentJson: StudyItemContent = existing.contentJson;
    if (parsed.content_json) {
      const mergedContent: Record<string, unknown> = {
        ...(existing.contentJson as unknown as Record<string, unknown>),
        ...parsed.content_json,
      };
      if (existing.itemType === "mcq") {
        const mcq = mcqPatchContentSchema.parse(mergedContent);
        if (mcq.correct_answer >= mcq.options.length) {
          throw new AppError(
            "VALIDATION_ERROR",
            "Chỉ số correct_answer vượt quá số lượng phương án.",
            400
          );
        }
        nextContentJson = mcq satisfies McqContent;
      } else if (existing.itemType === "essay") {
        nextContentJson = essayPatchContentSchema.parse(
          mergedContent
        ) satisfies EssayContent;
      } else {
        const parsedSql = sqlContentSchema.parse(
          mergedContent
        ) satisfies SqlContent;
        validateSqlContentScripts(parsedSql);
        nextContentJson = parsedSql;
      }
    }

    const nextTopicTag = parsed.topic_tag ?? existing.topicTag;
    const nextTaxonomyTag =
      parsed.taxonomy_tag !== undefined
        ? parsed.taxonomy_tag
        : existing.taxonomyTag;
    const nextDifficultyLevel =
      parsed.difficulty_level ?? existing.difficultyLevel;
    const now = new Date();
    let fsrsCardCreated = false;

    await appDb.transaction(async (tx) => {
      await tx
        .update(studyItems)
        .set({
          isVerified: nextIsVerified,
          topicTag: nextTopicTag,
          taxonomyTag: nextTaxonomyTag,
          difficultyLevel: nextDifficultyLevel,
          contentJson: nextContentJson,
          updatedAt: now,
        })
        .where(
          and(eq(studyItems.id, id), eq(studyItems.userId, session.user.id))
        );

      if (nextIsVerified) {
        const insertRes = await tx
          .insert(fsrsCards)
          .values({
            id: crypto.randomUUID(),
            userId: session.user.id,
            studyItemId: existing.id,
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
          })
          .onDuplicateKeyUpdate({
            set: { updatedAt: now },
          });

        const header = Array.isArray(insertRes) ? insertRes[0] : insertRes;
        const affectedRows =
          header && typeof header === "object" && "affectedRows" in header
            ? Number(header.affectedRows)
            : 1;
        fsrsCardCreated = affectedRows === 1;
      }
    });

    return ok({
      id: existing.id,
      subject_id: existing.subjectId,
      document_id: existing.documentId,
      item_type: existing.itemType,
      topic_tag: nextTopicTag,
      taxonomy_tag: nextTaxonomyTag,
      difficulty_level: nextDifficultyLevel,
      confidence_score: Number(existing.confidenceScore),
      content_json: nextContentJson,
      source_chunk_ids: existing.sourceChunkIds,
      is_verified: nextIsVerified,
      fsrs_card_created: fsrsCardCreated,
      created_at: existing.createdAt.toISOString(),
      updated_at: now.toISOString(),
    });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(_request: Request, context: RouteContext) {
  try {
    const session = await requireSession();
    const { id } = await context.params;

    const existingRows = await appDb
      .select({ id: studyItems.id, isSystem: studyItems.isSystem })
      .from(studyItems)
      .where(
        and(eq(studyItems.id, id), visibleStudyItemsWhere(session.user.id))
      )
      .limit(1);

    if (!existingRows[0]) {
      throw new AppError("NOT_FOUND", "Không tìm thấy mục học tập.", 404);
    }
    if (existingRows[0].isSystem) {
      throw new AppError(
        "FORBIDDEN",
        "Không thể xóa câu hỏi dùng chung của hệ thống.",
        403
      );
    }

    await appDb
      .delete(studyItems)
      .where(
        and(eq(studyItems.id, id), eq(studyItems.userId, session.user.id))
      );

    return ok({ deleted: true, id });
  } catch (error) {
    return handleApiError(error);
  }
}
