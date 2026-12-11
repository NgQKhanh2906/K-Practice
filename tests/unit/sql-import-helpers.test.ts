import { describe, expect, it } from "vitest";
import {
  buildFadedTemplateFromSql,
  buildParsonsBlocksFromSql,
  detectSqlCommandVerb,
  extractTargetTablesFromSql,
} from "@/lib/sql-judge/import-helpers";

describe("sql-judge import-helpers", () => {
  it("detects SQL command verbs accurately across CTE, comments, DML and DDL", () => {
    expect(
      detectSqlCommandVerb("-- comment\nSELECT * FROM users;", "dql")
    ).toBe("SELECT");
    expect(
      detectSqlCommandVerb(
        "WITH cte AS (SELECT id FROM a) SELECT * FROM cte;",
        "dql"
      )
    ).toBe("SELECT");
    expect(
      detectSqlCommandVerb("INSERT INTO orders VALUES (1, 2);", "dml")
    ).toBe("INSERT");
    expect(
      detectSqlCommandVerb("UPDATE emp SET salary = salary + 10;", "dml")
    ).toBe("UPDATE");
    expect(detectSqlCommandVerb("DELETE FROM logs WHERE id = 1;", "dml")).toBe(
      "DELETE"
    );
    expect(
      detectSqlCommandVerb("CREATE TABLE t (id INT PRIMARY KEY);", "ddl")
    ).toBe("CREATE");
    expect(
      detectSqlCommandVerb("ALTER TABLE t ADD COLUMN name VARCHAR(50);", "ddl")
    ).toBe("ALTER");
  });

  it("synthesizes faded template, parsons blocks, and extracts table names", () => {
    const sql = [
      "SELECT s.id, COUNT(o.id)",
      "FROM students s",
      "LEFT JOIN orders o ON o.student_id = s.id",
      "WHERE s.active = 1",
      "GROUP BY s.id",
    ].join("\n");

    const faded = buildFadedTemplateFromSql(sql);
    expect(faded).toContain("WHERE ____");
    expect(faded).toContain("GROUP BY ____");

    const blocks = buildParsonsBlocksFromSql(sql);
    expect(blocks.filter((b) => !b.is_distractor).length).toBeGreaterThanOrEqual(
      4
    );
    expect(blocks.some((b) => b.is_distractor)).toBe(true);

    const tables = extractTargetTablesFromSql(sql);
    expect(tables).toContain("students");
    expect(tables).toContain("orders");
  });
});
