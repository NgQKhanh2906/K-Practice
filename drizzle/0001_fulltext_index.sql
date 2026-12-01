-- Migration 0001: Bo sung FULLTEXT INDEX cho Hybrid Search RAG tieng Viet
-- Luu y: drizzle-orm/mysql-core 0.45.4 chua ho tro cu phap FULLTEXT INDEX trong schema builder.
-- Tep nay bo sung chi muc idx_chunks_content_ft tren cot document_chunks(content) mot cach idempotent.
--
-- Lenh SQL goc tu docs/database.md:
-- ALTER TABLE document_chunks ADD FULLTEXT INDEX idx_chunks_content_ft (content);

SET @idx_exists := (
  SELECT COUNT(*)
  FROM `INFORMATION_SCHEMA`.`STATISTICS`
  WHERE `TABLE_SCHEMA` = DATABASE()
    AND `TABLE_NAME` = 'document_chunks'
    AND `INDEX_NAME` = 'idx_chunks_content_ft'
);

SET @ddl_stmt := IF(
  @idx_exists = 0,
  'ALTER TABLE `document_chunks` ADD FULLTEXT INDEX `idx_chunks_content_ft` (`content`)',
  'SELECT ''idx_chunks_content_ft already exists'' AS status'
);

PREPARE stmt_ft FROM @ddl_stmt;
EXECUTE stmt_ft;
DEALLOCATE PREPARE stmt_ft;
