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
import { filterUsableGeminiKeys } from "@/lib/rag/hybrid-search";
import { computeDaysLeft, getTodayHcmDateString } from "@/lib/subjects/helpers";

export const SYSTEM_CATALOG_USER_ID = "user_system_catalog";

const BATCH_INSERT_SIZE = 100;

const globalForCatalogBootstrap = globalThis as unknown as {
  __kpracticeSharedCatalogReadyPromise?: Promise<void>;
};

function isDuplicateSchemaError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const code = (error as { errno?: number; code?: string }).errno;
  const sqlCode = (error as { code?: string }).code;
  return (
    code === 1060 ||
    code === 1061 ||
    code === 1050 ||
    sqlCode === "ER_DUP_FIELDNAME" ||
    sqlCode === "ER_DUP_KEYNAME" ||
    sqlCode === "ER_TABLE_EXISTS_ERROR"
  );
}

async function ensureColumnExists(
  pool: mysql.Pool,
  tableName: string,
  columnName: string,
  columnDefinitionSql: string
): Promise<void> {
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT COUNT(*) AS cnt
     FROM INFORMATION_SCHEMA.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE()
       AND TABLE_NAME = ?
       AND COLUMN_NAME = ?`,
    [tableName, columnName]
  );
  if (Number(rows[0]?.cnt ?? 0) > 0) return;

  try {
    await pool.query(
      `ALTER TABLE \`${tableName}\` ADD COLUMN \`${columnName}\` ${columnDefinitionSql}`
    );
  } catch (error) {
    if (!isDuplicateSchemaError(error)) {
      throw error;
    }
  }
}

async function ensureIndexExists(
  pool: mysql.Pool,
  tableName: string,
  indexName: string,
  createSql: string,
  ignoreErrors = false
): Promise<void> {
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT COUNT(*) AS cnt
     FROM INFORMATION_SCHEMA.STATISTICS
     WHERE TABLE_SCHEMA = DATABASE()
       AND TABLE_NAME = ?
       AND INDEX_NAME = ?`,
    [tableName, indexName]
  );
  if (Number(rows[0]?.cnt ?? 0) > 0) return;

  try {
    await pool.query(createSql);
  } catch (error) {
    if (isDuplicateSchemaError(error)) return;
    if (ignoreErrors) {
      const msg = error instanceof Error ? error.message : String(error);
      console.warn(`[CATALOG_SCHEMA_WARN] Bo qua chi muc ${indexName}: ${msg}`);
      return;
    }
    throw error;
  }
}

/**
 * Đảm bảo các cột `is_system`, chỉ mục dùng chung và bảng `user_subject_settings`
 * tồn tại trên cả MySQL 8.0 Local và TiDB Cloud trước khi truy vấn Shared Catalog.
 */
export async function ensureSharedCatalogSchema(
  pool: mysql.Pool = appPool
): Promise<void> {
  await ensureColumnExists(
    pool,
    "subjects",
    "is_system",
    "tinyint(1) NOT NULL DEFAULT 0"
  );
  await ensureColumnExists(
    pool,
    "documents",
    "is_system",
    "tinyint(1) NOT NULL DEFAULT 0"
  );
  await ensureColumnExists(
    pool,
    "document_chunks",
    "is_system",
    "tinyint(1) NOT NULL DEFAULT 0"
  );
  await ensureColumnExists(
    pool,
    "study_items",
    "is_system",
    "tinyint(1) NOT NULL DEFAULT 0"
  );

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

  await ensureIndexExists(
    pool,
    "subjects",
    "idx_subjects_user_system",
    "CREATE INDEX `idx_subjects_user_system` ON `subjects` (`user_id`, `is_system`)"
  );
  await ensureIndexExists(
    pool,
    "documents",
    "idx_docs_system_subject",
    "CREATE INDEX `idx_docs_system_subject` ON `documents` (`is_system`, `subject_id`)"
  );
  await ensureIndexExists(
    pool,
    "document_chunks",
    "idx_chunks_system_subject",
    "CREATE INDEX `idx_chunks_system_subject` ON `document_chunks` (`is_system`, `subject_id`)"
  );
  await ensureIndexExists(
    pool,
    "study_items",
    "idx_items_system_subject_type",
    "CREATE INDEX `idx_items_system_subject_type` ON `study_items` (`is_system`, `subject_id`, `item_type`, `is_verified`)"
  );
  await ensureIndexExists(
    pool,
    "document_chunks",
    "idx_chunks_content_ft",
    "ALTER TABLE `document_chunks` ADD FULLTEXT INDEX `idx_chunks_content_ft` (`content`)",
    true
  );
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
    const now = new Date();

    await appDb
      .insert(subjects)
      .values({
        id: subjectId,
        userId: SYSTEM_CATALOG_USER_ID,
        isSystem: true,
        name: manifest.subject_name,
        code: manifest.config.code,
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
        const itemRows = artifact.items.map((item) => {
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

          return {
            id: itemId,
            userId: SYSTEM_CATALOG_USER_ID,
            subjectId,
            documentId: docId,
            isSystem: true,
            itemType: item.item_type,
            topicTag: item.topic_tag,
            taxonomyTag: item.taxonomy_tag,
            difficultyLevel: item.difficulty_level,
            confidenceScore: item.confidence_score.toFixed(2),
            contentJson: finalContent,
            sourceChunkIds,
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
              eq(studyItems.documentId, docId),
              eq(studyItems.isSystem, true),
              notInArray(studyItems.id, activeItemIds)
            )
          );

        itemsUpserted += itemRows.length;
      } else {
        await appDb
          .delete(studyItems)
          .where(
            and(eq(studyItems.documentId, docId), eq(studyItems.isSystem, true))
          );
      }
    }
  }

  return {
    subjectsUpserted,
    docsUpserted,
    chunksUpserted,
    itemsUpserted,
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

      const existingRows = await appDb
        .select({ id: subjects.id })
        .from(subjects)
        .where(eq(subjects.isSystem, true));
      const existingIds = new Set(existingRows.map((row) => row.id));

      const hasMissingSubject = manifests.some(
        ({ manifest }) =>
          !existingIds.has(deterministicUuid(`subject:${manifest.subject_slug}`))
      );

      const existingDocRows = await appDb
        .select({ id: documents.id, contentHash: documents.contentHash })
        .from(documents)
        .where(eq(documents.isSystem, true));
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
