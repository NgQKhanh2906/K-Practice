import crypto from "node:crypto";
import type { RowDataPacket } from "mysql2/promise";
import type { SqlContent } from "@/lib/db/schema";
import { validateUserSql } from "@/lib/sql-judge/guard";
import {
  combineSqlStatements,
  withSandboxSchema,
  type SandboxExecutionResult,
  type SandboxSessionContext,
} from "@/lib/sql-judge/runner";

export type SqlVerdict = "Accepted" | "Wrong Answer";

export interface SqlRowDiff {
  row_index: number;
  status: "match" | "mismatch" | "missing" | "extra";
  actual: unknown[] | null;
  expected: unknown[] | null;
}

export interface SqlDiffResult {
  columns_match: boolean;
  expected_columns: string[];
  actual_columns: string[];
  row_diffs: SqlRowDiff[];
  summary?: string;
}

export interface SqlJudgeResult {
  verdict: SqlVerdict;
  grading_mode: "dql" | "dml" | "ddl";
  execution_time_ms: number;
  diff: SqlDiffResult | null;
}

export interface TabularResult {
  columns: string[];
  rows: unknown[][];
}

export interface DqlCompareOptions {
  checkOrder: boolean;
  strictColumnNames: boolean;
}

export interface DdlColumnMeta {
  tableName: string;
  columnName: string;
  dataType: string;
  columnType: string;
  isNullable: string;
  columnKey: string;
  extra: string;
}

export interface DdlConstraintMeta {
  constraintName: string;
  tableName: string;
  constraintType: string;
}

export interface DdlKeyUsageMeta {
  constraintName: string;
  tableName: string;
  columnName: string;
  referencedTableName: string | null;
  referencedColumnName: string | null;
}

export interface DdlSchemaMetadata {
  columns: DdlColumnMeta[];
  constraints: DdlConstraintMeta[];
  keyUsages: DdlKeyUsageMeta[];
}

export interface DdlAssertionOutcome {
  validFailures: Array<{ sql: string; reason: string }>;
  invalidUnexpectedPasses: Array<{ sql: string }>;
}

const NUMERIC_STRING_RE = /^-?(?:0|[1-9]\d*)(?:\.\d+)?$/;
const NEG_ZERO_DECIMAL_RE = /^-?0\.\d+$/;
const DATETIME_STRING_RE =
  /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:?\d{2})?$/;
const DATE_ONLY_RE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Normalizes a SQL cell value for deterministic comparison across types:
 * - Numeric strings ("10.00", "750000.00", "10") -> number (while preserving zero-padded codes like "007")
 * - Date / DATETIME strings -> ISO-8601 UTC string
 * - Booleans -> 0 / 1 (matching MySQL TINYINT(1))
 */
export function normalizeSqlCell(value: unknown): unknown {
  if (value === null || value === undefined) {
    return null;
  }

  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? String(value) : value.toISOString();
  }

  if (typeof value === "boolean") {
    return value ? 1 : 0;
  }

  if (typeof value === "number") {
    if (!Number.isFinite(value)) return String(value);
    return Object.is(value, -0) ? 0 : value;
  }

  if (typeof value === "bigint") {
    const asNumber = Number(value);
    return Number.isSafeInteger(asNumber) ? asNumber : value.toString();
  }

  if (Buffer.isBuffer(value) || value instanceof Uint8Array) {
    return Buffer.from(value).toString("utf8");
  }

  if (typeof value === "string") {
    const trimmed = value.trim();
    if (NUMERIC_STRING_RE.test(trimmed) || NEG_ZERO_DECIMAL_RE.test(trimmed)) {
      const parsed = Number(trimmed);
      if (Number.isFinite(parsed)) {
        return Object.is(parsed, -0) ? 0 : parsed;
      }
    }

    if (DATETIME_STRING_RE.test(trimmed)) {
      const hasTz = /(?:Z|[+-]\d{2}:?\d{2})$/.test(trimmed);
      const isoInput = trimmed.replace(" ", "T") + (hasTz ? "" : "Z");
      const parsedDate = new Date(isoInput);
      if (!Number.isNaN(parsedDate.getTime())) {
        return parsedDate.toISOString();
      }
    }

    if (DATE_ONLY_RE.test(trimmed)) {
      const parsedDate = new Date(`${trimmed}T00:00:00.000Z`);
      if (!Number.isNaN(parsedDate.getTime())) {
        return parsedDate.toISOString();
      }
    }

    return value;
  }

  return String(value);
}

function serializeDisplayCell(value: unknown): unknown {
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? String(value) : value.toISOString();
  }
  if (typeof value === "bigint") {
    const asNumber = Number(value);
    return Number.isSafeInteger(asNumber) ? asNumber : value.toString();
  }
  if (Buffer.isBuffer(value) || value instanceof Uint8Array) {
    return Buffer.from(value).toString("utf8");
  }
  return value === undefined ? null : value;
}

function serializeDisplayRow(row: unknown[]): unknown[] {
  return row.map(serializeDisplayCell);
}

export function cellsEqual(a: unknown, b: unknown): boolean {
  const na = normalizeSqlCell(a);
  const nb = normalizeSqlCell(b);
  if (na === null || nb === null) {
    return na === nb;
  }
  if (typeof na === "number" && typeof nb === "number") {
    return Math.abs(na - nb) < 1e-9;
  }
  return na === nb;
}

function compareNormalizedValues(a: unknown, b: unknown): number {
  if (a === null && b === null) return 0;
  if (a === null) return -1;
  if (b === null) return 1;

  if (typeof a === "number" && typeof b === "number") {
    return a - b;
  }

  const sa = String(a);
  const sb = String(b);
  if (sa < sb) return -1;
  if (sa > sb) return 1;
  return 0;
}

interface SortableRow {
  raw: unknown[];
  normalized: unknown[];
}

function sortRowsDeterministically(rows: unknown[][]): unknown[][] {
  const wrapped: SortableRow[] = rows.map((raw) => ({
    raw,
    normalized: raw.map(normalizeSqlCell),
  }));

  wrapped.sort((a, b) => {
    const maxCols = Math.max(a.normalized.length, b.normalized.length);
    for (let i = 0; i < maxCols; i += 1) {
      const va = i < a.normalized.length ? a.normalized[i] : null;
      const vb = i < b.normalized.length ? b.normalized[i] : null;
      const cmp = compareNormalizedValues(va, vb);
      if (cmp !== 0) return cmp;
    }
    return a.normalized.length - b.normalized.length;
  });

  return wrapped.map((item) => item.raw);
}

function checkColumnsMatch(
  actualColumns: string[],
  expectedColumns: string[],
  strictColumnNames: boolean
): boolean {
  if (actualColumns.length !== expectedColumns.length) {
    return false;
  }
  for (let i = 0; i < expectedColumns.length; i += 1) {
    const actualCol = actualColumns[i] ?? "";
    const expectedCol = expectedColumns[i] ?? "";
    if (strictColumnNames) {
      if (actualCol !== expectedCol) return false;
    } else if (actualCol.toLowerCase() !== expectedCol.toLowerCase()) {
      return false;
    }
  }
  return true;
}

function rowsEqual(actualRow: unknown[], expectedRow: unknown[]): boolean {
  if (actualRow.length !== expectedRow.length) {
    return false;
  }
  for (let i = 0; i < expectedRow.length; i += 1) {
    if (!cellsEqual(actualRow[i], expectedRow[i])) {
      return false;
    }
  }
  return true;
}

/**
 * Pure DQL comparator: checks column names, optionally sorts rows deterministically
 * when `checkOrder === false`, normalizes numbers & dates, and generates `row_diffs`.
 */
export function compareDqlResults(
  actual: TabularResult,
  expected: TabularResult,
  options: DqlCompareOptions
): { verdict: SqlVerdict; diff: SqlDiffResult | null } {
  const columnsMatch = checkColumnsMatch(
    actual.columns,
    expected.columns,
    options.strictColumnNames
  );

  const actualRows = options.checkOrder
    ? actual.rows
    : sortRowsDeterministically(actual.rows);
  const expectedRows = options.checkOrder
    ? expected.rows
    : sortRowsDeterministically(expected.rows);

  const maxRows = Math.max(actualRows.length, expectedRows.length);
  const rowDiffs: SqlRowDiff[] = [];
  let allRowsMatch = true;

  for (let i = 0; i < maxRows; i += 1) {
    const hasActual = i < actualRows.length;
    const hasExpected = i < expectedRows.length;

    if (hasActual && hasExpected) {
      const aRow = actualRows[i];
      const eRow = expectedRows[i];
      const matched = rowsEqual(aRow, eRow);
      if (!matched) {
        allRowsMatch = false;
      }
      rowDiffs.push({
        row_index: i,
        status: matched ? "match" : "mismatch",
        actual: serializeDisplayRow(aRow),
        expected: serializeDisplayRow(eRow),
      });
    } else if (!hasActual && hasExpected) {
      allRowsMatch = false;
      rowDiffs.push({
        row_index: i,
        status: "missing",
        actual: null,
        expected: serializeDisplayRow(expectedRows[i]),
      });
    } else if (hasActual && !hasExpected) {
      allRowsMatch = false;
      rowDiffs.push({
        row_index: i,
        status: "extra",
        actual: serializeDisplayRow(actualRows[i]),
        expected: null,
      });
    }
  }

  if (columnsMatch && allRowsMatch) {
    return { verdict: "Accepted", diff: null };
  }

  const summaryParts: string[] = [];
  if (!columnsMatch) {
    summaryParts.push("Tên hoặc số lượng cột chưa khớp đáp án chuẩn.");
  }
  if (!allRowsMatch) {
    summaryParts.push(
      `Số dòng thực tế (${actualRows.length}) / mong đợi (${expectedRows.length}) có sai lệch dữ liệu.`
    );
  }

  return {
    verdict: "Wrong Answer",
    diff: {
      columns_match: columnsMatch,
      expected_columns: [...expected.columns],
      actual_columns: [...actual.columns],
      row_diffs: rowDiffs,
      summary: summaryParts.join(" "),
    },
  };
}

/**
 * Pure DML snapshot comparator: compares sorted `SELECT * FROM <table>` snapshots
 * for every target table between user execution and reference execution.
 */
export function compareDmlSnapshots(
  actualSnapshots: Record<string, TabularResult>,
  expectedSnapshots: Record<string, TabularResult>,
  targetTables: string[]
): { verdict: SqlVerdict; diff: SqlDiffResult | null } {
  const tables =
    targetTables.length > 0 ? targetTables : Object.keys(expectedSnapshots);

  if (tables.length === 1) {
    const tableName = tables[0];
    const actualTable = actualSnapshots[tableName] ?? { columns: [], rows: [] };
    const expectedTable = expectedSnapshots[tableName] ?? {
      columns: [],
      rows: [],
    };
    return compareDqlResults(actualTable, expectedTable, {
      checkOrder: false,
      strictColumnNames: true,
    });
  }

  const expectedColumns: string[] = [];
  const actualColumns: string[] = [];
  const combinedDiffs: SqlRowDiff[] = [];
  let allTablesMatch = true;
  let allColumnsMatch = true;
  let globalRowIndex = 0;

  for (const tableName of tables) {
    const actualTable = actualSnapshots[tableName] ?? { columns: [], rows: [] };
    const expectedTable = expectedSnapshots[tableName] ?? {
      columns: [],
      rows: [],
    };

    for (const col of expectedTable.columns) {
      expectedColumns.push(`${tableName}.${col}`);
    }
    for (const col of actualTable.columns) {
      actualColumns.push(`${tableName}.${col}`);
    }

    const res = compareDqlResults(actualTable, expectedTable, {
      checkOrder: false,
      strictColumnNames: true,
    });

    if (res.verdict !== "Accepted" && res.diff) {
      allTablesMatch = false;
      if (!res.diff.columns_match) {
        allColumnsMatch = false;
      }
      for (const rd of res.diff.row_diffs) {
        combinedDiffs.push({
          ...rd,
          row_index: globalRowIndex,
        });
        globalRowIndex += 1;
      }
    } else {
      const sortedRows = sortRowsDeterministically(actualTable.rows);
      for (const row of sortedRows) {
        const serialized = serializeDisplayRow(row);
        combinedDiffs.push({
          row_index: globalRowIndex,
          status: "match",
          actual: serialized,
          expected: serialized,
        });
        globalRowIndex += 1;
      }
    }
  }

  if (allTablesMatch) {
    return { verdict: "Accepted", diff: null };
  }

  return {
    verdict: "Wrong Answer",
    diff: {
      columns_match: allColumnsMatch,
      expected_columns: expectedColumns,
      actual_columns: actualColumns,
      row_diffs: combinedDiffs,
      summary: "Trạng thái dữ liệu các bảng sau lệnh DML chưa khớp đáp án chuẩn.",
    },
  };
}

function normalizeDataType(dataType: string): string {
  const lower = dataType.toLowerCase().trim();
  if (lower === "integer") return "int";
  if (lower === "bool" || lower === "boolean") return "tinyint";
  return lower;
}

/**
 * Pure DDL metadata comparator: verifies expected tables, columns, data types,
 * nullability, PRIMARY KEY, UNIQUE, FOREIGN KEY references, and CHECK constraints.
 */
export function compareDdlStructures(
  actualMeta: DdlSchemaMetadata,
  expectedMeta: DdlSchemaMetadata,
  expectedTables: string[],
  assertionOutcome?: DdlAssertionOutcome
): { verdict: SqlVerdict; diff: SqlDiffResult | null } {
  const mismatches: Array<{ expected: string[]; actual: string[] }> = [];

  const actualTableNames = new Set(
    actualMeta.columns.map((c) => c.tableName.toLowerCase())
  );

  const tablesToCheck =
    expectedTables.length > 0
      ? expectedTables
      : Array.from(
          new Set(expectedMeta.columns.map((c) => c.tableName))
        );

  for (const table of tablesToCheck) {
    const tableLower = table.toLowerCase();
    if (!actualTableNames.has(tableLower)) {
      mismatches.push({
        expected: [table, "TABLE", "Tồn tại bảng"],
        actual: [table, "TABLE", "Thiếu bảng"],
      });
      continue;
    }

    const expCols = expectedMeta.columns.filter(
      (c) => c.tableName.toLowerCase() === tableLower
    );
    const actCols = actualMeta.columns.filter(
      (c) => c.tableName.toLowerCase() === tableLower
    );
    const actColMap = new Map(
      actCols.map((c) => [c.columnName.toLowerCase(), c])
    );

    for (const expCol of expCols) {
      const actCol = actColMap.get(expCol.columnName.toLowerCase());
      if (!actCol) {
        mismatches.push({
          expected: [
            table,
            `COLUMN ${expCol.columnName}`,
            `${expCol.dataType} (${expCol.isNullable === "NO" ? "NOT NULL" : "NULL"})`,
          ],
          actual: [table, `COLUMN ${expCol.columnName}`, "Thiếu cột"],
        });
        continue;
      }

      const expType = normalizeDataType(expCol.dataType);
      const actType = normalizeDataType(actCol.dataType);
      if (expType !== actType) {
        mismatches.push({
          expected: [table, `TYPE ${expCol.columnName}`, expType],
          actual: [table, `TYPE ${expCol.columnName}`, actType],
        });
      }

      if (expCol.isNullable.toUpperCase() !== actCol.isNullable.toUpperCase()) {
        mismatches.push({
          expected: [
            table,
            `NULLABLE ${expCol.columnName}`,
            expCol.isNullable.toUpperCase(),
          ],
          actual: [
            table,
            `NULLABLE ${expCol.columnName}`,
            actCol.isNullable.toUpperCase(),
          ],
        });
      }
    }

    // Check PRIMARY KEY columns
    const expPkCols = expectedMeta.keyUsages
      .filter((k) => {
        if (k.tableName.toLowerCase() !== tableLower) return false;
        const c = expectedMeta.constraints.find(
          (con) =>
            con.tableName.toLowerCase() === tableLower &&
            con.constraintName === k.constraintName
        );
        return (
          c?.constraintType.toUpperCase() === "PRIMARY KEY" ||
          k.constraintName.toUpperCase() === "PRIMARY"
        );
      })
      .map((k) => k.columnName.toLowerCase())
      .sort();

    const actPkCols = actualMeta.keyUsages
      .filter((k) => {
        if (k.tableName.toLowerCase() !== tableLower) return false;
        const c = actualMeta.constraints.find(
          (con) =>
            con.tableName.toLowerCase() === tableLower &&
            con.constraintName === k.constraintName
        );
        return (
          c?.constraintType.toUpperCase() === "PRIMARY KEY" ||
          k.constraintName.toUpperCase() === "PRIMARY"
        );
      })
      .map((k) => k.columnName.toLowerCase())
      .sort();

    if (expPkCols.join(",") !== actPkCols.join(",")) {
      mismatches.push({
        expected: [table, "PRIMARY KEY", expPkCols.join(", ") || "(không có)"],
        actual: [table, "PRIMARY KEY", actPkCols.join(", ") || "(không có)"],
      });
    }

    // Check UNIQUE constraints (group columns by constraintName)
    const getUniqueSets = (meta: DdlSchemaMetadata) => {
      const uniqueNames = new Set(
        meta.constraints
          .filter(
            (c) =>
              c.tableName.toLowerCase() === tableLower &&
              c.constraintType.toUpperCase() === "UNIQUE"
          )
          .map((c) => c.constraintName)
      );
      const groups = new Map<string, string[]>();
      for (const ku of meta.keyUsages) {
        if (
          ku.tableName.toLowerCase() === tableLower &&
          uniqueNames.has(ku.constraintName)
        ) {
          const arr = groups.get(ku.constraintName) ?? [];
          arr.push(ku.columnName.toLowerCase());
          groups.set(ku.constraintName, arr);
        }
      }
      return new Set(
        Array.from(groups.values()).map((cols) => cols.sort().join(","))
      );
    };

    const expUniques = getUniqueSets(expectedMeta);
    const actUniques = getUniqueSets(actualMeta);
    for (const uqCols of expUniques) {
      if (!actUniques.has(uqCols)) {
        mismatches.push({
          expected: [table, "UNIQUE", uqCols],
          actual: [table, "UNIQUE", "Thiếu ràng buộc UNIQUE"],
        });
      }
    }

    // Check FOREIGN KEY constraints
    const getFkSet = (meta: DdlSchemaMetadata) => {
      const fkSet = new Set<string>();
      for (const ku of meta.keyUsages) {
        if (
          ku.tableName.toLowerCase() === tableLower &&
          ku.referencedTableName &&
          ku.referencedColumnName
        ) {
          fkSet.add(
            `${ku.columnName.toLowerCase()}->${ku.referencedTableName.toLowerCase()}.${ku.referencedColumnName.toLowerCase()}`
          );
        }
      }
      return fkSet;
    };

    const expFks = getFkSet(expectedMeta);
    const actFks = getFkSet(actualMeta);
    for (const fk of expFks) {
      if (!actFks.has(fk)) {
        mismatches.push({
          expected: [table, "FOREIGN KEY", fk],
          actual: [
            table,
            "FOREIGN KEY",
            Array.from(actFks).join("; ") || "Thiếu khóa ngoại",
          ],
        });
      }
    }

    // Check CHECK constraints count
    const expCheckCount = expectedMeta.constraints.filter(
      (c) =>
        c.tableName.toLowerCase() === tableLower &&
        c.constraintType.toUpperCase() === "CHECK"
    ).length;
    const actCheckCount = actualMeta.constraints.filter(
      (c) =>
        c.tableName.toLowerCase() === tableLower &&
        c.constraintType.toUpperCase() === "CHECK"
    ).length;

    if (actCheckCount < expCheckCount) {
      mismatches.push({
        expected: [table, "CHECK", `>= ${expCheckCount} ràng buộc CHECK`],
        actual: [table, "CHECK", `${actCheckCount} ràng buộc CHECK`],
      });
    }
  }

  if (assertionOutcome) {
    for (const fail of assertionOutcome.validFailures) {
      mismatches.push({
        expected: ["DML Test", "VALID INSERT", `Chấp nhận: ${fail.sql}`],
        actual: ["DML Test", "VALID INSERT", `Bị từ chối: ${fail.reason}`],
      });
    }
    for (const pass of assertionOutcome.invalidUnexpectedPasses) {
      mismatches.push({
        expected: [
          "DML Test",
          "INVALID INSERT",
          `Phải báo lỗi ràng buộc: ${pass.sql}`,
        ],
        actual: [
          "DML Test",
          "INVALID INSERT",
          "Cho phép chèn dữ liệu vi phạm",
        ],
      });
    }
  }

  if (mismatches.length === 0) {
    return { verdict: "Accepted", diff: null };
  }

  const rowDiffs: SqlRowDiff[] = mismatches.map((item, idx) => ({
    row_index: idx,
    status: "mismatch",
    actual: item.actual,
    expected: item.expected,
  }));

  return {
    verdict: "Wrong Answer",
    diff: {
      columns_match: false,
      expected_columns: ["Bảng", "Thành phần", "Kỳ vọng"],
      actual_columns: ["Bảng", "Thành phần", "Thực tế"],
      row_diffs: rowDiffs,
      summary: `Cấu trúc DDL hoặc kiểm thử ràng buộc chưa khớp (${mismatches.length} điểm sai lệch).`,
    },
  };
}

function parseTableNamesFromDdl(setupDdlSql: string): string[] {
  const names: string[] = [];
  const regex = /CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?`?([a-zA-Z0-9_]+)`?/gi;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(setupDdlSql)) !== null) {
    if (match[1] && !names.includes(match[1])) {
      names.push(match[1]);
    }
  }
  return names;
}

async function queryDdlMetadata(
  ctx: SandboxSessionContext
): Promise<DdlSchemaMetadata> {
  const [rawResultSets] = await ctx.conn.query<RowDataPacket[][]>(
    `SELECT
       TABLE_NAME AS tableName,
       COLUMN_NAME AS columnName,
       DATA_TYPE AS dataType,
       COLUMN_TYPE AS columnType,
       IS_NULLABLE AS isNullable,
       COLUMN_KEY AS columnKey,
       EXTRA AS extra
     FROM INFORMATION_SCHEMA.COLUMNS
     WHERE TABLE_SCHEMA = ?
     ORDER BY TABLE_NAME, ORDINAL_POSITION;
     SELECT
       CONSTRAINT_NAME AS constraintName,
       TABLE_NAME AS tableName,
       CONSTRAINT_TYPE AS constraintType
     FROM INFORMATION_SCHEMA.TABLE_CONSTRAINTS
     WHERE TABLE_SCHEMA = ?;
     SELECT
       CONSTRAINT_NAME AS constraintName,
       TABLE_NAME AS tableName,
       COLUMN_NAME AS columnName,
       REFERENCED_TABLE_NAME AS referencedTableName,
       REFERENCED_COLUMN_NAME AS referencedColumnName
     FROM INFORMATION_SCHEMA.KEY_COLUMN_USAGE
     WHERE TABLE_SCHEMA = ?;`,
    [ctx.schemaName, ctx.schemaName, ctx.schemaName]
  );

  const colRows = Array.isArray(rawResultSets[0]) ? rawResultSets[0] : [];
  const constraintRows = Array.isArray(rawResultSets[1]) ? rawResultSets[1] : [];
  const keyRows = Array.isArray(rawResultSets[2]) ? rawResultSets[2] : [];

  return {
    columns: colRows.map((r) => ({
      tableName: String(r.tableName),
      columnName: String(r.columnName),
      dataType: String(r.dataType),
      columnType: String(r.columnType),
      isNullable: String(r.isNullable),
      columnKey: String(r.columnKey ?? ""),
      extra: String(r.extra ?? ""),
    })),
    constraints: constraintRows.map((r) => ({
      constraintName: String(r.constraintName),
      tableName: String(r.tableName),
      constraintType: String(r.constraintType),
    })),
    keyUsages: keyRows.map((r) => ({
      constraintName: String(r.constraintName),
      tableName: String(r.tableName),
      columnName: String(r.columnName),
      referencedTableName: r.referencedTableName
        ? String(r.referencedTableName)
        : null,
      referencedColumnName: r.referencedColumnName
        ? String(r.referencedColumnName)
        : null,
    })),
  };
}

async function runDdlConstraintAssertions(
  ctx: SandboxSessionContext,
  content: SqlContent
): Promise<DdlAssertionOutcome> {
  const assertions = content.ddl_assertions;
  const outcome: DdlAssertionOutcome = {
    validFailures: [],
    invalidUnexpectedPasses: [],
  };
  if (!assertions) {
    return outcome;
  }

  for (const validSql of assertions.valid_inserts ?? []) {
    if (!validSql.trim()) continue;
    try {
      await ctx.conn.query(validSql);
    } catch (error) {
      const msg =
        error instanceof Error ? error.message : "Lỗi chèn dữ liệu hợp lệ.";
      outcome.validFailures.push({ sql: validSql, reason: msg });
    }
  }

  for (const invalidSql of assertions.invalid_inserts_must_fail ?? []) {
    if (!invalidSql.trim()) continue;
    try {
      await ctx.conn.query(invalidSql);
      outcome.invalidUnexpectedPasses.push({ sql: invalidSql });
    } catch {
      // Expected failure when constraint works properly
    }
  }

  return outcome;
}

export interface JudgeSqlSubmissionParams {
  userSql: string;
  content: SqlContent;
  timeoutMs?: number;
  deferCleanup?: boolean;
}

const MAX_REF_CACHE_ENTRIES = 100;
const globalForSqlRefCache = globalThis as typeof globalThis & {
  __kpracticeSqlRefCache?: Map<string, unknown>;
};

function getSqlRefCache(): Map<string, unknown> {
  if (!globalForSqlRefCache.__kpracticeSqlRefCache) {
    globalForSqlRefCache.__kpracticeSqlRefCache = new Map();
  }
  return globalForSqlRefCache.__kpracticeSqlRefCache;
}

function buildReferenceCacheKey(content: SqlContent, targetTables: string[]): string {
  return crypto
    .createHash("sha256")
    .update(
      JSON.stringify({
        mode: content.grading_mode,
        setup: content.setup_ddl_sql,
        seed: content.seed_dml_sql,
        ref: content.reference_sql,
        tables: targetTables,
      })
    )
    .digest("hex");
}

function setBoundedRefCache(key: string, value: unknown): void {
  const cache = getSqlRefCache();
  if (cache.has(key)) {
    cache.delete(key);
  } else if (cache.size >= MAX_REF_CACHE_ENTRIES) {
    const oldestKey = cache.keys().next().value;
    if (oldestKey !== undefined) {
      cache.delete(oldestKey);
    }
  }
  cache.set(key, value);
}

/**
 * Full Sandbox SQL Judge orchestrator supporting DQL, DML, and DDL grading modes.
 * Uses `sandboxPool` exclusively via `withSandboxSchema`. Never touches `appDb`.
 */
export async function judgeSqlSubmission({
  userSql,
  content,
  timeoutMs = 3000,
  deferCleanup = false,
}: JudgeSqlSubmissionParams): Promise<SqlJudgeResult> {
  const mode = content.grading_mode;
  validateUserSql(userSql, mode);
  const combinedInitSql = combineSqlStatements([
    content.setup_ddl_sql,
    content.seed_dml_sql,
  ]);
  const sandboxOpts = { deferCleanup };

  if (mode === "dql") {
    const refKey = buildReferenceCacheKey(content, []);
    const cachedRef = getSqlRefCache().get(refKey) as
      | SandboxExecutionResult
      | undefined;

    const runUserDql = () =>
      withSandboxSchema(async ({ conn, runTimedQuery }) => {
        if (combinedInitSql) {
          await conn.query(combinedInitSql);
        }
        return runTimedQuery(userSql, timeoutMs);
      }, sandboxOpts);

    const runRefDql = () =>
      withSandboxSchema(async ({ conn, runTimedQuery }) => {
        if (combinedInitSql) {
          await conn.query(combinedInitSql);
        }
        return runTimedQuery(content.reference_sql, timeoutMs);
      }, sandboxOpts);

    const [userRes, refRes] = cachedRef
      ? [await runUserDql(), cachedRef]
      : await Promise.all([runUserDql(), runRefDql()]);

    if (!cachedRef) {
      setBoundedRefCache(refKey, refRes);
    }

    const compared = compareDqlResults(
      { columns: userRes.columns, rows: userRes.rows },
      { columns: refRes.columns, rows: refRes.rows },
      {
        checkOrder: content.check_order,
        strictColumnNames: content.strict_column_names,
      }
    );

    return {
      verdict: compared.verdict,
      grading_mode: "dql",
      execution_time_ms: userRes.execution_time_ms,
      diff: compared.diff,
    };
  }

  if (mode === "dml") {
    const targetTables =
      content.target_tables.length > 0
        ? content.target_tables
        : parseTableNamesFromDdl(content.setup_ddl_sql);

    const runAndSnapshot = async (querySql: string) =>
      withSandboxSchema(async ({ conn, runTimedQuery }) => {
        if (combinedInitSql) {
          await conn.query(combinedInitSql);
        }
        const execRes = await runTimedQuery(querySql, timeoutMs);

        const snapshots: Record<string, TabularResult> = {};
        if (targetTables.length === 1) {
          const table = targetTables[0];
          const safeTable = table.replace(/`/g, "");
          const snap = await runTimedQuery(
            `SELECT * FROM \`${safeTable}\`;`,
            timeoutMs
          );
          snapshots[table] = { columns: snap.columns, rows: snap.rows };
        } else if (targetTables.length > 1) {
          const snapshotSql = targetTables
            .map((t) => `SELECT * FROM \`${t.replace(/`/g, "")}\`;`)
            .join("\n");
          const [rawResults, rawFields] = await conn.query({
            sql: snapshotSql,
            rowsAsArray: true,
          });
          const resultEntries = Array.isArray(rawResults)
            ? (rawResults as unknown[])
            : [];
          const fieldSets = rawFields as unknown as Array<
            Array<{ name: string }> | undefined
          >;
          targetTables.forEach((table, idx) => {
            const rowsRaw = Array.isArray(resultEntries[idx])
              ? resultEntries[idx]
              : [];
            const fields = Array.isArray(fieldSets[idx]) ? fieldSets[idx] : [];
            snapshots[table] = {
              columns: fields.map((f) => f.name),
              rows: (rowsRaw as unknown[][]).map((row) =>
                Array.isArray(row)
                  ? row.map((cell) =>
                      Buffer.isBuffer(cell) ? cell.toString("utf8") : cell
                    )
                  : [row]
              ),
            };
          });
        }

        return {
          executionTimeMs: execRes.execution_time_ms,
          snapshots,
        };
      }, sandboxOpts);

    const refKey = buildReferenceCacheKey(content, targetTables);
    const cachedRefSnapshots = getSqlRefCache().get(refKey) as
      | Record<string, TabularResult>
      | undefined;

    const [userRun, refSnapshots] = cachedRefSnapshots
      ? [await runAndSnapshot(userSql), cachedRefSnapshots]
      : await (async () => {
          const [u, r] = await Promise.all([
            runAndSnapshot(userSql),
            runAndSnapshot(content.reference_sql),
          ]);
          setBoundedRefCache(refKey, r.snapshots);
          return [u, r.snapshots] as const;
        })();

    const compared = compareDmlSnapshots(
      userRun.snapshots,
      refSnapshots,
      targetTables
    );

    return {
      verdict: compared.verdict,
      grading_mode: "dml",
      execution_time_ms: userRun.executionTimeMs,
      diff: compared.diff,
    };
  }

  // DDL grading mode
  const expectedTables =
    content.ddl_assertions?.expected_tables &&
    content.ddl_assertions.expected_tables.length > 0
      ? content.ddl_assertions.expected_tables
      : content.target_tables;

  const refKey = buildReferenceCacheKey(content, expectedTables);
  const cachedRefMeta = getSqlRefCache().get(refKey) as
    | DdlSchemaMetadata
    | undefined;

  const runUserDdl = () =>
    withSandboxSchema(async (ctx) => {
      const execRes = await ctx.runTimedQuery(userSql, timeoutMs);
      const meta = await queryDdlMetadata(ctx);
      const assertionOutcome = await runDdlConstraintAssertions(ctx, content);
      return {
        executionTimeMs: execRes.execution_time_ms,
        meta,
        assertionOutcome,
      };
    }, sandboxOpts);

  const runRefDdl = () =>
    withSandboxSchema(async (ctx) => {
      await ctx.runTimedQuery(content.reference_sql, timeoutMs);
      return queryDdlMetadata(ctx);
    }, sandboxOpts);

  const [userDdlRun, refDdlMeta] = cachedRefMeta
    ? [await runUserDdl(), cachedRefMeta]
    : await Promise.all([runUserDdl(), runRefDdl()]);

  if (!cachedRefMeta) {
    setBoundedRefCache(refKey, refDdlMeta);
  }

  const compared = compareDdlStructures(
    userDdlRun.meta,
    refDdlMeta,
    expectedTables,
    userDdlRun.assertionOutcome
  );

  return {
    verdict: compared.verdict,
    grading_mode: "ddl",
    execution_time_ms: userDdlRun.executionTimeMs,
    diff: compared.diff,
  };
}
