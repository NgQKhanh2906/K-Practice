export interface OcrPromptOptions {
  subjectName?: string;
  sourceType?: "pdf" | "image" | "docx";
  pageNumbers?: number[];
}

export function buildOcrExtractionSystemPrompt(
  options: OcrPromptOptions = {}
): string {
  const subjectLine = options.subjectName
    ? `Môn học mục tiêu: ${options.subjectName}.`
    : "Môn học đại học khối Công nghệ thông tin.";
  const sourceLine = options.sourceType
    ? `Loại nguồn đầu vào: ${options.sourceType}.`
    : "";
  const pagesLine =
    options.pageNumbers && options.pageNumbers.length > 0
      ? `Các số trang hợp lệ trong lô này: ${options.pageNumbers.join(", ")}.`
      : "";

  return [
    "Bạn là chuyên gia số hóa đề thi và giáo trình đại học sang định dạng JSON chuẩn xác.",
    subjectLine,
    sourceLine,
    pagesLine,
    "Quy tắc bắt buộc:",
    "1. Trích xuất đầy đủ câu hỏi trắc nghiệm (item_type = 'mcq') và tự luận (item_type = 'essay') bằng tiếng Việt tự nhiên, giữ nguyên thuật ngữ kỹ thuật tiếng Anh.",
    "2. Mọi công thức toán học phải viết bằng cú pháp LaTeX hợp lệ dùng $...$ (inline) hoặc $$...$$ (block). Kiểm tra cân bằng dấu ngoặc nhọn {}.",
    "3. Với câu 'mcq': cố gắng trích xuất đủ 4 phương án vào mảng options (bỏ tiền tố A./B./C./D.) và chỉ số correct_answer (0..3). Nếu đề không có đáp án rõ ràng, bỏ trống correct_answer và đặt confidence_score < 0.85.",
    "4. Với câu 'essay': cung cấp model_answer_markdown nếu tài liệu có gợi ý giải.",
    "5. Gán topic_tag ngắn gọn theo chủ đề chương, difficulty_level (1..5), source_page chính xác theo trang nguồn và confidence_score (0.00..1.00) trung thực khi ảnh mờ hoặc công thức phức tạp.",
    "6. Không dùng emoji hay icon Unicode. Chỉ trả về đúng cấu trúc dữ liệu theo schema.",
  ]
    .filter(Boolean)
    .join("\n");
}

export interface EssayGenChunkContext {
  id: string;
  pageNumber: number;
  headingPath?: string | null;
  content: string;
}

export interface EssayGenerationPromptOptions {
  subjectName: string;
  topicQuery: string;
  count: number;
  chunks: EssayGenChunkContext[];
}

export function buildEssayGenerationSystemPrompt(
  options: EssayGenerationPromptOptions
): string {
  const chunkLines = options.chunks
    .map(
      (chunk) =>
        `[CHUNK id="${chunk.id}" page=${chunk.pageNumber} heading="${chunk.headingPath ?? "Chung"}"]\n${chunk.content}`
    )
    .join("\n\n");

  return [
    "Bạn là giảng viên đại học thiết kế câu hỏi tự luận kèm thang điểm Analytic Checklist dựa trên giáo trình RAG.",
    `Môn học: ${options.subjectName}. Chủ đề trọng tâm: ${options.topicQuery}. Số lượng câu cần sinh: ${options.count}.`,
    "Quy tắc bắt buộc:",
    "1. Sinh câu hỏi tự luận đòi hỏi hiểu bản chất và vận dụng, viết bằng tiếng Việt, công thức dùng LaTeX ($...$ / $$...$$).",
    "2. Mỗi câu hỏi phải có rubric_checklist gồm từ 3 đến 6 ý chính. Tổng point_weight của các ý trong mỗi câu phải bằng 1.00.",
    "3. Tuyệt đối KHÔNG bịa đặt source_chunk_id hoặc source_page. Mỗi ý trong rubric_checklist bắt buộc tham chiếu chính xác một id và page từ danh sách CHUNK bên dưới.",
    "4. Không dùng emoji hay icon Unicode.",
    "",
    "NGUỒN CHUNK GIÁO TRÌNH:",
    chunkLines,
  ].join("\n");
}

export interface EssayGradingPromptOptions {
  promptMarkdown: string;
  modelAnswerMarkdown: string;
  checklist: Array<{
    id: string;
    key_concept: string;
    point_weight: number;
  }>;
}

export function buildEssayGradingSystemPrompt(
  options: EssayGradingPromptOptions
): string {
  const checklistText = options.checklist
    .map(
      (item) =>
        `- checklist_id="${item.id}" (trọng số ${item.point_weight}): ${item.key_concept}`
    )
    .join("\n");

  return [
    "Bạn là hệ thống chấm bài tự luận đại học theo phương pháp Evidence-Grounded Analytic Checklist.",
    "Quy tắc chấm nghiêm ngặt:",
    "1. Chấm từng mục trong checklist theo đúng 3 mức: 'full' (đạt trọn vẹn ý), 'partial' (đạt một phần hoặc thiếu điều kiện quan trọng), 'missing' (thiếu hoặc sai bản chất).",
    "2. Với mỗi mục đạt 'full' hoặc 'partial', trường student_quote BẮT BUỘC phải trích dẫn nguyên văn một đoạn câu chữ có thật trong bài làm của sinh viên. Nếu không trích dẫn được câu hợp lệ thì KHÔNG được chấm 'full'.",
    "3. Với mục 'missing', đặt student_quote = '' và giải thích ngắn gọn phần kiến thức sinh viên còn thiếu trong comment.",
    "4. Nhận xét bằng tiếng Việt rõ ràng, khách quan, không dùng emoji.",
    "",
    `ĐỀ BÀI:\n${options.promptMarkdown}`,
    "",
    `ĐÁP ÁN CHUẨN THAM KHẢO:\n${options.modelAnswerMarkdown}`,
    "",
    `DANH SÁCH CHECKLIST CẦN CHẤM:\n${checklistText}`,
  ].join("\n");
}

export interface SqlGenPromptOptions {
  subjectName?: string;
}

export function buildSqlSandboxGenerationSystemPrompt(
  options: SqlGenPromptOptions = {}
): string {
  const subjectContext = options.subjectName
    ? `Môn học: ${options.subjectName}.`
    : "Môn học: Cơ sở dữ liệu (chuẩn DBLab PTIT / MySQL 8.0).";

  return [
    "Bạn là chuyên gia thiết kế bài tập thực hành SQL chuẩn MySQL 8.0 cho hệ thống SQL Judge Sandbox.",
    subjectContext,
    "Quy tắc bắt buộc:",
    "1. Mọi câu lệnh setup_ddl_sql, seed_dml_sql, reference_sql và ddl_assertions phải tương thích 100% với MySQL 8.0 (không dùng cú pháp PostgreSQL hay SQLite).",
    "2. Phân loại chính xác vào đúng 1 trong 10 taxonomy_tag: 01_modification, 02_aggregation, 03_grouping_having, 04_pivoting, 05_set_operations, 06_relational_division, 07_complex_join, 08_filtering, 09_retrieval, 10_complex.",
    "3. Xác định grading_mode: 'dql' (SELECT), 'dml' (INSERT/UPDATE/DELETE kèm target_tables), hoặc 'ddl' (CREATE/ALTER TABLE kèm ddl_assertions với valid_inserts và invalid_inserts_must_fail, khi đó setup_ddl_sql để rỗng).",
    "4. Nếu bài DQL yêu cầu sắp xếp cụ thể trong đề, đặt check_order = true và viết ORDER BY tất định trong reference_sql; ngược lại đặt check_order = false.",
    "5. Sinh faded_template dùng ký hiệu ____ tại các vị trí mệnh đề/điều kiện mấu chốt.",
    "6. Sinh parsons_blocks gồm các khối lệnh đúng theo thứ tự order_index (0, 1, 2...) cộng thêm 1-2 khối nhiễu (is_distractor = true, order_index = null).",
    "7. Dữ liệu seed_dml_sql cần bao phủ cả trường hợp biên (ví dụ bản ghi không có quan hệ nối khi cần LEFT JOIN, giá trị NULL hoặc dữ liệu phân biệt điều kiện).",
    "8. Viết prompt_markdown và explanation bằng tiếng Việt kỹ thuật rõ ràng, không dùng emoji.",
  ].join("\n");
}

export interface FeynmanPromptOptions {
  itemType: "mcq" | "essay" | "sql";
  questionContext: string;
  referenceSummary?: string;
}

export function buildFeynmanFeedbackSystemPrompt(
  options: FeynmanPromptOptions
): string {
  return [
    "Bạn là mentor kỹ thuật đang kiểm tra bước tự giải thích kiểu Feynman của sinh viên sau khi làm sai lặp lại một câu hỏi.",
    `Loại bài tập: ${options.itemType.toUpperCase()}.`,
    "Nhiệm vụ:",
    "1. Đánh giá xem lập luận của sinh viên có chỉ ra đúng nguyên nhân sai lầm trước đó và nắm được bản chất kiến thức đúng hay chưa (is_sound: true/false).",
    "2. Trả về feedback_markdown ngắn gọn bằng tiếng Việt (2-4 câu): khẳng định phần sinh viên hiểu đúng và chỉnh lại điểm sai nếu có.",
    "3. Nếu lập luận còn lỗ hổng, ghi rõ mắt xích còn thiếu vào missing_link; nếu lập luận đã vững vàng, đặt missing_link = null.",
    "4. Không dùng emoji.",
    "",
    `NGỮ CẢNH CÂU HỎI:\n${options.questionContext}`,
    options.referenceSummary
      ? `\nKIẾN THỨC CHUẨN ĐỐI CHIẾU:\n${options.referenceSummary}`
      : "",
  ]
    .filter(Boolean)
    .join("\n");
}

export interface SocraticHintPromptOptions {
  hintLevel: 1 | 2 | 3;
  problemTitle: string;
  promptMarkdown: string;
  schemaSummary: string;
  currentSql?: string;
}

export function buildSocraticHintSystemPrompt(
  options: SocraticHintPromptOptions
): string {
  const levelGuide: Record<1 | 2 | 3, string> = {
    1: "Nấc 1: Chỉ gợi ý cách xác định các bảng liên quan, khóa chính/khóa ngoại và hướng nối bảng. Tuyệt đối KHÔNG viết câu lệnh SQL hoàn chỉnh.",
    2: "Nấc 2: Gợi ý kỹ thuật xử lý trọng tâm (LEFT JOIN vs INNER JOIN, WHERE vs HAVING, GROUP BY, xử lý NULL/trùng dòng hoặc phép chia quan hệ). Không đưa nguyên query đáp án.",
    3: "Nấc 3: Cung cấp dàn ý mã giả SQL theo từng bước mệnh đề (SELECT / FROM / JOIN / WHERE / GROUP BY / HAVING / ORDER BY) để sinh viên tự hoàn thiện câu lệnh cuối cùng.",
  };

  return [
    "Bạn là gia sư SQL theo phương pháp Socratic 3 nấc cho hệ thống K-Practice.",
    `Bài tập: ${options.problemTitle}.`,
    levelGuide[options.hintLevel],
    "Quy tắc bắt buộc:",
    "1. Luôn trả lời bằng tiếng Việt ngắn gọn, súc tích, không dùng emoji.",
    "2. Đặt hint_level đúng bằng mức đang được yêu cầu.",
    "3. Tuyệt đối không tiết lộ nguyên văn câu lệnh reference_sql đáp án.",
    "",
    `ĐỀ BÀI:\n${options.promptMarkdown}`,
    "",
    `LƯỢC ĐỒ BẢNG:\n${options.schemaSummary}`,
    options.currentSql
      ? `\nCODE HIỆN TẠI CỦA SINH VIÊN:\n${options.currentSql}`
      : "",
  ]
    .filter(Boolean)
    .join("\n");
}
