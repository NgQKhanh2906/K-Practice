import * as cheerio from "cheerio";
import type { AnyNode } from "domhandler";
import { AppError } from "@/lib/api-response";

export interface DblabSampleTable {
  tableName: string;
  headers: string[];
  rows: string[][];
}

export interface ParsedDblabProblem {
  code: string;
  title: string;
  promptMarkdown: string;
  sampleTables: DblabSampleTable[];
}

function cleanText(raw: string): string {
  return raw.replace(/\u00a0/g, " ").replace(/[ \t]+/g, " ").trim();
}

function extractCodeFromText(text: string): string | null {
  const match = text.match(
    /\b((?:SQL|DEMO|DB|PTIT|BT|EX)[-_]?\d{2,5})\b/i
  );
  if (match) {
    return match[1].toUpperCase();
  }
  const fallback = text.match(/\b([A-Z]{2,8}-\d{2,5})\b/);
  return fallback ? fallback[1] : null;
}

function extractCodeFromFilename(filename?: string): string | null {
  if (!filename) return null;
  const base = filename.replace(/\.[^.]+$/, "").trim();
  const explicit = extractCodeFromText(base);
  if (explicit) return explicit;
  const cleaned = base.replace(/[^a-zA-Z0-9_-]+/g, "-").replace(/^-+|-+$/g, "");
  return cleaned ? cleaned.toUpperCase() : null;
}

function resolveTableName(
  $: cheerio.CheerioAPI,
  tableEl: cheerio.Cheerio<AnyNode>,
  index: number
): string {
  const dataName =
    tableEl.attr("data-table-name") ??
    tableEl.attr("data-table") ??
    tableEl.attr("id");
  if (dataName && cleanText(dataName)) {
    return cleanText(dataName);
  }

  const captionText = cleanText(tableEl.find("caption").first().text());
  if (captionText) {
    const cleaned = captionText.replace(/^(?:bảng|table)\s*[:\-]?\s*/i, "").trim();
    return cleaned || captionText;
  }

  const prevEl = tableEl.prev();
  if (prevEl.length > 0) {
    const prevText = cleanText(prevEl.text());
    const tableMatch = prevText.match(
      /(?:bảng|table)\s*[:\-]?\s*([a-zA-Z0-9_]+)/i
    );
    if (tableMatch) {
      return tableMatch[1];
    }
    const backtickMatch = prevText.match(/`([a-zA-Z0-9_]+)`/);
    if (backtickMatch) {
      return backtickMatch[1];
    }
  }

  return `sample_table_${index + 1}`;
}

function tableToMarkdown(table: DblabSampleTable): string {
  if (table.headers.length === 0 && table.rows.length === 0) {
    return "";
  }
  const cols =
    table.headers.length > 0
      ? table.headers
      : (table.rows[0] ?? []).map((_, idx) => `col_${idx + 1}`);
  const headerLine = `| ${cols.join(" | ")} |`;
  const sepLine = `| ${cols.map(() => "---").join(" | ")} |`;
  const bodyLines = table.rows.map(
    (row) => `| ${cols.map((_, idx) => row[idx] ?? "").join(" | ")} |`
  );
  return [`**Bảng \`${table.tableName}\`:**`, headerLine, sepLine, ...bodyLines].join(
    "\n"
  );
}

function nodeToMarkdown(
  $: cheerio.CheerioAPI,
  node: AnyNode,
  sampleTables: DblabSampleTable[],
  tableIndexMap: Map<AnyNode, number>
): string {
  if (node.type === "text") {
    return node.data ?? "";
  }
  if (node.type !== "tag") {
    return "";
  }

  const tag = node.tagName.toLowerCase();
  const el = $(node);

  if (tag === "br") return "\n";
  if (tag === "hr") return "\n---\n";

  if (tag === "table") {
    const idx = tableIndexMap.get(node);
    if (idx !== undefined && sampleTables[idx]) {
      return `\n\n${tableToMarkdown(sampleTables[idx])}\n\n`;
    }
    return "";
  }

  if (tag === "pre") {
    const codeText = el.text().trim();
    return codeText ? `\n\n\`\`\`sql\n${codeText}\n\`\`\`\n\n` : "";
  }

  if (tag === "code") {
    if (el.parent().is("pre")) {
      return el.text();
    }
    const txt = cleanText(el.text());
    return txt ? `\`${txt}\`` : "";
  }

  const childrenMd = el
    .contents()
    .toArray()
    .map((child) => nodeToMarkdown($, child, sampleTables, tableIndexMap))
    .join("");

  switch (tag) {
    case "h1":
      return `\n# ${cleanText(childrenMd)}\n\n`;
    case "h2":
      return `\n## ${cleanText(childrenMd)}\n\n`;
    case "h3":
      return `\n### ${cleanText(childrenMd)}\n\n`;
    case "h4":
      return `\n#### ${cleanText(childrenMd)}\n\n`;
    case "p": {
      const text = childrenMd.trim();
      return text ? `${text}\n\n` : "";
    }
    case "strong":
    case "b": {
      const text = cleanText(childrenMd);
      return text ? `**${text}**` : "";
    }
    case "em":
    case "i": {
      const text = cleanText(childrenMd);
      return text ? `*${text}*` : "";
    }
    case "ul":
    case "ol":
      return `\n${childrenMd.trim()}\n\n`;
    case "li": {
      const text = childrenMd.trim();
      return text ? `- ${text}\n` : "";
    }
    default:
      return childrenMd;
  }
}

/**
 * Parses a DBLab PTIT / db-pshit HTML problem file into structured problem metadata.
 */
export function parseDblabHtml(
  html: string,
  filename?: string
): ParsedDblabProblem {
  if (typeof html !== "string" || !html.trim()) {
    throw new AppError(
      "VALIDATION_ERROR",
      "Nội dung tệp HTML đề bài SQL bị rỗng.",
      400
    );
  }

  const $ = cheerio.load(html);
  $("script, style, noscript, iframe, svg").remove();

  const bodyText = cleanText($("body").text() || $.root().text());
  if (!bodyText) {
    throw new AppError(
      "VALIDATION_ERROR",
      "Tệp HTML không chứa nội dung văn bản hợp lệ.",
      400
    );
  }

  // Extract title
  const rawTitle =
    cleanText($(".problem-title, .title, h1, h2").first().text()) ||
    cleanText($("title").first().text()) ||
    (filename ? filename.replace(/\.[^.]+$/, "") : "Bài tập SQL DBLab");

  const codeElText = cleanText(
    $(".problem-code, .code, [data-problem-code]").first().text()
  );
  const code =
    extractCodeFromText(codeElText) ??
    extractCodeFromText(rawTitle) ??
    extractCodeFromFilename(filename) ??
    "SQL-IMPORT";

  const title = rawTitle.includes(code)
    ? rawTitle
    : `${code}: ${rawTitle}`;

  // Extract sample tables
  const sampleTables: DblabSampleTable[] = [];
  const tableIndexMap = new Map<AnyNode, number>();

  $("table").each((idx, tableNode) => {
    const tableEl = $(tableNode);
    const tableName = resolveTableName($, tableEl, idx);
    const headers: string[] = [];
    const rows: string[][] = [];

    const theadHeaders = tableEl.find("thead tr").first().find("th, td");
    if (theadHeaders.length > 0) {
      theadHeaders.each((_, cell) => {
        headers.push(cleanText($(cell).text()));
      });
      tableEl.find("tbody tr").each((_, tr) => {
        const rowCells: string[] = [];
        $(tr)
          .find("td, th")
          .each((__, td) => {
            rowCells.push(cleanText($(td).text()));
          });
        if (rowCells.length > 0) rows.push(rowCells);
      });
    } else {
      const allRows = tableEl.find("tr");
      allRows.each((rowIdx, tr) => {
        const cells: string[] = [];
        $(tr)
          .find("th, td")
          .each((_, cell) => {
            cells.push(cleanText($(cell).text()));
          });
        if (cells.length === 0) return;
        if (rowIdx === 0) {
          headers.push(...cells);
        } else {
          rows.push(cells);
        }
      });
    }

    if (headers.length > 0 || rows.length > 0) {
      tableIndexMap.set(tableNode, sampleTables.length);
      sampleTables.push({
        tableName,
        headers,
        rows,
      });
    }
  });

  // Extract prompt container
  const descriptionContainer = $(
    ".problem-description, .problem-content, .description, #problem-description, #description, article, main"
  ).first();

  const rootNodes: AnyNode[] =
    descriptionContainer.length > 0
      ? descriptionContainer.contents().toArray()
      : $("body").length > 0
        ? $("body").contents().toArray()
        : $.root().contents().toArray();

  const rawMarkdown = rootNodes
    .map((node) => nodeToMarkdown($, node, sampleTables, tableIndexMap))
    .join("");

  const promptMarkdown = rawMarkdown
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  return {
    code,
    title,
    promptMarkdown: promptMarkdown || bodyText,
    sampleTables,
  };
}
