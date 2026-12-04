import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";

let workerReady = false;

async function loadPdfJs() {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  if (!workerReady) {
    try {
      const require = createRequire(import.meta.url);
      const workerPath = require.resolve("pdfjs-dist/legacy/build/pdf.worker.mjs");
      pdfjs.GlobalWorkerOptions.workerSrc = pathToFileURL(workerPath).href;
    } catch {
      // Fallback: pdfjs legacy build finds ./pdf.worker.mjs automatically
    }
    workerReady = true;
  }
  return pdfjs;
}

export interface PdfLineSegment {
  text: string;
  x: number;
  y: number;
  width: number;
  fontName: string;
  isRed: boolean;
  isHighlighted: boolean;
  isBoldCandidate: boolean;
}

export interface ExtractedMarkedLine {
  pageNumber: number;
  text: string;
  segments: PdfLineSegment[];
  hasImageOnPage: boolean;
}

export interface ParsedMarkedMcq {
  questionNumberRaw: string;
  questionMarkdown: string;
  options: string[];
  correctAnswer: number;
  explanation: string;
  sourcePage: number;
  markSource: "red" | "highlight" | "bold" | "mixed";
}

export interface UnresolvedQuestionBlock {
  pageNumber: number;
  reason: string;
  rawText: string;
  kind: "mcq_unmarked" | "mcq_multi_mark" | "mcq_has_image" | "essay" | "other";
}

export interface ExtractedPdfDataset {
  totalPages: number;
  markedMcqs: ParsedMarkedMcq[];
  unresolvedBlocks: UnresolvedQuestionBlock[];
  cleanMarkdown: string;
}

function isRedHex(colorArg: unknown): boolean {
  if (typeof colorArg !== "string") return false;
  const match = /^#([0-9a-f]{6})$/i.exec(colorArg.trim());
  if (!match) return false;
  const hex = match[1];
  const r = parseInt(hex.slice(0, 2), 16);
  const g = parseInt(hex.slice(2, 4), 16);
  const b = parseInt(hex.slice(4, 6), 16);
  return r >= 140 && g <= 85 && b <= 85;
}

function normalizeCmp(text: string): string {
  return text.normalize("NFC").replace(/\s+/g, "").toLowerCase();
}

function isNoiseLine(text: string): boolean {
  const t = text.normalize("NFC").trim();
  if (!t) return true;
  if (/^-+\s*Page\s+\d+\s*-+$/i.test(t)) return true;
  if (/^\d{1,3}$/.test(t)) return true;
  if (/^Scan to open on Studocu/i.test(t)) return true;
  if (/^Studocu is not sponsored/i.test(t)) return true;
  if (/^Downloaded by\s+/i.test(t)) return true;
  if (/^lOMoARcPSD\|/i.test(t)) return true;
  if (/^messages\.(studocu|pdf_cover|downloaded_by)/i.test(t)) return true;
  if (/^CÂU HỎI TRẮC NGHIỆM$/i.test(t)) return true;
  if (/^270 CÂU HỎI TRẮC NGHIỆM/i.test(t)) return true;
  if (/^1\.\s*Ngân hàng câu hỏi thi dạng trắc nghiệm/i.test(t)) return true;
  if (/^2\.\s*Ngân hàng câu hỏi thi dạng tự luận/i.test(t)) return true;
  if (/^là 2 điểm\.?$/i.test(t)) return true;
  return false;
}

function decodeGlyphArgs(arg0: unknown): string {
  if (!Array.isArray(arg0)) return "";
  let out = "";
  for (const g of arg0) {
    if (typeof g === "object" && g !== null && "unicode" in g) {
      const u = (g as { unicode?: string }).unicode;
      if (typeof u === "string") out += u;
    }
  }
  return out;
}

/**
 * Extracts lines from a PDF while preserving red text fills, PDF Highlight annotations,
 * and per-item font names so marked multiple-choice answers are not lost.
 */
export async function extractPdfMarkedLines(
  buffer: Buffer | Uint8Array
): Promise<{ totalPages: number; lines: ExtractedMarkedLine[] }> {
  const pdfjs = await loadPdfJs();
  const data = buffer instanceof Uint8Array ? new Uint8Array(buffer) : new Uint8Array(buffer);
  const loadingTask = pdfjs.getDocument({
    data,
    useSystemFonts: true,
    disableFontFace: true,
    isOffscreenCanvasSupported: false,
    isImageDecoderSupported: false,
    useWorkerFetch: false,
    verbosity: 0,
  });

  const doc = await loadingTask.promise;
  const totalPages = doc.numPages;
  const allSegmentsByPage: Array<{
    pageNumber: number;
    hasImageOnPage: boolean;
    items: PdfLineSegment[];
  }> = [];

  const optionStarterFontCounts = new Map<string, number>();

  try {
    for (let pageNum = 1; pageNum <= totalPages; pageNum += 1) {
      const page = await doc.getPage(pageNum);
      const tc = await page.getTextContent();
      const opList = await page.getOperatorList();
      const annots = await page.getAnnotations();

      const highlightRects: Array<[number, number, number, number]> = [];
      for (const a of annots as Array<{ subtype?: string; rect?: number[] }>) {
        if (a.subtype === "Highlight" && Array.isArray(a.rect) && a.rect.length === 4) {
          highlightRects.push([a.rect[0], a.rect[1], a.rect[2], a.rect[3]]);
        }
      }

      // Track red text tokens emitted in operator order plus graphics-state fill colors
      const colorStack: string[] = ["#000000"];
      let curColor = "#000000";
      const redTokenList: string[] = [];
      let imageOps = 0;

      for (let i = 0; i < opList.fnArray.length; i += 1) {
        const fn = opList.fnArray[i];
        const args = opList.argsArray[i];
        if (fn === pdfjs.OPS.save) {
          colorStack.push(curColor);
        } else if (fn === pdfjs.OPS.restore) {
          curColor = colorStack.pop() ?? "#000000";
        } else if (fn === pdfjs.OPS.setFillRGBColor) {
          curColor = String(args?.[0] ?? "#000000");
        } else if (fn === pdfjs.OPS.setFillGray || fn === pdfjs.OPS.setFillCMYKColor) {
          curColor = "#000000";
        } else if (
          fn === pdfjs.OPS.paintImageXObject ||
          fn === pdfjs.OPS.paintInlineImageXObject ||
          fn === pdfjs.OPS.paintImageMaskXObject
        ) {
          imageOps += 1;
        } else if (fn === pdfjs.OPS.showText || fn === pdfjs.OPS.showSpacedText) {
          if (isRedHex(curColor)) {
            const decoded = decodeGlyphArgs(args?.[0]).trim();
            if (decoded) {
              redTokenList.push(normalizeCmp(decoded));
            }
          }
        }
      }

      const redJoined = redTokenList.join("");
      const redExactSet = new Set(redTokenList.filter((t) => t.length >= 1));
      const redLongChunks = redTokenList.filter((t) => t.length >= 8);

      const pageItems: PdfLineSegment[] = [];
      for (const rawItem of tc.items as Array<{
        str?: string;
        transform?: number[];
        width?: number;
        height?: number;
        fontName?: string;
      }>) {
        const str = rawItem.str ?? "";
        if (!str.trim()) continue;
        const x = Array.isArray(rawItem.transform) ? rawItem.transform[4] : 0;
        const y = Array.isArray(rawItem.transform) ? rawItem.transform[5] : 0;
        const width = rawItem.width ?? 0;
        const height = rawItem.height || 10;
        const fontName = rawItem.fontName ?? "";

        if (/^(?:[A-Da-d][.)]|[1-4]\.|\[[a-d]\]--)/.test(str.trim())) {
          optionStarterFontCounts.set(
            fontName,
            (optionStarterFontCounts.get(fontName) ?? 0) + 1
          );
        }

        const normItem = normalizeCmp(str);
        const isHighlighted = highlightRects.some(([x1, y1, x2, y2]) => {
          const cx = x + Math.min(width, 20) * 0.5;
          const cy = y + height * 0.35;
          return cx >= x1 - 6 && cx <= x2 + 6 && cy >= y1 - 6 && cy <= y2 + 6;
        });

        let isRed = false;
        const isBarePrefix = /^[a-d1-4][.)]?$/i.test(normItem);
        if (normItem.length >= 1 && !isBarePrefix) {
          if (redExactSet.has(normItem)) {
            isRed = true;
          } else if (normItem.length >= 10 && redJoined.includes(normItem)) {
            isRed = true;
          } else if (normItem.length >= 4) {
            for (const rt of redLongChunks) {
              if (rt.includes(normItem) && normItem.length >= rt.length * 0.65) {
                isRed = true;
                break;
              }
            }
          }
        }

        pageItems.push({
          text: str,
          x,
          y,
          width,
          fontName,
          isRed,
          isHighlighted,
          isBoldCandidate: false,
        });
      }

      allSegmentsByPage.push({
        pageNumber: pageNum,
        hasImageOnPage: imageOps > 1, // 1 image is often Studocu QR/banner; >1 may include diagrams
        items: pageItems,
      });

      page.cleanup();
    }
  } finally {
    await doc.cleanup();
    await loadingTask.destroy();
  }

  // Detect rare option-prefix bold font (used for ~15-35% of option prefixes while primary font is >= 55%)
  let boldFontName: string | null = null;
  const totalOptStarters = Array.from(optionStarterFontCounts.values()).reduce((a, b) => a + b, 0);
  if (totalOptStarters >= 20 && optionStarterFontCounts.size >= 2) {
    const sorted = Array.from(optionStarterFontCounts.entries()).sort((a, b) => b[1] - a[1]);
    const topCount = sorted[0][1];
    const secondName = sorted[1][0];
    const secondCount = sorted[1][1];
    const topRatio = topCount / totalOptStarters;
    const secondRatio = secondCount / totalOptStarters;
    if (topRatio >= 0.5 && secondRatio >= 0.12 && secondRatio <= 0.4) {
      boldFontName = secondName;
    }
  }

  const lines: ExtractedMarkedLine[] = [];

  for (const pageData of allSegmentsByPage) {
    // Group segments by Y baseline (tolerance 3pt), sorted top-to-bottom, left-to-right
    const sortedItems = [...pageData.items].sort((a, b) => {
      if (Math.abs(b.y - a.y) > 3) return b.y - a.y;
      return a.x - b.x;
    });

    const rowGroups: PdfLineSegment[][] = [];
    for (const seg of sortedItems) {
      if (boldFontName && seg.fontName === boldFontName) {
        seg.isBoldCandidate = true;
      }
      const lastRow = rowGroups[rowGroups.length - 1];
      if (!lastRow || Math.abs(lastRow[0].y - seg.y) > 3) {
        rowGroups.push([seg]);
      } else {
        lastRow.push(seg);
      }
    }

    for (const row of rowGroups) {
      row.sort((a, b) => a.x - b.x);
      // Split horizontal columns on the same baseline if separated by >= 22pt and right side starts an option
      const subRows: PdfLineSegment[][] = [[]];
      for (const seg of row) {
        const curSub = subRows[subRows.length - 1];
        if (curSub.length > 0) {
          const prev = curSub[curSub.length - 1];
          const gap = seg.x - (prev.x + prev.width);
          const trimmed = seg.text.trim();
          if (gap >= 18 && /^(?:[A-Da-d][.)]|[1-4]\.|\[[a-d]\](?:--|—|–|-))/.test(trimmed)) {
            subRows.push([seg]);
            continue;
          }
        }
        curSub.push(seg);
      }

      for (const sub of subRows) {
        let joined = "";
        for (let idx = 0; idx < sub.length; idx += 1) {
          const s = sub[idx];
          if (idx > 0) {
            const prev = sub[idx - 1];
            const gap = s.x - (prev.x + prev.width);
            if (gap > 1.5 && !joined.endsWith(" ") && !s.text.startsWith(" ")) {
              joined += " ";
            }
          }
          joined += s.text;
        }
        const cleaned = joined.replace(/\s+/g, " ").trim();
        if (isNoiseLine(cleaned)) continue;

        lines.push({
          pageNumber: pageData.pageNumber,
          text: cleaned,
          segments: sub,
          hasImageOnPage: pageData.hasImageOnPage,
        });
      }
    }
  }

  return { totalPages, lines };
}

const QUESTION_START_RE =
  /^(?:Câu\s+hỏi\s+(\d+(?:\.\d+)?)\s*[:.-]?|Câu\s+(\d+(?:\.\d+)?)\s*[.:–-]\s*|(\d{1,3})\s*[.)–-]\s+(?=[A-ZÀ-Ỹa-zà-ỹ“("])|(\d{1,3})\s+(?=[A-ZÀ-Ỹ_]{1}[a-zà-ỹA-ZÀ-Ỹ_]))/;

const OPTION_START_RE =
  /^(?:([A-Da-d])[.)](?:\s+|(?=[A-ZÀ-Ỹ0-9“(]))|([1-4])\.\s+|\[([a-d])\](?:--|—|–|-)\s*)/;

function splitInlineMultiOptions(line: ExtractedMarkedLine): Array<{
  text: string;
  redRatio: number;
  isRed: boolean;
  isHighlighted: boolean;
  isBold: boolean;
  pageNumber: number;
  hasImageOnPage: boolean;
}> {
  const calcRedRatio = (segs: PdfLineSegment[]) => {
    let total = 0;
    let red = 0;
    for (const s of segs) {
      const len = normalizeCmp(s.text).length;
      total += len;
      if (s.isRed) red += len;
    }
    return total > 0 ? red / total : 0;
  };

  let parts: string[] = [line.text];
  if (OPTION_START_RE.test(line.text)) {
    parts = line.text.split(
      /(?=\s+[B-D][.)]\s*(?=[A-ZÀ-Ỹa-zà-ỹ0-9“(])|\s+[b-d][.)]\s+(?=[A-ZÀ-Ỹa-zà-ỹ0-9“(])|\s+\[[b-d]\](?:--|—|–))/
    );
  } else if (/(?:[?:!.)]|\S)\s+(?:[A-Da-d][.)]\s*[A-ZÀ-Ỹ0-9“("']|\[[a-d]\](?:--|—|–))/.test(line.text)) {
    parts = line.text.split(
      /(?<=[?:!.)])\s+(?=[A-Da-d][.)]\s*[A-ZÀ-Ỹ0-9“("']|\[[a-d]\](?:--|—|–))|\s+(?=\[[b-d]\](?:--|—|–))/
    );
    if (parts.length > 1) {
      parts = parts.flatMap((part, idx) =>
        idx > 0 && OPTION_START_RE.test(part.trim())
          ? part.split(
              /(?=\s+[B-D][.)]\s*(?=[A-ZÀ-Ỹa-zà-ỹ0-9“(])|\s+[b-d][.)]\s+(?=[A-ZÀ-Ỹa-zà-ỹ0-9“(]))/
            )
          : [part]
      );
    }
  }

  if (parts.length > 1) {
    return parts.map((chunk) => {
      const cTrim = chunk.trim();
      const matchingSegs = line.segments.filter((s) =>
        normalizeCmp(cTrim).includes(normalizeCmp(s.text))
      );
      const redRatio = calcRedRatio(matchingSegs);
      return {
        text: cTrim,
        redRatio,
        isRed: redRatio >= 0.6,
        isHighlighted: matchingSegs.some((s) => s.isHighlighted),
        isBold: matchingSegs.some((s) => s.isBoldCandidate),
        pageNumber: line.pageNumber,
        hasImageOnPage: line.hasImageOnPage,
      };
    });
  }

  const redRatio = calcRedRatio(line.segments);
  return [
    {
      text: line.text,
      redRatio,
      isRed: redRatio >= 0.6,
      isHighlighted: line.segments.some((s) => s.isHighlighted),
      isBold: line.segments.some((s) => s.isBoldCandidate),
      pageNumber: line.pageNumber,
      hasImageOnPage: line.hasImageOnPage,
    },
  ];
}

/**
 * Groups marked PDF lines into cleanly verified MCQ items vs unresolved/essay blocks.
 */
export function parseMarkedLinesToDataset(
  lines: ExtractedMarkedLine[],
  totalPages: number,
  options: { defaultTopicTag?: string } = {}
): ExtractedPdfDataset {
  const flatLines = lines.flatMap(splitInlineMultiOptions);

  interface RawBlock {
    pageNumber: number;
    hasImageHint: boolean;
    questionNum: string;
    stemLines: string[];
    optionItems: Array<{
      label: string;
      textLines: string[];
      redRatioSum: number;
      lineCount: number;
      isRed: boolean;
      isHighlighted: boolean;
      isBold: boolean;
    }>;
    noteLines: string[];
  }

  const blocks: RawBlock[] = [];
  let curBlock: RawBlock | null = null;
  let inNoteOrExplanation = false;
  let currentTopic = options.defaultTopicTag?.trim() || "Chung";

  for (const row of flatLines) {
    const txt = row.text.trim();
    if (!txt) continue;

    // Detect section headers
    if (/^(?:PHẦN|CHƯƠNG)\s+[0-9IVX]+/i.test(txt) && txt.length <= 120) {
      currentTopic = txt.replace(/\s+/g, " ").trim().slice(0, 120);
      continue;
    }

    const qMatch = QUESTION_START_RE.exec(txt);
    const optMatch = OPTION_START_RE.exec(txt);

    // Beware: "1. Select * From..." inside options starts with "1. " matching BOTH if not careful!
    // If we already have a block whose last option didn't finish 4 options yet AND txt matches [1-4]. , treat [1-4]. as OPTION rather than question!
    const looksLikeNumericOptionInsideBlock =
      curBlock !== null &&
      /^[1-4]\.\s+/.test(txt) &&
      (curBlock.optionItems.length > 0 || !QUESTION_START_RE.test(txt));

    if (optMatch && (!qMatch || /^[A-Da-d][.)]/.test(txt) || looksLikeNumericOptionInsideBlock || (curBlock && /^[1-4]\.\s+/.test(txt) && curBlock.optionItems.length < 4 && Number(optMatch[2]) === curBlock.optionItems.length + 1))) {
      if (!curBlock) continue;
      inNoteOrExplanation = false;
      const label = (optMatch[1] ?? optMatch[2] ?? optMatch[3] ?? "").toUpperCase();
      const body = txt.slice(optMatch[0].length).trim();
      curBlock.optionItems.push({
        label,
        textLines: body ? [body] : [],
        redRatioSum: row.redRatio,
        lineCount: 1,
        isRed: row.isRed,
        isHighlighted: row.isHighlighted,
        isBold: row.isBold,
      });
      continue;
    }

    // Do not break a wrapped question stem on a bare "<num> Text" (e.g., "16 Việt Nam...") unless previous block already finished options or line explicitly starts with "Câu"
    const isImplicitBareNumberStart = Boolean(qMatch && qMatch[4]);
    const allowQuestionStart =
      Boolean(qMatch) &&
      (!isImplicitBareNumberStart ||
        curBlock === null ||
        curBlock.optionItems.length > 0);

    if (qMatch && allowQuestionStart) {
      const qNum = qMatch[1] ?? qMatch[2] ?? qMatch[3] ?? qMatch[4] ?? String(blocks.length + 1);
      const qBody = txt.slice(qMatch[0].length).trim();
      inNoteOrExplanation = false;
      curBlock = {
        pageNumber: row.pageNumber,
        hasImageHint: false,
        questionNum: qNum,
        stemLines: qBody ? [qBody] : [],
        optionItems: [],
        noteLines: [],
      };
      if (/hình\s+bên|hình\s+dưới|mô\s+hình\s+sau\s*:|như\s+hình|sơ\s+đồ\s+sau/i.test(txt)) {
        curBlock.hasImageHint = true;
      }
      blocks.push(curBlock);
      continue;
    }

    if (!curBlock) continue;

    if (curBlock.optionItems.length === 0) {
      curBlock.stemLines.push(txt);
      if (/hình\s+bên|hình\s+dưới|như\s+hình|mô\s+hình\s+ER\s+như\s+hình/i.test(txt)) {
        curBlock.hasImageHint = true;
      }
    } else {
      const lastOpt = curBlock.optionItems[curBlock.optionItems.length - 1];
      if (/^\(Đáp án|^(?:Giải thích|Lưu ý|Đáp án\s*:)/i.test(txt) || inNoteOrExplanation) {
        inNoteOrExplanation = true;
        curBlock.noteLines.push(txt);
      } else {
        lastOpt.textLines.push(txt);
        lastOpt.redRatioSum += row.redRatio;
        lastOpt.lineCount += 1;
        lastOpt.isRed = lastOpt.redRatioSum / lastOpt.lineCount >= 0.55;
        if (row.isHighlighted) lastOpt.isHighlighted = true;
        if (row.isBold) lastOpt.isBold = true;
      }
    }
  }

  const markedMcqs: ParsedMarkedMcq[] = [];
  const unresolvedBlocks: UnresolvedQuestionBlock[] = [];
  const mdChunks: string[] = [];

  for (const blk of blocks) {
    const stem = blk.stemLines.join(" ").replace(/\s+/g, " ").trim();
    const rawOptions = blk.optionItems.map((o) => ({
      ...o,
      text: o.textLines.join(" ").replace(/\s+/g, " ").trim(),
    }));
    const note = blk.noteLines.join(" ").replace(/\s+/g, " ").trim();

    if (rawOptions.length === 0) {
      unresolvedBlocks.push({
        pageNumber: blk.pageNumber,
        kind: "essay",
        reason: "Câu hỏi không có phương án trắc nghiệm (tự luận hoặc thiếu đáp án).",
        rawText: `Câu ${blk.questionNum}: ${stem}`,
      });
      mdChunks.push(`### Câu ${blk.questionNum} (Trang ${blk.pageNumber})\n${stem}`);
      continue;
    }

    if (blk.hasImageHint) {
      const optDump = rawOptions.map((o, i) => `${i + 1}. ${o.text}`).join("\n");
      unresolvedBlocks.push({
        pageNumber: blk.pageNumber,
        kind: "mcq_has_image",
        reason: "Câu hỏi tham chiếu hình minh họa trong PDF.",
        rawText: `Câu ${blk.questionNum}: ${stem}\n${optDump}`,
      });
      mdChunks.push(`### Câu ${blk.questionNum} (Trang ${blk.pageNumber}) [CÓ HÌNH]\n${stem}\n${optDump}`);
      continue;
    }

    // Score each option by marking signal (prefer Highlight > Red > Bold)
    const hlIdx = rawOptions
      .map((o, i) => (o.isHighlighted ? i : -1))
      .filter((i) => i >= 0);
    const redIdx = rawOptions
      .map((o, i) => (o.isRed ? i : -1))
      .filter((i) => i >= 0);
    const boldIdx = rawOptions
      .map((o, i) => (o.isBold ? i : -1))
      .filter((i) => i >= 0);

    let chosenIdx = -1;
    let markSource: ParsedMarkedMcq["markSource"] = "red";
    let multiConflict = false;

    if (hlIdx.length === 1) {
      chosenIdx = hlIdx[0];
      markSource = "highlight";
    } else if (redIdx.length === 1) {
      chosenIdx = redIdx[0];
      markSource = "red";
    } else if (boldIdx.length === 1) {
      chosenIdx = boldIdx[0];
      markSource = "bold";
    } else if (hlIdx.length > 1 || redIdx.length > 1 || boldIdx.length > 1) {
      multiConflict = true;
    }

    const optDump = rawOptions
      .map((o, i) => {
        const tag =
          o.isHighlighted || o.isRed || o.isBold ? " [ĐÁP ÁN ĐÁNH DẤU]" : "";
        return `${String.fromCharCode(65 + i)}. ${o.text}${tag}`;
      })
      .join("\n");

    if (chosenIdx < 0 || rawOptions.length < 2 || rawOptions.length > 6 || rawOptions.some((o) => !o.text)) {
      unresolvedBlocks.push({
        pageNumber: blk.pageNumber,
        kind: multiConflict ? "mcq_multi_mark" : "mcq_unmarked",
        reason: multiConflict
          ? "Có từ 2 phương án trở lên được đánh dấu."
          : "Không phát hiện dấu đáp án chắc chắn hoặc thiếu phương án.",
        rawText: `Câu ${blk.questionNum}: ${stem}\n${optDump}${note ? `\nGhi chú: ${note}` : ""}`,
      });
      mdChunks.push(`### Câu ${blk.questionNum} (Trang ${blk.pageNumber}) [CẦN KIỂM TRA]\n${stem}\n${optDump}`);
      continue;
    }

    markedMcqs.push({
      questionNumberRaw: blk.questionNum,
      questionMarkdown: stem,
      options: rawOptions.map((o) => o.text),
      correctAnswer: chosenIdx,
      explanation: note,
      sourcePage: blk.pageNumber,
      markSource,
    });

    const formattedOpts = rawOptions
      .map((o, i) => `- ${i === chosenIdx ? "[x]" : "[ ]"} ${o.text}`)
      .join("\n");
    mdChunks.push(
      `### Câu ${blk.questionNum} (Trang ${blk.pageNumber})\n${stem}\n${formattedOpts}${note ? `\n> ${note}` : ""}`
    );
  }

  // Note: if topic was updated during iteration, let's attach simple section context fallback
  void currentTopic;

  return {
    totalPages,
    markedMcqs,
    unresolvedBlocks,
    cleanMarkdown: mdChunks.join("\n\n"),
  };
}
