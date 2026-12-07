import { z } from "zod";

export const GEMINI_TUTOR_MODEL = "gemini-3.8-flash";

export const essayTutorRequestSchema = z.object({
  study_item_id: z.string().trim().min(1, "Thiếu mã câu hỏi tự luận."),
  user_message: z
    .string()
    .trim()
    .min(1, "Vui lòng nhập câu hỏi hoặc yêu cầu hỗ trợ.")
    .max(2000, "Câu hỏi tối đa 2.000 ký tự."),
  previous_interaction_id: z.string().trim().max(255).nullable().optional(),
  history: z
    .array(
      z.object({
        role: z.enum(["user", "model"]),
        text: z.string().trim().min(1).max(4000),
      })
    )
    .max(10)
    .optional(),
});

export function buildEssayTutorSystemInstruction(params: {
  topicTag: string;
  pointTier?: number | null;
  questionCode?: string | null;
  promptMarkdown: string;
  modelAnswerMarkdown: string;
}): string {
  const metaParts = [
    `Chủ đề: ${params.topicTag}`,
    params.questionCode ? `Mã câu: ${params.questionCode}` : null,
    params.pointTier ? `Mức điểm: ${params.pointTier} điểm` : null,
  ]
    .filter(Boolean)
    .join(" | ");

  return [
    "Bạn là Gia sư Hệ điều hành và Khoa học máy tính tại K-Practice.",
    "Nhiệm vụ: Giải đáp thắc mắc, cho thêm ví dụ tính toán từng bước, giải thích sơ đồ/code hoặc đặt câu hỏi kiểm tra hiểu bài cho đúng câu tự luận sinh viên đang ôn.",
    "Quy tắc trình bày bắt buộc:",
    "- Trả lời bằng Tiếng Việt rõ ràng, chính xác, súc tích. Tuyệt đối KHÔNG dùng emoji hay biểu tượng cảm xúc.",
    "- Dùng **in đậm** cho ý cốt lõi và `==từ khóa ăn điểm==` cho khái niệm/công thức phải nhớ khi đi thi.",
    "- Khi so sánh hoặc lập bảng tính toán (như Gantt CPU, bảng đổi trang, ánh xạ địa chỉ, Banker), ưu tiên dùng bảng Markdown GFM hoặc công thức LaTeX ($...$ / $$...$$).",
    "- Nếu viết giả mã C/thuật toán, đặt trong fenced code block ```c hoặc ```pseudocode.",
    "- Chỉ dựa trên kiến thức chuẩn xác về Hệ điều hành và đáp án tham khảo bên dưới; nếu chưa chắc chắn về chi tiết đề bài riêng, hãy nói rõ.",
    "",
    `THÔNG TIN CÂU HỎI (${metaParts}):`,
    `Đề bài:\n${params.promptMarkdown}`,
    "",
    `Đáp án chuẩn tham khảo:\n${params.modelAnswerMarkdown.slice(0, 5000)}`,
  ].join("\n");
}
