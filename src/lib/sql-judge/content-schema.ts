import { z } from "zod";
import type { SqlContent } from "@/lib/db/schema";
import { validateUserSql } from "@/lib/sql-judge/guard";

export const SQL_IDENTIFIER_REGEX = /^[a-zA-Z_][a-zA-Z0-9_]*$/;
export const MAX_SQL_SCRIPT_LENGTH = 50_000;

export const ddlAssertionsContentSchema = z.object({
  expected_tables: z
    .array(z.string().regex(SQL_IDENTIFIER_REGEX, "Tên bảng không hợp lệ."))
    .max(50),
  valid_inserts: z.array(z.string().max(10_000)).max(50),
  invalid_inserts_must_fail: z.array(z.string().max(10_000)).max(50),
});

export const parsonsBlockContentSchema = z.object({
  id: z.string(),
  code: z.string(),
  order_index: z.number().nullable(),
  is_distractor: z.boolean(),
});

export const sqlContentSchema = z.object({
  title: z.string().trim().min(1).max(255),
  prompt_markdown: z.string().trim().min(1).max(MAX_SQL_SCRIPT_LENGTH),
  grading_mode: z.enum(["dql", "dml", "ddl"]),
  check_order: z.boolean(),
  strict_column_names: z.boolean(),
  target_tables: z
    .array(z.string().regex(SQL_IDENTIFIER_REGEX, "Tên bảng không hợp lệ."))
    .max(50),
  setup_ddl_sql: z.string().max(MAX_SQL_SCRIPT_LENGTH).default(""),
  seed_dml_sql: z.string().max(MAX_SQL_SCRIPT_LENGTH).default(""),
  ddl_assertions: ddlAssertionsContentSchema.nullable(),
  reference_sql: z.string().trim().min(1).max(MAX_SQL_SCRIPT_LENGTH),
  faded_template: z.string().max(MAX_SQL_SCRIPT_LENGTH).default(""),
  parsons_blocks: z.array(parsonsBlockContentSchema).max(200),
  explanation: z.string().max(20_000).default(""),
  sandbox_verified: z.boolean().optional(),
});

export type ValidatedSqlContent = z.infer<typeof sqlContentSchema>;

/**
 * Validates all executable SQL scripts inside a SqlContent payload against the SQL Guard
 * before executing in the sandbox or persisting to storage.
 */
export function validateSqlContentScripts(content: SqlContent): void {
  if (content.setup_ddl_sql.trim()) {
    validateUserSql(content.setup_ddl_sql, "run");
  }
  if (content.seed_dml_sql.trim()) {
    validateUserSql(content.seed_dml_sql, "run");
  }
  validateUserSql(content.reference_sql, content.grading_mode);

  if (content.ddl_assertions) {
    for (const sql of content.ddl_assertions.valid_inserts ?? []) {
      if (sql.trim()) {
        validateUserSql(sql, "dml");
      }
    }
    for (const sql of content.ddl_assertions.invalid_inserts_must_fail ?? []) {
      if (sql.trim()) {
        validateUserSql(sql, "dml");
      }
    }
  }
}
