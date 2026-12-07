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
import { buildFeynmanFeedbackSystemPrompt } from "@/lib/ai/prompts";
import { feynmanFeedbackSchema } from "@/lib/ai/schemas";
import { requireSession } from "@/lib/auth/session";
import { visibleStudyItemsWhere } from "@/lib/catalog/shared-catalog";
import { appDb } from "@/lib/db";
import {
  fsrsCards,
  reviewLogs,
  studyItems,
  users,
  type AiFeedbackJson,
  type EssayContent,
  type McqContent,
  type SqlContent,
} from "@/lib/db/schema";
import {
  computeKeywordOverlapScore,
  filterUsableGeminiKeys,
  validateFeynmanExplanation,
} from "@/lib/rag/hybrid-search";

const feynmanRequestSchema = z.object({
  study_item_id: z.string().trim().min(1, "Thiếu study_item_id."),
  explanation: z.string().max(10_000, "Giải thích tối đa 10.000 ký tự."),
});

function buildQuestionAndReferenceContext(
  itemType: "mcq" | "essay" | "sql",
  contentJson: unknown
): {
  questionContext: string;
  referenceSummary: string;
  unlockedAnswer: {
    model_answer_markdown: string | null;
    reference_sql: string | null;
    explanation: string | null;
    correct_index: number | null;
  };
} {
  if (itemType === "mcq") {
    const mcq = contentJson as McqContent;
    const optionsText = Array.isArray(mcq.options)
      ? mcq.options.map((opt, idx) => `${idx + 1}. ${opt}`).join("\n")
      : "";
    return {
      questionContext: `${mcq.question_markdown}\n${optionsText}`,
      referenceSummary: mcq.explanation ?? "",
      unlockedAnswer: {
        model_answer_markdown: null,
        reference_sql: null,
        explanation: mcq.explanation ?? null,
        correct_index:
          typeof mcq.correct_answer === "number" ? mcq.correct_answer : null,
      },
    };
  }

  if (itemType === "sql") {
    const sqlItem = contentJson as SqlContent;
    return {
      questionContext: `${sqlItem.title}\n${sqlItem.prompt_markdown}`,
      referenceSummary: `${sqlItem.reference_sql}\n${sqlItem.explanation ?? ""}`,
      unlockedAnswer: {
        model_answer_markdown: null,
        reference_sql: sqlItem.reference_sql ?? null,
        explanation: sqlItem.explanation ?? null,
        correct_index: null,
      },
    };
  }

  const essay = contentJson as EssayContent;
  return {
    questionContext: essay.prompt_markdown,
    referenceSummary: essay.model_answer_markdown,
    unlockedAnswer: {
      model_answer_markdown: essay.model_answer_markdown ?? null,
      reference_sql: null,
      explanation: null,
      correct_index: null,
    },
  };
}

function buildOfflineFeynmanFeedback(
  studentExplanation: string,
  referenceSummary: string
): {
  is_sound: boolean;
  feedback_markdown: string;
  missing_link: string | null;
} {
  const overlap = computeKeywordOverlapScore(
    referenceSummary,
    studentExplanation
  );

  if (overlap >= 0.25) {
    return {
      is_sound: true,
      feedback_markdown:
        "Bạn đã trình bày được nguyên nhân sai lầm và nêu trúng các từ khóa cốt lõi của bản chất đúng. Hệ thống đã mở khóa lời giải chuẩn để bạn đối chiếu chi tiết.",
      missing_link: null,
    };
  }

  return {
    is_sound: true,
    feedback_markdown:
      "Giải thích của bạn đã chỉ ra được mạch suy nghĩ cần điều chỉnh. Hãy đối chiếu trực tiếp với đáp án chuẩn vừa được mở khóa để củng cố lại các thuật ngữ chính xác.",
    missing_link:
      "Cần đối chiếu thêm thuật ngữ kỹ thuật trọng tâm trong đáp án chuẩn.",
  };
}

export async function POST(request: NextRequest) {
  try {
    const session = await requireSession();
    const userId = session.user.id;
    const rawBody: unknown = await request.json();
    const parsed = feynmanRequestSchema.parse(rawBody);

    const validation = validateFeynmanExplanation(parsed.explanation);
    if (!validation.valid) {
      throw new AppError(
        "VALIDATION_ERROR",
        validation.reason ??
          "Giải thích Feynman phải dài ít nhất 40 ký tự và có tối thiểu 2 câu.",
        400
      );
    }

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
        })
        .from(users)
        .where(eq(users.id, userId))
        .limit(1),
    ]);

    const item = itemRows[0];
    if (!item) {
      throw new AppError("NOT_FOUND", "Không tìm thấy mục học tập.", 404);
    }

    const existingCardRows = await appDb
      .select()
      .from(fsrsCards)
      .where(
        and(eq(fsrsCards.studyItemId, item.id), eq(fsrsCards.userId, userId))
      )
      .limit(1);

    const now = new Date();
    let card = existingCardRows[0];
    if (!card) {
      const newCardId = crypto.randomUUID();
      await appDb.insert(fsrsCards).values({
        id: newCardId,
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
      });

      const createdRows = await appDb
        .select()
        .from(fsrsCards)
        .where(eq(fsrsCards.id, newCardId))
        .limit(1);
      card = createdRows[0];
    }

    const { questionContext, referenceSummary, unlockedAnswer } =
      buildQuestionAndReferenceContext(item.itemType, item.contentJson);

    const keyChain = filterUsableGeminiKeys(
      resolveGeminiKeyChain({
        userEncryptedKeysJson: userRows[0]?.encryptedGeminiKeys ?? null,
        purpose: "ocr_rag",
      })
    );

    let aiFeedback: string;
    let isSound: boolean;
    let missingLink: string | null;

    if (keyChain.length > 0) {
      try {
        const systemPrompt = buildFeynmanFeedbackSystemPrompt({
          itemType: item.itemType,
          questionContext,
          referenceSummary,
        });

        const aiResponse = await runWithGeminiRotation(
          keyChain,
          async (apiKey) => {
            const models = getGeminiModels(apiKey);
            return generateObject({
              model: models.lite,
              schema: feynmanFeedbackSchema,
              system: systemPrompt,
              prompt: `LỜI TỰ GIẢI THÍCH KIỂU FEYNMAN CỦA SINH VIÊN:\n${validation.trimmed}`,
            });
          }
        );

        aiFeedback = aiResponse.object.feedback_markdown.trim();
        isSound = aiResponse.object.is_sound;
        missingLink = aiResponse.object.missing_link;
      } catch (aiError) {
        console.warn(
          "[feynman] Gemini unavailable, using offline feedback fallback:",
          aiError instanceof Error ? aiError.message : aiError
        );
        const offline = buildOfflineFeynmanFeedback(
          validation.trimmed,
          referenceSummary
        );
        aiFeedback = offline.feedback_markdown;
        isSound = offline.is_sound;
        missingLink = offline.missing_link;
      }
    } else {
      const offline = buildOfflineFeynmanFeedback(
        validation.trimmed,
        referenceSummary
      );
      aiFeedback = offline.feedback_markdown;
      isSound = offline.is_sound;
      missingLink = offline.missing_link;
    }

    const aiFeedbackJson: AiFeedbackJson = {
      feedback_type: "feynman",
      summary: aiFeedback,
    };

    // Append Feynman self-explanation to immutable review_logs
    await appDb.insert(reviewLogs).values({
      id: crypto.randomUUID(),
      cardId: card.id,
      userId,
      rating: 1,
      stateBefore: card.state,
      elapsedDays: card.elapsedDays,
      scheduledDays: card.scheduledDays,
      durationMs: 0,
      feynmanExplanation: validation.trimmed,
      aiFeedbackJson,
      reviewedAt: now,
    });

    return ok({
      unlocked: true,
      ai_feedback: aiFeedback,
      is_sound: isSound,
      missing_link: missingLink,
      unlocked_answer: unlockedAnswer,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
