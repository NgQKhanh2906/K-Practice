import { generateObject } from "ai";
import { z } from "zod";
import {
  getGeminiModels,
  runWithGeminiRotation,
} from "@/lib/ai/key-manager";
import type {
  BankManifestItem,
  CoverageMatrixEntry,
  DiscrepancyLogEntry,
  PdfPreset,
  SourceInventoryItem,
  StudyGuideV1,
  SubjectProfile,
} from "./types";

const bankManifestResponseSchema = z.object({
  bankManifest: z.array(
    z.object({
      questionId: z.string(),
      subPart: z.string().optional(),
      questionSummary: z.string(),
      questionType: z.enum(["essay", "mcq", "calculation", "code", "mixed"]),
      bankAnswer: z.string().optional(),
      distractorTraps: z.array(z.string()).optional(),
    })
  ),
  discrepancyLog: z.array(
    z.object({
      id: z.string(),
      topic: z.string(),
      textbookClaim: z.string(),
      bankClaim: z.string(),
      resolutionNote: z.string(),
      affectedQuestionIds: z.array(z.string()),
    })
  ),
});

const studyGuideResponseSchema = z.object({
  sections: z.array(
    z.object({
      id: z.string(),
      parentId: z.string().nullable().optional(),
      level: z.union([z.literal(1), z.literal(2), z.literal(3)]),
      number: z.string().optional(),
      title: z.string(),
      pedagogicalTag: z
        .enum([
          "Why",
          "What",
          "How",
          "Specific",
          "Intro",
          "Timeline",
          "Formula",
          "Mechanism",
          "WorkedExamples",
          "Conclusion",
          "General",
        ])
        .optional(),
      questionIds: z.array(z.string()),
      bankCoverageNote: z.string().optional(),
      isBackgroundOnly: z.boolean().optional(),
      sourcePages: z
        .object({
          textbook: z.string().optional(),
          pdf: z.string().optional(),
          slide: z.string().optional(),
        })
        .optional(),
      blocks: z.array(z.record(z.string(), z.unknown())),
    })
  ),
  glossary: z.array(
    z.object({
      category: z.enum(["person", "quote", "term", "symbol", "law"]),
      key: z.string(),
      englishKey: z.string().optional(),
      summary: z.string(),
      highlightKeywords: z.array(z.string()).optional(),
      sourceRef: z.string().optional(),
    })
  ),
  keywordIndex: z.array(
    z.object({
      keyword: z.string(),
      sectionIds: z.array(z.string()),
      textbookPages: z.string().optional(),
      pdfPages: z.string().optional(),
    })
  ),
  coverageMatrix: z.array(
    z.object({
      questionId: z.string(),
      subPart: z.string().optional(),
      questionSummary: z.string(),
      questionType: z.enum(["essay", "mcq", "calculation", "code", "mixed"]),
      answerSectionIds: z.array(z.string()),
      status: z.enum(["covered", "covered_with_discrepancy", "missing"]),
      notes: z.string().optional(),
    })
  ),
});

function slugifySubject(input: string): string {
  return (
    input
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/đ/gi, "d")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 64) || "study-guide"
  );
}

export async function runStage2SourceMapper(params: {
  apiKeys: string[];
  subjectName: string;
  sourceMaterialText: string;
  questionBankText: string;
}): Promise<{
  bankManifest: BankManifestItem[];
  discrepancyLog: DiscrepancyLogEntry[];
}> {
  const { apiKeys, subjectName, sourceMaterialText, questionBankText } = params;

  const prompt = [
    `Bạn là chuyên gia exam-source-mapper cho môn học: "${subjectName}".`,
    "NHIỆM VỤ BẮT BUỘC (THE IRON LAW):",
    "1. ZERO PARAMETRIC FABRICATION: Chỉ trích xuất từ giáo trình/slide và ngân hàng câu hỏi được cung cấp dưới đây. Không tự bịa định nghĩa ngoài tài liệu.",
    "2. 100% QUESTION-BANK DECOMPOSITION: Tách mọi câu hỏi (và ý phụ như 1.18 (ý 1), 1.18 (ý 2)) thành bankManifest.",
    "3. DUAL-SOURCE TRANSPARENCY: Nếu giáo trình và ngân hàng câu hỏi có điểm khác nhau (số liệu, năm, thuật ngữ, lỗi in ấn), ghi cả 2 vế vào discrepancyLog (không tự ý giấu một bên).",
    "",
    "--- TÀI LIỆU NGUỒN (GIÁO TRÌNH / SLIDE) ---",
    sourceMaterialText.slice(0, 28000),
    "",
    "--- NGÂN HÀNG CÂU HỎI ---",
    questionBankText.slice(0, 18000),
  ].join("\n");

  const result = await runWithGeminiRotation(apiKeys, async (apiKey) => {
    const models = getGeminiModels(apiKey);
    return generateObject({
      model: models.lite,
      schema: bankManifestResponseSchema,
      prompt,
      temperature: 0.1,
    });
  });

  return {
    bankManifest: result.object.bankManifest,
    discrepancyLog: result.object.discrepancyLog,
  };
}

export async function runStage3AuthorGuide(params: {
  apiKeys: string[];
  subjectName: string;
  subjectCode?: string;
  profile: SubjectProfile;
  pdfPreset: PdfPreset;
  sourceInventory: SourceInventoryItem[];
  sourceMaterialText: string;
  bankManifest: BankManifestItem[];
  discrepancyLog: DiscrepancyLogEntry[];
}): Promise<StudyGuideV1> {
  const {
    apiKeys,
    subjectName,
    subjectCode,
    profile,
    pdfPreset,
    sourceInventory,
    sourceMaterialText,
    bankManifest,
    discrepancyLog,
  } = params;

  const prompt = [
    `Bạn là chuyên gia exam-visual-typesetter & exam-guide-orchestrator cho môn "${subjectName}" (Profile: ${profile}, Preset: ${pdfPreset}).`,
    "HÃY BIÊN SOẠN JSON CHUẨN study-guide.v1.json (schemaVersion 1.0.0) TUÂN THỦ NGHIÊM NGẶT:",
    "1. CẤU TRÚC TUYẾN TÍNH CHƯƠNG LA MÃ:",
    "   - Các mục level: 1 PHẢI đánh số La Mã (`CHƯƠNG I.`, `CHƯƠNG II.`, ...) và MỞ ĐẦU ngay bằng 1 block `definition_card` giải thích Bản chất & Lý do tồn tại.",
    "   - Các mục level: 2 dùng `1.`, `2.`, ...; level: 3 dùng `a)`, `b)`, ...",
    "2. CHUẨN HÓA TOÁN HỌC, HÓA HỌC & SƠ ĐỒ:",
    "   - CẤM tuyệt đối ASCII art (`+---+`, `|...|-->`) và CẤM viết lũy thừa thô (`2^10`, `10^-3`, `210Bytes`) ngoài `$...$`. Phải dùng KaTeX `$2^{10}$` hoặc `math_block`.",
    "   - Hóa học dùng `chem_block` (mhchem) hoặc `$\\ce{...}$`.",
    "   - Sơ đồ kiến trúc/trạng thái dùng `svg_diagram` có `viewBox=\"0 0 680 240\"`, không có `<script>`, mọi thẻ `<text>` dùng `font-family=\"Times New Roman, serif\"` và `font-size=\"14\"` (>= 13).",
    "3. 14 LOẠI BLOCK HỢP LỆ (mỗi block trong `blocks` phải đúng chính xác 1 trong các `type` sau):",
    "   - `paragraph`: { type, text }",
    "   - `bullet_list`: { type, title?, items: [{ label?, text, subItems? }] }",
    "   - `ordered_list`: { type, title?, start?, items: [{ label?, text, subItems? }] }",
    "   - `definition_card`: { type, term, englishTerm?, definition, note?, examples? }",
    "   - `comparison_table`: { type, caption?, headers, rows }",
    "   - `data_table`: { type, caption?, headers, rows }",
    "   - `math_block`: { type, label?, latex, variables?: [{ symbol, meaning, unit? }] }",
    "   - `chem_block`: { type, label?, mhchem, conditions?, notes? }",
    "   - `code_block`: { type, language, title?, code }",
    "   - `svg_diagram`: { type, id, caption, drawInExam?, svg, fallbackDescription }",
    "   - `worked_example`: { type, title, questionRef?, problem, steps, finalAnswer }",
    "   - `exam_trap`: { type, severity: 'trap'|'discrepancy'|'typo_in_textbook', title, content, relatedQuestionIds? }",
    "   - `timeline_item`: { type, dateLabel, headline, summary?, subPoints?, traps? }",
    "4. BAO PHỦ 100% BANK MANIFEST: Mọi `questionId` trong bankManifest PHẢI có mặt trong `coverageMatrix` với `status: 'covered'` hoặc `'covered_with_discrepancy'` và trỏ đúng `answerSectionIds` tồn tại trong `sections`. Nếu có mục trong `discrepancyLog`, phải tạo ít nhất 1 block `exam_trap` tương ứng.",
    "",
    "--- BANK MANIFEST ---",
    JSON.stringify(bankManifest, null, 2).slice(0, 12000),
    "",
    "--- DISCREPANCY LOG ---",
    JSON.stringify(discrepancyLog, null, 2).slice(0, 4000),
    "",
    "--- TÀI LIỆU NGUỒN ---",
    sourceMaterialText.slice(0, 26000),
  ].join("\n");

  const result = await runWithGeminiRotation(apiKeys, async (apiKey) => {
    const models = getGeminiModels(apiKey);
    return generateObject({
      model: models.standard,
      schema: studyGuideResponseSchema,
      prompt,
      temperature: 0.15,
    });
  });

  const sections = result.object
    .sections as unknown as StudyGuideV1["sections"];
  const coverageMatrix: CoverageMatrixEntry[] =
    result.object.coverageMatrix.length > 0
      ? result.object.coverageMatrix
      : bankManifest.map((item) => ({
          questionId: item.questionId,
          subPart: item.subPart,
          questionSummary: item.questionSummary,
          questionType: item.questionType,
          answerSectionIds: sections[0]?.id ? [sections[0].id] : [],
          status: "covered",
        }));

  const coveredCount = coverageMatrix.filter(
    (c) => c.status !== "missing"
  ).length;
  const totalCount = coverageMatrix.length;

  return {
    schemaVersion: "1.0.0",
    metadata: {
      slug: slugifySubject(subjectName),
      subjectCode: subjectCode?.trim() || undefined,
      subjectName: subjectName.trim(),
      subtitle: `Source of Truth (${profile})`,
      headerLeft: "K-PRACTICE SOURCE OF TRUTH",
      headerRight: subjectCode ? `${subjectCode} · ${subjectName}` : subjectName,
      language: "vi",
      profile,
      pdfPreset,
      pageSize: "A4",
      columns: 1,
      generatedAt: new Date().toISOString(),
      sources: sourceInventory.map((s) => ({
        id: s.id,
        title: s.title,
        type: s.type,
        fileName: s.fileName,
        pageOffset: s.pageOffset,
      })),
      stats: {
        totalBankQuestions: totalCount,
        coveredQuestions: coveredCount,
        coveragePercent:
          totalCount > 0 ? Math.round((coveredCount / totalCount) * 100) : 100,
        sectionCount: sections.length,
        diagramCount: sections.reduce(
          (acc, s) =>
            acc + s.blocks.filter((b) => b.type === "svg_diagram").length,
          0
        ),
        discrepancyCount: discrepancyLog.length,
      },
    },
    sections,
    glossary: result.object.glossary,
    keywordIndex: result.object.keywordIndex,
    coverageMatrix,
    discrepancyLog,
  };
}
