import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import katex from "katex";
import {
  extractPdfMarkedLines,
  parseMarkedLinesToDataset,
} from "../src/lib/materials/pdf-marker-extractor";

function slugifySubjectName(name: string): string {
  const folded = name
    .normalize("NFC")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  if (folded) return folded.slice(0, 80);
  return `subj-${crypto.createHash("sha256").update(name).digest("hex").slice(0, 12)}`;
}

function isValidLatexMarkdown(text: string): boolean {
  if (!text) return true;
  const clean = text.replace(/```[\s\S]*?```/g, " ").replace(/`[^`\n]*`/g, " ");
  const parts = clean.match(/\$\$[\s\S]*?\$\$|\$[^$\n]+\$/g) ?? [];
  for (const part of parts) {
    const displayMode = part.startsWith("$$");
    const expr = displayMode ? part.slice(2, -2).trim() : part.slice(1, -1).trim();
    if (!expr) continue;
    try {
      katex.renderToString(expr, { displayMode, throwOnError: true, strict: false });
    } catch {
      return false;
    }
  }
  const stripped = clean
    .replace(/\$\$[\s\S]*?\$\$/g, "")
    .replace(/\$[^$\n]+\$/g, "");
  return !/(?<!\\)\$/.test(stripped);
}

const ARTIFACT_BATCH_DIR =
  process.env.GEMINI_BATCH_DIR ||
  path.resolve(process.cwd(), ".cache/gemini_batches");

const DUPLICATE_MOVES: Array<{ from: string; to: string }> = [
  {
    from: "materials/Cơ sở dữ liệu/250 cau-hoi-trac-nghiem-mon-csdl.pdf",
    to: "materials/Cơ sở dữ liệu/.raw/250 cau-hoi-trac-nghiem-mon-csdl.pdf",
  },
  {
    from: "materials/Mạng máy tính/[studocu.com] - Ngân Hàng Câu Hỏi Thi Mạng Máy Tính INT - Đề Thi Trắc Nghiệm và Tự Luận.pdf",
    to: "materials/Mạng máy tính/.raw/[studocu.com] - Ngân Hàng Câu Hỏi Thi Mạng Máy Tính INT - Đề Thi Trắc Nghiệm và Tự Luận.pdf",
  },
];

const TEXT_PDF_JOBS: Array<{
  subject: string;
  pdfRelPath: string;
  outJsonName: string;
  defaultTopic: string;
  batchPrefix: string;
}> = [
  {
    subject: "Cơ sở dữ liệu",
    pdfRelPath: "materials/Cơ sở dữ liệu/cau-hoi-trac-nghiem-mon-csdl_compress.pdf",
    outJsonName: "csdl-250-marked.items.json",
    defaultTopic: "Cơ sở dữ liệu tổng hợp",
    batchPrefix: "csdl-250-unresolved",
  },
  {
    subject: "Cơ sở dữ liệu",
    pdfRelPath: "materials/Cơ sở dữ liệu/Cau-trắc-nghiệm-CSDL-356 cau.pdf",
    outJsonName: "csdl-356-marked.items.json",
    defaultTopic: "Cơ sở dữ liệu (356 câu)",
    batchPrefix: "csdl-356-unresolved",
  },
  {
    subject: "Lịch sử Đảng Cộng sản Việt Nam",
    pdfRelPath:
      "materials/Lịch sử Đảng Cộng sản Việt Nam/ANS 270-cau-hoi-on-tap-mon-lich-su-dang.docx.pdf",
    outJsonName: "lsd-270-marked.items.json",
    defaultTopic: "Lịch sử Đảng CSVN (270 câu)",
    batchPrefix: "lsd-270-unresolved",
  },
  {
    subject: "Lịch sử Đảng Cộng sản Việt Nam",
    pdfRelPath: "materials/Lịch sử Đảng Cộng sản Việt Nam/CHƯƠNG 1 - BÀI TẬP TN.pdf",
    outJsonName: "lsd-chuong-1-marked.items.json",
    defaultTopic: "Chương 1: Đảng ra đời và đấu tranh giành chính quyền",
    batchPrefix: "lsd-chuong1-unresolved",
  },
  {
    subject: "Lịch sử Đảng Cộng sản Việt Nam",
    pdfRelPath: "materials/Lịch sử Đảng Cộng sản Việt Nam/CHƯƠNG 2 - BÀI TẬP TN.pdf",
    outJsonName: "lsd-chuong-2-marked.items.json",
    defaultTopic: "Chương 2: Đảng lãnh đạo hai cuộc kháng chiến",
    batchPrefix: "lsd-chuong2-unresolved",
  },
  {
    subject: "Lịch sử Đảng Cộng sản Việt Nam",
    pdfRelPath: "materials/Lịch sử Đảng Cộng sản Việt Nam/CHƯƠNG 3  - BÀI TẬP TN .pdf",
    outJsonName: "lsd-chuong-3-marked.items.json",
    defaultTopic: "Chương 3: Đảng lãnh đạo thời kỳ quá độ và Đổi mới",
    batchPrefix: "lsd-chuong3-unresolved",
  },
  {
    subject: "Lịch sử Đảng Cộng sản Việt Nam",
    pdfRelPath: "materials/Lịch sử Đảng Cộng sản Việt Nam/trac-nghiem-lich-su-dang.pdf",
    outJsonName: "lsd-ptit-marked.items.json",
    defaultTopic: "Lịch sử Đảng CSVN (PTIT)",
    batchPrefix: "lsd-ptit-unresolved",
  },
  {
    subject: "Lịch sử Đảng Cộng sản Việt Nam",
    pdfRelPath: "materials/Lịch sử Đảng Cộng sản Việt Nam/TRẮC NGHIỆM LỊCH SỬ ĐẢNG.pdf",
    outJsonName: "lsd-tonghop-marked.items.json",
    defaultTopic: "Lịch sử Đảng CSVN tổng hợp",
    batchPrefix: "lsd-tonghop-unresolved",
  },
  {
    subject: "Mạng máy tính",
    pdfRelPath: "materials/Mạng máy tính/Ngân hàng 1.pdf",
    outJsonName: "mmt-ngan-hang-1-marked.items.json",
    defaultTopic: "Mạng máy tính INT1336",
    batchPrefix: "mmt-nh1-unresolved",
  },
];

function sanitizeLatexIfNeeded(text: string): string {
  if (isValidLatexMarkdown(text)) return text;
  // Escape unescaped $ if stray currency/shell symbols broke KaTeX pairing
  return text.replace(/(?<!\\)\$/g, "\\$");
}

interface MarkedItemRow {
  item_type: "mcq";
  topic_tag: string;
  difficulty_level: number;
  question_markdown: string;
  options: string[];
  correct_answer: number;
  explanation: string;
  source_page: number;
}

/**
 * Vá các câu mà bản PDF tô đỏ/bôi vàng bị sai kiến thức hoặc đáp án phụ thuộc vị trí A/C.
 */
function applyVerifiedMarkedPatches(outJsonName: string, items: MarkedItemRow[]): MarkedItemRow[] {
  if (outJsonName === "csdl-356-marked.items.json") {
    return items.map((item) => {
      const q = item.question_markdown;
      if (/^Phép chọn được thực hiện sau mệnh đề nào trong SELECT - FROM - WHERE\??$/i.test(q)) {
        const whereIdx = item.options.findIndex((o) => o.trim().toUpperCase() === "WHERE");
        if (whereIdx >= 0) {
          return {
            ...item,
            correct_answer: whereIdx,
            explanation:
              "Trong SQL, phép chọn (lọc bộ thỏa điều kiện) thực hiện ở mệnh đề WHERE sau FROM (bản PDF gốc tô nhầm chữ SELECT).",
          };
        }
      }
      if (q === "Ngôn ngữ thao tác dữ liệu quan hệ:" && item.source_page === 19) {
        const idx = item.options.findIndex((o) => o.includes("Đơn giản và thụân tiện"));
        if (idx >= 0) {
          return {
            ...item,
            correct_answer: idx,
            explanation:
              "Ngôn ngữ thao tác dữ liệu quan hệ đơn giản và thuận tiện cho người sử dụng (nhất quán với câu cùng nội dung ở trang 5; bản PDF trang 19 tô nhầm).",
          };
        }
      }
      if (q === "Trong SQL, ngôn ngữ thao tác dữ liệu DML bao gồm các chức năng::" && item.source_page === 21) {
        const idx = item.options.findIndex((o) => o.includes("Truy vấn thông tin, thêm, sửa, xoá dữ liệu"));
        if (idx >= 0) {
          return {
            ...item,
            correct_answer: idx,
            explanation:
              "DML (Data Manipulation Language) gồm các lệnh truy vấn, thêm, sửa, xóa dữ liệu (SELECT, INSERT, UPDATE, DELETE); tạo/sửa cấu trúc thuộc DDL và phân quyền thuộc DCL.",
          };
        }
      }
      if (q === "Phép chọn SELECT là phép toán:" && item.source_page === 26) {
        const idx = item.options.findIndex((o) => o.includes("thoả mãn một tân từ xác định"));
        if (idx >= 0) {
          return {
            ...item,
            correct_answer: idx,
            explanation:
              "Phép chọn trong đại số quan hệ rút ra tập các bộ thỏa mãn một điều kiện/tân từ xác định.",
          };
        }
      }
      return item;
    });
  }

  if (outJsonName === "mmt-ngan-hang-1-marked.items.json") {
    return items.map((item) => {
      if (
        item.question_markdown === "Địa chỉ IP nào sau đây là hợp lệ:" &&
        item.source_page === 23 &&
        item.options[3] === "A và C đều đúng" &&
        item.options[0] === "192.168.1.2" &&
        item.options[2] === "10.20.30.40"
      ) {
        const nextOpts = [...item.options];
        nextOpts[3] = "192.168.1.2 và 10.20.30.40 đều đúng";
        return { ...item, options: nextOpts };
      }
      return item;
    });
  }

  return items;
}

async function moveDuplicateIfExists(fromRel: string, toRel: string): Promise<boolean> {
  const fromAbs = path.resolve(fromRel);
  const toAbs = path.resolve(toRel);
  try {
    await fs.access(fromAbs);
  } catch {
    return false;
  }
  await fs.mkdir(path.dirname(toAbs), { recursive: true });
  await fs.rename(fromAbs, toAbs);
  return true;
}

async function main() {
  await fs.mkdir(ARTIFACT_BATCH_DIR, { recursive: true });

  for (const mv of DUPLICATE_MOVES) {
    const moved = await moveDuplicateIfExists(mv.from, mv.to);
    console.log(moved ? `[MOVED DUPLICATE] ${mv.from} -> ${mv.to}` : `[SKIP MISSING] ${mv.from}`);
  }

  let totalMarked = 0;
  let totalUnresolved = 0;
  const manifestSummary: Array<{
    subject: string;
    file: string;
    markedCount: number;
    unresolvedCount: number;
    batchFiles: string[];
  }> = [];

  for (const job of TEXT_PDF_JOBS) {
    const pdfAbs = path.resolve(job.pdfRelPath);
    const buf = await fs.readFile(pdfAbs);
    const { totalPages, lines } = await extractPdfMarkedLines(buf);
    const ds = parseMarkedLinesToDataset(lines, totalPages, {
      defaultTopicTag: job.defaultTopic,
    });

    const validItems = applyVerifiedMarkedPatches(
      job.outJsonName,
      ds.markedMcqs.map((m) => ({
        item_type: "mcq" as const,
        topic_tag: job.defaultTopic.slice(0, 120),
        difficulty_level: 2,
        question_markdown: sanitizeLatexIfNeeded(m.questionMarkdown),
        options: m.options.map((o) => sanitizeLatexIfNeeded(o)),
        correct_answer: m.correctAnswer,
        explanation: sanitizeLatexIfNeeded(m.explanation),
        source_page: m.sourcePage,
      }))
    );

    const outJsonAbs = path.resolve("materials", job.subject, job.outJsonName);
    await fs.writeFile(
      outJsonAbs,
      JSON.stringify({ items: validItems }, null, 2),
      "utf8"
    );

    const batchFiles: string[] = [];
    if (ds.unresolvedBlocks.length > 0) {
      const subjectBatchDir = path.join(ARTIFACT_BATCH_DIR, slugifySubjectName(job.subject));
      await fs.mkdir(subjectBatchDir, { recursive: true });
      const BATCH_SIZE = 25;
      for (let i = 0; i < ds.unresolvedBlocks.length; i += BATCH_SIZE) {
        const chunk = ds.unresolvedBlocks.slice(i, i + BATCH_SIZE);
        const batchIdx = Math.floor(i / BATCH_SIZE) + 1;
        const batchName = `${job.batchPrefix}-b${String(batchIdx).padStart(2, "0")}.md`;
        const batchPath = path.join(subjectBatchDir, batchName);
        const content = [
          `# Môn: ${job.subject} | Nguồn: ${path.basename(job.pdfRelPath)} | Batch ${batchIdx}`,
          `Số mục: ${chunk.length}`,
          "",
          ...chunk.map(
            (u, k) =>
              `## Mục ${i + k + 1} [${u.kind}] (Trang ${u.pageNumber})\nLý do: ${u.reason}\n${u.rawText}\n`
          ),
        ].join("\n");
        await fs.writeFile(batchPath, content, "utf8");
        batchFiles.push(batchPath);
      }
    }

    totalMarked += validItems.length;
    totalUnresolved += ds.unresolvedBlocks.length;
    manifestSummary.push({
      subject: job.subject,
      file: job.outJsonName,
      markedCount: validItems.length,
      unresolvedCount: ds.unresolvedBlocks.length,
      batchFiles,
    });
    console.log(
      `[PREPARED] ${job.subject} -> ${job.outJsonName}: ${validItems.length} MCQ | unresolved=${ds.unresolvedBlocks.length} (${batchFiles.length} batches)`
    );
  }

  await fs.writeFile(
    path.join(ARTIFACT_BATCH_DIR, "manifest.json"),
    JSON.stringify({ totalMarked, totalUnresolved, jobs: manifestSummary }, null, 2),
    "utf8"
  );
  console.log(`\nDONE prepare-materials: ${totalMarked} marked MCQs written to *.items.json, ${totalUnresolved} unresolved items exported to ${ARTIFACT_BATCH_DIR}`);
}

main().catch((err) => {
  console.error("[PREPARE_MATERIALS_ERROR]", err);
  process.exitCode = 1;
});
