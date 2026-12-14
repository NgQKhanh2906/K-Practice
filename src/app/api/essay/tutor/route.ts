import { generateText } from "ai";
import { and, eq } from "drizzle-orm";
import type { NextRequest } from "next/server";
import { AppError, handleApiError, ok } from "@/lib/api-response";
import {
  getGeminiModelNames,
  getGeminiModels,
  isGeminiRateLimitError,
  isGeminiServiceUnavailableError,
  resolveGeminiKeyChain,
  runWithGeminiRotation,
} from "@/lib/ai/key-manager";
import { requireSession } from "@/lib/auth/session";
import { ensureSharedCatalogReady } from "@/lib/catalog/bootstrap";
import { visibleStudyItemsWhere } from "@/lib/catalog/shared-catalog";
import { appDb } from "@/lib/db";
import { fsrsCards, studyItems, users, type EssayContent } from "@/lib/db/schema";
import {
  getFeynmanUnlockedCardIds,
  isCardCurrentlyFeynmanLocked,
} from "@/lib/fsrs/feynman-guard";
import {
  buildEssayTutorSystemInstruction,
  essayTutorRequestSchema,
  GEMINI_TUTOR_MODEL,
} from "@/lib/essay/tutor-prompt";
import { filterUsableGeminiKeys } from "@/lib/rag/hybrid-search";

function isModelNotFoundError(error: unknown): boolean {
  if (!error || typeof error !== "object") {
    return /\b404\b|not found/i.test(String(error ?? ""));
  }
  const record = error as Record<string, unknown>;
  if (record.status === 404 || record.statusCode === 404) {
    return true;
  }
  const message =
    error instanceof Error ? error.message : String(record.message ?? "");
  return /\b404\b|not found/i.test(message);
}

function isTransientAiFailure(error: unknown): boolean {
  if (isGeminiServiceUnavailableError(error) || isModelNotFoundError(error)) {
    return true;
  }
  if (!error || typeof error !== "object") {
    return /abort|timeout|fetch failed|connection|econnreset|etimedout/i.test(
      String(error ?? "")
    );
  }
  const errName = error instanceof Error ? error.name : "";
  const errMsg = error instanceof Error ? error.message : String(error);
  return (
    errName === "AbortError" ||
    errName === "TimeoutError" ||
    errName === "APIConnectionError" ||
    /abort|timeout|timed out|fetch failed|connection|econnreset|etimedout/i.test(
      errMsg
    )
  );
}

export async function POST(request: NextRequest) {
  try {
    await ensureSharedCatalogReady();
    const session = await requireSession();
    const userId = session.user.id;
    const rawBody: unknown = await request.json();
    const parsed = essayTutorRequestSchema.parse(rawBody);

    const [itemRows, userRows, cardRows] = await Promise.all([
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
      appDb
        .select({
          id: fsrsCards.id,
          lapses: fsrsCards.lapses,
          consecutiveAgain: fsrsCards.consecutiveAgain,
        })
        .from(fsrsCards)
        .where(
          and(
            eq(fsrsCards.studyItemId, parsed.study_item_id),
            eq(fsrsCards.userId, userId)
          )
        )
        .limit(1),
    ]);

    const item = itemRows[0];
    if (!item || item.itemType !== "essay") {
      throw new AppError("NOT_FOUND", "Không tìm thấy câu hỏi tự luận.", 404);
    }

    const feynmanGateEnabled = Boolean(userRows[0]?.feynmanGateEnabled);
    const card = cardRows[0];
    const unlockedCardIds =
      feynmanGateEnabled && card
        ? await getFeynmanUnlockedCardIds(userId, [card.id])
        : new Set<string>();
    const isFeynmanLocked = card
      ? isCardCurrentlyFeynmanLocked({
          feynmanGateEnabled,
          isVerified: item.isVerified,
          lapses: card.lapses,
          consecutiveAgain: card.consecutiveAgain,
          hasFeynmanUnlock: unlockedCardIds.has(card.id),
        })
      : false;

    const content = item.contentJson as EssayContent;
    const keyChain = filterUsableGeminiKeys(
      resolveGeminiKeyChain({
        userEncryptedKeysJson: userRows[0]?.encryptedGeminiKeys ?? null,
        purpose: "ocr_rag",
      })
    );

    if (keyChain.length === 0) {
      throw new AppError(
        "GEMINI_RATE_LIMITED",
        "Chưa có khóa Gemini API khả dụng. Vui lòng thêm khóa Gemini Free trong trang Cài đặt để sử dụng Gia sư AI.",
        429
      );
    }

    const systemInstruction = buildEssayTutorSystemInstruction({
      topicTag: item.topicTag,
      pointTier: content.point_tier ?? null,
      questionCode: content.question_code ?? null,
      promptMarkdown: content.prompt_markdown ?? "",
      modelAnswerMarkdown: isFeynmanLocked
        ? ""
        : (content.model_answer_markdown ?? ""),
    });

    const modelNames = getGeminiModelNames();
    const tutorModelOverride = process.env.GEMINI_MODEL_TUTOR?.trim() ?? "";
    const candidateModels = Array.from(
      new Set(
        [
          tutorModelOverride,
          modelNames.standard,
          modelNames.lite,
          GEMINI_TUTOR_MODEL,
        ]
          .map((m) => m.trim())
          .filter(Boolean)
      )
    );

    const messages: Array<{ role: "user" | "assistant"; content: string }> = [
      ...(parsed.history ?? []).map((msg) => ({
        role: (msg.role === "user" ? "user" : "assistant") as
          | "user"
          | "assistant",
        content: msg.text,
      })),
      { role: "user", content: parsed.user_message },
    ];

    const result = await runWithGeminiRotation(keyChain, async (apiKey) => {
      const { provider } = getGeminiModels(apiKey);
      let lastUnavailableErr: unknown = null;

      for (const candidateModel of candidateModels) {
        try {
          const res = await generateText({
            model: provider(candidateModel),
            system: systemInstruction,
            messages,
            abortSignal: AbortSignal.timeout(25_000),
          });

          const answerText = res.text?.trim();
          if (answerText) {
            return {
              answer_markdown: answerText,
              interaction_id: null,
              model: candidateModel,
            };
          }
        } catch (modelErr) {
          if (isGeminiRateLimitError(modelErr)) {
            throw modelErr;
          }
          if (isTransientAiFailure(modelErr)) {
            lastUnavailableErr = modelErr;
            continue;
          }
          throw modelErr;
        }
      }

      if (lastUnavailableErr) {
        throw new AppError(
          "AI_SERVICE_UNAVAILABLE",
          "Hệ thống Gemini AI đang quá tải tạm thời. Vui lòng thử lại sau vài giây.",
          503
        );
      }

      throw new AppError(
        "INTERNAL_SERVER_ERROR",
        "Gia sư AI không trả về nội dung hợp lệ. Vui lòng thử lại.",
        500
      );
    });

    return ok(result);
  } catch (error) {
    return handleApiError(error);
  }
}
