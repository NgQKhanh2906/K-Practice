"use client";

import * as React from "react";
import {
  ChevronDown,
  ChevronRight,
  Database,
  Eye,
  EyeOff,
  KeyRound,
  Link2,
  Table2,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { DdlAssertions } from "@/lib/db/schema";

export interface ParsedColumnSchema {
  name: string;
  dataType: string;
  isPrimaryKey: boolean;
  isForeignKey: boolean;
  isNotNull: boolean;
  isUnique: boolean;
  referencesTable?: string;
  referencesColumn?: string;
}

export interface ParsedTableSchema {
  name: string;
  columns: ParsedColumnSchema[];
  sampleColumns: string[];
  sampleRows: string[][];
}

function splitTopLevelComma(input: string): string[] {
  const parts: string[] = [];
  let current = "";
  let parenDepth = 0;
  let inSingleQuote = false;

  for (let i = 0; i < input.length; i += 1) {
    const ch = input[i];
    if (ch === "'" && input[i - 1] !== "\\") {
      inSingleQuote = !inSingleQuote;
      current += ch;
      continue;
    }

    if (!inSingleQuote) {
      if (ch === "(") parenDepth += 1;
      else if (ch === ")") parenDepth = Math.max(0, parenDepth - 1);
      else if (ch === "," && parenDepth === 0) {
        if (current.trim()) parts.push(current.trim());
        current = "";
        continue;
      }
    }

    current += ch;
  }

  if (current.trim()) parts.push(current.trim());
  return parts;
}

function extractBalancedParentheses(
  source: string,
  openParenIndex: number
): { content: string; endIndex: number } | null {
  let depth = 0;
  let inSingleQuote = false;

  for (let i = openParenIndex; i < source.length; i += 1) {
    const ch = source[i];
    if (ch === "'" && source[i - 1] !== "\\") {
      inSingleQuote = !inSingleQuote;
      continue;
    }
    if (inSingleQuote) continue;

    if (ch === "(") depth += 1;
    else if (ch === ")") {
      depth -= 1;
      if (depth === 0) {
        return {
          content: source.slice(openParenIndex + 1, i),
          endIndex: i,
        };
      }
    }
  }

  return null;
}

function parseSqlTupleValues(tupleBody: string): string[] {
  return splitTopLevelComma(tupleBody).map((raw) => {
    const trimmed = raw.trim();
    if (trimmed.startsWith("'") && trimmed.endsWith("'") && trimmed.length >= 2) {
      return trimmed.slice(1, -1).replace(/''/g, "'");
    }
    return trimmed;
  });
}

function parseCreateTables(setupDdlSql: string): ParsedTableSchema[] {
  const tables: ParsedTableSchema[] = [];
  const createRegex =
    /CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?`?([a-zA-Z0-9_]+)`?\s*\(/gi;

  let match: RegExpExecArray | null;
  while ((match = createRegex.exec(setupDdlSql)) !== null) {
    const tableName = match[1];
    const openParenIdx = match.index + match[0].length - 1;
    const block = extractBalancedParentheses(setupDdlSql, openParenIdx);
    if (!block) continue;

    const definitions = splitTopLevelComma(block.content);
    const columns: ParsedColumnSchema[] = [];
    const tableLevelPkCols = new Set<string>();
    const tableLevelFkMap = new Map<
      string,
      { referencesTable: string; referencesColumn: string }
    >();
    const tableLevelUniqueCols = new Set<string>();

    for (const def of definitions) {
      const pkMatch = def.match(
        /^(?:CONSTRAINT\s+`?[a-zA-Z0-9_]+`?\s+)?PRIMARY\s+KEY\s*\(([^)]+)\)/i
      );
      if (pkMatch) {
        for (const col of pkMatch[1].split(",")) {
          tableLevelPkCols.add(col.replace(/[`\s]/g, ""));
        }
        continue;
      }

      const fkMatch = def.match(
        /^(?:CONSTRAINT\s+`?[a-zA-Z0-9_]+`?\s+)?FOREIGN\s+KEY\s*\(`?([a-zA-Z0-9_]+)`?\)\s*REFERENCES\s+`?([a-zA-Z0-9_]+)`?\s*\(`?([a-zA-Z0-9_]+)`?\)/i
      );
      if (fkMatch) {
        tableLevelFkMap.set(fkMatch[1], {
          referencesTable: fkMatch[2],
          referencesColumn: fkMatch[3],
        });
        continue;
      }

      const uniqueMatch = def.match(
        /^(?:CONSTRAINT\s+`?[a-zA-Z0-9_]+`?\s+)?UNIQUE\s*(?:KEY|INDEX)?\s*(?:`?[a-zA-Z0-9_]+`?\s*)?\(([^)]+)\)/i
      );
      if (uniqueMatch) {
        for (const col of uniqueMatch[1].split(",")) {
          tableLevelUniqueCols.add(col.replace(/[`\s]/g, ""));
        }
        continue;
      }

      if (/^(KEY|INDEX|CHECK|CONSTRAINT)\b/i.test(def)) {
        continue;
      }

      const colMatch = def.match(
        /^`?([a-zA-Z0-9_]+)`?\s+([a-zA-Z0-9_]+(?:\s*\([^)]+\))?)(.*)$/i
      );
      if (!colMatch) continue;

      const colName = colMatch[1];
      const dataType = colMatch[2].replace(/\s+/g, "").toUpperCase();
      const rest = colMatch[3] ?? "";
      const inlineFkMatch = rest.match(
        /REFERENCES\s+`?([a-zA-Z0-9_]+)`?\s*\(`?([a-zA-Z0-9_]+)`?\)/i
      );

      columns.push({
        name: colName,
        dataType,
        isPrimaryKey: /\bPRIMARY\s+KEY\b/i.test(rest),
        isForeignKey: Boolean(inlineFkMatch),
        isNotNull: /\bNOT\s+NULL\b/i.test(rest) || /\bPRIMARY\s+KEY\b/i.test(rest),
        isUnique: /\bUNIQUE\b/i.test(rest),
        referencesTable: inlineFkMatch?.[1],
        referencesColumn: inlineFkMatch?.[2],
      });
    }

    for (const col of columns) {
      if (tableLevelPkCols.has(col.name)) {
        col.isPrimaryKey = true;
        col.isNotNull = true;
      }
      if (tableLevelUniqueCols.has(col.name)) {
        col.isUnique = true;
      }
      const fk = tableLevelFkMap.get(col.name);
      if (fk) {
        col.isForeignKey = true;
        col.referencesTable = fk.referencesTable;
        col.referencesColumn = fk.referencesColumn;
      }
    }

    tables.push({
      name: tableName,
      columns,
      sampleColumns: columns.map((c) => c.name),
      sampleRows: [],
    });
  }

  return tables;
}

function populateSeedSampleRows(
  tables: ParsedTableSchema[],
  seedDmlSql: string
): void {
  if (!seedDmlSql.trim() || tables.length === 0) return;

  const tableMap = new Map(
    tables.map((t) => [t.name.toLowerCase(), t] as const)
  );

  const insertRegex =
    /INSERT\s+(?:IGNORE\s+)?INTO\s+`?([a-zA-Z0-9_]+)`?\s*(?:\(([^)]+)\))?\s*VALUES\s*/gi;

  let match: RegExpExecArray | null;
  while ((match = insertRegex.exec(seedDmlSql)) !== null) {
    const tbl = tableMap.get(match[1].toLowerCase());
    if (!tbl) continue;

    const explicitCols = match[2]
      ? match[2].split(",").map((c) => c.replace(/[`\s]/g, ""))
      : tbl.columns.map((c) => c.name);

    if (tbl.sampleColumns.length === 0 && explicitCols.length > 0) {
      tbl.sampleColumns = explicitCols;
    }

    let cursor = match.index + match[0].length;
    while (cursor < seedDmlSql.length && tbl.sampleRows.length < 5) {
      while (cursor < seedDmlSql.length && /\s/.test(seedDmlSql[cursor])) {
        cursor += 1;
      }
      if (seedDmlSql[cursor] !== "(") break;

      const tuple = extractBalancedParentheses(seedDmlSql, cursor);
      if (!tuple) break;

      const values = parseSqlTupleValues(tuple.content);
      if (explicitCols.length > 0 && tbl.columns.length > 0) {
        const valueByCol = new Map<string, string>();
        explicitCols.forEach((colName, idx) => {
          valueByCol.set(colName.toLowerCase(), values[idx] ?? "NULL");
        });
        tbl.sampleRows.push(
          tbl.columns.map(
            (col) => valueByCol.get(col.name.toLowerCase()) ?? "NULL"
          )
        );
      } else {
        tbl.sampleRows.push(values);
      }

      cursor = tuple.endIndex + 1;
      while (cursor < seedDmlSql.length && /\s/.test(seedDmlSql[cursor])) {
        cursor += 1;
      }
      if (seedDmlSql[cursor] === ",") {
        cursor += 1;
        continue;
      }
      break;
    }
  }
}

export function parseSqlSchemaFromProblem(params: {
  setupDdlSql: string;
  seedDmlSql: string;
  ddlAssertions?: DdlAssertions | null;
}): ParsedTableSchema[] {
  const tables = parseCreateTables(params.setupDdlSql ?? "");
  populateSeedSampleRows(tables, params.seedDmlSql ?? "");

  if (
    tables.length === 0 &&
    params.ddlAssertions &&
    Array.isArray(params.ddlAssertions.expected_tables)
  ) {
    return params.ddlAssertions.expected_tables.map((name) => ({
      name,
      columns: [],
      sampleColumns: [],
      sampleRows: [],
    }));
  }

  return tables;
}

export interface SchemaExplorerSidebarProps {
  setupDdlSql: string;
  seedDmlSql: string;
  ddlAssertions?: DdlAssertions | null;
  gradingMode: "dql" | "dml" | "ddl";
  onInsertSnippet?: (snippet: string) => void;
}

export function SchemaExplorerSidebar({
  setupDdlSql,
  seedDmlSql,
  ddlAssertions,
  gradingMode,
  onInsertSnippet,
}: SchemaExplorerSidebarProps) {
  const tables = React.useMemo(
    () =>
      parseSqlSchemaFromProblem({
        setupDdlSql,
        seedDmlSql,
        ddlAssertions,
      }),
    [ddlAssertions, seedDmlSql, setupDdlSql]
  );

  const [collapsedTables, setCollapsedTables] = React.useState<
    Record<string, boolean>
  >({});

  const [previewTables, setPreviewTables] = React.useState<
    Record<string, boolean>
  >({});

  const toggleExpand = (tableName: string) => {
    setCollapsedTables((prev) => ({
      ...prev,
      [tableName]: !(prev[tableName] ?? false),
    }));
  };

  const togglePreview = (tableName: string) => {
    setPreviewTables((prev) => ({
      ...prev,
      [tableName]: !prev[tableName],
    }));
  };

  return (
    <Card className="overflow-hidden">
      <CardHeader className="border-b border-[var(--border-default)] bg-[var(--bg-surface-muted)]/60 px-4 py-3">
        <CardTitle className="flex items-center justify-between gap-2 text-sm font-semibold">
          <span className="flex items-center gap-2">
            <Database className="h-4 w-4 text-[var(--brand-primary)]" />
            Schema Explorer
          </span>
          <Badge variant="outline" className="font-mono text-[11px] uppercase">
            {gradingMode}
          </Badge>
        </CardTitle>
      </CardHeader>

      <CardContent className="space-y-3 p-3 md:p-4">
        {tables.length === 0 ? (
          <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
            Bài tập DDL khởi tạo trên schema trống. Hãy viết lệnh{" "}
            <code className="font-mono text-[var(--text-primary)]">
              CREATE TABLE
            </code>{" "}
            theo yêu cầu đề bài.
          </p>
        ) : (
          tables.map((table) => {
            const isExpanded = !(collapsedTables[table.name] ?? false);
            const isPreviewOpen = previewTables[table.name] ?? false;

            return (
              <div
                key={table.name}
                className="overflow-hidden rounded-[18px] border border-[var(--border-default)] bg-[var(--bg-surface)]"
              >
                <div className="flex items-center justify-between gap-2 border-b border-[var(--border-default)] bg-[var(--bg-surface-muted)]/55 px-3.5 py-2.5">
                  <button
                    type="button"
                    onClick={() => toggleExpand(table.name)}
                    className="flex min-w-0 flex-1 items-center gap-2 text-left text-sm font-semibold text-[var(--text-primary)] focus-visible:outline-none"
                  >
                    {isExpanded ? (
                      <ChevronDown className="h-3.5 w-3.5 shrink-0 text-[var(--text-secondary)]" />
                    ) : (
                      <ChevronRight className="h-3.5 w-3.5 shrink-0 text-[var(--text-secondary)]" />
                    )}
                    <Table2 className="h-3.5 w-3.5 shrink-0 text-[var(--brand-secondary)]" />
                    <span className="truncate font-mono text-[13px]">
                      {table.name}
                    </span>
                  </button>

                  {table.columns.length > 0 && (
                    <span className="shrink-0 rounded-full bg-[var(--bg-surface)] px-2 py-0.5 font-mono text-[11px] text-[var(--text-muted)] tabular-nums">
                      {table.columns.length} cột
                    </span>
                  )}
                </div>

                {isExpanded && (
                  <div className="space-y-2 p-2.5">
                    {table.columns.length === 0 ? (
                      <p className="text-xs text-[var(--text-secondary)]">
                        Bảng mục tiêu cần tạo trong lời giải DDL.
                      </p>
                    ) : (
                      <ul className="space-y-1">
                        {table.columns.map((col) => (
                          <li
                            key={col.name}
                            className="flex items-center justify-between gap-2 rounded-full px-2.5 py-1 text-xs transition-[background-color] duration-150 hover:bg-[var(--bg-surface-muted)]/75"
                          >
                            <div className="flex min-w-0 items-center gap-1.5">
                              {col.isPrimaryKey && (
                                <span
                                  title="Primary Key (PK)"
                                  className="inline-flex items-center gap-0.5 rounded-full bg-[var(--status-warning-bg)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--status-warning)]"
                                >
                                  <KeyRound className="h-2.5 w-2.5" />
                                  PK
                                </span>
                              )}
                              {col.isForeignKey && (
                                <span
                                  title={
                                    col.referencesTable
                                      ? `Foreign Key -> ${col.referencesTable}(${col.referencesColumn ?? ""})`
                                      : "Foreign Key (FK)"
                                  }
                                  className="inline-flex items-center gap-0.5 rounded-full bg-[var(--status-info-bg)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--status-info)]"
                                >
                                  <Link2 className="h-2.5 w-2.5" />
                                  FK
                                </span>
                              )}
                              {onInsertSnippet ? (
                                <button
                                  type="button"
                                  onClick={() => onInsertSnippet(col.name)}
                                  className="truncate font-mono text-[var(--text-primary)] hover:text-[var(--brand-primary)]"
                                  title={`Chèn tên cột ${col.name}`}
                                >
                                  {col.name}
                                </button>
                              ) : (
                                <span className="truncate font-mono text-[var(--text-primary)]">
                                  {col.name}
                                </span>
                              )}
                            </div>

                            <span className="shrink-0 font-mono text-[11px] text-[var(--text-muted)]">
                              {col.dataType}
                            </span>
                          </li>
                        ))}
                      </ul>
                    )}

                    {table.columns.some((c) => c.isForeignKey && c.referencesTable) && (
                      <div className="border-t border-[var(--border-default)] pt-1.5 text-[11px] text-[var(--text-secondary)]">
                        {table.columns
                          .filter((c) => c.isForeignKey && c.referencesTable)
                          .map((c) => (
                            <div key={c.name} className="flex items-center gap-1 font-mono">
                              <Link2 className="h-3 w-3 shrink-0 text-[var(--status-info)]" />
                              <span className="truncate">
                                {c.name} -&gt; {c.referencesTable}({c.referencesColumn})
                              </span>
                            </div>
                          ))}
                      </div>
                    )}

                    {table.sampleRows.length > 0 && (
                      <div className="border-t border-[var(--border-default)] pt-2">
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => togglePreview(table.name)}
                          className="h-7 w-full justify-between px-2 text-xs text-[var(--text-secondary)]"
                        >
                          <span className="flex items-center gap-1.5">
                            {isPreviewOpen ? (
                              <EyeOff className="h-3.5 w-3.5" />
                            ) : (
                              <Eye className="h-3.5 w-3.5" />
                            )}
                            {isPreviewOpen
                              ? "Ẩn dữ liệu mẫu"
                              : `Xem ${table.sampleRows.length} dòng mẫu`}
                          </span>
                          <span className="font-mono text-[10px]">
                            {isPreviewOpen ? "Thu gọn" : "Mở rộng"}
                          </span>
                        </Button>

                        {isPreviewOpen && (
                          <div className="mt-2 w-full overflow-x-auto rounded-[14px] border border-[var(--border-default)]">
                            <table className="min-w-full border-collapse text-left font-mono text-[11px]">
                              <thead className="bg-[var(--bg-surface-muted)] text-[var(--text-secondary)]">
                                <tr>
                                  {table.sampleColumns.map((colName) => (
                                    <th
                                      key={colName}
                                      className="whitespace-nowrap border-b border-[var(--border-default)] px-2 py-1 font-semibold"
                                    >
                                      {colName}
                                    </th>
                                  ))}
                                </tr>
                              </thead>
                              <tbody>
                                {table.sampleRows.map((row, rowIdx) => (
                                  <tr
                                    key={rowIdx}
                                    className="border-b border-[var(--border-default)] last:border-b-0 odd:bg-[var(--bg-surface)] even:bg-[var(--bg-surface-muted)]/40"
                                  >
                                    {row.map((cell, cellIdx) => (
                                      <td
                                        key={cellIdx}
                                        className="whitespace-nowrap px-2 py-1 text-[var(--text-primary)]"
                                      >
                                        {cell.toUpperCase() === "NULL" ? (
                                          <span className="italic text-[var(--text-muted)]">
                                            NULL
                                          </span>
                                        ) : (
                                          cell
                                        )}
                                      </td>
                                    ))}
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })
        )}
      </CardContent>
    </Card>
  );
}
