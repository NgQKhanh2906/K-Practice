import type { ParsonsBlock } from "@/lib/db/schema";

export const MAX_DBLAB_HTML_BYTES = 2 * 1024 * 1024; // 2 MB

export type SqlCommandVerb =
  | "SELECT"
  | "INSERT"
  | "UPDATE"
  | "DELETE"
  | "CREATE"
  | "ALTER"
  | "OTHER";

export function detectSqlCommandVerb(
  sqlText: string | null | undefined,
  gradingMode?: "dql" | "dml" | "ddl"
): SqlCommandVerb {
  const cleaned = (sqlText ?? "")
    .replace(/--[^\n]*/g, " ")
    .replace(/\/\*[\s\S]*?\*\//g, " ")
    .trim()
    .toUpperCase();

  if (/^(WITH\b[\s\S]*\bSELECT\b|SELECT\b)/.test(cleaned)) return "SELECT";
  if (/^INSERT\b/.test(cleaned)) return "INSERT";
  if (/^UPDATE\b/.test(cleaned)) return "UPDATE";
  if (/^DELETE\b/.test(cleaned)) return "DELETE";
  if (/^CREATE\b/.test(cleaned)) return "CREATE";
  if (/^ALTER\b/.test(cleaned)) return "ALTER";

  if (gradingMode === "dql") return "SELECT";
  if (gradingMode === "ddl") return "CREATE";
  return "OTHER";
}

export function buildFadedTemplateFromSql(referenceSql: string): string {
  const lines = referenceSql
    .split(/\r?\n/)
    .map((line) => line.trimEnd())
    .filter((line) => line.trim().length > 0);
  if (lines.length === 0) return "SELECT ____ FROM ____;";

  return lines
    .map((line, idx) => {
      if (idx === 0) return line;
      if (/\b(WHERE|HAVING|ON|SET|VALUES)\b/i.test(line)) {
        return line.replace(
          /(\b(?:WHERE|HAVING|ON|SET|VALUES)\b)\s+.+$/i,
          "$1 ____"
        );
      }
      if (/\b(GROUP\s+BY|ORDER\s+BY)\b/i.test(line)) {
        return line.replace(/(\b(?:GROUP\s+BY|ORDER\s+BY)\b)\s+.+$/i, "$1 ____");
      }
      return line;
    })
    .join("\n");
}

export function buildParsonsBlocksFromSql(referenceSql: string): ParsonsBlock[] {
  const rawLines = referenceSql
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const chunks =
    rawLines.length >= 2
      ? rawLines
      : referenceSql
          .replace(
            /\s+(FROM|JOIN|LEFT\s+JOIN|INNER\s+JOIN|WHERE|GROUP\s+BY|HAVING|ORDER\s+BY|LIMIT|SET|VALUES)\s+/gi,
            "\n$1 "
          )
          .split("\n")
          .map((l) => l.trim())
          .filter(Boolean);

  const safeChunks =
    chunks.length >= 2 ? chunks : [referenceSql.trim(), "-- Kết thúc truy vấn"];

  const blocks: ParsonsBlock[] = safeChunks.map((code, index) => ({
    id: `blk_${index + 1}`,
    code,
    order_index: index,
    is_distractor: false,
  }));

  blocks.push({
    id: "blk_dist_1",
    code: "ORDER BY 1 DESC LIMIT 1",
    order_index: null,
    is_distractor: true,
  });

  return blocks;
}

export function extractTargetTablesFromSql(sqlText: string): string[] {
  const matches = new Set<string>();
  const regex =
    /\b(?:FROM|JOIN|INTO|UPDATE|TABLE)\s+`?([a-zA-Z_][a-zA-Z0-9_]*)`?/gi;
  let m: RegExpExecArray | null = regex.exec(sqlText);
  while (m !== null) {
    const name = m[1];
    if (name && !/^(IF|NOT|EXISTS|SELECT|SET)$/i.test(name)) {
      matches.add(name);
    }
    m = regex.exec(sqlText);
  }
  return Array.from(matches).slice(0, 8);
}
