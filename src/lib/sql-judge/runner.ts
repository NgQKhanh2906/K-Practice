import crypto from "node:crypto";
import type { FieldPacket, PoolConnection } from "mysql2/promise";
import { AppError } from "@/lib/api-response";
import { sandboxPool } from "@/lib/db/sandbox-pool";
import { runInBackground } from "@/lib/server/background-task";
import { validateUserSql, type SqlGuardMode } from "@/lib/sql-judge/guard";

export interface RunInSandboxParams {
  setupDdlSql?: string;
  seedDmlSql?: string;
  querySql: string;
  gradingMode?: SqlGuardMode;
  timeoutMs?: number;
  deferCleanup?: boolean;
}

export interface WithSandboxSchemaOptions {
  deferCleanup?: boolean;
}

export function combineSqlStatements(scripts: Array<string | undefined>): string {
  const parts: string[] = [];
  for (const script of scripts) {
    const trimmed = script?.trim();
    if (!trimmed) continue;
    parts.push(trimmed.endsWith(";") ? trimmed : `${trimmed};`);
  }
  return parts.join("\n");
}

export interface SandboxExecutionResult {
  columns: string[];
  rows: unknown[][];
  row_count: number;
  execution_time_ms: number;
  truncated: boolean;
}

export interface SandboxSessionContext {
  schemaName: string;
  conn: PoolConnection;
  runTimedQuery: (
    sql: string,
    timeoutMs?: number
  ) => Promise<SandboxExecutionResult>;
}

const DEFAULT_TIMEOUT_MS = 3000;
const MAX_RETURNED_ROWS = 500;

interface MysqlErrorLike {
  code?: string;
  errno?: number;
  sqlState?: string;
  sqlMessage?: string;
  message?: string;
}

function isConnectionError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const err = error as MysqlErrorLike;
  const code = err.code ?? "";
  return (
    code === "ECONNREFUSED" ||
    code === "ENOTFOUND" ||
    code === "EHOSTUNREACH" ||
    code === "ETIMEDOUT" ||
    code === "ER_ACCESS_DENIED_ERROR" ||
    code === "PROTOCOL_CONNECTION_LOST" ||
    code === "POOL_CLOSED"
  );
}

function isTimeoutMysqlError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const err = error as MysqlErrorLike;
  return (
    err.code === "ER_QUERY_INTERRUPTED" ||
    err.code === "ER_QUERY_TIMEOUT" ||
    err.errno === 1317 ||
    err.errno === 3024
  );
}

export function mapSandboxMysqlError(
  error: unknown,
  timeoutMs = DEFAULT_TIMEOUT_MS
): AppError {
  if (error instanceof AppError) {
    return error;
  }

  if (isTimeoutMysqlError(error)) {
    return new AppError(
      "SQL_EXECUTION_TIMEOUT",
      `Truy vấn SQL vượt quá giới hạn ${timeoutMs} ms.`,
      504
    );
  }

  if (isConnectionError(error)) {
    return new AppError(
      "SANDBOX_UNAVAILABLE",
      "Không thể kết nối tới cơ sở dữ liệu SQL Sandbox MySQL 8.0.",
      503
    );
  }

  const err = (error ?? {}) as MysqlErrorLike;
  const rawMessage =
    err.sqlMessage ??
    err.message ??
    "Câu lệnh SQL không thể thực thi trên MySQL 8.0.";

  return new AppError(
    "SQL_SYNTAX_ERROR",
    `Lỗi SQL MySQL 8.0: ${rawMessage}`,
    422,
    {
      code: err.code ?? null,
      errno: err.errno ?? null,
      sqlState: err.sqlState ?? null,
    }
  );
}

function normalizeCellForOutput(value: unknown): unknown {
  if (Buffer.isBuffer(value)) {
    return value.toString("utf8");
  }
  return value;
}

function extractResultSet(
  rawResults: unknown,
  rawFields: unknown,
  executionTimeMs: number
): SandboxExecutionResult {
  // Single statement non-SELECT returns ResultSetHeader (not an array)
  if (!Array.isArray(rawResults)) {
    return {
      columns: [],
      rows: [],
      row_count: 0,
      execution_time_ms: executionTimeMs,
      truncated: false,
    };
  }

  // Multi-statement returns array of results and array of FieldPacket[] | undefined
  const isMultiResult =
    Array.isArray(rawFields) &&
    rawFields.some((entry) => Array.isArray(entry) || entry === undefined);

  if (isMultiResult) {
    const resultEntries = rawResults as unknown[];
    const fieldEntries = rawFields as Array<FieldPacket[] | undefined>;
    for (let i = resultEntries.length - 1; i >= 0; i -= 1) {
      const res = resultEntries[i];
      const flds = fieldEntries[i];
      if (Array.isArray(res) && Array.isArray(flds) && flds.length > 0) {
        const columns = flds.map((f) => f.name);
        const allRows = (res as unknown[][]).map((row) =>
          Array.isArray(row) ? row.map(normalizeCellForOutput) : [row]
        );
        const truncated = allRows.length > MAX_RETURNED_ROWS;
        const rows = truncated ? allRows.slice(0, MAX_RETURNED_ROWS) : allRows;
        return {
          columns,
          rows,
          row_count: rows.length,
          execution_time_ms: executionTimeMs,
          truncated,
        };
      }
    }
    return {
      columns: [],
      rows: [],
      row_count: 0,
      execution_time_ms: executionTimeMs,
      truncated: false,
    };
  }

  // Single SELECT statement with rowsAsArray: true
  const fields = Array.isArray(rawFields) ? (rawFields as FieldPacket[]) : [];
  const columns = fields.map((f) => f.name);
  const allRows = (rawResults as unknown[][]).map((row) =>
    Array.isArray(row) ? row.map(normalizeCellForOutput) : [row]
  );
  const truncated = allRows.length > MAX_RETURNED_ROWS;
  const rows = truncated ? allRows.slice(0, MAX_RETURNED_ROWS) : allRows;

  return {
    columns,
    rows,
    row_count: rows.length,
    execution_time_ms: executionTimeMs,
    truncated,
  };
}

/**
 * Executes a callback inside an isolated ephemeral MySQL schema `sbx_<uuid>`,
 * guaranteeing cleanup via `DROP DATABASE IF EXISTS` in `finally`.
 */
export async function withSandboxSchema<T>(
  callback: (ctx: SandboxSessionContext) => Promise<T>,
  options?: WithSandboxSchemaOptions
): Promise<T> {
  const schemaName = `sbx_${crypto.randomUUID().replace(/-/g, "")}`;
  let conn: PoolConnection | null = null;
  let connDestroyed = false;
  let appliedTimeoutMs: number | null = null;

  try {
    conn = await sandboxPool.getConnection();
  } catch (error) {
    throw mapSandboxMysqlError(error);
  }

  const runTimedQuery = async (
    sql: string,
    timeoutMs = DEFAULT_TIMEOUT_MS
  ): Promise<SandboxExecutionResult> => {
    if (!conn || connDestroyed) {
      throw new AppError(
        "SANDBOX_UNAVAILABLE",
        "Kết nối Sandbox không còn khả dụng.",
        503
      );
    }

    if (appliedTimeoutMs !== timeoutMs) {
      try {
        await conn.query(`SET SESSION max_execution_time = ?;`, [timeoutMs]);
        appliedTimeoutMs = timeoutMs;
      } catch {
        // Some MySQL-compatible engines (e.g. TiDB versions) may restrict max_execution_time;
        // Node-side Promise race + KILL QUERY remains enforced below.
      }
    }

    const threadId = conn.threadId;
    const start = performance.now();
    let timer: ReturnType<typeof setTimeout> | undefined;

    const timeoutPromise = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        connDestroyed = true;
        if (threadId) {
          const targetThreadId = Number(threadId);
          sandboxPool
            .query(`KILL QUERY ${targetThreadId}`)
            .catch(() =>
              sandboxPool
                .query(`KILL TIDB QUERY ${targetThreadId}`)
                .catch(() => {})
            );
        }
        try {
          conn?.destroy();
        } catch {
          // ignore destroy errors
        }
        reject(
          new AppError(
            "SQL_EXECUTION_TIMEOUT",
            `Truy vấn SQL vượt quá giới hạn ${timeoutMs} ms.`,
            504
          )
        );
      }, timeoutMs);
    });

    try {
      const queryPromise = conn.query({
        sql,
        rowsAsArray: true,
      });
      // Prevent UnhandledPromiseRejection if conn.destroy() rejects queryPromise after timeoutPromise wins
      queryPromise.catch(() => {});
      const [rawResults, rawFields] = await Promise.race([
        queryPromise,
        timeoutPromise,
      ]);
      const elapsed = Math.max(1, Math.round(performance.now() - start));
      return extractResultSet(rawResults, rawFields, elapsed);
    } catch (error) {
      throw mapSandboxMysqlError(error, timeoutMs);
    } finally {
      if (timer) {
        clearTimeout(timer);
      }
    }
  };

  try {
    await conn.query(
      `CREATE DATABASE \`${schemaName}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci; USE \`${schemaName}\`;`
    );

    return await callback({
      schemaName,
      conn,
      runTimedQuery,
    });
  } catch (error) {
    throw mapSandboxMysqlError(error);
  } finally {
    const scheduleBackgroundDrop = () => {
      runInBackground(`drop-sandbox:${schemaName}`, async () => {
        await sandboxPool.query(`DROP DATABASE IF EXISTS \`${schemaName}\`;`);
      });
    };

    if (options?.deferCleanup) {
      if (conn && !connDestroyed) {
        try {
          conn.release();
        } catch {
          // ignore release errors
        }
      }
      scheduleBackgroundDrop();
    } else if (connDestroyed) {
      try {
        await sandboxPool.query(`DROP DATABASE IF EXISTS \`${schemaName}\`;`);
      } catch (dropError) {
        console.error("[SANDBOX_DROP_ERROR]", schemaName, dropError);
      }
    } else if (conn) {
      try {
        await conn.query(`DROP DATABASE IF EXISTS \`${schemaName}\`;`);
      } catch {
        try {
          await sandboxPool.query(`DROP DATABASE IF EXISTS \`${schemaName}\`;`);
        } catch (dropError) {
          console.error("[SANDBOX_DROP_ERROR]", schemaName, dropError);
        }
      } finally {
        try {
          conn.release();
        } catch {
          // ignore release errors
        }
      }
    }
  }
}

/**
 * Runs a user SQL query inside an isolated ephemeral MySQL 8.0 schema `sbx_<uuid>`.
 * Validates user SQL with `validateUserSql` before execution.
 */
export async function runInSandbox({
  setupDdlSql = "",
  seedDmlSql = "",
  querySql,
  gradingMode = "run",
  timeoutMs = DEFAULT_TIMEOUT_MS,
  deferCleanup = false,
}: RunInSandboxParams): Promise<SandboxExecutionResult> {
  if (setupDdlSql.trim()) {
    validateUserSql(setupDdlSql, "run");
  }
  if (seedDmlSql.trim()) {
    validateUserSql(seedDmlSql, "run");
  }
  validateUserSql(querySql, gradingMode);

  const combinedInitSql = combineSqlStatements([setupDdlSql, seedDmlSql]);

  return withSandboxSchema(
    async ({ runTimedQuery }) => {
      if (combinedInitSql) {
        await runTimedQuery(combinedInitSql, timeoutMs);
      }
      return runTimedQuery(querySql, timeoutMs);
    },
    { deferCleanup }
  );
}
