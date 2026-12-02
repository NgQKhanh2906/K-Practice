import { describe, expect, it } from "vitest";
import {
  compareDdlStructures,
  compareDmlSnapshots,
  compareDqlResults,
  type DdlSchemaMetadata,
} from "@/lib/sql-judge/comparator";

describe("SQL Comparator Engine", () => {
  describe("DQL Comparison (compareDqlResults)", () => {
    it("accepts matching results with decimal string vs number and Date vs ISO normalization", () => {
      const result = compareDqlResults(
        {
          columns: ["customer_id", "full_name", "total_revenue", "created_at"],
          rows: [
            [1, "Nguyen Van An", "750000.00", "2026-12-01 10:30:00"],
            [2, "Tran Thi Binh", "300000.00", new Date("2026-12-01T12:00:00.000Z")],
            [3, "Le Hoang Cuong", "0.00", "2026-12-01"],
          ],
        },
        {
          columns: ["customer_id", "full_name", "total_revenue", "created_at"],
          rows: [
            [1, "Nguyen Van An", 750000, new Date("2026-12-01T10:30:00.000Z")],
            [2, "Tran Thi Binh", 300000, "2026-12-01T12:00:00.000Z"],
            [3, "Le Hoang Cuong", 0, new Date("2026-12-01T00:00:00.000Z")],
          ],
        },
        { checkOrder: true, strictColumnNames: true }
      );

      expect(result.verdict).toBe("Accepted");
      expect(result.diff).toBeNull();
    });

    it("preserves zero-padded string codes such as '007' without coercing to 7", () => {
      const result = compareDqlResults(
        { columns: ["code"], rows: [["007"]] },
        { columns: ["code"], rows: [[7]] },
        { checkOrder: true, strictColumnNames: true }
      );

      expect(result.verdict).toBe("Wrong Answer");
      expect(result.diff?.row_diffs[0]?.status).toBe("mismatch");
    });

    it("ignores row order when checkOrder is false and enforces order when checkOrder is true", () => {
      const actual = {
        columns: ["id", "name"],
        rows: [
          [2, "Binh"],
          [1, "An"],
        ],
      };
      const expected = {
        columns: ["id", "name"],
        rows: [
          [1, "An"],
          [2, "Binh"],
        ],
      };

      const unordered = compareDqlResults(actual, expected, {
        checkOrder: false,
        strictColumnNames: true,
      });
      expect(unordered.verdict).toBe("Accepted");
      expect(unordered.diff).toBeNull();

      const ordered = compareDqlResults(actual, expected, {
        checkOrder: true,
        strictColumnNames: true,
      });
      expect(ordered.verdict).toBe("Wrong Answer");
      expect(ordered.diff?.row_diffs.map((d) => d.status)).toEqual([
        "mismatch",
        "mismatch",
      ]);
    });

    it("handles strictColumnNames true vs false", () => {
      const actual = { columns: ["CUSTOMER_ID", "Full_Name"], rows: [[1, "An"]] };
      const expected = { columns: ["customer_id", "full_name"], rows: [[1, "An"]] };

      const strict = compareDqlResults(actual, expected, {
        checkOrder: true,
        strictColumnNames: true,
      });
      expect(strict.verdict).toBe("Wrong Answer");
      expect(strict.diff?.columns_match).toBe(false);

      const lenient = compareDqlResults(actual, expected, {
        checkOrder: true,
        strictColumnNames: false,
      });
      expect(lenient.verdict).toBe("Accepted");
      expect(lenient.diff).toBeNull();
    });

    it("produces missing and extra row_diffs when row counts differ", () => {
      const missingRes = compareDqlResults(
        {
          columns: ["customer_id", "total_revenue"],
          rows: [[1, "750000.00"]],
        },
        {
          columns: ["customer_id", "total_revenue"],
          rows: [
            [1, "750000.00"],
            [3, "0.00"],
          ],
        },
        { checkOrder: true, strictColumnNames: true }
      );
      expect(missingRes.verdict).toBe("Wrong Answer");
      expect(missingRes.diff?.row_diffs).toEqual([
        {
          row_index: 0,
          status: "match",
          actual: [1, "750000.00"],
          expected: [1, "750000.00"],
        },
        {
          row_index: 1,
          status: "missing",
          actual: null,
          expected: [3, "0.00"],
        },
      ]);

      const extraRes = compareDqlResults(
        {
          columns: ["customer_id"],
          rows: [[1], [2]],
        },
        {
          columns: ["customer_id"],
          rows: [[1]],
        },
        { checkOrder: true, strictColumnNames: true }
      );
      expect(extraRes.verdict).toBe("Wrong Answer");
      expect(extraRes.diff?.row_diffs[1]).toEqual({
        row_index: 1,
        status: "extra",
        actual: [2],
        expected: null,
      });
    });
  });

  describe("DML Snapshot Comparison (compareDmlSnapshots)", () => {
    it("accepts matching table snapshots regardless of row order and numeric formatting", () => {
      const actual = {
        employees: {
          columns: ["emp_id", "department", "salary"],
          rows: [
            [2, "IT", 15000000],
            [1, "IT", "22000000.00"],
            [3, "HR", "18000000.00"],
          ],
        },
      };
      const expected = {
        employees: {
          columns: ["emp_id", "department", "salary"],
          rows: [
            [1, "IT", 22000000],
            [2, "IT", "15000000.00"],
            [3, "HR", 18000000],
          ],
        },
      };

      const res = compareDmlSnapshots(actual, expected, ["employees"]);
      expect(res.verdict).toBe("Accepted");
      expect(res.diff).toBeNull();
    });

    it("detects cell mismatch when DML updates wrong rows", () => {
      const actual = {
        employees: {
          columns: ["emp_id", "department", "salary"],
          rows: [
            [1, "IT", "22000000.00"],
            [2, "IT", "16500000.00"],
          ],
        },
      };
      const expected = {
        employees: {
          columns: ["emp_id", "department", "salary"],
          rows: [
            [1, "IT", "22000000.00"],
            [2, "IT", "15000000.00"],
          ],
        },
      };

      const res = compareDmlSnapshots(actual, expected, ["employees"]);
      expect(res.verdict).toBe("Wrong Answer");
      expect(res.diff?.row_diffs.some((d) => d.status === "mismatch")).toBe(
        true
      );
    });
  });

  describe("DDL Structure & Constraint Comparison (compareDdlStructures)", () => {
    const expectedMeta: DdlSchemaMetadata = {
      columns: [
        {
          tableName: "users",
          columnName: "user_id",
          dataType: "int",
          columnType: "int",
          isNullable: "NO",
          columnKey: "PRI",
          extra: "",
        },
        {
          tableName: "users",
          columnName: "email",
          dataType: "varchar",
          columnType: "varchar(150)",
          isNullable: "NO",
          columnKey: "UNI",
          extra: "",
        },
        {
          tableName: "purchase_orders",
          columnName: "order_id",
          dataType: "int",
          columnType: "int",
          isNullable: "NO",
          columnKey: "PRI",
          extra: "",
        },
        {
          tableName: "purchase_orders",
          columnName: "user_id",
          dataType: "int",
          columnType: "int",
          isNullable: "NO",
          columnKey: "MUL",
          extra: "",
        },
        {
          tableName: "purchase_orders",
          columnName: "total_price",
          dataType: "decimal",
          columnType: "decimal(12,2)",
          isNullable: "NO",
          columnKey: "",
          extra: "",
        },
      ],
      constraints: [
        { constraintName: "PRIMARY", tableName: "users", constraintType: "PRIMARY KEY" },
        { constraintName: "email", tableName: "users", constraintType: "UNIQUE" },
        { constraintName: "PRIMARY", tableName: "purchase_orders", constraintType: "PRIMARY KEY" },
        { constraintName: "fk_orders_user", tableName: "purchase_orders", constraintType: "FOREIGN KEY" },
        { constraintName: "chk_total_price", tableName: "purchase_orders", constraintType: "CHECK" },
      ],
      keyUsages: [
        {
          constraintName: "PRIMARY",
          tableName: "users",
          columnName: "user_id",
          referencedTableName: null,
          referencedColumnName: null,
        },
        {
          constraintName: "email",
          tableName: "users",
          columnName: "email",
          referencedTableName: null,
          referencedColumnName: null,
        },
        {
          constraintName: "PRIMARY",
          tableName: "purchase_orders",
          columnName: "order_id",
          referencedTableName: null,
          referencedColumnName: null,
        },
        {
          constraintName: "fk_orders_user",
          tableName: "purchase_orders",
          columnName: "user_id",
          referencedTableName: "users",
          referencedColumnName: "user_id",
        },
      ],
    };

    it("accepts matching DDL metadata and constraint assertions", () => {
      const res = compareDdlStructures(
        expectedMeta,
        expectedMeta,
        ["users", "purchase_orders"],
        { validFailures: [], invalidUnexpectedPasses: [] }
      );
      expect(res.verdict).toBe("Accepted");
      expect(res.diff).toBeNull();
    });

    it("rejects DDL missing FOREIGN KEY, CHECK, or failing constraint test assertions", () => {
      const incompleteMeta: DdlSchemaMetadata = {
        columns: expectedMeta.columns,
        constraints: expectedMeta.constraints.filter(
          (c) => c.constraintType !== "CHECK" && c.constraintType !== "FOREIGN KEY"
        ),
        keyUsages: expectedMeta.keyUsages.filter(
          (k) => k.referencedTableName === null
        ),
      };

      const res = compareDdlStructures(
        incompleteMeta,
        expectedMeta,
        ["users", "purchase_orders"],
        {
          validFailures: [],
          invalidUnexpectedPasses: [
            {
              sql: "INSERT INTO purchase_orders (order_id, user_id, total_price) VALUES (12, 1, -100.00);",
            },
          ],
        }
      );

      expect(res.verdict).toBe("Wrong Answer");
      expect(res.diff).not.toBeNull();
      expect((res.diff?.row_diffs.length ?? 0) >= 3).toBe(true);
    });
  });
});
