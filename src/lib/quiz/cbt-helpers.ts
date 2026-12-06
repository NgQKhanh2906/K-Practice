/**
 * Maps an original unshuffled MCQ `correct_answer` index into the permuted
 * option index currently rendered for the user.
 */
export function resolveDisplayedCorrectIndex(
  originalCorrectIndex: number | null | undefined,
  optionPermutation?: number[] | null
): number | null {
  if (typeof originalCorrectIndex !== "number") return null;
  if (!Array.isArray(optionPermutation) || optionPermutation.length === 0) {
    return originalCorrectIndex;
  }
  const mappedIndex = optionPermutation.indexOf(originalCorrectIndex);
  return mappedIndex >= 0 ? mappedIndex : originalCorrectIndex;
}

export interface InstantSelectionGuardInput {
  mode: string;
  itemId: string;
  hasExistingResult: boolean;
  lockedItemIds: ReadonlySet<string>;
}

/**
 * Prevents rapid consecutive keypresses (`1` -> `2`) or double-clicks from
 * overwriting the initial choice in instant-check (`chapter`) mode before
 * feedback renders.
 */
export function tryAcquireInstantSelectionLock(
  input: InstantSelectionGuardInput & { lockedItemIds: Set<string> }
): boolean {
  if (input.mode !== "chapter") return true;
  if (input.hasExistingResult) return false;
  if (input.lockedItemIds.has(input.itemId)) return false;
  input.lockedItemIds.add(input.itemId);
  return true;
}
