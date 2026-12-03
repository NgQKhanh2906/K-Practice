import fs from "node:fs/promises";
import path from "node:path";
import dotenv from "dotenv";
import { embedMany } from "ai";
import { eq } from "drizzle-orm";
import type { RowDataPacket } from "mysql2";
import type mysql from "mysql2/promise";

interface CliOptions {
  compileOnly: boolean;
  upsertOnly: boolean;
  force: boolean;
  useAi: boolean;
  skipEmbeddings: boolean;
  verifySqlSandbox: boolean;
  subjectFilter?: string;
  envPath: string;
  materialsRoot: string;
}

function parseArgs(argv: string[]): CliOptions {
  const opts: CliOptions = {
    compileOnly: false,
    upsertOnly: false,
    force: false,
    useAi: true,
    skipEmbeddings: false,
    verifySqlSandbox: true,
    envPath: ".env.local",
    materialsRoot: "materials",
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--compile-only") opts.compileOnly = true;
    else if (arg === "--upsert-only") opts.upsertOnly = true;
    else if (arg === "--force") opts.force = true;
    else if (arg === "--no-ai") opts.useAi = false;
    else if (arg === "--skip-embeddings") opts.skipEmbeddings = true;
    else if (arg === "--no-sql-sandbox") opts.verifySqlSandbox = false;
    else if (arg === "--subject" && argv[i + 1]) {
      opts.subjectFilter = argv[++i];
    } else if (arg.startsWith("--subject=")) {
      opts.subjectFilter = arg.slice("--subject=".length);
    } else if (arg === "--env" && argv[i + 1]) {
      opts.envPath = argv[++i];
    } else if (arg.startsWith("--env=")) {
      opts.envPath = arg.slice("--env=".length);
    } else if (arg === "--dir" && argv[i + 1]) {
      opts.materialsRoot = argv[++i];
    } else if (arg.startsWith("--dir=")) {
      opts.materialsRoot = arg.slice("--dir=".length);
    }
  }

  return opts;
}

async function ensureFulltextIndexSafe(appPool: mysql.Pool) {
  const [rows] = await appPool.query<RowDataPacket[]>(
    `SELECT COUNT(*) AS cnt
     FROM INFORMATION_SCHEMA.STATISTICS
     WHERE TABLE_SCHEMA = DATABASE()
       AND TABLE_NAME = 'document_chunks'
       AND INDEX_NAME = 'idx_chunks_content_ft'`
  );
  if (Number(rows[0]?.cnt ?? 0) > 0) return;

  try {
    await appPool.query(
      "ALTER TABLE document_chunks ADD FULLTEXT INDEX idx_chunks_content_ft (content)"
    );
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    console.warn(`[SYNC_WARN] Bo qua FULLTEXT INDEX tu dong: ${msg}`);
  }
}

function buildFallbackEssayChecklist(
  modelAnswer: string,
  firstChunkId: string | null,
  sourcePage: number
) {
  if (!firstChunkId) return [];
  const sentences = modelAnswer
    .split(/(?<=[.!?\n])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 15)
    .slice(0, 4);

  const concepts =
    sentences.length >= 2
      ? sentences
      : [modelAnswer.trim().slice(0, 220)];

  const weight = Number((1 / concepts.length).toFixed(2));
  return concepts.map((concept, idx) => ({
    id: `chk_auto_${idx + 1}`,
    key_concept: concept,
    point_weight:
      idx === concepts.length - 1
        ? Number((1 - weight * (concepts.length - 1)).toFixed(2))
        : weight,
    source_chunk_id: firstChunkId,
    source_page: sourcePage,
  }));
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  dotenv.config({ path: opts.envPath, override: true });
  if (!process.env.SKIP_ENV_VALIDATION) {
    process.env.SKIP_ENV_VALIDATION = "true";
  }

  const {
    COMPILED_DIR_NAME,
    compileMaterialsDirectory,
    deterministicUuid,
    slugifySubjectName,
  } = await import("../src/lib/materials/compiler");

  const materialsRoot = path.resolve(opts.materialsRoot);
  const compiledRoot = path.join(materialsRoot, COMPILED_DIR_NAME);

  if (!opts.upsertOnly) {
    console.log(`[SYNC] Quet va bien soan tai lieu tai: ${materialsRoot}`);
    const compileResult = await compileMaterialsDirectory({
      materialsRoot,
      subjectFilter: opts.subjectFilter,
      useAi: opts.useAi,
      verifySqlSandbox: opts.verifySqlSandbox,
      force: opts.force,
    });
    console.log(
      `[COMPILE_DONE] subjects=${compileResult.subjectsScanned}, compiled=${compileResult.filesCompiled}, cached=${compileResult.filesSkippedFromCache}, chunks=${compileResult.totalChunks}, items=${compileResult.totalItems}`
    );
    for (const warn of compileResult.warnings) {
      console.warn(`[COMPILE_WARN] ${warn}`);
    }
  }

  if (opts.compileOnly) {
    return;
  }

  const [
    { appDb, appPool },
    { sandboxPool },
    { ensureSystemCatalogUser, SYSTEM_CATALOG_USER_ID },
    { documentChunks, documents, studyItems, subjects },
    { getGeminiModels, resolveGeminiKeyChain, runWithGeminiRotation },
    { filterUsableGeminiKeys },
    { computeDaysLeft, getTodayHcmDateString },
  ] = await Promise.all([
    import("../src/lib/db"),
    import("../src/lib/db/sandbox-pool"),
    import("../src/lib/catalog/shared-catalog"),
    import("../src/lib/db/schema"),
    import("../src/lib/ai/key-manager"),
    import("../src/lib/rag/hybrid-search"),
    import("../src/lib/subjects/helpers"),
  ]);

  try {
    await ensureFulltextIndexSafe(appPool);
    await ensureSystemCatalogUser(appDb);

    let entries: Array<import("node:fs").Dirent> = [];
    try {
      entries = await fs.readdir(compiledRoot, { withFileTypes: true });
    } catch {
      console.log("[SYNC] Chua co thu muc .compiled de nap DB.");
      return;
    }

    const keyChain = opts.skipEmbeddings
      ? []
      : filterUsableGeminiKeys(resolveGeminiKeyChain({ purpose: "ocr_rag" }));

    const todayStr = getTodayHcmDateString();
    let subjectsUpserted = 0;
    let docsUpserted = 0;
    let chunksUpserted = 0;
    let itemsUpserted = 0;

    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      const manifestPath = path.join(compiledRoot, entry.name, "manifest.json");
      let manifestRaw = "";
      try {
        manifestRaw = await fs.readFile(manifestPath, "utf8");
      } catch {
        continue;
      }

      const manifest = JSON.parse(
        manifestRaw
      ) as import("../src/lib/materials/compiler").SubjectCompiledManifest;

      if (
        opts.subjectFilter &&
        manifest.subject_name.toLowerCase() !== opts.subjectFilter.toLowerCase() &&
        slugifySubjectName(manifest.subject_name) !==
          opts.subjectFilter.toLowerCase()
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
          compiledRoot,
          entry.name,
          fileEntry.artifact_file
        );
        const artifact = JSON.parse(
          await fs.readFile(artifactPath, "utf8")
        ) as import("../src/lib/materials/compiler").CompiledDocumentArtifact;

        const docId = deterministicUuid(
          `doc:${manifest.subject_slug}:${relPath}`
        );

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

        // Compute missing embeddings in batch and cache back to compiled artifact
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

        // Replace document chunks deterministically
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
          await appDb.insert(documentChunks).values(chunkRows);
          chunksUpserted += chunkRows.length;
        }

        const firstChunkId =
          artifact.chunks.length > 0
            ? deterministicUuid(
                `chunk:${manifest.subject_slug}:${relPath}:${artifact.chunks[0].chunk_index}`
              )
            : null;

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
            const essay = item.content_json as import("../src/lib/db/schema").EssayContent;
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

          await appDb
            .insert(studyItems)
            .values({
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
            })
            .onDuplicateKeyUpdate({
              set: {
                isSystem: true,
                topicTag: item.topic_tag,
                taxonomyTag: item.taxonomy_tag,
                difficultyLevel: item.difficulty_level,
                confidenceScore: item.confidence_score.toFixed(2),
                contentJson: finalContent,
                sourceChunkIds,
                isVerified: true,
                updatedAt: now,
              },
            });
          itemsUpserted += 1;
        }
      }
    }

    console.log(
      `[UPSERT_DONE] subjects=${subjectsUpserted}, documents=${docsUpserted}, chunks=${chunksUpserted}, study_items=${itemsUpserted}`
    );
  } finally {
    await Promise.allSettled([appPool.end(), sandboxPool.end()]);
  }
}

main().catch((error) => {
  console.error("[MATERIALS_SYNC_ERROR]", error);
  process.exitCode = 1;
});
