import crypto from "node:crypto";
import { generateObject } from "ai";
import { eq } from "drizzle-orm";
import type { NextRequest } from "next/server";
import { z } from "zod";
import { AppError, handleApiError, ok } from "@/lib/api-response";
import {
  getGeminiModels,
  resolveGeminiKeyChain,
  runWithGeminiRotation,
} from "@/lib/ai/key-manager";
import { buildEssayGenerationSystemPrompt } from "@/lib/ai/prompts";
import {
  essayGenerationResponseSchema,
  type GeneratedEssayQuestion,
} from "@/lib/ai/schemas";
import { requireSession } from "@/lib/auth/session";
import { getEffectiveSubjectForUser } from "@/lib/catalog/shared-catalog";
import { appDb } from "@/lib/db";
import {
  fsrsCards,
  studyItems,
  users,
  type EssayContent,
  type RubricChecklistItem,
} from "@/lib/db/schema";
import {
  filterUsableGeminiKeys,
  hybridSearchChunks,
  type HybridSearchResult,
} from "@/lib/rag/hybrid-search";
import { enforceUserRateLimit } from "@/lib/server/rate-limit";

const generateEssaySchema = z.object({
  subject_id: z.string().trim().min(1, "Vui lòng chọn môn học."),
  topic_query: z
    .string()
    .trim()
    .min(2, "Chủ đề cần sinh đề phải có ít nhất 2 ký tự.")
    .max(500, "Chủ đề tối đa 500 ký tự."),
  count: z.number().int().min(1).max(5).optional().default(2),
});

function normalizeChecklistWeights(items: RubricChecklistItem[]): RubricChecklistItem[] {
  if (items.length === 0) return items;
  const total = items.reduce((sum, item) => sum + (item.point_weight > 0 ? item.point_weight : 0), 0);
  if (total <= 0) {
    const equalWeight = Number((1 / items.length).toFixed(2));
    return items.map((item, idx) => ({
      ...item,
      point_weight:
        idx === items.length - 1
          ? Number((1 - equalWeight * (items.length - 1)).toFixed(2))
          : equalWeight,
    }));
  }

  let runningSum = 0;
  return items.map((item, idx) => {
    if (idx === items.length - 1) {
      return {
        ...item,
        point_weight: Number(Math.max(0.05, 1 - runningSum).toFixed(2)),
      };
    }
    const normalized = Number(Math.max(0.05, item.point_weight / total).toFixed(2));
    runningSum += normalized;
    return {
      ...item,
      point_weight: normalized,
    };
  });
}

function buildDeterministicOfflineQuestions(
  chunks: HybridSearchResult[],
  topicQuery: string,
  count: number
): GeneratedEssayQuestion[] {
  const questions: GeneratedEssayQuestion[] = [];

  for (let qIdx = 0; qIdx < count; qIdx += 1) {
    const primaryChunk = chunks[qIdx % chunks.length];
    const rawSentences = primaryChunk.content
      .split(/(?<=[.!?])\s+/)
      .map((s) => s.trim())
      .filter((s) => s.length >= 20);

    const concepts =
      rawSentences.length >= 3
        ? rawSentences.slice(0, 4)
        : [
            `Trình bày định nghĩa và vai trò cốt lõi của ${topicQuery} theo ${primaryChunk.heading_path ?? "giáo trình"}.`,
            `Phân tích cơ chế hoạt động và các điều kiện ràng buộc liên quan trong giáo trình (trang ${primaryChunk.page_number}).`,
            `Nêu ví dụ minh họa hoặc tình huống áp dụng thực tế gắn với ${topicQuery}.`,
          ];

    const checklistCount = Math.min(6, Math.max(3, concepts.length));
    const baseWeight = Number((1 / checklistCount).toFixed(2));

    const rubricChecklist = Array.from({ length: checklistCount }, (_, idx) => {
      const refChunk = chunks[(qIdx + idx) % chunks.length] ?? primaryChunk;
      return {
        id: `chk_${qIdx + 1}_${idx + 1}`,
        key_concept: concepts[idx] ?? concepts[0],
        point_weight:
          idx === checklistCount - 1
            ? Number((1 - baseWeight * (checklistCount - 1)).toFixed(2))
            : baseWeight,
        source_chunk_id: refChunk.chunk_id,
        source_page: refChunk.page_number,
      };
    });

    questions.push({
      topic_tag: primaryChunk.heading_path || topicQuery.slice(0, 80),
      difficulty_level: Math.min(3, 1 + (qIdx % 3)),
      prompt_markdown:
        qIdx === 0
          ? `Phân tích các nội dung trọng tâm về **${topicQuery}** dựa trên tài liệu *${primaryChunk.document_title}* (${primaryChunk.heading_path ?? "Chủ đề chính"}) và lấy ví dụ minh họa.`
          : `Trình bày cơ chế và điều kiện áp dụng liên quan đến **${topicQuery}** (góc độ ${qIdx + 1}: ${primaryChunk.heading_path ?? "Mở rộng"}) kèm phân tích tình huống.`,
      model_answer_markdown: [
        `Dựa trên tài liệu **${primaryChunk.document_title}** (trang ${primaryChunk.page_number}):`,
        "",
        ...rubricChecklist.map((item, idx) => `${idx + 1}. ${item.key_concept}`),
      ].join("\n"),
      rubric_checklist: rubricChecklist,
    });
  }

  return questions;
}

function groundAndValidateQuestions(
  rawQuestions: GeneratedEssayQuestion[],
  chunks: HybridSearchResult[],
  count: number
): Array<{
  topic_tag: string;
  difficulty_level: number;
  content_json: EssayContent;
  source_chunk_ids: Array<{ chunk_id: string; page_number: number }>;
}> {
  const chunkMap = new Map(chunks.map((c) => [c.chunk_id, c]));
  const selected = rawQuestions.slice(0, count);

  return selected.map((question, qIdx) => {
    const groundedChecklist: RubricChecklistItem[] = question.rubric_checklist
      .slice(0, 6)
      .map((item, cIdx) => {
        // Strictly validate source_chunk_id exists in retrieved chunkMap;
        // force source_page = retrievedChunk.page_number to prevent AI page fabrication.
        let retrievedChunk = chunkMap.get(item.source_chunk_id);
        if (!retrievedChunk) {
          retrievedChunk =
            chunks.find((c) => c.page_number === item.source_page) ??
            chunks[(qIdx + cIdx) % chunks.length];
        }

        return {
          id: item.id.trim() || `chk_${qIdx + 1}_${cIdx + 1}`,
          key_concept: item.key_concept.trim(),
          point_weight: item.point_weight,
          source_chunk_id: retrievedChunk.chunk_id,
          source_page: retrievedChunk.page_number,
        };
      });

    const normalizedChecklist = normalizeChecklistWeights(groundedChecklist);

    const uniqueSourceMap = new Map<string, number>();
    for (const item of normalizedChecklist) {
      uniqueSourceMap.set(item.source_chunk_id, item.source_page);
    }

    const sourceChunkIds = Array.from(uniqueSourceMap.entries()).map(
      ([chunk_id, page_number]) => ({ chunk_id, page_number })
    );

    return {
      topic_tag: question.topic_tag.trim().slice(0, 120) || "Tự luận RAG",
      difficulty_level: Math.min(3, Math.max(1, Math.round(question.difficulty_level))),
      content_json: {
        prompt_markdown: question.prompt_markdown.trim(),
        model_answer_markdown: question.model_answer_markdown.trim(),
        rubric_checklist: normalizedChecklist,
      },
      source_chunk_ids: sourceChunkIds,
    };
  });
}

export async function POST(request: NextRequest) {
  try {
    const session = await requireSession();
    const userId = session.user.id;
    enforceUserRateLimit(userId, {
      namespace: "ai-essay-gen",
      maxRequests: 15,
      windowMs: 60_000,
    });
    const rawBody: unknown = await request.json();
    const parsed = generateEssaySchema.parse(rawBody);

    const [subject, userRows] = await Promise.all([
      getEffectiveSubjectForUser(userId, parsed.subject_id),
      appDb
        .select({
          encryptedGeminiKeys: users.encryptedGeminiKeys,
        })
        .from(users)
        .where(eq(users.id, userId))
        .limit(1),
    ]);

    if (!subject) {
      throw new AppError("NOT_FOUND", "Không tìm thấy môn học.", 404);
    }

    const userEncryptedKeysJson = userRows[0]?.encryptedGeminiKeys ?? null;

    const chunks = await hybridSearchChunks({
      userId,
      subjectId: subject.id,
      query: parsed.topic_query,
      limit: 6,
      userEncryptedKeysJson,
    });

    if (chunks.length === 0) {
      throw new AppError(
        "NOT_FOUND",
        "Chưa tìm thấy đoạn giáo trình RAG phù hợp với chủ đề này. Hãy nạp và xử lý tài liệu cho môn học trước.",
        404
      );
    }

    const keyChain = filterUsableGeminiKeys(
      resolveGeminiKeyChain({
        userEncryptedKeysJson,
        purpose: "ocr_rag",
      })
    );

    let rawQuestions: GeneratedEssayQuestion[];
    let usedAi = false;

    if (keyChain.length > 0) {
      try {
        const systemPrompt = buildEssayGenerationSystemPrompt({
          subjectName: subject.name,
          topicQuery: parsed.topic_query,
          count: parsed.count,
          chunks: chunks.map((chunk) => ({
            id: chunk.chunk_id,
            pageNumber: chunk.page_number,
            headingPath: chunk.heading_path,
            content: chunk.content,
          })),
        });

        const aiResponse = await runWithGeminiRotation(
          keyChain,
          async (apiKey) => {
            const models = getGeminiModels(apiKey);
            return generateObject({
              model: models.standard,
              schema: essayGenerationResponseSchema,
              system: systemPrompt,
              prompt: `Hãy sinh đúng ${parsed.count} câu hỏi tự luận tiếng Việt cho chủ đề "${parsed.topic_query}" dựa trên các CHUNK giáo trình ở trên.`,
              abortSignal: AbortSignal.timeout(30_000),
            });
          }
        );

        rawQuestions = aiResponse.object.questions;
        usedAi = true;
      } catch (aiError) {
        console.warn(
          "[essay/generate] Gemini unavailable, using deterministic fallback:",
          aiError instanceof Error ? aiError.message : aiError
        );
        rawQuestions = buildDeterministicOfflineQuestions(
          chunks,
          parsed.topic_query,
          parsed.count
        );
      }
    } else {
      rawQuestions = buildDeterministicOfflineQuestions(
        chunks,
        parsed.topic_query,
        parsed.count
      );
    }

    const validatedQuestions = groundAndValidateQuestions(
      rawQuestions,
      chunks,
      parsed.count
    );

    const chunkDocMap = new Map(
      chunks.map((chunk) => [
        chunk.chunk_id,
        {
          document_id: chunk.document_id,
          document_title: chunk.document_title,
          heading_path: chunk.heading_path,
          page_number: chunk.page_number,
        },
      ])
    );

    const now = new Date();
    const primaryDocumentId = chunks[0].document_id;

    const createdRecords = await appDb.transaction(async (tx) => {
      const studyItemRows: Array<typeof studyItems.$inferInsert> = [];
      const fsrsCardRows: Array<typeof fsrsCards.$inferInsert> = [];
      const inserted: Array<{
        id: string;
        subject_id: string;
        subject_name: string;
        document_id: string | null;
        item_type: "essay";
        topic_tag: string;
        difficulty_level: number;
        is_verified: boolean;
        content_json: EssayContent;
        source_chunk_ids: Array<{ chunk_id: string; page_number: number }>;
        card_id: string;
        fsrs_state: "new";
        fsrs_lapses: number;
        fsrs_consecutive_again: number;
        chunk_sources: Record<
          string,
          {
            document_id: string;
            document_title: string;
            heading_path: string | null;
            page_number: number;
          }
        >;
        created_at: string;
      }> = [];

      for (const question of validatedQuestions) {
        const studyItemId = crypto.randomUUID();
        const cardId = crypto.randomUUID();

        studyItemRows.push({
          id: studyItemId,
          userId,
          isSystem: false,
          subjectId: subject.id,
          documentId: primaryDocumentId,
          itemType: "essay",
          topicTag: question.topic_tag,
          taxonomyTag: null,
          difficultyLevel: question.difficulty_level,
          confidenceScore: "1.00",
          contentJson: question.content_json,
          sourceChunkIds: question.source_chunk_ids,
          isVerified: true,
          createdAt: now,
          updatedAt: now,
        });

        fsrsCardRows.push({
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

        const chunkSources: Record<
          string,
          {
            document_id: string;
            document_title: string;
            heading_path: string | null;
            page_number: number;
          }
        > = {};
        for (const item of question.content_json.rubric_checklist) {
          const meta = chunkDocMap.get(item.source_chunk_id);
          if (meta) {
            chunkSources[item.source_chunk_id] = meta;
          }
        }

        inserted.push({
          id: studyItemId,
          subject_id: subject.id,
          subject_name: subject.name,
          document_id: primaryDocumentId,
          item_type: "essay",
          topic_tag: question.topic_tag,
          difficulty_level: question.difficulty_level,
          is_verified: true,
          content_json: question.content_json,
          source_chunk_ids: question.source_chunk_ids,
          card_id: cardId,
          fsrs_state: "new",
          fsrs_lapses: 0,
          fsrs_consecutive_again: 0,
          chunk_sources: chunkSources,
          created_at: now.toISOString(),
        });
      }

      if (studyItemRows.length > 0) {
        await tx.insert(studyItems).values(studyItemRows);
        await tx.insert(fsrsCards).values(fsrsCardRows);
      }

      return inserted;
    });

    return ok(
      {
        items: createdRecords,
        retrieved_chunks_count: chunks.length,
        used_ai: usedAi,
      },
      undefined,
      201
    );
  } catch (error) {
    return handleApiError(error);
  }
}
