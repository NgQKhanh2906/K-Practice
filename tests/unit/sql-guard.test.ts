import { describe, expect, it } from "vitest";
import { AppError } from "@/lib/api-response";
import {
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
});
