import fs from "node:fs/promises";
import path from "node:path";
import { embedMany } from "ai";
import { and, eq, notInArray, sql } from "drizzle-orm";
import type { RowDataPacket } from "mysql2";
import type mysql from "mysql2/promise";
import {
  getGeminiModels,
  resolveGeminiKeyChain,
  runWithGeminiRotation,
} from "@/lib/ai/key-manager";
import { appDb, appPool } from "@/lib/db";
import {
  documentChunks,
  documents,
  studyItems,
  subjects,
  users,
  type EssayContent,
} from "@/lib/db/schema";
import {
  buildFallbackEssayChecklist,
  COMPILED_DIR_NAME,
  deterministicUuid,
  slugifySubjectName,
  type CompiledDocumentArtifact,
  type SubjectCompiledManifest,
} from "@/lib/materials/compiled-types";
import {
  deduplicateStudyItems,
  type DedupCandidate,
} from "@/lib/dedup/study-item-dedup";
import { filterUsableGeminiKeys } from "@/lib/rag/hybrid-search";
import {
  buildSubjectSlug,
  computeDaysLeft,
  deriveDepartmentPrefix,
  getTodayHcmDateString,
} from "@/lib/subjects/helpers";

export const SYSTEM_CATALOG_USER_ID = "user_system_catalog";

const BATCH_INSERT_SIZE = 100;

const globalForCatalogBootstrap = globalThis as unknown as {
  __kpracticeSharedCatalogReadyPromise?: Promise<void>;
};

function isDuplicateSchemaError(error: unknown, depth = 0): boolean {
  if (!error || typeof error !== "object" || depth > 3) return false;
  const code = (error as { errno?: number; code?: string }).errno;
  const sqlCode = (error as { code?: string }).code;
  if (
    code === 1060 ||
    code === 1061 ||
    code === 1050 ||
    sqlCode === "ER_DUP_FIELDNAME" ||
    sqlCode === "ER_DUP_KEYNAME" ||
    sqlCode === "ER_TABLE_EXISTS_ERROR"
  ) {
    return true;
  }
  const cause = (error as { cause?: unknown }).cause;
  return cause ? isDuplicateSchemaError(cause, depth + 1) : false;
}

/**
 * Đảm bảo các cột `is_system`, chỉ mục dùng chung và bảng `user_subject_settings`
 * tồn tại trên cả MySQL 8.0 Local và TiDB Cloud trước khi truy vấn Shared Catalog.
 */
export async function ensureSharedCatalogSchema(
  pool: mysql.Pool = appPool
): Promise<void> {
  const [columnRowsResult, indexRowsResult] = await Promise.all([
    pool.query<RowDataPacket[]>(
      `SELECT TABLE_NAME, COLUMN_NAME
       FROM INFORMATION_SCHEMA.COLUMNS
       WHERE TABLE_SCHEMA = DATABASE()
         AND (
           (TABLE_NAME IN ('subjects', 'documents', 'document_chunks', 'study_items') AND COLUMN_NAME = 'is_system')
           OR (TABLE_NAME = 'subjects' AND COLUMN_NAME IN ('slug', 'department_prefix'))
           OR (TABLE_NAME = 'users' AND COLUMN_NAME IN ('feynman_gate_enabled', 'class_code', 'leaderboard_opt_in'))
           OR (TABLE_NAME = 'fsrs_cards' AND COLUMN_NAME = 'learning_steps')
         )`
    ),
    pool.query<RowDataPacket[]>(
      `SELECT TABLE_NAME, INDEX_NAME
       FROM INFORMATION_SCHEMA.STATISTICS
       WHERE TABLE_SCHEMA = DATABASE()
         AND (
           (TABLE_NAME = 'users' AND INDEX_NAME = 'idx_users_mcp_token_hash')
           OR (TABLE_NAME = 'sessions' AND INDEX_NAME = 'idx_sessions_user_id')
           OR (TABLE_NAME = 'accounts' AND INDEX_NAME = 'idx_accounts_user_provider')
           OR (TABLE_NAME = 'verifications' AND INDEX_NAME = 'idx_verifications_identifier')
           OR (TABLE_NAME = 'subjects' AND INDEX_NAME IN ('idx_subjects_user_system', 'idx_subjects_system', 'idx_subjects_slug'))
           OR (TABLE_NAME = 'documents' AND INDEX_NAME = 'idx_docs_system_subject')
           OR (TABLE_NAME = 'document_chunks' AND INDEX_NAME IN ('idx_chunks_system_subject', 'idx_chunks_content_ft'))
           OR (TABLE_NAME = 'study_items' AND INDEX_NAME IN ('idx_items_system_subject_type', 'idx_items_system_type_verified_created', 'idx_items_user_type_verified_created'))
           OR (TABLE_NAME = 'fsrs_cards' AND INDEX_NAME IN ('idx_fsrs_user_due_at', 'idx_fsrs_study_item_id'))
           OR (TABLE_NAME = 'review_logs' AND INDEX_NAME = 'idx_logs_user_reviewed_at')
           OR (TABLE_NAME = 'exam_attempts' AND INDEX_NAME IN ('idx_attempts_user_started', 'idx_attempts_user_mode_started'))
         )`
    ),
  ]);

  const existingColumns = new Set(
    columnRowsResult[0].map(
      (row) => `${String(row.TABLE_NAME)}:${String(row.COLUMN_NAME)}`
    )
  );
  for (const tableName of [
    "subjects",
    "documents",
    "document_chunks",
    "study_items",
  ] as const) {
    if (existingColumns.has(`${tableName}:is_system`)) continue;
    try {
      await pool.query(
        `ALTER TABLE \`${tableName}\` ADD COLUMN \`is_system\` tinyint(1) NOT NULL DEFAULT 0`
      );
    } catch (error) {
      if (!isDuplicateSchemaError(error)) {
        throw error;
      }
    }
  }

  if (!existingColumns.has("users:feynman_gate_enabled")) {
    try {
      await pool.query(
        "ALTER TABLE `users` ADD COLUMN `feynman_gate_enabled` tinyint(1) NOT NULL DEFAULT 0"
      );
    } catch (error) {
      if (!isDuplicateSchemaError(error)) {
        throw error;
      }
    }
  }

  if (!existingColumns.has("users:class_code")) {
    try {
      await pool.query(
        "ALTER TABLE `users` ADD COLUMN `class_code` varchar(24) NULL"
      );
    } catch (error) {
      if (!isDuplicateSchemaError(error)) {
        throw error;
      }
    }
  }

  if (!existingColumns.has("users:leaderboard_opt_in")) {
    try {
      await pool.query(
        "ALTER TABLE `users` ADD COLUMN `leaderboard_opt_in` tinyint(1) NOT NULL DEFAULT 0"
      );
    } catch (error) {
      if (!isDuplicateSchemaError(error)) {
        throw error;
      }
    }
  }

  if (!existingColumns.has("subjects:slug")) {
    try {
      await pool.query(
        "ALTER TABLE `subjects` ADD COLUMN `slug` varchar(120) NULL"
      );
    } catch (error) {
      if (!isDuplicateSchemaError(error)) {
        throw error;
      }
    }
  }

  if (!existingColumns.has("subjects:department_prefix")) {
    try {
      await pool.query(
        "ALTER TABLE `subjects` ADD COLUMN `department_prefix` varchar(16) NULL"
      );
    } catch (error) {
      if (!isDuplicateSchemaError(error)) {
        throw error;
      }
    }
  }

  if (!existingColumns.has("fsrs_cards:learning_steps")) {
    try {
      await pool.query(
        "ALTER TABLE `fsrs_cards` ADD COLUMN `learning_steps` TINYINT UNSIGNED NOT NULL DEFAULT 0"
      );
    } catch (error) {
      if (!isDuplicateSchemaError(error)) {
        throw error;
      }
    }
  }

  await pool.query(`
    CREATE TABLE IF NOT EXISTS \`user_subject_settings\` (
      \`id\` varchar(36) NOT NULL,
      \`user_id\` varchar(36) NOT NULL,
      \`subject_id\` varchar(36) NOT NULL,
      \`exam_date\` date NOT NULL,
      \`buffer_days\` tinyint unsigned NOT NULL DEFAULT 2,
      \`severity_weight\` decimal(3,2) NOT NULL DEFAULT '1.00',
      \`daily_unit_minutes\` tinyint unsigned NOT NULL DEFAULT 3,
      \`target_retention\` decimal(3,2) NOT NULL DEFAULT '0.90',
      \`mastery_score\` decimal(4,3) NOT NULL DEFAULT '0.000',
      \`color\` varchar(7) NOT NULL DEFAULT '#2563EB',
      \`created_at\` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
      \`updated_at\` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
      PRIMARY KEY (\`id\`),
      UNIQUE KEY \`uq_user_subj_settings\` (\`user_id\`, \`subject_id\`),
      CONSTRAINT \`fk_uss_user\` FOREIGN KEY (\`user_id\`) REFERENCES \`users\` (\`id\`) ON DELETE CASCADE,
      CONSTRAINT \`fk_uss_subject\` FOREIGN KEY (\`subject_id\`) REFERENCES \`subjects\` (\`id\`) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS \`question_reports\` (
      \`id\` varchar(36) NOT NULL,
      \`user_id\` varchar(36) NOT NULL,
      \`study_item_id\` varchar(36) NOT NULL,
      \`subject_id\` varchar(36) NOT NULL,
      \`reason\` enum('wrong_answer','typo_formula','outdated','sql_test_bug','other') NOT NULL,
      \`description\` text NOT NULL,
      \`status\` enum('open','reviewing','resolved','dismissed') NOT NULL DEFAULT 'open',
      \`created_at\` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
      \`resolved_at\` datetime(3) NULL,
      PRIMARY KEY (\`id\`),
      INDEX \`idx_qreports_item_status\` (\`study_item_id\`, \`status\`),
      INDEX \`idx_qreports_user_created\` (\`user_id\`, \`created_at\`),
      CONSTRAINT \`fk_qreports_user\` FOREIGN KEY (\`user_id\`) REFERENCES \`users\` (\`id\`) ON DELETE CASCADE,
      CONSTRAINT \`fk_qreports_item\` FOREIGN KEY (\`study_item_id\`) REFERENCES \`study_items\` (\`id\`) ON DELETE CASCADE,
      CONSTRAINT \`fk_qreports_subject\` FOREIGN KEY (\`subject_id\`) REFERENCES \`subjects\` (\`id\`) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS \`mock_contests\` (
      \`id\` varchar(36) NOT NULL,
      \`creator_user_id\` varchar(36) NOT NULL,
      \`subject_id\` varchar(36) NOT NULL,
      \`title\` varchar(160) NOT NULL,
      \`share_code\` varchar(16) NOT NULL,
      \`item_ids\` json NOT NULL,
      \`duration_mins\` int unsigned NOT NULL DEFAULT 45,
      \`shuffle_options\` tinyint(1) NOT NULL DEFAULT 1,
      \`starts_at\` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
      \`ends_at\` datetime(3) NULL,
      \`is_public\` tinyint(1) NOT NULL DEFAULT 1,
      \`created_at\` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
      PRIMARY KEY (\`id\`),
      UNIQUE KEY \`mock_contests_share_code_unique\` (\`share_code\`),
      INDEX \`idx_contests_subject_created\` (\`subject_id\`, \`created_at\`),
      INDEX \`idx_contests_creator\` (\`creator_user_id\`, \`created_at\`),
      CONSTRAINT \`fk_contests_creator\` FOREIGN KEY (\`creator_user_id\`) REFERENCES \`users\` (\`id\`) ON DELETE CASCADE,
      CONSTRAINT \`fk_contests_subject\` FOREIGN KEY (\`subject_id\`) REFERENCES \`subjects\` (\`id\`) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS \`mock_contest_entries\` (
      \`id\` varchar(36) NOT NULL,
      \`contest_id\` varchar(36) NOT NULL,
      \`user_id\` varchar(36) NOT NULL,
      \`exam_attempt_id\` varchar(36) NOT NULL,
      \`score\` decimal(5,2) NOT NULL DEFAULT '0.00',
      \`correct_count\` int unsigned NOT NULL DEFAULT 0,
      \`total_count\` int unsigned NOT NULL DEFAULT 0,
      \`time_spent_sec\` int unsigned NOT NULL DEFAULT 0,
      \`submitted_at\` datetime(3) NULL,
      \`created_at\` datetime(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
      PRIMARY KEY (\`id\`),
      UNIQUE KEY \`uq_contest_user\` (\`contest_id\`, \`user_id\`),
      INDEX \`idx_contest_entries_rank\` (\`contest_id\`, \`score\`, \`time_spent_sec\`),
      CONSTRAINT \`fk_contest_entries_contest\` FOREIGN KEY (\`contest_id\`) REFERENCES \`mock_contests\` (\`id\`) ON DELETE CASCADE,
      CONSTRAINT \`fk_contest_entries_user\` FOREIGN KEY (\`user_id\`) REFERENCES \`users\` (\`id\`) ON DELETE CASCADE,
      CONSTRAINT \`fk_contest_entries_attempt\` FOREIGN KEY (\`exam_attempt_id\`) REFERENCES \`exam_attempts\` (\`id\`) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  const existingIndexSet = new Set(
    indexRowsResult[0].map(
      (row) => `${String(row.TABLE_NAME)}:${String(row.INDEX_NAME)}`
    )
  );
  const indexDefinitions: Array<{
    table: string;
    name: string;
    sql: string;
    ignoreErrors?: boolean;
  }> = [
    {
      table: "users",
      name: "idx_users_mcp_token_hash",
      sql: "CREATE INDEX `idx_users_mcp_token_hash` ON `users` (`mcp_token_hash`)",
    },
    {
      table: "sessions",
      name: "idx_sessions_user_id",
      sql: "CREATE INDEX `idx_sessions_user_id` ON `sessions` (`user_id`)",
    },
    {
      table: "accounts",
      name: "idx_accounts_user_provider",
      sql: "CREATE INDEX `idx_accounts_user_provider` ON `accounts` (`user_id`, `provider_id`)",
    },
    {
      table: "verifications",
      name: "idx_verifications_identifier",
      sql: "CREATE INDEX `idx_verifications_identifier` ON `verifications` (`identifier`)",
    },
    {
      table: "subjects",
      name: "idx_subjects_user_system",
      sql: "CREATE INDEX `idx_subjects_user_system` ON `subjects` (`user_id`, `is_system`)",
    },
    {
      table: "subjects",
      name: "idx_subjects_system",
      sql: "CREATE INDEX `idx_subjects_system` ON `subjects` (`is_system`)",
    },
    {
      table: "subjects",
      name: "idx_subjects_slug",
      sql: "CREATE INDEX `idx_subjects_slug` ON `subjects` (`slug`)",
    },
    {
      table: "documents",
      name: "idx_docs_system_subject",
      sql: "CREATE INDEX `idx_docs_system_subject` ON `documents` (`is_system`, `subject_id`)",
    },
    {
      table: "document_chunks",
      name: "idx_chunks_system_subject",
      sql: "CREATE INDEX `idx_chunks_system_subject` ON `document_chunks` (`is_system`, `subject_id`)",
    },
    {
      table: "study_items",
      name: "idx_items_system_subject_type",
      sql: "CREATE INDEX `idx_items_system_subject_type` ON `study_items` (`is_system`, `subject_id`, `item_type`, `is_verified`)",
    },
    {
      table: "study_items",
      name: "idx_items_system_type_verified_created",
      sql: "CREATE INDEX `idx_items_system_type_verified_created` ON `study_items` (`is_system`, `item_type`, `is_verified`, `created_at`)",
    },
    {
      table: "study_items",
      name: "idx_items_user_type_verified_created",
      sql: "CREATE INDEX `idx_items_user_type_verified_created` ON `study_items` (`user_id`, `item_type`, `is_verified`, `created_at`)",
    },
    {
      table: "fsrs_cards",
      name: "idx_fsrs_user_due_at",
      sql: "CREATE INDEX `idx_fsrs_user_due_at` ON `fsrs_cards` (`user_id`, `due`)",
    },
    {
      table: "fsrs_cards",
      name: "idx_fsrs_study_item_id",
      sql: "CREATE INDEX `idx_fsrs_study_item_id` ON `fsrs_cards` (`study_item_id`)",
    },
    {
      table: "review_logs",
      name: "idx_logs_user_reviewed_at",
      sql: "CREATE INDEX `idx_logs_user_reviewed_at` ON `review_logs` (`user_id`, `reviewed_at`)",
    },
    {
      table: "exam_attempts",
      name: "idx_attempts_user_started",
      sql: "CREATE INDEX `idx_attempts_user_started` ON `exam_attempts` (`user_id`, `started_at`)",
    },
    {
      table: "exam_attempts",
      name: "idx_attempts_user_mode_started",
      sql: "CREATE INDEX `idx_attempts_user_mode_started` ON `exam_attempts` (`user_id`, `mode`, `started_at`)",
    },
    {
      table: "document_chunks",
      name: "idx_chunks_content_ft",
      sql: "ALTER TABLE `document_chunks` ADD FULLTEXT INDEX `idx_chunks_content_ft` (`content`)",
      ignoreErrors: true,
    },
  ];
  for (const idx of indexDefinitions) {
    if (existingIndexSet.has(`${idx.table}:${idx.name}`)) continue;
    try {
      await pool.query(idx.sql);
    } catch (error) {
      if (isDuplicateSchemaError(error)) continue;
      const msg = error instanceof Error ? error.message : String(error);
      if (idx.ignoreErrors) {
        console.warn(`[CATALOG_SCHEMA_WARN] Bo qua chi muc ${idx.name}: ${msg}`);
      } else {
        console.error(
          `[CATALOG_SCHEMA_ERROR] Khong the tao chi muc ${idx.name}: ${msg}`
        );
      }
      continue;
    }
  }
}

export async function ensureSystemCatalogOwnerUser(): Promise<void> {
  await appDb
    .insert(users)
    .values({
      id: SYSTEM_CATALOG_USER_ID,
      name: "Kho Học liệu Hệ thống",
      email: "system-catalog@kpractice.local",
      emailVerified: true,
      dailyBudgetMins: 240,
    })
    .onDuplicateKeyUpdate({
      set: {
        name: "Kho Học liệu Hệ thống",
      },
    });
}

export interface UpsertCompiledCatalogOptions {
  materialsRoot?: string;
  subjectFilter?: string;
  skipEmbeddings?: boolean;
}

export interface UpsertCompiledCatalogSummary {
  subjectsUpserted: number;
  docsUpserted: number;
  chunksUpserted: number;
  itemsUpserted: number;
  duplicatesSkipped: number;
}

async function readCompiledSubjectManifests(
  compiledRoot: string
): Promise<Array<{ dirName: string; manifest: SubjectCompiledManifest }>> {
  let entries: Array<import("node:fs").Dirent> = [];
  try {
    entries = await fs.readdir(/*turbopackIgnore: true*/ compiledRoot, {
      withFileTypes: true,
    });
  } catch {
    return [];
  }

  const results: Array<{ dirName: string; manifest: SubjectCompiledManifest }> = [];
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const manifestPath = path.join(
      /*turbopackIgnore: true*/ compiledRoot,
      entry.name,
      "manifest.json"
    );
    try {
      const raw = await fs.readFile(
        /*turbopackIgnore: true*/ manifestPath,
        "utf8"
      );
      results.push({
        dirName: entry.name,
        manifest: JSON.parse(raw) as SubjectCompiledManifest,
      });
    } catch {
      continue;
    }
  }
  return results;
}

/**
 * Nạp toàn bộ dữ liệu biên dịch sẵn trong `materials/.compiled/` vào database theo lô
 * (`BATCH_INSERT_SIZE = 100`) để chạy nhanh và tương thích cả MySQL 8.0 và TiDB Cloud.
 */
export async function upsertCompiledCatalogFromDisk(
  options: UpsertCompiledCatalogOptions = {}
): Promise<UpsertCompiledCatalogSummary> {
  await ensureSystemCatalogOwnerUser();

  const materialsRoot = path.resolve(
    /*turbopackIgnore: true*/ options.materialsRoot ?? "materials"
  );
  const compiledRoot = path.join(
    /*turbopackIgnore: true*/ materialsRoot,
    COMPILED_DIR_NAME
  );
  const manifests = await readCompiledSubjectManifests(compiledRoot);
  if (manifests.length === 0) {
    return {
      subjectsUpserted: 0,
      docsUpserted: 0,
      chunksUpserted: 0,
      itemsUpserted: 0,
      duplicatesSkipped: 0,
    };
  }

  const keyChain = options.skipEmbeddings
    ? []
    : filterUsableGeminiKeys(resolveGeminiKeyChain({ purpose: "ocr_rag" }));

  const todayStr = getTodayHcmDateString();
  let subjectsUpserted = 0;
  let docsUpserted = 0;
  let chunksUpserted = 0;
  let itemsUpserted = 0;
  let duplicatesSkipped = 0;

  for (const { dirName, manifest } of manifests) {
    if (
      options.subjectFilter &&
      manifest.subject_name.toLowerCase() !== options.subjectFilter.toLowerCase() &&
      slugifySubjectName(manifest.subject_name) !==
        options.subjectFilter.toLowerCase()
    ) {
      continue;
    }

    const subjectId = deterministicUuid(`subject:${manifest.subject_slug}`);
    const daysLeft = computeDaysLeft(manifest.config.exam_date, todayStr);
    const targetRetention = daysLeft <= 14 ? "0.95" : "0.90";
    const resolvedSlug =
      manifest.subject_slug || buildSubjectSlug(manifest.subject_name, subjectId);
    const resolvedPrefix = deriveDepartmentPrefix(
      manifest.config.code,
      manifest.subject_name
    );
    const now = new Date();

    await appDb
      .insert(subjects)
      .values({
        id: subjectId,
        userId: SYSTEM_CATALOG_USER_ID,
        isSystem: true,
        name: manifest.subject_name,
        code: manifest.config.code,
        slug: resolvedSlug,
        departmentPrefix: resolvedPrefix,
        examDate: manifest.config.exam_date,
        bufferDays: manifest.config.buffer_days,
        severityWeight: manifest.config.severity_weight.toFixed(2),
        dailyUnitMinutes: manifest.config.daily_unit_minutes,
        targetRetention,
        masteryScore: "0.000",
        color: manifest.config.color,
        createdAt: now,
        updatedAt: now,
      })
      .onDuplicateKeyUpdate({
        set: {
          isSystem: true,
          slug: resolvedSlug,
          departmentPrefix: resolvedPrefix,
          name: manifest.subject_name,
          code: manifest.config.code,
          examDate: manifest.config.exam_date,
          bufferDays: manifest.config.buffer_days,
          severityWeight: manifest.config.severity_weight.toFixed(2),
          dailyUnitMinutes: manifest.config.daily_unit_minutes,
          targetRetention,
          color: manifest.config.color,
          updatedAt: now,
        },
      });
    subjectsUpserted += 1;

    interface StagedSubjectItemMeta {
      docId: string;
      topicTag: string;
      taxonomyTag: typeof studyItems.$inferInsert.taxonomyTag;
      difficultyLevel: number;
      confidenceScore: number;
      sourceChunkIds: Array<{ chunk_id: string; page_number: number }> | null;
    }
    const stagedSubjectCandidates: Array<DedupCandidate<StagedSubjectItemMeta>> =
      [];

    for (const [relPath, fileEntry] of Object.entries(manifest.files)) {
      const artifactPath = path.join(
        /*turbopackIgnore: true*/ compiledRoot,
        dirName,
        fileEntry.artifact_file
      );
      const artifact = JSON.parse(
        await fs.readFile(/*turbopackIgnore: true*/ artifactPath, "utf8")
      ) as CompiledDocumentArtifact;

      const docId = deterministicUuid(`doc:${manifest.subject_slug}:${relPath}`);

      await appDb
        .insert(documents)
        .values({
          id: docId,
          userId: SYSTEM_CATALOG_USER_ID,
          subjectId,
          isSystem: true,
          title: artifact.title,
          sourceType: artifact.source_type,
          storageKey: null,
          externalId: null,
          contentHash: artifact.content_hash,
          parseStatus: "completed",
          totalPages: artifact.total_pages,
          processedPages: artifact.total_pages,
          rawMarkdown: artifact.raw_markdown || null,
          errorMessage: null,
          createdAt: now,
          updatedAt: now,
        })
        .onDuplicateKeyUpdate({
          set: {
            isSystem: true,
            title: artifact.title,
            sourceType: artifact.source_type,
            contentHash: artifact.content_hash,
            parseStatus: "completed",
            totalPages: artifact.total_pages,
            processedPages: artifact.total_pages,
            rawMarkdown: artifact.raw_markdown || null,
            errorMessage: null,
            updatedAt: now,
          },
        });
      docsUpserted += 1;

      const missingIndices = artifact.chunks
        .map((c, idx) =>
          !Array.isArray(c.embedding) || c.embedding.length === 0 ? idx : -1
        )
        .filter((idx) => idx >= 0);

      if (missingIndices.length > 0 && keyChain.length > 0) {
        try {
          const values = missingIndices.map((idx) => artifact.chunks[idx].content);
          const embedRes = await runWithGeminiRotation(
            keyChain,
            async (apiKey) => {
              const models = getGeminiModels(apiKey);
              return embedMany({
                model: models.embedding,
                values,
              });
            },
            { backoffMs: [1000] }
          );
          if (embedRes.embeddings.length === missingIndices.length) {
            missingIndices.forEach((chunkIdx, pos) => {
              artifact.chunks[chunkIdx].embedding = embedRes.embeddings[pos];
            });
            await fs.writeFile(
              artifactPath,
              JSON.stringify(artifact, null, 2),
              "utf8"
            );
          }
        } catch (embedErr) {
          console.warn(
            `[SYNC_WARN] Khong tao duoc embedding cho ${relPath} (se dung FULLTEXT fallback): ${
              embedErr instanceof Error ? embedErr.message : String(embedErr)
            }`
          );
        }
      }

      await appDb
        .delete(documentChunks)
        .where(eq(documentChunks.documentId, docId));

      const pageToChunkId = new Map<number, string>();
      if (artifact.chunks.length > 0) {
        const chunkRows = artifact.chunks.map((chunk) => {
          const chunkId = deterministicUuid(
            `chunk:${manifest.subject_slug}:${relPath}:${chunk.chunk_index}`
          );
          if (!pageToChunkId.has(chunk.page_number)) {
            pageToChunkId.set(chunk.page_number, chunkId);
          }
          return {
            id: chunkId,
            documentId: docId,
            subjectId,
            userId: SYSTEM_CATALOG_USER_ID,
            isSystem: true,
            chunkIndex: chunk.chunk_index,
            pageNumber: chunk.page_number,
            headingPath: chunk.heading_path,
            content: chunk.content,
            embedding: chunk.embedding ?? null,
            tokenCount: chunk.token_count,
            createdAt: now,
          };
        });

        for (let i = 0; i < chunkRows.length; i += BATCH_INSERT_SIZE) {
          await appDb
            .insert(documentChunks)
            .values(chunkRows.slice(i, i + BATCH_INSERT_SIZE));
        }
        chunksUpserted += chunkRows.length;
      }

      const firstChunkId =
        artifact.chunks.length > 0
          ? deterministicUuid(
              `chunk:${manifest.subject_slug}:${relPath}:${artifact.chunks[0].chunk_index}`
            )
          : null;

      if (artifact.items.length > 0) {
        for (const item of artifact.items) {
          const itemId = deterministicUuid(`item:${item.external_key}`);
          const matchedChunkId =
            (item.source_page ? pageToChunkId.get(item.source_page) : null) ??
            firstChunkId;
          const sourceChunkIds = matchedChunkId
            ? [
                {
                  chunk_id: matchedChunkId,
                  page_number: item.source_page ?? 1,
                },
              ]
            : null;

          let finalContent = item.content_json;
          if (item.item_type === "essay") {
            const essay = item.content_json as EssayContent;
            if (
              !Array.isArray(essay.rubric_checklist) ||
              essay.rubric_checklist.length === 0
            ) {
              finalContent = {
                ...essay,
                rubric_checklist: buildFallbackEssayChecklist(
                  essay.model_answer_markdown,
                  matchedChunkId,
                  item.source_page ?? 1
                ),
              };
            }
          }

          stagedSubjectCandidates.push({
            id: itemId,
            itemType: item.item_type,
            contentJson: finalContent,
            isVerified: true,
            isSystem: true,
            confidenceScore: item.confidence_score,
            meta: {
              docId,
              topicTag: item.topic_tag,
              taxonomyTag: item.taxonomy_tag,
              difficultyLevel: item.difficulty_level,
              confidenceScore: item.confidence_score,
              sourceChunkIds,
            },
          });
        }
      }
    }

    // Lọc trùng toàn diện xuyên suốt mọi tài liệu trong cùng một môn học trước khi ghi DB
    const dedupResult = deduplicateStudyItems(stagedSubjectCandidates);
    duplicatesSkipped += dedupResult.stats.removedCount;

    if (dedupResult.kept.length > 0) {
      const itemRows = dedupResult.kept.map((keptItem) => {
        const meta = keptItem.meta!;
        return {
          id: keptItem.id,
          userId: SYSTEM_CATALOG_USER_ID,
          subjectId,
          documentId: meta.docId,
          isSystem: true,
          itemType: keptItem.itemType,
          topicTag: meta.topicTag,
          taxonomyTag: meta.taxonomyTag,
          difficultyLevel: meta.difficultyLevel,
          confidenceScore: meta.confidenceScore.toFixed(2),
          contentJson: keptItem.contentJson,
          sourceChunkIds: meta.sourceChunkIds,
          isVerified: true,
          createdAt: now,
          updatedAt: now,
        };
      });

      for (let i = 0; i < itemRows.length; i += BATCH_INSERT_SIZE) {
        await appDb
          .insert(studyItems)
          .values(itemRows.slice(i, i + BATCH_INSERT_SIZE))
          .onDuplicateKeyUpdate({
            set: {
              documentId: sql`VALUES(document_id)`,
              isSystem: sql`VALUES(is_system)`,
              topicTag: sql`VALUES(topic_tag)`,
              taxonomyTag: sql`VALUES(taxonomy_tag)`,
              difficultyLevel: sql`VALUES(difficulty_level)`,
              confidenceScore: sql`VALUES(confidence_score)`,
              contentJson: sql`VALUES(content_json)`,
              sourceChunkIds: sql`VALUES(source_chunk_ids)`,
              isVerified: sql`VALUES(is_verified)`,
              updatedAt: sql`VALUES(updated_at)`,
            },
          });
      }

      const activeItemIds = itemRows.map((row) => row.id);
      await appDb
        .delete(studyItems)
        .where(
          and(
            eq(studyItems.subjectId, subjectId),
            eq(studyItems.isSystem, true),
            notInArray(studyItems.id, activeItemIds)
          )
        );

      itemsUpserted += itemRows.length;
    } else {
      await appDb
        .delete(studyItems)
        .where(
          and(
            eq(studyItems.subjectId, subjectId),
            eq(studyItems.isSystem, true)
          )
        );
    }
  }

  (
    globalThis as {
      __kpracticeFsrsProvisionedUsers?: Map<string, number>;
    }
  ).__kpracticeFsrsProvisionedUsers?.clear();

  return {
    subjectsUpserted,
    docsUpserted,
    chunksUpserted,
    itemsUpserted,
    duplicatesSkipped,
  };
}

/**
 * Khởi tạo một lần mỗi tiến trình server: vá schema Shared Catalog còn thiếu trên
 * TiDB/MySQL và tự động nạp `materials/.compiled/` nếu môn hệ thống chưa có mặt trong DB.
 */
export async function ensureSharedCatalogReady(): Promise<void> {
  if (
    process.env.NODE_ENV === "test" ||
    Boolean(process.env.VITEST) ||
    process.env.NEXT_PHASE === "phase-production-build"
  ) {
    return;
  }

  if (!globalForCatalogBootstrap.__kpracticeSharedCatalogReadyPromise) {
    globalForCatalogBootstrap.__kpracticeSharedCatalogReadyPromise = (async () => {
      await ensureSharedCatalogSchema(appPool);

      const compiledRoot = path.resolve(
        /*turbopackIgnore: true*/ process.cwd(),
        "materials",
        COMPILED_DIR_NAME
      );
      const manifests = await readCompiledSubjectManifests(compiledRoot);
      if (manifests.length === 0) {
        return;
      }

      const [existingRows, existingDocRows] = await Promise.all([
        appDb
          .select({ id: subjects.id })
          .from(subjects)
          .where(eq(subjects.isSystem, true)),
        appDb
          .select({ id: documents.id, contentHash: documents.contentHash })
          .from(documents)
          .where(eq(documents.isSystem, true)),
      ]);
      const existingIds = new Set(existingRows.map((row) => row.id));

      const hasMissingSubject = manifests.some(
        ({ manifest }) =>
          !existingIds.has(deterministicUuid(`subject:${manifest.subject_slug}`))
      );
      const existingDocHashes = new Map(
        existingDocRows.map((row) => [row.id, row.contentHash])
      );

      const hasOutdatedDocument = manifests.some(({ manifest }) =>
        Object.entries(manifest.files).some(([relPath, fileEntry]) => {
          const docId = deterministicUuid(
            `doc:${manifest.subject_slug}:${relPath}`
          );
          return existingDocHashes.get(docId) !== fileEntry.sha256;
        })
      );

      if (hasMissingSubject || hasOutdatedDocument) {
        const summary = await upsertCompiledCatalogFromDisk({
          materialsRoot: path.resolve(
            /*turbopackIgnore: true*/ process.cwd(),
            "materials"
          ),
          skipEmbeddings: true,
        });
        console.log(
          `[CATALOG_BOOTSTRAP] Auto-upserted subjects=${summary.subjectsUpserted}, documents=${summary.docsUpserted}, chunks=${summary.chunksUpserted}, study_items=${summary.itemsUpserted}`
        );
      }
    })().catch((error) => {
      globalForCatalogBootstrap.__kpracticeSharedCatalogReadyPromise = undefined;
      throw error;
    });
  }

  return globalForCatalogBootstrap.__kpracticeSharedCatalogReadyPromise;
}
