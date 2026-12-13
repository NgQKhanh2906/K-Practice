-- ============================================================================
-- K-Practice: Khoi tao MySQL 8.0 Local (MySQL Workbench 8.0)
-- Muc dich:
--   1. Tao database nghiep vu kpractice_app (utf8mb4_unicode_ci)
--   2. Tao tai khoan sandbox 'kpractice_sandbox'@'localhost' chi co quyen tren sbx_%.*
--   3. Cung cap truy van kiem chung bang va chi muc FULLTEXT sau khi chay db:push / db:seed
-- ============================================================================

-- 1. Tao co so du lieu chinh cho ung dung (tuong thich TiDB Cloud Starter Free)
CREATE DATABASE IF NOT EXISTS kpractice_app
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

-- 2. Tao tai khoan Sandbox tach biet cho SQL Judge (chi thao tac tren schema sbx_%)
-- Luu y: Doi mat khau 'sandbox_local_pass' neu can va cap nhat tuong ung trong .env.local
CREATE USER IF NOT EXISTS 'kpractice_sandbox'@'localhost'
  IDENTIFIED BY 'sandbox_local_pass';

GRANT SELECT, INSERT, UPDATE, DELETE, CREATE, ALTER, DROP, INDEX, REFERENCES ON sbx\_%.* TO 'kpractice_sandbox'@'localhost';

-- Tuy chon neu client ket noi qua 127.0.0.1 thay vi localhost:
-- CREATE USER IF NOT EXISTS 'kpractice_sandbox'@'127.0.0.1' IDENTIFIED BY 'sandbox_local_pass';
-- GRANT SELECT, INSERT, UPDATE, DELETE, CREATE, ALTER, DROP, INDEX, REFERENCES ON sbx\_%.* TO 'kpractice_sandbox'@'127.0.0.1';

FLUSH PRIVILEGES;

-- ============================================================================
-- 3. Truy van kiem chung (chay sau khi chay: npm run db:push && npm run db:seed)
-- ============================================================================
USE kpractice_app;

SHOW TABLES;
SHOW INDEX FROM document_chunks;
SHOW DATABASES LIKE 'sbx_%';
