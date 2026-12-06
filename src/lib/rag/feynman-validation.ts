export interface FeynmanValidationResult {
  valid: boolean;
  reason?: string;
  trimmed: string;
  sentenceCount: number;
}

/**
 * Pure validation helper shared across server APIs and client UI components:
 * requires trimmed length >= 40 chars and at least 2 distinct sentences
 * separated by `.`, `!`, `?`, or `\n` (each >= 3 chars).
 */
export function validateFeynmanExplanation(
  text: string
): FeynmanValidationResult {
  const trimmed = text.trim();
  const sentences = trimmed
    .split(/[.!?\n]+/)
    .map((part) => part.trim())
    .filter((part) => part.length >= 3);

  const sentenceCount = sentences.length;

  if (trimmed.length < 40) {
    return {
      valid: false,
      reason: "Giải thích cần tối thiểu 40 ký tự.",
      trimmed,
      sentenceCount,
    };
  }

  if (sentenceCount < 2) {
    return {
      valid: false,
      reason:
        "Giải thích cần ít nhất 2 câu rõ ý (ngăn cách bằng dấu chấm, chấm hỏi, chấm than hoặc xuống dòng).",
      trimmed,
      sentenceCount,
    };
  }

  return {
    valid: true,
    trimmed,
    sentenceCount,
  };
}
