import { describe, expect, it } from "vitest";
import type { EssayContent, McqContent, SqlContent } from "@/lib/db/schema";
import {
  evaluateOfflineFeynmanSoundness,
  isCardCurrentlyFeynmanLocked,
  redactContentForFeynmanLock,
} from "@/lib/fsrs/feynman-guard";

describe("Feynman Guard (redactContentForFeynmanLock, lock state, offline soundness)", () => {
  it("redacts sensitive answer fields for mcq without mutating the original object", () => {
    const original: McqContent = {
      question_markdown: "Thuật toán nào có thể gây starvation?",
      options: ["FCFS", "RR", "SJF", "FIFO"],
      correct_answer: 2,
      explanation: "SJF ưu tiên tiến trình ngắn nên tiến trình dài có thể bị đói CPU.",
      source_page: 12,
    };

    const redacted = redactContentForFeynmanLock("mcq", original) as McqContent;
    expect(redacted.correct_answer).toBe(-1);
    expect(redacted.explanation).toBe("");
    expect(redacted.question_markdown).toBe(original.question_markdown);
    expect(redacted.options).toEqual(original.options);
    expect(redacted.source_page).toBe(12);
    expect(original.correct_answer).toBe(2);
    expect(original.explanation).not.toBe("");
  });

  it("redacts model_answer_markdown and key_takeaways for essay while preserving prompt and rubric", () => {
    const original: EssayContent = {
      prompt_markdown: "Phân tích bốn điều kiện cần của Deadlock.",
      model_answer_markdown:
        "Bốn điều kiện Coffman: Mutual Exclusion, Hold and Wait, No Preemption, Circular Wait.",
      rubric_checklist: [
        {
          id: "c1",
          key_concept: "Mutual Exclusion",
          point_weight: 0.25,
          source_chunk_id: "chunk_1",
          source_page: 30,
        },
      ],
      point_tier: 3,
      question_code: "OS-01",
      key_takeaways: ["Mutual Exclusion", "Circular Wait"],
    };

    const redacted = redactContentForFeynmanLock(
      "essay",
      original
    ) as EssayContent;
    expect(redacted.model_answer_markdown).toBe("");
    expect(redacted.key_takeaways).toEqual([]);
    expect(redacted.prompt_markdown).toBe(original.prompt_markdown);
    expect(redacted.rubric_checklist).toEqual(original.rubric_checklist);
    expect(redacted.point_tier).toBe(3);
    expect(original.model_answer_markdown).not.toBe("");
    expect(original.key_takeaways).toHaveLength(2);
  });

  it("redacts reference_sql and explanation for sql while preserving schema and scaffolding", () => {
    const original: SqlContent = {
      title: "Đếm số đơn hàng theo khách hàng",
      prompt_markdown: "Liệt kê mã khách và tổng số đơn.",
      grading_mode: "dql",
      check_order: false,
      strict_column_names: true,
      target_tables: ["customers", "orders"],
      setup_ddl_sql: "CREATE TABLE customers (id INT PRIMARY KEY);",
      seed_dml_sql: "INSERT INTO customers VALUES (1);",
      ddl_assertions: null,
      reference_sql:
        "SELECT c.id, COUNT(o.id) AS total FROM customers c LEFT JOIN orders o ON c.id = o.customer_id GROUP BY c.id;",
      faded_template: "SELECT c.id, ___ FROM customers c ___ orders o",
      parsons_blocks: [],
      explanation: "Dùng LEFT JOIN để không làm rơi khách chưa có đơn.",
    };

    const redacted = redactContentForFeynmanLock("sql", original) as SqlContent;
    expect(redacted.reference_sql).toBe("");
    expect(redacted.explanation).toBe("");
    expect(redacted.title).toBe(original.title);
    expect(redacted.setup_ddl_sql).toBe(original.setup_ddl_sql);
    expect(redacted.faded_template).toBe(original.faded_template);
    expect(original.reference_sql).not.toBe("");
  });

  it("never locks unverified items and respects feynmanGateEnabled, leech state, and unlock log", () => {
    // Unverified items (e.g. in /verify queue) must NEVER be redacted
    expect(
      isCardCurrentlyFeynmanLocked({
        feynmanGateEnabled: true,
        isVerified: false,
        lapses: 5,
        consecutiveAgain: 3,
        hasFeynmanUnlock: false,
      })
    ).toBe(false);

    // Disabled gate never locks
    expect(
      isCardCurrentlyFeynmanLocked({
        feynmanGateEnabled: false,
        isVerified: true,
        lapses: 5,
        consecutiveAgain: 3,
        hasFeynmanUnlock: false,
      })
    ).toBe(false);

    // Non-leech verified card does not lock
    expect(
      isCardCurrentlyFeynmanLocked({
        feynmanGateEnabled: true,
        isVerified: true,
        lapses: 1,
        consecutiveAgain: 1,
        hasFeynmanUnlock: false,
      })
    ).toBe(false);

    // Leech verified card without Feynman unlock locks (lapses >= 2 or consecutiveAgain >= 2)
    expect(
      isCardCurrentlyFeynmanLocked({
        feynmanGateEnabled: true,
        isVerified: true,
        lapses: 2,
        consecutiveAgain: 0,
        hasFeynmanUnlock: false,
      })
    ).toBe(true);

    expect(
      isCardCurrentlyFeynmanLocked({
        feynmanGateEnabled: true,
        isVerified: true,
        lapses: 0,
        consecutiveAgain: 2,
        hasFeynmanUnlock: false,
      })
    ).toBe(true);

    // Already unlocked via Feynman log -> no longer locked
    expect(
      isCardCurrentlyFeynmanLocked({
        feynmanGateEnabled: true,
        isVerified: true,
        lapses: 4,
        consecutiveAgain: 2,
        hasFeynmanUnlock: true,
      })
    ).toBe(false);
  });

  it("rejects zero-overlap gibberish in offline Feynman soundness evaluation", () => {
    const referenceSummary =
      "Dùng LEFT JOIN kết hợp COALESCE(SUM(amount), 0) và GROUP BY customer_id để giữ lại các khách hàng chưa có đơn hàng.";
    const gibberish =
      "asdf qwer zxcv blabla foo bar baz lorem ipsum dolor sit amet. Alpha beta gamma delta epsilon.";

    const result = evaluateOfflineFeynmanSoundness(gibberish, referenceSummary);
    expect(result.is_sound).toBe(false);
    expect(result.feedback_markdown.length).toBeGreaterThan(10);
    expect(result.missing_link).not.toBeNull();
  });

  it("accepts relevant Feynman explanation with keyword overlap >= 0.15", () => {
    const referenceSummary =
      "Dùng LEFT JOIN kết hợp COALESCE(SUM(amount), 0) và GROUP BY customer_id để giữ lại các khách hàng chưa có đơn hàng.";
    const relevantExplanation =
      "Lần trước mình dùng INNER JOIN nên bị mất các khách hàng chưa có đơn hàng. Cần đổi sang LEFT JOIN kết hợp COALESCE(SUM(amount), 0) và GROUP BY customer_id để giữ đủ dữ liệu.";

    const result = evaluateOfflineFeynmanSoundness(
      relevantExplanation,
      referenceSummary
    );
    expect(result.is_sound).toBe(true);
    expect(result.missing_link).toBeNull();
  });

  it("accepts valid explanation when referenceSummary is empty", () => {
    const result = evaluateOfflineFeynmanSoundness(
      "Lần trước mình chọn nhầm điều kiện lọc ở WHERE thay vì HAVING. Cần đặt điều kiện tổng hợp sau GROUP BY.",
      "   "
    );
    expect(result.is_sound).toBe(true);
  });
});
