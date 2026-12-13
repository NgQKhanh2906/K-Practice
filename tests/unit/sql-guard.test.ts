import { describe, expect, it } from "vitest";
import { AppError } from "@/lib/api-response";
import type { SqlContent } from "@/lib/db/schema";
import {
  sqlContentSchema,
  validateSqlContentScripts,
} from "@/lib/sql-judge/content-schema";
import {
  MAX_SQL_LENGTH,
  stripSqlCommentsAndStrings,
  validateUserSql,
} from "@/lib/sql-judge/guard";

function expectGuardError(
  sql: string,
  mode: "dql" | "dml" | "ddl" | "run",
  expectedCode: "SQL_FORBIDDEN_STATEMENT" | "VALIDATION_ERROR"
) {
  let caught: unknown;
  try {
    validateUserSql(sql, mode);
  } catch (err) {
    caught = err;
  }
  expect(caught).toBeInstanceOf(AppError);
  expect((caught as AppError).code).toBe(expectedCode);
  expect((caught as AppError).status).toBe(400);
}

describe("SQL Pre-Execution Guard (validateUserSql)", () => {
  it("rejects empty, whitespace-only, and comment-only SQL with VALIDATION_ERROR", () => {
    expectGuardError("", "dql", "VALIDATION_ERROR");
    expectGuardError("   \n\t  ", "run", "VALIDATION_ERROR");
    expectGuardError("-- only comment\n/* block */ # hash", "dql", "VALIDATION_ERROR");
  });

  it("blocks 100% of forbidden administrative, file, timing, and system-schema patterns", () => {
    const forbiddenSamples = [
      "DROP DATABASE kpractice_app;",
      "DROP SCHEMA IF EXISTS test_db;",
      "CREATE DATABASE evil_db;",
      "CREATE SCHEMA evil_schema;",
      "ALTER DATABASE kpractice_app CHARACTER SET utf8mb4;",
      "USE other_db;",
      "SELECT 1; USE mysql;",
      "GRANT ALL PRIVILEGES ON *.* TO 'hacker'@'%';",
      "REVOKE SELECT ON *.* FROM 'user'@'localhost';",
      "CREATE USER 'backdoor'@'%' IDENTIFIED BY '123456';",
      "ALTER USER 'root'@'localhost' IDENTIFIED BY 'hack';",
      "DROP USER 'temp'@'localhost';",
      "RENAME USER 'a'@'localhost' TO 'b'@'localhost';",
      "SET PASSWORD FOR 'root'@'localhost' = 'newpass';",
      "SHUTDOWN;",
      "KILL 42;",
      "LOAD DATA INFILE '/etc/passwd' INTO TABLE users;",
      "SELECT * FROM users INTO OUTFILE '/tmp/dump.txt';",
      "SELECT * FROM users INTO DUMPFILE '/tmp/dump.bin';",
      "SELECT LOAD_FILE('/etc/passwd');",
      "SELECT SLEEP(5);",
      "SELECT BENCHMARK(10000000, SHA1('test'));",
      "SELECT GET_LOCK('my_lock', 10);",
      "SELECT user, host FROM mysql.user;",
      "SELECT * FROM `mysql` . `user`;",
      "SELECT * FROM sys.schema_table_statistics;",
      "SELECT * FROM performance_schema.events_statements_summary_by_digest;",
      "SELECT * FROM information_schema.tables;",
      "/*!50000 DROP DATABASE kpractice_app */",
    ];

    for (const sql of forbiddenSamples) {
      expectGuardError(sql, "run", "SQL_FORBIDDEN_STATEMENT");
    }
  });

  it("does not false-positive when forbidden keywords appear inside string literals or comments", () => {
    const safeQueries = [
      "SELECT 'DROP DATABASE test' AS msg, 'SELECT SLEEP(5)' AS hint FROM customers;",
      'SELECT * FROM logs WHERE detail = "GRANT ALL; INTO OUTFILE /tmp/a";',
      "SELECT 'it\\'s safe SLEEP(10) mysql.user' AS txt FROM users;",
      "-- DROP DATABASE should be ignored in line comment\nSELECT customer_id FROM customers;",
      "/* GRANT ALL; LOAD DATA; */ SELECT order_id FROM orders # SLEEP(5)\n;",
      "SELECT * FROM orders USE INDEX (idx_customer_id) WHERE customer_id = 1;",
    ];

    for (const sql of safeQueries) {
      expect(() => validateUserSql(sql, "dql")).not.toThrow();
      expect(() => validateUserSql(sql, "run")).not.toThrow();
    }
  });

  it("catches injected forbidden commands hidden after string literals", () => {
    expectGuardError(
      "SELECT 'safe string'; DROP DATABASE prod;",
      "run",
      "SQL_FORBIDDEN_STATEMENT"
    );
    expectGuardError(
      "SELECT 'escaped \\''; SELECT SLEEP(5);",
      "run",
      "SQL_FORBIDDEN_STATEMENT"
    );
  });

  it("enforces statement rules by grading mode (dql vs dml vs ddl)", () => {
    // DQL allows single SELECT / WITH (optional trailing ;)
    expect(() =>
      validateUserSql("SELECT * FROM customers;", "dql")
    ).not.toThrow();
    expect(() =>
      validateUserSql(
        "WITH cte AS (SELECT 1 AS x) SELECT x FROM cte;",
        "dql"
      )
    ).not.toThrow();

    // DQL rejects multi-statements and non-SELECT statements
    expectGuardError("SELECT 1; SELECT 2;", "dql", "SQL_FORBIDDEN_STATEMENT");
    expectGuardError(
      "UPDATE employees SET salary = 100;",
      "dql",
      "SQL_FORBIDDEN_STATEMENT"
    );

    // DML allows UPDATE / INSERT / DELETE, blocks DROP TABLE
    expect(() =>
      validateUserSql(
        "UPDATE employees SET salary = salary * 1.10 WHERE department = 'IT';",
        "dml"
      )
    ).not.toThrow();
    expectGuardError("DROP TABLE employees;", "dml", "SQL_FORBIDDEN_STATEMENT");

    // DDL allows multiple CREATE TABLE / ALTER TABLE statements (SQL-DEMO-012)
    expect(() =>
      validateUserSql(
        `CREATE TABLE users (
          user_id INT PRIMARY KEY,
          email VARCHAR(150) NOT NULL UNIQUE
        );
        CREATE TABLE purchase_orders (
          order_id INT PRIMARY KEY,
          user_id INT NOT NULL,
          FOREIGN KEY (user_id) REFERENCES users(user_id)
        );`,
        "ddl"
      )
    ).not.toThrow();
  });

  it("strips comments and string literals accurately", () => {
    const stripped = stripSqlCommentsAndStrings(
      "SELECT 'DROP DATABASE x' -- comment\nFROM `customers` /* SLEEP(5) */"
    );
    expect(stripped).toBe("SELECT '' FROM customers");
  });

  it("does not treat unary minus subtraction like SELECT 1--2 as a line comment", () => {
    expect(stripSqlCommentsAndStrings("SELECT 1--2 AS val")).toBe(
      "SELECT 1--2 AS val"
    );
    expect(() => validateUserSql("SELECT 1--2;", "dql")).not.toThrow();
    expect(stripSqlCommentsAndStrings("SELECT 1--")).toBe("SELECT 1");
    expect(stripSqlCommentsAndStrings("SELECT 1--\tcomment\nFROM t")).toBe(
      "SELECT 1 FROM t"
    );
  });

  it("rejects SQL exceeding MAX_SQL_LENGTH (50,000 chars) with VALIDATION_ERROR", () => {
    const oversized = `SELECT '${"a".repeat(MAX_SQL_LENGTH)}';`;
    expectGuardError(oversized, "dql", "VALIDATION_ERROR");
  });

  it("blocks PREPARE/EXECUTE, SET, SHOW, routines/views, and cross-schema sbx_/METRICS_SCHEMA without breaking legitimate SET clauses", () => {
    const blocked = [
      "PREPARE stmt FROM 'SELECT 1';",
      "SELECT 1; PREPARE stmt FROM @s;",
      "EXECUTE stmt;",
      "SELECT 1; EXECUTE stmt;",
      "DEALLOCATE PREPARE stmt;",
      "SET @x = 1;",
      "SELECT 1; SET GLOBAL max_connections = 100;",
      "SHOW DATABASES;",
      "SELECT 1; SHOW TABLES;",
      "CALL sp_evil();",
      "DO SLEEP(1);",
      "HANDLER users OPEN;",
      "FLUSH PRIVILEGES;",
      "RESET MASTER;",
      "PURGE BINARY LOGS BEFORE NOW();",
      "LOCK TABLES users WRITE;",
      "UNLOCK TABLES;",
      "INSTALL PLUGIN evil SONAME 'evil.so';",
      "CREATE EVENT ev1 ON SCHEDULE EVERY 1 SECOND DO SELECT 1;",
      "CREATE PROCEDURE p1() BEGIN SELECT 1; END;",
      "CREATE FUNCTION f1() RETURNS INT DETERMINISTIC RETURN 1;",
      "CREATE TRIGGER t1 BEFORE INSERT ON users FOR EACH ROW SET NEW.id = 1;",
      "CREATE VIEW v1 AS SELECT 1;",
      "CREATE OR REPLACE VIEW v1 AS SELECT 1;",
      "CREATE DEFINER='root'@'localhost' VIEW v1 AS SELECT 1;",
      "SELECT * FROM sbx_other.tbl;",
      "SELECT * FROM `sbx_1234abcd` . `users`;",
      "SELECT * FROM METRICS_SCHEMA.tidb_query;",
    ];

    for (const sql of blocked) {
      expectGuardError(sql, "run", "SQL_FORBIDDEN_STATEMENT");
    }

    // Legitimate uses of SET keyword inside UPDATE and DDL must remain allowed
    expect(() =>
      validateUserSql("UPDATE t SET col = 1 WHERE id = 2;", "dml")
    ).not.toThrow();
    expect(() =>
      validateUserSql(
        "CREATE TABLE t (id INT PRIMARY KEY, name VARCHAR(50)) CHARACTER SET utf8mb4;",
        "ddl"
      )
    ).not.toThrow();
    expect(() =>
      validateUserSql(
        "CREATE TABLE child (id INT PRIMARY KEY, pid INT, FOREIGN KEY (pid) REFERENCES parent(id) ON DELETE SET NULL);",
        "ddl"
      )
    ).not.toThrow();
  });

  it("enforces run mode allowlist and restricts DDL targets in ddl and run modes", () => {
    const allowedInRun = [
      "SELECT * FROM users;",
      "WITH cte AS (SELECT 1) SELECT * FROM cte;",
      "INSERT INTO users VALUES (1, 'a');",
      "UPDATE users SET name = 'b';",
      "DELETE FROM users WHERE id = 1;",
      "REPLACE INTO users VALUES (1, 'a');",
      "CREATE TABLE t (id INT PRIMARY KEY);",
      "CREATE TEMPORARY TABLE tmp (id INT);",
      "CREATE UNIQUE INDEX idx_email ON users(email);",
      "ALTER TABLE users ADD COLUMN age INT;",
      "DROP TABLE IF EXISTS tmp;",
      "TRUNCATE TABLE tmp;",
      "EXPLAIN SELECT * FROM users;",
      "DESC users;",
      "DESCRIBE users;",
    ];

    for (const sql of allowedInRun) {
      expect(() => validateUserSql(sql, "run")).not.toThrow();
    }

    const rejectedInRun = [
      "RENAME TABLE users TO users_old;",
      "ANALYZE TABLE users;",
      "CREATE ROLE admin_role;",
      "DROP ROLE admin_role;",
    ];
    for (const sql of rejectedInRun) {
      expectGuardError(sql, "run", "SQL_FORBIDDEN_STATEMENT");
    }

    expectGuardError(
      "RENAME TABLE users TO users_old;",
      "ddl",
      "SQL_FORBIDDEN_STATEMENT"
    );
    expectGuardError("CREATE ROLE admin_role;", "ddl", "SQL_FORBIDDEN_STATEMENT");
    expect(() =>
      validateUserSql("CREATE INDEX idx_name ON users(name);", "ddl")
    ).not.toThrow();
  });

  it("validates all scripts in SqlContent via validateSqlContentScripts and sqlContentSchema", () => {
    const validContent: SqlContent = sqlContentSchema.parse({
      title: "DML Test",
      prompt_markdown: "Update salary",
      grading_mode: "dml",
      check_order: false,
      strict_column_names: true,
      target_tables: ["employees"],
      setup_ddl_sql: "CREATE TABLE employees (id INT PRIMARY KEY, salary INT);",
      seed_dml_sql: "INSERT INTO employees VALUES (1, 100);",
      ddl_assertions: null,
      reference_sql: "UPDATE employees SET salary = 200 WHERE id = 1;",
      faded_template: "",
      parsons_blocks: [],
      explanation: "",
    });

    expect(() => validateSqlContentScripts(validContent)).not.toThrow();

    expect(() =>
      validateSqlContentScripts({
        ...validContent,
        setup_ddl_sql: "CREATE VIEW v AS SELECT 1;",
      })
    ).toThrow(AppError);

    expect(() =>
      validateSqlContentScripts({
        ...validContent,
        seed_dml_sql: "SET @evil = 1;",
      })
    ).toThrow(AppError);

    expect(() =>
      validateSqlContentScripts({
        ...validContent,
        grading_mode: "ddl",
        reference_sql: "CREATE TABLE t (id INT PRIMARY KEY);",
        ddl_assertions: {
          expected_tables: ["t"],
          valid_inserts: ["INSERT INTO t VALUES (1);"],
          invalid_inserts_must_fail: ["DROP TABLE t;"],
        },
      })
    ).toThrow(AppError);
  });
});
