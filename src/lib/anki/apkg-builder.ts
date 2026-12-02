import type {
  EssayContent,
  McqContent,
  SqlContent,
  SqlTaxonomyTag,
  StudyItemContent,
} from "@/lib/db/schema";

export interface AnkiStudyItemInput {
  id: string;
  itemType: "mcq" | "essay" | "sql";
  topicTag?: string | null;
  taxonomyTag?: SqlTaxonomyTag | null;
  contentJson: StudyItemContent;
  lapses?: number;
}

export interface AnkiFormattedCard {
  noteId: string;
  front: string;
  back: string;
  tags: string[];
  deckName: string;
}

const OPTION_LETTERS = ["A", "B", "C", "D", "E", "F"] as const;

function sanitizeAnkiString(value: string): string {
  return value.replace(/[\u0000\u001f]/g, "");
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/**
 * Chuyển đổi công thức LaTeX `$$...$$` và `$...$` sang cú pháp Anki MathJax `\[...\]` và `\(...\)`,
 * giữ nguyên ký tự thoát `\$` và nội dung bên trong inline/fenced code spans.
 */
export function convertLatexToAnkiMathJax(text: string): string {
  if (!text) return text;

  let result = "";
  let i = 0;
  const len = text.length;

  while (i < len) {
    // 1. Giữ nguyên code block hoặc inline code span (`...`, ```...```)
    if (text[i] === "`") {
      let tickCount = 0;
      while (i + tickCount < len && text[i + tickCount] === "`") {
        tickCount++;
      }
      const fence = "`".repeat(tickCount);
      const closeIdx = text.indexOf(fence, i + tickCount);
      if (closeIdx !== -1) {
        result += text.slice(i, closeIdx + tickCount);
        i = closeIdx + tickCount;
        continue;
      }
      result += fence;
      i += tickCount;
      continue;
    }

    // 2. Giữ nguyên ký tự thoát (\$ -> \$) và backslash đôi (\\)
    if (text[i] === "\\" && i + 1 < len) {
      result += text[i] + text[i + 1];
      i += 2;
      continue;
    }

    // 3. Display math $$...$$ -> \[...\]
    if (text[i] === "$" && text[i + 1] === "$") {
      let j = i + 2;
      let closeIdx = -1;
      while (j < len - 1) {
        if (text[j] === "\\" && j + 1 < len) {
          j += 2;
          continue;
        }
        if (text[j] === "$" && text[j + 1] === "$") {
          closeIdx = j;
          break;
        }
        j++;
      }

      if (closeIdx !== -1) {
        const inner = text.slice(i + 2, closeIdx);
        result += `\\[${inner}\\]`;
        i = closeIdx + 2;
        continue;
      }

      result += "$$";
      i += 2;
      continue;
    }

    // 4. Inline math $...$ -> \(...\)
    if (text[i] === "$") {
      let j = i + 1;
      let closeIdx = -1;
      while (j < len) {
        if (text[j] === "\\" && j + 1 < len) {
          j += 2;
          continue;
        }
        if (text[j] === "\n" && text[j + 1] === "\n") {
          break;
        }
        if (text[j] === "$") {
          closeIdx = j;
          break;
        }
        j++;
      }

      if (closeIdx !== -1 && closeIdx > i + 1) {
        const inner = text.slice(i + 1, closeIdx);
        result += `\\(${inner}\\)`;
        i = closeIdx + 1;
        continue;
      }

      result += "$";
      i += 1;
      continue;
    }

    result += text[i];
    i += 1;
  }

  return result;
}

function renderMathText(value: string): string {
  const clean = sanitizeAnkiString(value ?? "");
  const converted = convertLatexToAnkiMathJax(clean);
  return escapeHtml(converted).replace(/\r?\n/g, "<br/>");
}

function normalizeTag(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const normalized = sanitizeAnkiString(raw)
    .trim()
    .replace(/\s+/g, "_");
  return normalized.length > 0 ? normalized : null;
}

function buildTags(
  item: AnkiStudyItemInput,
  subjectName: string
): string[] {
  const candidates = [
    "k-practice",
    item.itemType,
    normalizeTag(subjectName),
    normalizeTag(item.topicTag),
    normalizeTag(item.taxonomyTag),
    (item.lapses ?? 0) >= 1 ? "weak" : null,
  ];
  const deduped = new Set<string>();
  for (const tag of candidates) {
    if (tag) deduped.add(tag);
  }
  return Array.from(deduped);
}

/**
 * Định dạng một `study_item` thành thẻ Anki Front/Back kèm MathJax và Tags.
 */
export function formatStudyItemForAnki(
  item: AnkiStudyItemInput,
  subjectName: string
): AnkiFormattedCard {
  const cleanSubject = sanitizeAnkiString(subjectName.trim());
  const deckName = cleanSubject
    ? `K-Practice::${cleanSubject}`
    : "K-Practice";
  const tags = buildTags(item, cleanSubject);
  const topicLabel = escapeHtml(
    sanitizeAnkiString((item.topicTag ?? "Chung").trim() || "Chung")
  );

  if (item.itemType === "mcq") {
    const mcq = item.contentJson as McqContent;
    const options = Array.isArray(mcq.options) ? mcq.options : [];
    const optionsHtml = options
      .map((opt, idx) => {
        const letter = OPTION_LETTERS[idx] ?? String(idx + 1);
        return `<li><strong>${letter}.</strong> ${renderMathText(opt)}</li>`;
      })
      .join("");

    const front = [
      `<div class="kp-card kp-mcq">`,
      `<div class="kp-meta">[Trắc nghiệm] ${topicLabel}</div>`,
      `<div class="kp-question">${renderMathText(mcq.question_markdown || "Câu hỏi trắc nghiệm")}</div>`,
      optionsHtml ? `<ol class="kp-options" style="list-style:none;padding-left:0;">${optionsHtml}</ol>` : "",
      `</div>`,
    ].join("");

    const correctIdx =
      typeof mcq.correct_answer === "number" ? mcq.correct_answer : 0;
    const correctLabel =
      OPTION_LETTERS[correctIdx] ?? String(correctIdx + 1);
    const correctOption = options[correctIdx] ?? "";
    const explanationHtml = mcq.explanation?.trim()
      ? `<div class="kp-explanation" style="margin-top:8px;"><strong>Giải thích:</strong> ${renderMathText(mcq.explanation)}</div>`
      : "";

    const back = [
      `<div class="kp-answer">`,
      `<div><strong>Đáp án đúng:</strong> ${correctLabel}. ${renderMathText(correctOption)}</div>`,
      explanationHtml,
      `</div>`,
    ].join("");

    return {
      noteId: item.id,
      front,
      back,
      tags,
      deckName,
    };
  }

  if (item.itemType === "essay") {
    const essay = item.contentJson as EssayContent;
    const checklist = Array.isArray(essay.rubric_checklist)
      ? essay.rubric_checklist
      : [];

    const front = [
      `<div class="kp-card kp-essay">`,
      `<div class="kp-meta">[Tự luận] ${topicLabel}</div>`,
      `<div class="kp-question">${renderMathText(essay.prompt_markdown || "Câu hỏi tự luận")}</div>`,
      checklist.length > 0
        ? `<div class="kp-hint" style="margin-top:8px;opacity:0.8;"><em>Gợi ý: Đáp án chuẩn gồm ${checklist.length} ý chính.</em></div>`
        : "",
      `</div>`,
    ].join("");

    const checklistHtml =
      checklist.length > 0
        ? `<div class="kp-checklist" style="margin-top:10px;"><strong>Checklist ý chính:</strong><ul>${checklist
            .map((entry) => {
              const pct = Math.round((entry.point_weight ?? 0) * 100);
              return `<li>${renderMathText(entry.key_concept)} (${pct}% - Trang ${entry.source_page})</li>`;
            })
            .join("")}</ul></div>`
        : "";

    const back = [
      `<div class="kp-answer">`,
      `<div><strong>Đáp án mẫu:</strong></div>`,
      `<div>${renderMathText(essay.model_answer_markdown || "")}</div>`,
      checklistHtml,
      `</div>`,
    ].join("");

    return {
      noteId: item.id,
      front,
      back,
      tags,
      deckName,
    };
  }

  // SQL item
  const sqlItem = item.contentJson as SqlContent;
  const modeLabel = (sqlItem.grading_mode ?? "dql").toUpperCase();
  const taxOrTopic = escapeHtml(
    sanitizeAnkiString(item.taxonomyTag ?? item.topicTag ?? "SQL")
  );
  const schemaHtml = sqlItem.setup_ddl_sql?.trim()
    ? `<div class="kp-schema" style="margin-top:8px;"><strong>Lược đồ bảng:</strong><pre style="text-align:left;overflow-x:auto;"><code>${escapeHtml(sanitizeAnkiString(sqlItem.setup_ddl_sql.trim()))}</code></pre></div>`
    : "";

  const front = [
    `<div class="kp-card kp-sql">`,
    `<div class="kp-meta">[SQL ${modeLabel}] ${taxOrTopic}</div>`,
    sqlItem.title?.trim()
      ? `<div><strong>${renderMathText(sqlItem.title)}</strong></div>`
      : "",
    `<div class="kp-question">${renderMathText(sqlItem.prompt_markdown || "Bài tập SQL")}</div>`,
    schemaHtml,
    `</div>`,
  ].join("");

  const explanationHtml = sqlItem.explanation?.trim()
    ? `<div class="kp-explanation" style="margin-top:8px;"><strong>Giải thích kỹ thuật:</strong> ${renderMathText(sqlItem.explanation)}</div>`
    : "";

  const back = [
    `<div class="kp-answer">`,
    `<div><strong>SQL tham chiếu:</strong><pre style="text-align:left;overflow-x:auto;"><code>${escapeHtml(sanitizeAnkiString(sqlItem.reference_sql ?? ""))}</code></pre></div>`,
    explanationHtml,
    `</div>`,
  ].join("");

  return {
    noteId: item.id,
    front,
    back,
    tags,
    deckName,
  };
}

/**
 * Đóng gói danh sách thẻ đã định dạng thành tệp `.apkg` (Blob) ngay trên trình duyệt.
 */
export async function buildAnkiApkgBlob(
  deckName: string,
  cards: AnkiFormattedCard[],
  onProgress?: (processed: number, total: number) => void
): Promise<Blob> {
  const safeDeckName = sanitizeAnkiString(deckName.trim()) || "K-Practice";
  const { default: AnkiExport } = await import("anki-apkg-export");
  const apkg = await AnkiExport.create(safeDeckName, {
    locateFile: () => "/wasm/sql-wasm.wasm",
  });

  try {
    const total = cards.length;
    for (let i = 0; i < total; i++) {
      const card = cards[i];
      apkg.addCard(card.front, card.back, {
        noteId: card.noteId,
        tags: card.tags,
        ...(card.deckName && card.deckName !== safeDeckName
          ? { deck: card.deckName }
          : {}),
      });
      onProgress?.(i + 1, total);
    }
    return await apkg.save({ type: "blob" });
  } finally {
    apkg.close();
  }
}
