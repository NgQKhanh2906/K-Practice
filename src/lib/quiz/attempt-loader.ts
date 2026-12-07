import { and, eq, gte, inArray, isNotNull } from "drizzle-orm";
import { appDb } from "@/lib/db";
import { reviewLogs, type McqContent } from "@/lib/db/schema";
import { resolveDisplayedCorrectIndex } from "@/lib/quiz/cbt-helpers";

export interface PartialCheckedAttemptEntry {
  selected_index: number | null;
  flagged?: boolean;
  is_correct: boolean;
  correct_index: number | null;
  explanation: string | null;
  feynman_locked: boolean;
}

export interface CompletedAttemptItemEntry {
  study_item_id: string;
  selected_index: number | null;
  flagged: boolean;
  is_correct: boolean;
  feynman_locked: boolean;
}

export interface AttemptItemMeta {
  cardId: string | null;
  contentJson: unknown;
}

/**
 * Returns the set of `cardId`s belonging to `userId` that have a recorded
 * Feynman self-explanation at or after `sinceDate`.
 */
export async function findFeynmanUnlockedCardIds(params: {
  userId: string;
  cardIds: string[];
  sinceDate: Date;
}): Promise<Set<string>> {
  const uniqueCardIds = Array.from(new Set(params.cardIds.filter(Boolean)));
  const unlocked = new Set<string>();
  if (uniqueCardIds.length === 0) return unlocked;

  const logRows = await appDb
    .select({
      cardId: reviewLogs.cardId,
      feynmanExplanation: reviewLogs.feynmanExplanation,
      reviewedAt: reviewLogs.reviewedAt,
    })
    .from(reviewLogs)
    .where(
      and(
        eq(reviewLogs.userId, params.userId),
        inArray(reviewLogs.cardId, uniqueCardIds),
        isNotNull(reviewLogs.feynmanExplanation),
        gte(reviewLogs.reviewedAt, params.sinceDate)
      )
    );

  const sinceMs = params.sinceDate.getTime();
  for (const log of logRows) {
    if (log.feynmanExplanation && log.reviewedAt.getTime() >= sinceMs) {
      unlocked.add(log.cardId);
    }
  }

  return unlocked;
}

/**
 * Hydrates `partial_checked` entries for in-progress `chapter` mode attempts
 * so MCQs unlocked via Feynman Gate stay unlocked across page reloads.
 */
export function applyFeynmanUnlocksToPartialChecked<
  T extends PartialCheckedAttemptEntry,
>(params: {
  partialChecked: Record<string, T> | null | undefined;
  itemMap: ReadonlyMap<string, AttemptItemMeta>;
  permutations: Record<string, number[]>;
  unlockedCardIds: ReadonlySet<string>;
  unlockAll?: boolean;
}): Record<string, T> | null {
  if (!params.partialChecked) return null;
  const next: Record<string, T> = {};

  for (const [studyItemId, entry] of Object.entries(params.partialChecked)) {
    const row = params.itemMap.get(studyItemId);
    const content = row?.contentJson as McqContent | undefined;
    const perm =
      params.permutations[studyItemId] ??
      Array.from({ length: content?.options?.length ?? 4 }, (_, idx) => idx);
    const unlocked = row?.cardId ? params.unlockedCardIds.has(row.cardId) : false;

    if (entry.feynman_locked && (params.unlockAll || unlocked)) {
      next[studyItemId] = {
        ...entry,
        feynman_locked: false,
        correct_index:
          content !== undefined
            ? resolveDisplayedCorrectIndex(content.correct_answer, perm)
            : entry.correct_index,
        explanation: content?.explanation ?? entry.explanation ?? null,
      };
    } else {
      next[studyItemId] = entry;
    }
  }

  return next;
}
