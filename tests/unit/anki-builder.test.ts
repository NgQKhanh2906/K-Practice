import { describe, expect, it } from "vitest";
import {
  convertLatexToAnkiMathJax,
  formatStudyItemForAnki,
} from "@/lib/anki/apkg-builder";
import { backupPayloadSchema } from "@/lib/anki/backup-schema";

describe("convertLatexToAnkiMathJax", () => {
  it("chuyển công thức inline $x^2$ sang \\(x^2\\)", () => {
    const input = "Cho hàm số $x^2 + 2x + 1 = 0$ với $x \\in \\mathbb{R}$.";
    expect(convertLatexToAnkiMathJax(input)).toBe(
      "Cho hàm số \\(x^2 + 2x + 1 = 0\\) với \\(x \\in \\mathbb{R}\\)."
    );
  });

  it("chuyển công thức display $$\\sum$$ sang \\[\\sum\\]", () => {
    const input = "Tổng là:\n$$\\sum_{i=1}^{n} i = \\frac{n(n+1)}{2}$$";
    expect(convertLatexToAnkiMathJax(input)).toBe(
      "Tổng là:\n\\[\\sum_{i=1}^{n} i = \\frac{n(n+1)}{2}\\]"
    );
  });

  it("giữ nguyên ký tự thoát \\$100 và vẫn chuyển công thức kế bên", () => {
    const input = "Giá gốc là \\$100, công thức giảm giá là $p = 0.8 \\times x$.";
    expect(convertLatexToAnkiMathJax(input)).toBe(
      "Giá gốc là \\$100, công thức giảm giá là \\(p = 0.8 \\times x\\)."
    );
  });

  it("giữ nguyên code span `$HOME` và fenced code block", () => {
    const input =
      "Chạy biến môi trường `$HOME` với công thức $a + b$ và ```bash\necho $PATH\n```.";
    expect(convertLatexToAnkiMathJax(input)).toBe(
      "Chạy biến môi trường `$HOME` với công thức \\(a + b\\) và ```bash\necho $PATH\n```."
    );
  });

  it("không làm hỏng dấu $ đơn lẻ chưa đóng", () => {
    const input = "Biểu thức có 5$ chưa đóng.";
    expect(convertLatexToAnkiMathJax(input)).toBe("Biểu thức có 5$ chưa đóng.");
  });
});

describe("formatStudyItemForAnki", () => {
  it("định dạng đúng thẻ MCQ kèm MathJax và nhãn weak khi lapses >= 1", () => {
    const card = formatStudyItemForAnki(
      {
        id: "mcq_trr2_01",
        itemType: "mcq",
        topicTag: "Đồ thị Euler",
        taxonomyTag: null,
        lapses: 2,
        contentJson: {
          question_markdown: "Cho đồ thị $G = (V, E)$ có $|V| = 7$.",
          options: [
            "Mọi đỉnh bậc chẵn",
            "Có đúng 2 đỉnh bậc lẻ",
            "Tổng bậc là $2|E|$",
            "Bậc $\\deg(v) \\ge \\frac{|V|}{2}$",
          ],
          correct_answer: 0,
          explanation: "Định lý Euler: $$\\forall v \\in V, \\deg(v) \\equiv 0 \\pmod 2$$",
        },
      },
      "Toán rời rạc 2"
    );

    expect(card.noteId).toBe("mcq_trr2_01");
    expect(card.deckName).toBe("K-Practice::Toán rời rạc 2");
    expect(card.tags).toContain("mcq");
    expect(card.tags).toContain("Đồ_thị_Euler");
    expect(card.tags).toContain("weak");
    expect(card.front).toContain("\\(G = (V, E)\\)");
    expect(card.front).toContain("A.");
    expect(card.front).toContain("\\(\\deg(v) \\ge \\frac{|V|}{2}\\)");
    expect(card.back).toContain("A. Mọi đỉnh bậc chẵn");
    expect(card.back).toContain(
      "\\[\\forall v \\in V, \\deg(v) \\equiv 0 \\pmod 2\\]"
    );
  });

  it("định dạng đúng thẻ Essay gồm Checklist và số trang nguồn", () => {
    const card = formatStudyItemForAnki(
      {
        id: "essay_csdl_01",
        itemType: "essay",
        topicTag: "Giao dịch & ACID",
        taxonomyTag: null,
        contentJson: {
          prompt_markdown: "Phân tích 4 tính chất ACID.",
          model_answer_markdown: "ACID gồm Atomicity, Consistency, Isolation, Durability.",
          rubric_checklist: [
            {
              id: "chk_1",
              key_concept: "Atomicity: thực hiện trọn vẹn hoặc Rollback toàn bộ",
              point_weight: 0.25,
              source_chunk_id: "chunk_csdl_01",
              source_page: 42,
            },
          ],
        },
      },
      "Cơ sở dữ liệu (PTIT)"
    );

    expect(card.noteId).toBe("essay_csdl_01");
    expect(card.deckName).toBe("K-Practice::Cơ sở dữ liệu (PTIT)");
    expect(card.tags).toContain("essay");
    expect(card.front).toContain("Phân tích 4 tính chất ACID.");
    expect(card.front).toContain("1 ý chính");
    expect(card.back).toContain("Atomicity: thực hiện trọn vẹn hoặc Rollback toàn bộ");
    expect(card.back).toContain("25% - Trang 42");
  });

  it("định dạng đúng thẻ SQL kèm lược đồ bảng và câu lệnh tham chiếu", () => {
    const card = formatStudyItemForAnki(
      {
        id: "sql_demo_003",
        itemType: "sql",
        topicTag: "Truy vấn tổng hợp",
        taxonomyTag: "02_aggregation",
        contentJson: {
          title: "SQL-DEMO-003: Tổng doanh thu",
          prompt_markdown: "Liệt kê khách hàng có `total_revenue`.",
          grading_mode: "dql",
          check_order: true,
          strict_column_names: true,
          target_tables: ["customers", "orders"],
          setup_ddl_sql: "CREATE TABLE customers (customer_id INT PRIMARY KEY);",
          seed_dml_sql: "",
          ddl_assertions: null,
          reference_sql: "SELECT customer_id FROM customers WHERE customer_id < 10;",
          faded_template: "",
          parsons_blocks: [],
          explanation: "Dùng `LEFT JOIN` để giữ khách hàng chưa có đơn.",
        },
      },
      "Cơ sở dữ liệu (PTIT)"
    );

    expect(card.noteId).toBe("sql_demo_003");
    expect(card.tags).toContain("sql");
    expect(card.tags).toContain("02_aggregation");
    expect(card.front).toContain("[SQL DQL]");
    expect(card.front).toContain("CREATE TABLE customers");
    expect(card.back).toContain("SELECT customer_id FROM customers WHERE customer_id &lt; 10;");
    expect(card.back).toContain("LEFT JOIN");
  });
});

describe("backupPayloadSchema", () => {
  it("xác thực thành công payload sao lưu đầy đủ 6 bảng", () => {
    const validPayload = {
      version: "1.0",
      exported_at: "2026-12-01T10:00:00.000Z",
      subjects: [
        {
          id: "subj_csdl",
          name: "Cơ sở dữ liệu",
          code: "INT1313",
          exam_date: "2026-12-11",
          buffer_days: 2,
          severity_weight: "1.40",
          daily_unit_minutes: 5,
          target_retention: "0.95",
          mastery_score: "0.350",
          color: "#2563EB",
        },
      ],
      documents: [
        {
          id: "doc_1",
          subject_id: "subj_csdl",
          title: "Giáo trình CSDL",
          source_type: "pdf",
          content_hash: "a".repeat(64),
          parse_status: "completed",
          total_pages: 60,
          processed_pages: 60,
          raw_markdown: "# Chương 1",
        },
      ],
      study_items: [
        {
          id: "item_1",
          subject_id: "subj_csdl",
          document_id: "doc_1",
          item_type: "mcq",
          topic_tag: "ACID",
          taxonomy_tag: null,
          difficulty_level: 2,
          confidence_score: "0.98",
          content_json: {
            question_markdown: "Hỏi?",
            options: ["A", "B"],
            correct_answer: 0,
            explanation: "Vì A",
          },
          is_verified: true,
        },
      ],
      fsrs_cards: [
        {
          id: "card_1",
          study_item_id: "item_1",
          state: "review",
          due: "2026-12-02T08:00:00.000Z",
          stability: 5.2,
          difficulty: 4.1,
          elapsed_days: 1,
          scheduled_days: 3,
          reps: 2,
          lapses: 0,
          consecutive_again: 0,
          last_review: "2026-12-01T08:00:00.000Z",
        },
      ],
      review_logs: [
        {
          id: "log_1",
          card_id: "card_1",
          rating: 3,
          state_before: "learning",
          elapsed_days: 0,
          scheduled_days: 1,
          duration_ms: 12000,
          feynman_explanation: null,
          ai_feedback_json: null,
          reviewed_at: "2026-12-01T08:00:00.000Z",
        },
      ],
      exam_attempts: [
        {
          id: "att_1",
          subject_id: "subj_csdl",
          mode: "interleaved",
          config_json: { question_count: 10 },
          item_ids: ["item_1"],
          answers_json: { item_1: 0 },
          score: "10.00",
          correct_count: 1,
          total_count: 1,
          time_spent_sec: 45,
          started_at: "2026-12-01T07:50:00.000Z",
          completed_at: "2026-12-01T07:51:00.000Z",
        },
      ],
    };

    const parsed = backupPayloadSchema.safeParse(validPayload);
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.subjects).toHaveLength(1);
      expect(parsed.data.documents[0]?.raw_markdown).toBe("# Chương 1");
      expect(parsed.data.fsrs_cards[0]?.state).toBe("review");
    }
  });

  it("từ chối payload sai định dạng exam_date hoặc rating ngoài [1, 4]", () => {
    const invalid = {
      subjects: [
        {
          id: "subj_bad",
          name: "Môn lỗi",
          exam_date: "11-12-2026",
        },
      ],
      review_logs: [
        {
          id: "log_bad",
          card_id: "card_1",
          rating: 7,
          state_before: "new",
          reviewed_at: "2026-12-01T08:00:00.000Z",
        },
      ],
    };

    const parsed = backupPayloadSchema.safeParse(invalid);
    expect(parsed.success).toBe(false);
  });
});
