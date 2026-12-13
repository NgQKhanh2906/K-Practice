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
  evaluateOfflineFeynmanSoundness,
} from "@/lib/fsrs/feynman-guard";
import {
  filterUsableGeminiKeys,
  validateFeynmanExplanation,
} from "@/lib/rag/hybrid-search";
import { enforceUserRateLimit } from "@/lib/server/rate-limit";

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


export async function POST(request: NextRequest) {
  try {
    const session = await requireSession();
    const userId = session.user.id;
    enforceUserRateLimit(userId, {
      namespace: "ai-essay",
      maxRequests: 20,
      windowMs: 60_000,
    });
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
    const existingCard = existingCardRows[0];
    let cardId = existingCard?.id ?? crypto.randomUUID();
    const cardState = existingCard?.state ?? ("new" as const);
    const cardElapsedDays = existingCard?.elapsedDays ?? 0;
    const cardScheduledDays = existingCard?.scheduledDays ?? 0;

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
              abortSignal: AbortSignal.timeout(30_000),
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
        const offline = evaluateOfflineFeynmanSoundness(
          validation.trimmed,
          referenceSummary
        );
        aiFeedback = offline.feedback_markdown;
        isSound = offline.is_sound;
        missingLink = offline.missing_link;
      }
    } else {
      const offline = evaluateOfflineFeynmanSoundness(
        validation.trimmed,
        referenceSummary
      );
      aiFeedback = offline.feedback_markdown;
      isSound = offline.is_sound;
      missingLink = offline.missing_link;
    }

    if (!isSound) {
      return ok({
        unlocked: false,
        is_sound: false,
        ai_feedback: aiFeedback,
        missing_link: missingLink,
        unlocked_answer: null,
      });
    }

    const aiFeedbackJson: AiFeedbackJson = {
      feedback_type: "feynman",
      summary: aiFeedback,
    };

    // Upsert fsrs_cards (if missing) + append Feynman self-explanation to review_logs atomically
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
        rating: 1,
        stateBefore: cardState,
        elapsedDays: cardElapsedDays,
        scheduledDays: cardScheduledDays,
        durationMs: 0,
        feynmanExplanation: validation.trimmed,
        aiFeedbackJson,
        reviewedAt: now,
      });
    });

    return ok({
      unlocked: true,
      ai_feedback: aiFeedback,
      is_sound: true,
      missing_link: missingLink,
      unlocked_answer: unlockedAnswer,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
