import { AppError } from "@/lib/api-response";

export type SqlGuardMode = "dql" | "dml" | "ddl" | "run";

export const MAX_SQL_LENGTH = 50_000;

export interface ValidatedSqlResult {
  normalizedSql: string;
  statements: string[];
}

interface ForbiddenRule {
  pattern: RegExp;
  label: string;
}

const FORBIDDEN_RULES: ReadonlyArray<ForbiddenRule> = [
  { pattern: /\bDROP\s+DATABASE\b/i, label: "DROP DATABASE" },
  { pattern: /\bDROP\s+SCHEMA\b/i, label: "DROP SCHEMA" },
  { pattern: /\bCREATE\s+DATABASE\b/i, label: "CREATE DATABASE" },
  { pattern: /\bCREATE\s+SCHEMA\b/i, label: "CREATE SCHEMA" },
  { pattern: /\bALTER\s+DATABASE\b/i, label: "ALTER DATABASE" },
  { pattern: /\bALTER\s+SCHEMA\b/i, label: "ALTER SCHEMA" },
  { pattern: /(?:^|;)\s*USE\b/i, label: "USE" },
  { pattern: /\bUSE\s+(?!INDEX\b|KEY\b)[a-zA-Z_`]/i, label: "USE" },
  { pattern: /\bGRANT\b/i, label: "GRANT" },
  { pattern: /\bREVOKE\b/i, label: "REVOKE" },
  { pattern: /\bCREATE\s+USER\b/i, label: "CREATE USER" },
  { pattern: /\bALTER\s+USER\b/i, label: "ALTER USER" },
  { pattern: /\bDROP\s+USER\b/i, label: "DROP USER" },
  { pattern: /\bRENAME\s+USER\b/i, label: "RENAME USER" },
  { pattern: /\bSET\s+PASSWORD\b/i, label: "SET PASSWORD" },
  { pattern: /\bSHUTDOWN\b/i, label: "SHUTDOWN" },
  { pattern: /\bKILL\b/i, label: "KILL" },
  { pattern: /\bLOAD\s+DATA\b/i, label: "LOAD DATA" },
  { pattern: /\bLOAD\s+XML\b/i, label: "LOAD XML" },
  { pattern: /\bINTO\s+OUTFILE\b/i, label: "INTO OUTFILE" },
  { pattern: /\bINTO\s+DUMPFILE\b/i, label: "INTO DUMPFILE" },
  { pattern: /\bLOAD_FILE\s*\(/i, label: "LOAD_FILE()" },
  { pattern: /\bSLEEP\s*\(/i, label: "SLEEP()" },
  { pattern: /\bBENCHMARK\s*\(/i, label: "BENCHMARK()" },
  { pattern: /\bGET_LOCK\s*\(/i, label: "GET_LOCK()" },
  { pattern: /\bmysql\s*\./i, label: "mysql.*" },
  { pattern: /\bsys\s*\./i, label: "sys.*" },
  { pattern: /\bperformance_schema\s*\./i, label: "performance_schema.*" },
  { pattern: /\binformation_schema\s*\./i, label: "information_schema.*" },
  { pattern: /\bMETRICS_SCHEMA\s*\./i, label: "METRICS_SCHEMA.*" },
  { pattern: /\bsbx_[a-z0-9_]+\s*\./i, label: "sbx_*" },
  { pattern: /(?:^|;)\s*PREPARE\b/i, label: "PREPARE" },
  { pattern: /\bPREPARE\s+[a-zA-Z_`]/i, label: "PREPARE" },
  { pattern: /(?:^|;)\s*EXECUTE\b/i, label: "EXECUTE" },
  { pattern: /\bEXECUTE\s+[a-zA-Z_`]/i, label: "EXECUTE" },
  { pattern: /\bDEALLOCATE\s+PREPARE\b/i, label: "DEALLOCATE PREPARE" },
  { pattern: /(?:^|;)\s*SET\b/i, label: "SET" },
  { pattern: /(?:^|;)\s*SHOW\b/i, label: "SHOW" },
  { pattern: /(?:^|;)\s*CALL\b/i, label: "CALL" },
  { pattern: /(?:^|;)\s*DO\b/i, label: "DO" },
  { pattern: /(?:^|;)\s*HANDLER\b/i, label: "HANDLER" },
  { pattern: /(?:^|;)\s*FLUSH\b/i, label: "FLUSH" },
  { pattern: /(?:^|;)\s*RESET\b/i, label: "RESET" },
  { pattern: /(?:^|;)\s*PURGE\b/i, label: "PURGE" },
  { pattern: /\bLOCK\s+TABLES?\b/i, label: "LOCK TABLES" },
  { pattern: /\bUNLOCK\s+TABLES?\b/i, label: "UNLOCK TABLES" },
  {
    pattern: /\b(?:INSTALL|UNINSTALL)\s+(?:PLUGIN|COMPONENT)\b/i,
    label: "INSTALL/UNINSTALL PLUGIN",
  },
  {
    pattern:
      /\b(?:CREATE|ALTER|DROP)\s+(?:OR\s+REPLACE\s+)?(?:DEFINER\s*=\s*\S+\s+)?(?:EVENT|PROCEDURE|FUNCTION|TRIGGER|VIEW|SERVER|TABLESPACE|LOGFILE)\b/i,
    label: "CREATE/ALTER/DROP ROUTINE/OBJECT",
  },
  { pattern: /\bDEFINER\s*=/i, label: "DEFINER=" },
];

const ALLOWED_RUN_KEYWORDS = new Set([
  "SELECT",
  "WITH",
  "INSERT",
  "UPDATE",
  "DELETE",
  "REPLACE",
  "CREATE",
  "ALTER",
  "DROP",
  "TRUNCATE",
  "EXPLAIN",
  "DESC",
  "DESCRIBE",
]);

const ALLOWED_DDL_TARGET_RE =
  /^(?:CREATE|ALTER|DROP)\s+(?:TEMPORARY\s+TABLE|TABLE|(?:UNIQUE|FULLTEXT|SPATIAL)\s+INDEX|INDEX)\b/i;

/**
 * Strips SQL comments (--, #, /* ... *\/ while preserving MySQL /*! ... *\/ conditional code)
 * and neutralizes single/double-quoted string literals to '' / "" in a single pass.
 * Backticked identifiers are unwrapped carefully for keyword/schema scanning while keeping
 * identifier boundaries intact.
 */
export function stripSqlCommentsAndStrings(sql: string): string {
  const out: string[] = [];
  const len = sql.length;
  let i = 0;

  while (i < len) {
    const ch = sql[i];
    const next = i + 1 < len ? sql[i + 1] : "";

    // Single-quoted string literal
    if (ch === "'") {
      out.push("''");
      i += 1;
      while (i < len) {
        if (sql[i] === "\\") {
          i += 2;
          continue;
        }
        if (sql[i] === "'") {
          if (i + 1 < len && sql[i + 1] === "'") {
            i += 2;
            continue;
          }
          i += 1;
          break;
        }
        i += 1;
      }
      continue;
    }

    // Double-quoted string literal
    if (ch === '"') {
      out.push('""');
      i += 1;
      while (i < len) {
        if (sql[i] === "\\") {
          i += 2;
          continue;
        }
        if (sql[i] === '"') {
          if (i + 1 < len && sql[i + 1] === '"') {
            i += 2;
            continue;
          }
          i += 1;
          break;
        }
        i += 1;
      }
      continue;
    }

    // Backticked identifier: unwrap backticks so `mysql`.`user` -> mysql.user
    if (ch === "`") {
      out.push(" ");
      i += 1;
      while (i < len) {
        if (sql[i] === "`") {
          if (i + 1 < len && sql[i + 1] === "`") {
            out.push("`");
            i += 2;
            continue;
          }
          i += 1;
          break;
        }
        out.push(sql[i]);
        i += 1;
      }
      out.push(" ");
      continue;
    }

    // Line comment: MySQL treats -- as a comment only when followed by whitespace, control char, or EOF
    if (ch === "-" && next === "-") {
      const isLineComment =
        i + 2 >= len ||
        sql[i + 2] === " " ||
        sql[i + 2] === "\t" ||
        sql[i + 2] === "\r" ||
        sql[i + 2] === "\n" ||
        sql.charCodeAt(i + 2) < 0x20;
      if (isLineComment) {
        out.push(" ");
        i += 2;
        while (i < len && sql[i] !== "\n") {
          i += 1;
        }
        continue;
      }
    }

    // MySQL hash line comment: # ...
    if (ch === "#") {
      out.push(" ");
      i += 1;
      while (i < len && sql[i] !== "\n") {
        i += 1;
      }
      continue;
    }

    // Block comment: /* ... */ (reveal MySQL conditional /*! ... */ content for scanning)
    if (ch === "/" && next === "*") {
      const isConditional = i + 2 < len && sql[i + 2] === "!";
      if (isConditional) {
        out.push(" ");
        i += 3;
        while (i < len && sql[i] >= "0" && sql[i] <= "9") {
          i += 1;
        }
        while (i < len) {
          if (sql[i] === "*" && i + 1 < len && sql[i + 1] === "/") {
            out.push(" ");
            i += 2;
            break;
          }
          out.push(sql[i]);
          i += 1;
        }
      } else {
        out.push(" ");
        i += 2;
        while (i < len) {
          if (sql[i] === "*" && i + 1 < len && sql[i + 1] === "/") {
            i += 2;
            break;
          }
          i += 1;
        }
      }
      continue;
    }

    out.push(ch);
    i += 1;
  }

  return out
    .join("")
    .replace(/\s*\.\s*/g, ".")
    .replace(/\s+/g, " ")
    .trim();
}

function splitStatements(sanitizedSql: string): string[] {
  return sanitizedSql
    .split(";")
    .map((part) => part.trim())
    .filter((part) => part.length > 0);
}

function extractLeadingKeyword(statement: string): string {
  const cleaned = statement.replace(/^[\s(]+/, "").trim();
  const match = cleaned.match(/^([a-zA-Z_]+)/);
  return match ? match[1].toUpperCase() : "";
}

function validateDdlStatementTarget(statement: string, lead: string): void {
  if (lead !== "CREATE" && lead !== "ALTER" && lead !== "DROP") {
    return;
  }
  const cleaned = statement.replace(/^[\s(]+/, "").trim();
  if (!ALLOWED_DDL_TARGET_RE.test(cleaned)) {
    throw new AppError(
      "SQL_FORBIDDEN_STATEMENT",
      "Chỉ cho phép thao tác DDL trên đối tượng TABLE hoặc INDEX.",
      400
    );
  }
}

/**
 * Validates user-submitted SQL before executing on MySQL 8.0 Sandbox.
 * Throws AppError("VALIDATION_ERROR", 400) for empty/oversized queries and
 * AppError("SQL_FORBIDDEN_STATEMENT", 400) for blocked keywords or disallowed multi-statements.
 */
export function validateUserSql(
  sql: string,
  mode: SqlGuardMode = "run"
): ValidatedSqlResult {
  if (typeof sql !== "string" || !sql.trim()) {
    throw new AppError(
      "VALIDATION_ERROR",
      "Câu lệnh SQL không được để trống.",
      400
    );
  }

  if (sql.length > MAX_SQL_LENGTH) {
    throw new AppError(
      "VALIDATION_ERROR",
      `Câu lệnh SQL vượt quá giới hạn ${MAX_SQL_LENGTH} ký tự.`,
      400
    );
  }

  const sanitized = stripSqlCommentsAndStrings(sql);
  if (!sanitized) {
    throw new AppError(
      "VALIDATION_ERROR",
      "Câu lệnh SQL không chứa nội dung thực thi hợp lệ.",
      400
    );
  }

  const statements = splitStatements(sanitized);
  if (statements.length === 0) {
    throw new AppError(
      "VALIDATION_ERROR",
      "Câu lệnh SQL không chứa câu lệnh hợp lệ.",
      400
    );
  }

  for (const rule of FORBIDDEN_RULES) {
    if (rule.pattern.test(sanitized)) {
      throw new AppError(
        "SQL_FORBIDDEN_STATEMENT",
        `Câu lệnh SQL chứa từ khóa hoặc đối tượng bị cấm (${rule.label}).`,
        400
      );
    }
  }

  if (mode === "dql") {
    if (statements.length > 1) {
      throw new AppError(
        "SQL_FORBIDDEN_STATEMENT",
        "Chế độ DQL chỉ cho phép thực thi một câu lệnh SELECT duy nhất.",
        400
      );
    }
    const lead = extractLeadingKeyword(statements[0]);
    if (lead !== "SELECT" && lead !== "WITH") {
      throw new AppError(
        "SQL_FORBIDDEN_STATEMENT",
        `Chế độ DQL chỉ cho phép câu lệnh SELECT/WITH (phát hiện '${lead || "UNKNOWN"}').`,
        400
      );
    }
  } else if (mode === "dml") {
    const allowedDml = new Set([
      "INSERT",
      "UPDATE",
      "DELETE",
      "REPLACE",
      "WITH",
      "SELECT",
    ]);
    for (const stmt of statements) {
      const lead = extractLeadingKeyword(stmt);
      if (!allowedDml.has(lead)) {
        throw new AppError(
          "SQL_FORBIDDEN_STATEMENT",
          `Chế độ DML không cho phép câu lệnh '${lead || "UNKNOWN"}'.`,
          400
        );
      }
    }
  } else if (mode === "ddl") {
    const allowedDdl = new Set(["CREATE", "ALTER", "DROP", "TRUNCATE"]);
    for (const stmt of statements) {
      const lead = extractLeadingKeyword(stmt);
      if (!allowedDdl.has(lead)) {
        throw new AppError(
          "SQL_FORBIDDEN_STATEMENT",
          `Chế độ DDL chỉ cho phép câu lệnh định nghĩa bảng (phát hiện '${lead || "UNKNOWN"}').`,
          400
        );
      }
      validateDdlStatementTarget(stmt, lead);
    }
  } else if (mode === "run") {
    for (const stmt of statements) {
      const lead = extractLeadingKeyword(stmt);
      if (!ALLOWED_RUN_KEYWORDS.has(lead)) {
        throw new AppError(
          "SQL_FORBIDDEN_STATEMENT",
          `Chế độ chạy thử không cho phép câu lệnh '${lead || "UNKNOWN"}'.`,
          400
        );
      }
      validateDdlStatementTarget(stmt, lead);
    }
  }

  return {
    normalizedSql: sql.trim(),
    statements,
  };
}
