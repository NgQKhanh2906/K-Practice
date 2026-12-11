import { describe, expect, it } from "vitest";
import {
  createDuplicateChecker,
  deduplicateStudyItems,
  normalizeMcqOption,
  normalizeStudyText,
  type DedupCandidate,
} from "@/lib/dedup/study-item-dedup";

describe("study-item-dedup engine", () => {
  it("normalizes Vietnamese question numbering, markdown emphasis, and MCQ option labels", () => {
    expect(
      normalizeStudyText("**Câu 12:** Giao thức `TCP` hoạt động ở tầng nào?")
    ).toBe("giao thức tcp hoạt động ở tầng nào");
    expect(
      normalizeStudyText("Question 4 - Giao thức TCP hoạt động ở tầng nào?!")
    ).toBe("giao thức tcp hoạt động ở tầng nào");
    expect(normalizeMcqOption("A. Tầng Giao vận (Transport)")).toBe(
      "tầng giao vận transport"
    );
    expect(normalizeMcqOption("(C) Tầng Giao vận (Transport).")).toBe(
      "tầng giao vận transport"
    );
  });

  it("deduplicates identical MCQs even with shuffled A/B/C/D options and keeps the richest version", () => {
    const items: DedupCandidate[] = [
      {
        id: "mcq-1",
        itemType: "mcq",
        isVerified: true,
        confidenceScore: 0.9,
        contentJson: {
          question_markdown: "Câu 1: Giao thức TCP thuộc tầng nào của mô hình OSI?",
          options: ["Tầng Mạng", "Tầng Giao vận", "Tầng Ứng dụng", "Tầng Liên kết"],
          correct_answer: 1,
          explanation: "",
          source_page: 12,
        },
      },
      {
        id: "mcq-2",
        itemType: "mcq",
        isVerified: true,
        confidenceScore: 1.0,
        contentJson: {
          question_markdown: "Câu 45. **Giao thức TCP thuộc tầng nào của mô hình OSI?**",
          options: ["A. Tầng Ứng dụng", "B. Tầng Mạng", "C. Tầng Liên kết", "D. Tầng Giao vận"],
          correct_answer: 3,
          explanation: "TCP là giao thức hướng kết nối hoạt động ở tầng 4 (Transport).",
          source_page: null,
        },
      },
    ];

    const result = deduplicateStudyItems(items);
    expect(result.stats.keptCount).toBe(1);
    expect(result.stats.removedCount).toBe(1);
    // mcq-2 wins due to explanation + higher confidence, and inherits source_page=12 from mcq-1
    expect(result.kept[0].id).toBe("mcq-2");
    expect((result.kept[0].contentJson as { source_page?: number | null }).source_page).toBe(12);
  });

  it("does NOT merge distinct MCQs that share a generic stem like 'Chọn phát biểu đúng' but have different options", () => {
    const items: DedupCandidate[] = [
      {
        id: "mcq-a",
        itemType: "mcq",
        isVerified: true,
        contentJson: {
          question_markdown: "Chọn phát biểu đúng nhất sau đây:",
          options: ["TCP không đảm bảo tin cậy", "UDP hướng kết nối", "TCP hướng kết nối", "IP đảm bảo thứ tự gói"],
          correct_answer: 2,
          explanation: "",
        },
      },
      {
        id: "mcq-b",
        itemType: "mcq",
        isVerified: true,
        contentJson: {
          question_markdown: "Chọn phát biểu đúng nhất sau đây:",
          options: ["Deadlock chỉ xảy ra trên 1 CPU", "Semaphore chỉ nhận giá trị âm", "Mutex dùng để loại trừ tương hỗ", "Paging gây phân mảnh ngoài"],
          correct_answer: 2,
          explanation: "",
        },
      },
    ];

    const result = deduplicateStudyItems(items);
    expect(result.stats.keptCount).toBe(2);
    expect(result.stats.removedCount).toBe(0);
  });

  it("deduplicates near-duplicate essay questions and preserves merged/visual winner", () => {
    const items: DedupCandidate[] = [
      {
        id: "essay-pdf",
        itemType: "essay",
        isVerified: true,
        contentJson: {
          prompt_markdown:
            "Câu 3: Trình bày 4 điều kiện cần và đủ để xảy ra bế tắc (Deadlock) trong hệ điều hành.",
          model_answer_markdown: "Gồm 4 điều kiện: Loại trừ tương hỗ, giữ và chờ, không trưng dụng, chờ vòng tròn.",
          rubric_checklist: [],
          source_origin: "pdf",
          point_tier: 2,
        },
      },
      {
        id: "essay-merged",
        itemType: "essay",
        isVerified: true,
        contentJson: {
          prompt_markdown:
            "Trình bày 4 điều kiện cần và đủ để xảy ra bế tắc (Deadlock) trong Hệ điều hành?",
          model_answer_markdown:
            "```mermaid\ngraph TD\nA-->B\n```\nPhân tích chi tiết 4 điều kiện Coffman cho bế tắc trong Hệ điều hành...",
          rubric_checklist: [
            {
              id: "r1",
              key_concept: "Loại trừ tương hỗ",
              point_weight: 0.25,
              source_chunk_id: "c1",
              source_page: 10,
            },
          ],
          source_origin: "merged",
        },
      },
    ];

    const result = deduplicateStudyItems(items);
    expect(result.stats.keptCount).toBe(1);
    expect(result.kept[0].id).toBe("essay-merged");
    // Inherited missing point_tier from loser
    expect((result.kept[0].contentJson as { point_tier?: number | null }).point_tier).toBe(2);
  });

  it("detects incremental duplicates via createDuplicateChecker for personal ingest", () => {
    const checker = createDuplicateChecker([
      {
        id: "existing-1",
        itemType: "mcq",
        contentJson: {
          question_markdown: "Địa chỉ IPv4 có độ dài bao nhiêu bit?",
          options: ["16 bit", "32 bit", "64 bit", "128 bit"],
          correct_answer: 1,
          explanation: "",
        },
      },
    ]);

    expect(
      checker.isDuplicateAndRemember({
        id: "new-dup",
        itemType: "mcq",
        contentJson: {
          question_markdown: "Câu 9: Địa chỉ IPv4 có độ dài bao nhiêu bit?",
          options: ["128 bit", "64 bit", "32 bit", "16 bit"],
          correct_answer: 2,
          explanation: "",
        },
      })
    ).toBe(true);

    expect(
      checker.isDuplicateAndRemember({
        id: "new-unique",
        itemType: "mcq",
        contentJson: {
          question_markdown: "Địa chỉ IPv6 có độ dài bao nhiêu bit?",
          options: ["32 bit", "64 bit", "128 bit", "256 bit"],
          correct_answer: 2,
          explanation: "",
        },
      })
    ).toBe(false);
  });
});
