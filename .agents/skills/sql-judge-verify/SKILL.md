---
name: sql-judge-verify
description: Quy trình kiểm thử SQL Pre-Execution Guard, Sandbox Runner (sbx_<uuid>) và Comparator đủ 3 chế độ DQL, DML, DDL trên MySQL 8.0.
---

# Quy trình Kiểm thử SQL Judge Sandbox (`sql-judge-verify`)

Sử dụng skill này khi phát triển hoặc chỉnh sửa `src/lib/sql-judge/`, `/api/sql-lab/*`, hoặc giao diện `/sql-lab`.

## 1. Kiểm tra Bảo mật Pre-Execution Guard
- Chạy `npm test -- tests/unit/sql-guard.test.ts`.
- Xác minh 100% lệnh nguy hiểm (`DROP DATABASE`, `GRANT`, `CREATE USER`, `LOAD DATA`, `INTO OUTFILE`, `SLEEP`, `BENCHMARK`, truy cập `mysql.*`) bị từ chối với mã `SQL_FORBIDDEN_STATEMENT` (HTTP 400).
- Đảm bảo người dùng không thể truy vấn trực tiếp `INFORMATION_SCHEMA` ngoài logic hệ thống của DDL judge.

## 2. Kiểm tra 3 Chế độ Chấm (DQL / DML / DDL)
- Kiểm thử cả trường hợp `Accepted` và `Wrong Answer` đối với 3 bài mẫu:
  - `sql_demo_003` (`dql`): kiểm tra `check_order: true`, `strict_column_names: true`, và `row_diffs`.
  - `sql_demo_008` (`dml`): kiểm tra so sánh snapshot bảng `employees` giữa `user_sql` và `reference_sql`.
  - `sql_demo_012` (`ddl`): kiểm tra `INFORMATION_SCHEMA` và các truy vấn `valid_inserts` / `invalid_inserts_must_fail`.

## 3. Xác nhận Dọn dẹp Schema Tạm (`sbx_%`)
- Sau khi chạy bộ test tích hợp (kể cả kịch bản lỗi cú pháp `SQL_SYNTAX_ERROR` và quá thời gian `SQL_EXECUTION_TIMEOUT` 3.000 ms), chạy truy vấn kiểm tra trên `sandboxPool`:
  `SHOW DATABASES LIKE 'sbx_%';`
- Kết quả bắt buộc phải rỗng (`0` schema tồn đọng).
