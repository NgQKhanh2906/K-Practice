import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { applyFeynmanUnlocksToPartialChecked } from "@/lib/quiz/attempt-loader";
import {
  resolveDisplayedCorrectIndex,
  tryAcquireInstantSelectionLock,
} from "@/lib/quiz/cbt-helpers";
import { validateFeynmanExplanation } from "@/lib/rag/feynman-validation";
import { buildFallbackRubricChecklist } from "@/lib/rag/hybrid-search";

describe("Feynman Client/Server Shared Validation", () => {
  it("enforces both >= 40 trimmed characters and >= 2 distinct sentences", () => {
    expect(validateFeynmanExplanation("Ngắn. Chưa đủ.").valid).toBe(false);

    // >= 40 chars with trailing period still counts as 1 sentence
    const oneSentence = validateFeynmanExplanation(
      "Câu giải thích này dài hơn bốn mươi ký tự nhưng chỉ có một câu duy nhất."
    );
    expect(oneSentence.valid).toBe(false);
    expect(oneSentence.sentenceCount).toBe(1);

    const twoSentences = validateFeynmanExplanation(
      "Mình đã chọn nhầm sang BCNF vì quên kiểm tra khóa ứng viên. Thực tế quan hệ này mới đạt chuẩn 3NF do tồn tại phụ thuộc bắc cầu."
    );
    expect(twoSentences.valid).toBe(true);
    expect(twoSentences.sentenceCount).toBe(2);
  });
});

describe("CBT Keyboard Rapid Press Lock & Permutation Mapping", () => {
  it("prevents consecutive rapid key presses in chapter mode before result arrives", () => {
    const lockedIds = new Set<string>();

    // First press (key 1) succeeds synchronously
    expect(
      tryAcquireInstantSelectionLock({
        mode: "chapter",
        itemId: "item-mcq-1",
        hasExistingResult: false,
        lockedItemIds: lockedIds,
      })
    ).toBe(true);

    // Immediate second press (key 2) before React state / fetch finishes is blocked
    expect(
      tryAcquireInstantSelectionLock({
        mode: "chapter",
        itemId: "item-mcq-1",
        hasExistingResult: false,
        lockedItemIds: lockedIds,
      })
    ).toBe(false);

    // Releasing on network failure allows retry; having result permanently blocks
    lockedIds.delete("item-mcq-1");
    expect(
      tryAcquireInstantSelectionLock({
        mode: "chapter",
        itemId: "item-mcq-1",
        hasExistingResult: true,
        lockedItemIds: lockedIds,
      })
    ).toBe(false);
  });

  it("allows changing answers freely in non-instant modes before submission", () => {
    const lockedIds = new Set<string>();
    expect(
      tryAcquireInstantSelectionLock({
        mode: "interleaved",
        itemId: "item-mcq-2",
        hasExistingResult: false,
        lockedItemIds: lockedIds,
      })
    ).toBe(true);
    expect(
      tryAcquireInstantSelectionLock({
        mode: "interleaved",
        itemId: "item-mcq-2",
        hasExistingResult: false,
        lockedItemIds: lockedIds,
      })
    ).toBe(true);
  });

  it("maps original correct_answer index to permuted display index accurately", () => {
    expect(resolveDisplayedCorrectIndex(0, [2, 3, 0, 1])).toBe(2);
    expect(resolveDisplayedCorrectIndex(3, [2, 3, 0, 1])).toBe(1);
    expect(resolveDisplayedCorrectIndex(1, null)).toBe(1);
    expect(resolveDisplayedCorrectIndex(null, [1, 0])).toBeNull();
  });

  it("hydrates unlocked Feynman items in partial_checked on chapter attempt reload", () => {
    const itemMap = new Map([
      [
        "mcq-unlocked",
        {
          studyItemId: "mcq-unlocked",
          cardId: "card-1",
          contentJson: {
            question_markdown: "Q1",
            options: ["A", "B", "C", "D"],
            correct_answer: 1,
            explanation: "Giải thích chuẩn câu 1",
          },
        },
      ],
      [
        "mcq-still-locked",
        {
          studyItemId: "mcq-still-locked",
          cardId: "card-2",
          contentJson: {
            question_markdown: "Q2",
            options: ["A", "B", "C", "D"],
            correct_answer: 2,
            explanation: "Giải thích câu 2",
          },
        },
      ],
    ]);

    const hydrated = applyFeynmanUnlocksToPartialChecked({
      partialChecked: {
        "mcq-unlocked": {
          selected_index: 0,
          flagged: false,
          is_correct: false,
          correct_index: null,
          explanation: null,
          feynman_locked: true,
        },
        "mcq-still-locked": {
          selected_index: 0,
          flagged: false,
          is_correct: false,
          correct_index: null,
          explanation: null,
          feynman_locked: true,
        },
      },
      itemMap,
      permutations: {
        "mcq-unlocked": [3, 2, 1, 0],
        "mcq-still-locked": [0, 1, 2, 3],
      },
      unlockedCardIds: new Set(["card-1"]),
    });

    expect(hydrated?.["mcq-unlocked"].feynman_locked).toBe(false);
    // original correct_answer = 1 sits at display index 2 inside [3, 2, 1, 0]
    expect(hydrated?.["mcq-unlocked"].correct_index).toBe(2);
    expect(hydrated?.["mcq-unlocked"].explanation).toBe("Giải thích chuẩn câu 1");

    expect(hydrated?.["mcq-still-locked"].feynman_locked).toBe(true);
    expect(hydrated?.["mcq-still-locked"].correct_index).toBeNull();
    expect(hydrated?.["mcq-still-locked"].explanation).toBeNull();

    const unlockedAll = applyFeynmanUnlocksToPartialChecked({
      partialChecked: {
        "mcq-still-locked": {
          selected_index: 0,
          flagged: false,
          is_correct: false,
          correct_index: null,
          explanation: null,
          feynman_locked: true,
        },
      },
      itemMap,
      permutations: {
        "mcq-still-locked": [0, 1, 2, 3],
      },
      unlockedCardIds: new Set(),
      unlockAll: true,
    });
    expect(unlockedAll?.["mcq-still-locked"].feynman_locked).toBe(false);
    expect(unlockedAll?.["mcq-still-locked"].correct_index).toBe(2);
    expect(unlockedAll?.["mcq-still-locked"].explanation).toBe("Giải thích câu 2");
  });
});

describe("Fallback Rubric Checklist & UI Regression Guards", () => {
  it("builds balanced checklist items summing to 1.0 when OCR essay lacks rubric", () => {
    const list = buildFallbackRubricChecklist({
      modelAnswerMarkdown:
        "Giao dịch phải đảm bảo tính nguyên tố Atomicity. Ngoài ra cần giữ nhất quán Consistency và bền vững Durability.",
      sourceChunkId: "chunk-99",
      sourcePage: 12,
    });

    expect(list.length).toBe(2);
    const totalWeight = list.reduce((sum, item) => sum + item.point_weight, 0);
    expect(totalWeight).toBeCloseTo(1, 3);
    expect(list[0].source_chunk_id).toBe("chunk-99");
    expect(list[0].source_page).toBe(12);
  });

  it("keeps CardContent free of md:pt-0 override trap and QuestionNavigatorGrid ring padding safe", () => {
    const cardTsx = fs.readFileSync(
      path.join(process.cwd(), "src/components/ui/card.tsx"),
      "utf8"
    );
    const globalsCss = fs.readFileSync(
      path.join(process.cwd(), "src/app/globals.css"),
      "utf8"
    );
    const navGridTsx = fs.readFileSync(
      path.join(process.cwd(), "src/components/quiz/question-navigator-grid.tsx"),
      "utf8"
    );

    expect(cardTsx).toContain('data-slot="card-content"');
    expect(cardTsx).not.toContain("md:pt-0");
    expect(globalsCss).toContain('[data-slot="card-content"]');
    expect(navGridTsx).toContain("p-2.5");
    expect(navGridTsx).not.toContain("p-0.5 pr-1");
  });
});
