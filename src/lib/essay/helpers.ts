import type { EssaySourceOrigin } from "@/lib/db/schema";

export type PointTierFilterValue = "all" | "1" | "2" | "3" | "4" | "word";

export interface EssaySortableFields {
  point_tier?: 1 | 2 | 3 | 4 | null;
  question_code?: string | null;
  source_origin?: EssaySourceOrigin | null;
  created_at?: string;
}

export function parseQuestionCodeSortKey(
  code?: string | null
): { group: number; major: number; minor: number; suffix: string } {
  if (!code || !code.trim()) {
    return { group: 99, major: 9999, minor: 9999, suffix: "" };
  }
  const trimmed = code.trim();

  const numericMatch = trimmed.match(/^(\d+)\.(\d+)([a-zA-Z]*)$/);
  if (numericMatch) {
    return {
      group: Number(numericMatch[1]),
      major: Number(numericMatch[1]),
      minor: Number(numericMatch[2]),
      suffix: numericMatch[3].toLowerCase(),
    };
  }

  const bsMatch = trimmed.match(/^BS[-_ ]?(\d+)([a-zA-Z]*)$/i);
  if (bsMatch) {
    return {
      group: 10,
      major: 10,
      minor: Number(bsMatch[1]),
      suffix: bsMatch[2].toLowerCase(),
    };
  }

  const singleNum = trimmed.match(/^(\d+)([a-zA-Z]*)$/);
  if (singleNum) {
    return {
      group: 20,
      major: Number(singleNum[1]),
      minor: 0,
      suffix: singleNum[2].toLowerCase(),
    };
  }

  return { group: 50, major: 5000, minor: 5000, suffix: trimmed.toLowerCase() };
}

export function compareEssayItems(
  a: EssaySortableFields,
  b: EssaySortableFields
): number {
  const aIsWordOnly = a.source_origin === "word";
  const bIsWordOnly = b.source_origin === "word";

  if (aIsWordOnly !== bIsWordOnly) {
    return aIsWordOnly ? 1 : -1;
  }

  const tierA = a.point_tier ?? 99;
  const tierB = b.point_tier ?? 99;
  if (!aIsWordOnly && !bIsWordOnly && tierA !== tierB) {
    return tierA - tierB;
  }

  const keyA = parseQuestionCodeSortKey(a.question_code);
  const keyB = parseQuestionCodeSortKey(b.question_code);

  if (keyA.group !== keyB.group) return keyA.group - keyB.group;
  if (keyA.major !== keyB.major) return keyA.major - keyB.major;
  if (keyA.minor !== keyB.minor) return keyA.minor - keyB.minor;
  if (keyA.suffix !== keyB.suffix) {
    return keyA.suffix.localeCompare(keyB.suffix);
  }

  const timeA = a.created_at ? Date.parse(a.created_at) : 0;
  const timeB = b.created_at ? Date.parse(b.created_at) : 0;
  return timeB - timeA;
}

export function getPointTierLabel(tier?: number | null): string | null {
  if (tier === 1 || tier === 2 || tier === 3 || tier === 4) {
    return `${tier} điểm`;
  }
  return null;
}

export function getSourceOriginLabel(
  origin?: EssaySourceOrigin | null
): string | null {
  if (origin === "pdf") return "Ngân hàng PDF";
  if (origin === "merged") return "Gộp PDF + Word";
  if (origin === "word") return "Bổ sung (Word)";
  return null;
}
