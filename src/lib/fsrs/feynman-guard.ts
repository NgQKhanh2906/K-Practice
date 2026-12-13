import { and, eq, inArray, isNotNull } from "drizzle-orm";
import { appDb } from "@/lib/db";
import {
  reviewLogs,
  type EssayContent,
  type McqContent,
  type SqlContent,
  type StudyItemContent,
} from "@/lib/db/schema";
import { isFeynmanLockActive, isLeechCard } from "@/lib/fsrs/fsrs-engine";
import { computeKeywordOverlapScore } from "@/lib/rag/hybrid-search";

export function redactContentForFeynmanLock(
  itemType: "mcq" | "essay" | "sql",
  contentJson: StudyItemContent
): StudyItemContent {
  if (itemType === "mcq") {
    const mcq = contentJson as McqContent;
    return {
      ...mcq,
      correct_answer: -1,
      explanation: "",
    };
  }

  if (itemType === "essay") {
    const essay = contentJson as EssayContent;
    return {
      ...essay,
      model_answer_markdown: "",
      key_takeaways: [],
    };
  }

  const sqlItem = contentJson as SqlContent;
  return {
    ...sqlItem,
    reference_sql: "",
    explanation: "",
  };
}

export async function getFeynmanUnlockedCardIds(
  userId: string,
  cardIds: string[]
): Promise<Set<string>> {
  const uniqueCardIds = Array.from(new Set(cardIds.filter(Boolean)));
  if (uniqueCardIds.length === 0) {
    return new Set();
  }

  const rows = await appDb
    .select({ cardId: reviewLogs.cardId })
    .from(reviewLogs)
    .where(
      and(
        eq(reviewLogs.userId, userId),
        inArray(reviewLogs.cardId, uniqueCardIds),
        isNotNull(reviewLogs.feynmanExplanation)
      )
    );

  return new Set(rows.map((row) => row.cardId));
}

export function isCardCurrentlyFeynmanLocked(params: {
  feynmanGateEnabled: boolean;
  isVerified: boolean;
  lapses: number;
  consecutiveAgain: number;
  hasFeynmanUnlock: boolean;
}): boolean {
  return (
    params.isVerified &&
    isFeynmanLockActive(
      isLeechCard(params.lapses, params.consecutiveAgain),
      params.feynmanGateEnabled
    ) &&
    !params.hasFeynmanUnlock
  );
}

export function evaluateOfflineFeynmanSoundness(
  studentExplanation: string,
  referenceSummary: string
): {
  is_sound: boolean;
  feedback_markdown: string;
  missing_link: string | null;
} {
  const trimmedRef = referenceSummary.trim();
  const overlap = computeKeywordOverlapScore(
    trimmedRef,
    studentExplanation
  );

  if (trimmedRef.length > 0 && overlap < 0.15) {
    return {
      is_sound: false,
      feedback_markdown:
        "Giải thích của bạn chưa chạm tới các khái niệm và thuật ngữ cốt lõi của câu hỏi này. Hãy nêu rõ vì sao hướng làm trước đó sai và nguyên lý/cơ chế đúng cần áp dụng để mở khóa đáp án.",
      missing_link:
        "Thiếu các khái niệm kỹ thuật trọng tâm liên quan trực tiếp đến bản chất lời giải.",
    };
  }

  if (trimmedRef.length > 0 && overlap < 0.25) {
    return {
      is_sound: true,
      feedback_markdown:
        "Giải thích của bạn đã chỉ ra được mạch suy nghĩ cần điều chỉnh. Hãy đối chiếu trực tiếp với đáp án chuẩn vừa được mở khóa để củng cố lại các thuật ngữ chính xác.",
      missing_link:
        "Cần đối chiếu thêm thuật ngữ kỹ thuật trọng tâm trong đáp án chuẩn.",
    };
  }

  return {
    is_sound: true,
    feedback_markdown:
      "Bạn đã trình bày được nguyên nhân sai lầm và nêu trúng các từ khóa cốt lõi của bản chất đúng. Hệ thống đã mở khóa lời giải chuẩn để bạn đối chiếu chi tiết.",
    missing_link: null,
  };
}
