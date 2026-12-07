import { describe, expect, it } from "vitest";
import { backupPayloadSchema } from "@/lib/anki/backup-schema";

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
