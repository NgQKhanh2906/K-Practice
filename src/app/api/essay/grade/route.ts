import crypto from "node:crypto";
import { generateObject } from "ai";
import { and, eq, inArray } from "drizzle-orm";
import type { NextRequest } from "next/server";
import { z } from "zod";
import { AppError, handleApiError, ok } from "@/lib/api-response";
import {
  getGeminiModels,
  resolveGeminiKeyChain,
  runWithGeminiRotation,
} from "@/lib/ai/key-manager";
import { buildEssayGradingSystemPrompt } from "@/lib/ai/prompts";
import {
  essayGradingResponseSchema,
  type EssayChecklistGradeItem,
} from "@/lib/ai/schemas";
import { requireSession } from "@/lib/auth/session";
import { ensureSharedCatalogReady } from "@/lib/catalog/bootstrap";
import {
  visibleChunksWhere,
  visibleStudyItemsWhere,
} from "@/lib/catalog/shared-catalog";
import { appDb } from "@/lib/db";
import {
  documentChunks,
  documents,
  fsrsCards,
  reviewLogs,
  studyItems,
  users,
  type AiFeedbackJson,
  type EssayContent,
  type RubricChecklistItem,
} from "@/lib/db/schema";
import { isFeynmanLockActive, isLeechCard } from "@/lib/fsrs/fsrs-engine";
import {
  buildFallbackRubricChecklist,
  computeKeywordOverlapScore,
  filterUsableGeminiKeys,
  verifyChecklistEvidence,
} from "@/lib/rag/hybrid-search";
import { enforceUserRateLimit } from "@/lib/server/rate-limit";

const gradeEssaySchema = z.object({
  study_item_id: z.string().trim().min(1, "Thiếu mã câu tự luận."),
  student_answer: z
    .string()
    .trim()
    .min(1, "Vui lòng nhập câu trả lời trước khi chấm bài.")
    .max(20_000, "Câu trả lời tối đa 20.000 ký tự."),
  duration_ms: z.number().int().min(0).max(3_600_000).optional().default(0),
});

function buildDeterministicOfflineGrading(
  studentAnswer: string,
  checklist: RubricChecklistItem[]
): {
  checklist_results: EssayChecklistGradeItem[];
  overall_comment: string;
} {
  const sentences = studentAnswer
    .split(/(?<=[.!?\n])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);

  const candidateSegments =
    sentences.length > 0 ? sentences : [studentAnswer.trim()];

  const results: EssayChecklistGradeItem[] = checklist.map((item) => {
    const overallOverlap = computeKeywordOverlapScore(
      item.key_concept,
      studentAnswer
    );

    let bestSentence = "";
    let bestSentenceOverlap = 0;
    for (const seg of candidateSegments) {
      const segScore = computeKeywordOverlapScore(item.key_concept, seg);
      if (segScore > bestSentenceOverlap) {
        bestSentenceOverlap = segScore;
        bestSentence = seg;
      }
    }

    if (overallOverlap >= 0.42 && bestSentenceOverlap >= 0.25 && bestSentence) {
      return {
        checklist_id: item.id,
        status: "full",
        student_quote: bestSentence,
        comment: "Bài làm đã nêu đầy đủ ý chính và khái niệm trọng tâm.",
      };
    }

    if (overallOverlap >= 0.18 && bestSentence) {
      return {
        checklist_id: item.id,
        status: "partial",
        student_quote: bestSentence,
        comment:
          "Bài làm có đề cập một phần ý nhưng cần bổ sung thuật ngữ hoặc cơ chế cụ thể hơn.",
      };
    }

    return {
      checklist_id: item.id,
      status: "missing",
      student_quote: "",
      comment: "Bài làm chưa thể hiện rõ ý chính này.",
    };
  });

  const fullCount = results.filter((r) => r.status === "full").length;
  const partialCount = results.filter((r) => r.status === "partial").length;

  return {
    checklist_results: results,
    overall_comment: `Đánh giá theo từ khóa giáo trình: đạt đầy đủ ${fullCount}/${checklist.length} ý, đạt một phần ${partialCount} ý.`,
  };
}

export async function POST(request: NextRequest) {
  try {
    await ensureSharedCatalogReady();
    const session = await requireSession();
    const userId = session.user.id;
    enforceUserRateLimit(userId, {
      namespace: "ai-essay",
      maxRequests: 20,
      windowMs: 60_000,
    });
    const rawBody: unknown = await request.json();
    const parsed = gradeEssaySchema.parse(rawBody);

    const [itemRows, userRows] = await Promise.all([
      appDb
        .select()
        .from(studyItems)
        .where(
          and(
            eq(studyItems.id, parsed.study_item_id),
            visibleStudyItemsWhere(userId)
          )
        )
        .limit(1),
      appDb
        .select({
          encryptedGeminiKeys: users.encryptedGeminiKeys,
          feynmanGateEnabled: users.feynmanGateEnabled,
        })
        .from(users)
        .where(eq(users.id, userId))
        .limit(1),
    ]);

    const item = itemRows[0];
    if (!item || item.itemType !== "essay") {
      throw new AppError("NOT_FOUND", "Không tìm thấy câu hỏi tự luận.", 404);
    }

    const content = item.contentJson as EssayContent;
    const rawChecklist = Array.isArray(content.rubric_checklist)
      ? content.rubric_checklist
      : [];
    const firstSource = Array.isArray(item.sourceChunkIds)
      ? item.sourceChunkIds[0]
      : undefined;
    const checklist =
      rawChecklist.length > 0
        ? rawChecklist
        : buildFallbackRubricChecklist({
            modelAnswerMarkdown: content.model_answer_markdown ?? "",
            sourceChunkId: firstSource?.chunk_id,
            sourcePage: firstSource?.page_number,
          });

    if (checklist.length === 0) {
      throw new AppError(
        "VALIDATION_ERROR",
        "Câu hỏi tự luận này chưa có đáp án mẫu hoặc tiêu chí chấm.",
        400
      );
    }

    const existingCardRows = await appDb
      .select()
      .from(fsrsCards)
      .where(
        and(eq(fsrsCards.studyItemId, item.id), eq(fsrsCards.userId, userId))
      )
      .limit(1);

    const now = new Date();
    const existingCard = existingCardRows[0];
    let cardId = existingCard?.id ?? crypto.randomUUID();
    const cardState = existingCard?.state ?? ("new" as const);
    const cardElapsedDays = existingCard?.elapsedDays ?? 0;
    const cardScheduledDays = existingCard?.scheduledDays ?? 0;
    const cardLapses = existingCard?.lapses ?? 0;
    const cardConsecutiveAgain = existingCard?.consecutiveAgain ?? 0;

    const userEncryptedKeysJson = userRows[0]?.encryptedGeminiKeys ?? null;
    const keyChain = filterUsableGeminiKeys(
      resolveGeminiKeyChain({
        userEncryptedKeysJson,
        purpose: "ocr_rag",
      })
    );

    let rawChecklistResults: EssayChecklistGradeItem[];
    let overallComment = "";

    if (keyChain.length > 0) {
      try {
        const systemPrompt = buildEssayGradingSystemPrompt({
          promptMarkdown: content.prompt_markdown,
          modelAnswerMarkdown: content.model_answer_markdown,
          checklist: checklist.map((c) => ({
            id: c.id,
            key_concept: c.key_concept,
            point_weight: c.point_weight,
          })),
        });

        const aiResponse = await runWithGeminiRotation(
          keyChain,
          async (apiKey) => {
            const models = getGeminiModels(apiKey);
            return generateObject({
              model: models.standard,
              schema: essayGradingResponseSchema,
              system: systemPrompt,
              prompt: `BÀI LÀM CỦA SINH VIÊN:\n${parsed.student_answer}`,
              abortSignal: AbortSignal.timeout(30_000),
            });
          }
        );

        rawChecklistResults = aiResponse.object.checklist_results;
        overallComment = aiResponse.object.overall_comment?.trim() ?? "";
      } catch (aiError) {
        console.warn(
          "[essay/grade] Gemini unavailable, using deterministic offline grader:",
          aiError instanceof Error ? aiError.message : aiError
        );
        const offline = buildDeterministicOfflineGrading(
          parsed.student_answer,
          checklist
        );
        rawChecklistResults = offline.checklist_results;
        overallComment = offline.overall_comment;
      }
    } else {
      const offline = buildDeterministicOfflineGrading(
        parsed.student_answer,
        checklist
      );
      rawChecklistResults = offline.checklist_results;
      overallComment = offline.overall_comment;
    }

    const verifiedResults = verifyChecklistEvidence(
      parsed.student_answer,
      checklist,
      rawChecklistResults
    );

    const totalWeight = verifiedResults.reduce(
      (sum, row) => sum + (row.point_weight > 0 ? row.point_weight : 0),
      0
    );
    const earnedWeight = verifiedResults.reduce((sum, row) => {
      if (row.status === "full") return sum + row.point_weight;
      if (row.status === "partial") return sum + row.point_weight * 0.5;
      return sum;
    }, 0);

    const totalScorePct =
      totalWeight > 0
        ? Number(((earnedWeight / totalWeight) * 100).toFixed(1))
        : 0;

    const requireSelfVerification =
      totalScorePct < 70 ||
      verifiedResults.some((row) => row.status === "partial");

    const isLeech = isLeechCard(cardLapses, cardConsecutiveAgain);
    const feynmanGateEnabled = Boolean(userRows[0]?.feynmanGateEnabled);
    const feynmanLocked =
      totalScorePct < 70 && isFeynmanLockActive(isLeech, feynmanGateEnabled);

    const chunkIds = Array.from(
      new Set(
        verifiedResults
          .map((r) => r.source_chunk_id)
          .filter((id) => id.trim().length > 0)
      )
    );

    const chunkMetaRows =
      chunkIds.length > 0
        ? await appDb
            .select({
              id: documentChunks.id,
              documentId: documentChunks.documentId,
              documentTitle: documents.title,
              headingPath: documentChunks.headingPath,
              pageNumber: documentChunks.pageNumber,
            })
            .from(documentChunks)
            .innerJoin(documents, eq(documentChunks.documentId, documents.id))
            .where(
              and(
                visibleChunksWhere(userId),
                inArray(documentChunks.id, chunkIds)
              )
            )
        : [];

    const chunkMetaMap = new Map(chunkMetaRows.map((row) => [row.id, row]));

    const enrichedResults = verifiedResults.map((row) => {
      const meta = chunkMetaMap.get(row.source_chunk_id);
      return {
        checklist_id: row.checklist_id,
        key_concept: row.key_concept,
        point_weight: row.point_weight,
        status: row.status,
        student_quote: row.student_quote,
        comment: row.comment,
        source_chunk_id: row.source_chunk_id,
        source_page: meta?.pageNumber ?? row.source_page,
        source_document_id: meta?.documentId ?? item.documentId ?? null,
        source_document_title: meta?.documentTitle ?? null,
        heading_path: meta?.headingPath ?? null,
        evidence_verified: row.evidence_verified,
      };
    });

    const preliminaryRating: 1 | 2 | 3 | 4 =
      totalScorePct >= 85
        ? 4
        : totalScorePct >= 70
          ? 3
          : totalScorePct >= 40
            ? 2
            : 1;

    const aiFeedbackJson: AiFeedbackJson = {
      feedback_type: "essay_checklist",
      total_score_pct: totalScorePct,
      items: verifiedResults.map((row) => ({
        checklist_id: row.checklist_id,
        status: row.status,
        student_quote: row.student_quote,
        comment: row.comment,
      })),
      summary:
        overallComment ||
        `Tổng điểm checklist: ${totalScorePct}%.`,
    };

    // Upsert fsrs_cards (if missing) + append-only log entry for grading feedback atomically
    await appDb.transaction(async (tx) => {
      if (!existingCard) {
        const upsertRes = await tx
          .insert(fsrsCards)
          .values({
            id: cardId,
            userId,
            studyItemId: item.id,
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

        const header = Array.isArray(upsertRes) ? upsertRes[0] : upsertRes;
        const affectedRows =
          header && typeof header === "object" && "affectedRows" in header
            ? Number(header.affectedRows)
            : 1;
        if (affectedRows !== 1) {
          const [raceCard] = await tx
            .select({ id: fsrsCards.id })
            .from(fsrsCards)
            .where(
              and(
                eq(fsrsCards.studyItemId, item.id),
                eq(fsrsCards.userId, userId)
              )
            )
            .limit(1);
          if (raceCard) {
            cardId = raceCard.id;
          }
        }
      }

      await tx.insert(reviewLogs).values({
        id: crypto.randomUUID(),
        cardId,
        userId,
        rating: preliminaryRating,
        stateBefore: cardState,
        elapsedDays: cardElapsedDays,
        scheduledDays: cardScheduledDays,
        durationMs: parsed.duration_ms,
        feynmanExplanation: null,
        aiFeedbackJson,
        reviewedAt: now,
      });
    });

    return ok({
      study_item_id: item.id,
      card_id: cardId,
      total_score_pct: totalScorePct,
      require_self_verification: requireSelfVerification,
      feynman_locked: feynmanLocked,
      checklist_results: enrichedResults,
      model_answer_markdown: feynmanLocked
        ? null
        : content.model_answer_markdown,
      overall_comment: overallComment || aiFeedbackJson.summary,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
