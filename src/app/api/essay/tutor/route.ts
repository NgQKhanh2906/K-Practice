import { GoogleGenAI } from "@google/genai";
import { and, eq } from "drizzle-orm";
import type { NextRequest } from "next/server";
import { AppError, handleApiError, ok } from "@/lib/api-response";
import {
  isGeminiRateLimitError,
  resolveGeminiKeyChain,
  runWithGeminiRotation,
} from "@/lib/ai/key-manager";
import { requireSession } from "@/lib/auth/session";
import { ensureSharedCatalogReady } from "@/lib/catalog/bootstrap";
import { visibleStudyItemsWhere } from "@/lib/catalog/shared-catalog";
import { appDb } from "@/lib/db";
import { studyItems, users, type EssayContent } from "@/lib/db/schema";
import {
  buildEssayTutorSystemInstruction,
  essayTutorRequestSchema,
  GEMINI_TUTOR_MODEL,
} from "@/lib/essay/tutor-prompt";
import { filterUsableGeminiKeys } from "@/lib/rag/hybrid-search";

function shouldFallbackFromInteractions(error: unknown): boolean {
  if (isGeminiRateLimitError(error)) return false;
  const message =
    error instanceof Error ? error.message : String(error ?? "");
  return /interactions|not found|unsupported|400|404|unknown field|invalid argument/i.test(
    message
  );
}

export async function POST(request: NextRequest) {
  try {
    await ensureSharedCatalogReady();
    const session = await requireSession();
    const userId = session.user.id;
    const rawBody: unknown = await request.json();
    const parsed = essayTutorRequestSchema.parse(rawBody);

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
        .select({ encryptedGeminiKeys: users.encryptedGeminiKeys })
        .from(users)
        .where(eq(users.id, userId))
        .limit(1),
    ]);

    const item = itemRows[0];
    if (!item || item.itemType !== "essay") {
      throw new AppError("NOT_FOUND", "Không tìm thấy câu hỏi tự luận.", 404);
    }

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
      modelAnswerMarkdown: content.model_answer_markdown ?? "",
    });

    const result = await runWithGeminiRotation(keyChain, async (apiKey) => {
      const client = new GoogleGenAI({ apiKey });

      try {
        const interaction = await client.interactions.create({
          model: GEMINI_TUTOR_MODEL,
          system_instruction: systemInstruction,
          input: parsed.user_message,
          ...(parsed.previous_interaction_id
            ? { previous_interaction_id: parsed.previous_interaction_id }
            : {}),
        });

        const text = interaction.output_text?.trim();
        if (text) {
          return {
            answer_markdown: text,
            interaction_id: interaction.id ?? null,
            model: GEMINI_TUTOR_MODEL,
          };
        }
      } catch (interactionErr) {
        if (!shouldFallbackFromInteractions(interactionErr)) {
          throw interactionErr;
        }
      }

      const historyText =
        parsed.history && parsed.history.length > 0
          ? [
              "LỊCH SỬ HỘI THOẠI TRƯỚC ĐÓ:",
              ...parsed.history.map(
                (msg) =>
                  `${msg.role === "user" ? "Sinh viên" : "Gia sư"}: ${msg.text}`
              ),
              "",
            ].join("\n")
          : "";

      const fallbackRes = await client.models.generateContent({
        model: GEMINI_TUTOR_MODEL,
        contents: `${historyText}Sinh viên: ${parsed.user_message}`,
        config: {
          systemInstruction,
        },
      });

      const answerText = fallbackRes.text?.trim();
      if (!answerText) {
        throw new AppError(
          "INTERNAL_SERVER_ERROR",
          "Gia sư AI không trả về nội dung hợp lệ. Vui lòng thử lại.",
          500
        );
      }

      return {
        answer_markdown: answerText,
        interaction_id: null,
        model: GEMINI_TUTOR_MODEL,
      };
    });

    return ok(result);
  } catch (error) {
    return handleApiError(error);
  }
}
