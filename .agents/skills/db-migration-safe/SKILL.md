---
name: db-migration-safe
description: Quy trình thay đổi schema Drizzle MySQL 8.0 và kiểm thử migration an toàn trên MySQL Local trước khi áp dụng lên TiDB Cloud Starter Free.
---

# Quy trình Migration An toàn MySQL 8.0 (`db-migration-safe`)

Sử dụng skill này mỗi khi chỉnh sửa `src/lib/db/schema.ts` hoặc thêm bảng/chỉ mục mới.

## 1. Kiểm tra tương thích MySQL 8.0 & TiDB Cloud
- Đảm bảo mọi bảng dùng `mysqlTable` từ `drizzle-orm/mysql-core` với khóa chính `varchar("id", { length: 36 })`.
- Kiểm tra không dùng các tính năng không tương thích TiDB Cloud Starter (như Stored Procedure phức tạp hoặc Trigger trong App DB).
- Kiểm tra `FULLTEXT INDEX` trên `document_chunks.content` và các `uniqueIndex` / `index` theo đúng `docs/database.md`.
- Không trộn lẫn cấu hình của `appDb` (`DATABASE_URL`) với `sandboxPool` (`SANDBOX_DATABASE_URL`).

## 2. Quy trình thực thi
1. Chạy `npm run typecheck` để đảm bảo kiểu dữ liệu TypeScript và các type xuất từ `src/lib/db/schema.ts` không bị gãy.
2. Kiểm tra diff trước khi đẩy bằng `npx drizzle-kit generate` (nếu cần lưu file SQL migration vào `drizzle/`) hoặc `npx drizzle-kit push` lên MySQL 8.0 Local.
3. Không bao giờ chạy lệnh xóa bảng/drop dữ liệu trực tiếp trên DB Production khi chưa sao lưu bằng `GET /api/anki/backup`.
4. Sau `drizzle-kit push`, chạy `npm run db:seed` (idempotent) và kiểm tra `GET /api/health` trả `HTTP 200` với `app_db: "connected"`.
5. Xác minh lại chỉ mục trong MySQL Workbench 8.0 (`SHOW INDEX FROM document_chunks;`, `SHOW INDEX FROM study_items;`).
