import "./load-env";
import type { RowDataPacket } from "mysql2/promise";
import { afterAll, describe, expect, it } from "vitest";
import { AppError } from "@/lib/api-response";
import type { SqlContent } from "@/lib/db/schema";
import { sandboxPool } from "@/lib/db/sandbox-pool";
import { judgeSqlSubmission } from "@/lib/sql-judge/comparator";
import { runInSandbox } from "@/lib/sql-judge/runner";

const shouldRunIntegration =
  Boolean(process.env.SANDBOX_DATABASE_URL) &&
  process.env.RUN_DB_INTEGRATION === "true";

const sqlDemo003Content: SqlContent = {
  title: "SQL-DEMO-003: Tính tổng doanh thu theo từng khách hàng",
  prompt_markdown: "Liệt kê customer_id, full_name, total_revenue.",
  grading_mode: "dql",
  check_order: true,
  strict_column_names: true,
  target_tables: ["customers", "orders"],
  setup_ddl_sql: `CREATE TABLE customers (
    customer_id INT PRIMARY KEY,
    full_name VARCHAR(100) NOT NULL
  );
  CREATE TABLE orders (
    order_id INT PRIMARY KEY,
    customer_id INT NOT NULL,
    total_amount DECIMAL(12, 2) NOT NULL,
    status VARCHAR(20) NOT NULL,
    FOREIGN KEY (customer_id) REFERENCES customers(customer_id)
  );`,
  seed_dml_sql: `INSERT INTO customers (customer_id, full_name) VALUES
    (1, 'Nguyen Van An'),
    (2, 'Tran Thi Binh'),
    (3, 'Le Hoang Cuong');
  INSERT INTO orders (order_id, customer_id, total_amount, status) VALUES
    (101, 1, 500000.00, 'COMPLETED'),
    (102, 1, 250000.00, 'COMPLETED'),
    (103, 2, 900000.00, 'CANCELLED'),
    (104, 2, 300000.00, 'COMPLETED');`,
  ddl_assertions: null,
  reference_sql: `SELECT
    c.customer_id,
    c.full_name,
    COALESCE(SUM(CASE WHEN o.status = 'COMPLETED' THEN o.total_amount ELSE 0 END), 0) AS total_revenue
  FROM customers c
  LEFT JOIN orders o ON c.customer_id = o.customer_id
  GROUP BY c.customer_id, c.full_name
  ORDER BY total_revenue DESC, c.customer_id ASC;`,
  faded_template: "",
  parsons_blocks: [],
  explanation: "",
};

const sqlDemo008Content: SqlContent = {
  title: "SQL-DEMO-008: Tăng lương 10% cho nhân viên phòng IT có thâm niên",
  prompt_markdown: "UPDATE employees SET salary = salary * 1.10 ...",
  grading_mode: "dml",
  check_order: false,
  strict_column_names: true,
  target_tables: ["employees"],
  setup_ddl_sql: `CREATE TABLE employees (
    emp_id INT PRIMARY KEY,
    full_name VARCHAR(100) NOT NULL,
    department VARCHAR(50) NOT NULL,
    hire_year INT NOT NULL,
    salary DECIMAL(12, 2) NOT NULL
  );`,
  seed_dml_sql: `INSERT INTO employees (emp_id, full_name, department, hire_year, salary) VALUES
    (1, 'Pham Minh Duc', 'IT', 2021, 20000000.00),
    (2, 'Hoang Lan Anh', 'IT', 2024, 15000000.00),
    (3, 'Vu Tien Dung', 'HR', 2020, 18000000.00);`,
  ddl_assertions: null,
  reference_sql: `UPDATE employees
  SET salary = salary * 1.10
  WHERE department = 'IT' AND hire_year < 2023;`,
  faded_template: "",
  parsons_blocks: [],
  explanation: "",
};

const sqlDemo012Content: SqlContent = {
  title: "SQL-DEMO-012: Tạo bảng hệ thống quản lý đơn hàng",
  prompt_markdown: "Tạo bảng users và purchase_orders.",
  grading_mode: "ddl",
  check_order: false,
  strict_column_names: true,
  target_tables: ["users", "purchase_orders"],
  setup_ddl_sql: "",
  seed_dml_sql: "",
  ddl_assertions: {
    expected_tables: ["users", "purchase_orders"],
    valid_inserts: [
      "INSERT INTO users (user_id, email) VALUES (1, 'sv1@ptit.edu.vn');",
      "INSERT INTO purchase_orders (order_id, user_id, total_price) VALUES (10, 1, 150000.00);",
    ],
    invalid_inserts_must_fail: [
      "INSERT INTO users (user_id, email) VALUES (2, 'sv1@ptit.edu.vn');",
      "INSERT INTO purchase_orders (order_id, user_id, total_price) VALUES (11, 999, 50000.00);",
      "INSERT INTO purchase_orders (order_id, user_id, total_price) VALUES (12, 1, -100.00);",
    ],
  },
  reference_sql: `CREATE TABLE users (
    user_id INT PRIMARY KEY,
    email VARCHAR(150) NOT NULL UNIQUE
  );
  CREATE TABLE purchase_orders (
    order_id INT PRIMARY KEY,
    user_id INT NOT NULL,
    total_price DECIMAL(12, 2) NOT NULL,
    CONSTRAINT fk_orders_user FOREIGN KEY (user_id) REFERENCES users(user_id),
    CONSTRAINT chk_total_price CHECK (total_price >= 0)
  );`,
  faded_template: "",
  parsons_blocks: [],
  explanation: "",
};

describe.skipIf(!shouldRunIntegration)(
  "SQL Judge Sandbox MySQL 8.0 Integration",
  () => {
    afterAll(async () => {
      await sandboxPool.end();
    });

    it("judges DQL SQL-DEMO-003 Accepted and Wrong Answer", async () => {
      const accepted = await judgeSqlSubmission({
        userSql: sqlDemo003Content.reference_sql,
        content: sqlDemo003Content,
      });
      expect(accepted.verdict).toBe("Accepted");
      expect(accepted.diff).toBeNull();

      const wrong = await judgeSqlSubmission({
        userSql: `SELECT c.customer_id, c.full_name, SUM(o.total_amount) AS total_revenue
          FROM customers c
          INNER JOIN orders o ON c.customer_id = o.customer_id
          GROUP BY c.customer_id, c.full_name
          ORDER BY total_revenue DESC, c.customer_id ASC;`,
        content: sqlDemo003Content,
      });
      expect(wrong.verdict).toBe("Wrong Answer");
      expect(wrong.diff?.row_diffs.some((d) => d.status === "missing")).toBe(
        true
      );
    });

    it("judges DML SQL-DEMO-008 Accepted and Wrong Answer", async () => {
      const accepted = await judgeSqlSubmission({
        userSql: sqlDemo008Content.reference_sql,
        content: sqlDemo008Content,
      });
      expect(accepted.verdict).toBe("Accepted");
      expect(accepted.diff).toBeNull();

      const wrong = await judgeSqlSubmission({
        userSql: `UPDATE employees
          SET salary = salary * 1.10
          WHERE department = 'IT' OR hire_year < 2023;`,
        content: sqlDemo008Content,
      });
      expect(wrong.verdict).toBe("Wrong Answer");
      expect(wrong.diff).not.toBeNull();
    });

    it("judges DDL SQL-DEMO-012 Accepted and Wrong Answer", async () => {
      const accepted = await judgeSqlSubmission({
        userSql: sqlDemo012Content.reference_sql,
        content: sqlDemo012Content,
      });
      expect(accepted.verdict).toBe("Accepted");
      expect(accepted.diff).toBeNull();

      const wrong = await judgeSqlSubmission({
        userSql: `CREATE TABLE users (
            user_id INT PRIMARY KEY,
            email VARCHAR(150) NOT NULL
          );
          CREATE TABLE purchase_orders (
            order_id INT PRIMARY KEY,
            user_id INT NOT NULL,
            total_price DECIMAL(12, 2) NOT NULL
          );`,
        content: sqlDemo012Content,
      });
      expect(wrong.verdict).toBe("Wrong Answer");
      expect(wrong.diff).not.toBeNull();
    });

    it("maps syntax errors to SQL_SYNTAX_ERROR and cleans up sbx_% schemas", async () => {
      let caught: unknown;
      try {
        await runInSandbox({
          setupDdlSql: sqlDemo003Content.setup_ddl_sql,
          seedDmlSql: sqlDemo003Content.seed_dml_sql,
          querySql: "SELECT * FROM non_existent_table;",
          gradingMode: "dql",
        });
      } catch (err) {
        caught = err;
      }

      expect(caught).toBeInstanceOf(AppError);
      expect((caught as AppError).code).toBe("SQL_SYNTAX_ERROR");
      expect((caught as AppError).status).toBe(422);

      const [rows] = await sandboxPool.query<RowDataPacket[]>(
        "SHOW DATABASES LIKE 'sbx_%';"
      );
      expect(rows.length).toBe(0);
    });
  }
);
