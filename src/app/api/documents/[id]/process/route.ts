import crypto from "node:crypto";
import { embedMany, generateObject } from "ai";
import { and, eq, sql } from "drizzle-orm";
import katex from "katex";
import { z } from "zod";
import { AppError, handleApiError, ok } from "@/lib/api-response";
import {
  getGeminiBatchCooldownMs,
  getGeminiModels,
  resolveGeminiKeyChain,
  runWithGeminiRotation,
} from "@/lib/ai/key-manager";
import { buildOcrExtractionSystemPrompt } from "@/lib/ai/prompts";
import { ocrExtractionObjectSchema } from "@/lib/ai/schemas";
import { requireSession } from "@/lib/auth/session";
import {
  visibleStudyItemsWhere,
  visibleSubjectsWhere,
} from "@/lib/catalog/shared-catalog";
import { createDuplicateChecker } from "@/lib/dedup/study-item-dedup";
import { appDb } from "@/lib/db";
import {
  documentChunks,
  documents,
  fsrsCards,
  studyItems,
  subjects,
  users,
  type EssayContent,
  type McqContent,
} from "@/lib/db/schema";
import {
  buildFallbackRubricChecklist,
  filterUsableGeminiKeys,
} from "@/lib/rag/hybrid-search";
import { readStoredFileBytes } from "@/lib/storage";
import { enforceUserRateLimit } from "@/lib/server/rate-limit";

interface RouteContext {
  params: Promise<{ id: string }>;
}

const MAX_PAGES_PER_BATCH = 12;
const CHUNK_MIN_CHARS = 500;
const CHUNK_MAX_CHARS = 800;
const CHUNK_OVERLAP_CHARS = 100;
const INSERT_BATCH_SIZE = 100;

const globalForInFlightDocs = globalThis as unknown as {
  __kpracticeInFlightDocs?: Set<string>;
};
const inFlightDocs =
  globalForInFlightDocs.__kpracticeInFlightDocs ?? new Set<string>();
globalForInFlightDocs.__kpracticeInFlightDocs = inFlightDocs;

const processRequestSchema = z.object({
  extract_items: z.boolean().optional().default(true),
  build_rag: z.boolean().optional().default(true),
  cooldown_ms: z.number().int().min(0).max(60_000).optional(),
});

interface PageSection {
  pageNumber: number;
  text: string;
}

interface BuiltChunk {
  pageNumber: number;
  headingPath: string | null;
  content: string;
  tokenCount: number;
}

function parsePagedSections(
  rawMarkdown: string | null,
  totalPages: number
): PageSection[] {
  if (!rawMarkdown || !rawMarkdown.trim()) {
    return [];
  }

  const markerRegex = /<!--\s*PAGE:(\d+)\s*-->/g;
  const matches = Array.from(rawMarkdown.matchAll(markerRegex));

  if (matches.length === 0) {
    return [{ pageNumber: 1, text: rawMarkdown.trim() }];
  }

  const sections: PageSection[] = [];
  for (let i = 0; i < matches.length; i += 1) {
    const match = matches[i];
    const pageNumber = Math.max(
      1,
      Math.min(totalPages, Number(match[1]) || i + 1)
    );
    const startIdx = (match.index ?? 0) + match[0].length;
    const endIdx =
      i + 1 < matches.length
        ? (matches[i + 1].index ?? rawMarkdown.length)
        : rawMarkdown.length;
    const text = rawMarkdown.slice(startIdx, endIdx).trim();
    if (text) {
      sections.push({ pageNumber, text });
    }
  }

  return sections;
}

function buildChunksFromSections(sections: PageSection[]): BuiltChunk[] {
  const chunks: BuiltChunk[] = [];

  for (const section of sections) {
    const cleanText = section.text.replace(/\r\n/g, "\n").trim();
    if (!cleanText) continue;

    let currentHeading: string | null = null;
    const lines = cleanText.split("\n");
    for (const line of lines) {
      const hm = line.match(/^#{1,4}\s+(.+)$/);
      if (hm) {
        currentHeading = hm[1].trim().slice(0, 480);
        break;
      }
    }

    if (cleanText.length <= CHUNK_MAX_CHARS) {
      chunks.push({
        pageNumber: section.pageNumber,
        headingPath: currentHeading,
        content: cleanText,
        tokenCount: Math.max(1, Math.ceil(cleanText.length / 4)),
      });
      continue;
    }

    let start = 0;
    while (start < cleanText.length) {
      let end = Math.min(cleanText.length, start + CHUNK_MAX_CHARS);

      if (end < cleanText.length) {
        const minBreak = Math.min(cleanText.length, start + CHUNK_MIN_CHARS);
        const paraBreak = cleanText.lastIndexOf("\n\n", end);
        const lineBreak = cleanText.lastIndexOf("\n", end);
        const sentenceBreak = cleanText.lastIndexOf(". ", end);
        const spaceBreak = cleanText.lastIndexOf(" ", end);

        if (paraBreak >= minBreak) {
          end = paraBreak;
        } else if (lineBreak >= minBreak) {
          end = lineBreak;
        } else if (sentenceBreak >= minBreak) {
          end = sentenceBreak + 1;
        } else if (spaceBreak >= minBreak) {
          end = spaceBreak;
        }
      }

      const slice = cleanText.slice(start, end).trim();
      if (slice.length > 0) {
        const headingMatch = slice.match(/^#{1,4}\s+(.+)$/m);
        if (headingMatch) {
          currentHeading = headingMatch[1].trim().slice(0, 480);
        }

        chunks.push({
          pageNumber: section.pageNumber,
          headingPath: currentHeading,
          content: slice,
          tokenCount: Math.max(1, Math.ceil(slice.length / 4)),
        });
      }

      if (end >= cleanText.length) break;
      start = Math.max(start + 1, end - CHUNK_OVERLAP_CHARS);
    }
  }

  return chunks;
}

function isEscaped(text: string, index: number): boolean {
  let count = 0;
  for (let i = index - 1; i >= 0 && text[i] === "\\"; i -= 1) {
    count += 1;
  }
  return count % 2 === 1;
}

function hasValidLatexOnServer(text: string): boolean {
  if (!text) return true;
  const clean = text
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/`[^`\n]*`/g, " ");

  let i = 0;
  while (i < clean.length) {
    if (clean[i] === "$" && clean[i + 1] === "$" && !isEscaped(clean, i)) {
      const closeIdx = clean.indexOf("$$", i + 2);
      if (closeIdx === -1) return false;
      const expr = clean.slice(i + 2, closeIdx).trim();
      if (!validateMathExpr(expr, true)) return false;
      i = closeIdx + 2;
      continue;
    }

    if (clean[i] === "$" && !isEscaped(clean, i)) {
      let closeIdx = -1;
      for (let j = i + 1; j < clean.length; j += 1) {
        if (clean[j] === "\n") break;
        if (clean[j] === "$" && !isEscaped(clean, j)) {
          closeIdx = j;
          break;
        }
      }
      if (closeIdx === -1) return false;
      const expr = clean.slice(i + 1, closeIdx).trim();
      if (expr && !validateMathExpr(expr, false)) return false;
      i = closeIdx + 1;
      continue;
    }

    i += 1;
  }

  return true;
}

function validateMathExpr(expr: string, displayMode: boolean): boolean {
  let depth = 0;
  for (let i = 0; i < expr.length; i += 1) {
    if (expr[i] === "{" && !isEscaped(expr, i)) depth += 1;
    else if (expr[i] === "}" && !isEscaped(expr, i)) {
      depth -= 1;
      if (depth < 0) return false;
    }
  }
  if (depth !== 0) return false;

  try {
    katex.renderToString(expr, { displayMode, throwOnError: true, strict: false });
    return true;
  } catch {
    return false;
  }
}

function guessMediaTypeFromStorageKey(
  storageKey: string | null,
  sourceType: string
): string {
  const lower = (storageKey ?? "").toLowerCase();
  if (lower.endsWith(".png")) return "image/png";
  if (lower.endsWith(".webp")) return "image/webp";
  if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
  if (sourceType === "image") return "image/png";
  return "application/pdf";
}

export async function POST(request: Request, context: RouteContext) {
  try {
    const session = await requireSession();
    enforceUserRateLimit(session.user.id, {
      namespace: "doc-process",
      maxRequests: 15,
      windowMs: 60_000,
    });
    const { id } = await context.params;
    const rawBody: unknown = await request.json().catch(() => ({}));
    const body = processRequestSchema.parse(rawBody);
    const cooldownMs = body.cooldown_ms ?? getGeminiBatchCooldownMs();

    const docRows = await appDb
      .select()
      .from(documents)
      .where(eq(documents.id, id))
      .limit(1);

    const doc = docRows[0];
    if (!doc) {
      throw new AppError("NOT_FOUND", "Không tìm thấy tài liệu.", 404);
    }
    if (doc.isSystem) {
      throw new AppError(
        "FORBIDDEN",
        "Không thể xử lý lại tài liệu dùng chung của hệ thống.",
        403
      );
    }
    if (doc.userId !== session.user.id) {
      throw new AppError("NOT_FOUND", "Không tìm thấy tài liệu.", 404);
    }

    const totalPages = Math.max(1, doc.totalPages);
    if (doc.parseStatus === "completed" && doc.processedPages >= totalPages) {
      return ok({
        document_id: doc.id,
        parse_status: "completed" as const,
        processed_pages: doc.processedPages,
        total_pages: totalPages,
        chunks_created: 0,
        items_extracted: 0,
        items_needing_verification: 0,
        next_cooldown_ms: 0,
      });
    }

    if (inFlightDocs.has(doc.id)) {
      throw new AppError(
        "VALIDATION_ERROR",
        "Tài liệu đang được xử lý ở lượt khác. Vui lòng đợi hoàn tất.",
        409
      );
    }
    inFlightDocs.add(doc.id);

    try {
      const startPage = doc.processedPages + 1;
      const endPage = Math.min(totalPages, doc.processedPages + MAX_PAGES_PER_BATCH);
      const pageNumbers = Array.from(
        { length: endPage - startPage + 1 },
        (_, idx) => startPage + idx
      );

      const [subjectRows, userRows, existingChunkCountRows] = await Promise.all([
        appDb
          .select({ name: subjects.name })
          .from(subjects)
          .where(
            and(
              eq(subjects.id, doc.subjectId),
              visibleSubjectsWhere(session.user.id)
            )
          )
          .limit(1),
        appDb
          .select({ encryptedGeminiKeys: users.encryptedGeminiKeys })
          .from(users)
          .where(eq(users.id, session.user.id))
          .limit(1),
        appDb
          .select({ cnt: sql<number>`COUNT(*)` })
          .from(documentChunks)
          .where(eq(documentChunks.documentId, doc.id)),
      ]);

      const subjectName = subjectRows[0]?.name ?? "Môn học";
      const keyChain = filterUsableGeminiKeys(
        resolveGeminiKeyChain({
          userEncryptedKeysJson: userRows[0]?.encryptedGeminiKeys,
          purpose: "ocr_rag",
        })
      );

      if (body.extract_items && keyChain.length === 0) {
        throw new AppError(
          "VALIDATION_ERROR",
          "Chưa có khóa Gemini API khả dụng (hoặc tất cả khóa đang tạm nghỉ). Vui lòng cấu hình khóa Gemini trong phần Cài đặt.",
          400
        );
      }

      await appDb
        .update(documents)
        .set({
          parseStatus: "processing",
          errorMessage: null,
          updatedAt: new Date(),
        })
        .where(and(eq(documents.id, doc.id), eq(documents.userId, session.user.id)));

      const allSections = parsePagedSections(doc.rawMarkdown, totalPages);
      const batchSections = allSections.filter(
        (section) =>
          section.pageNumber >= startPage && section.pageNumber <= endPage
      );

      const pageToChunkId = new Map<number, string>();
      let chunkRowsToInsert: Array<typeof documentChunks.$inferInsert> = [];

      if (body.build_rag && batchSections.length > 0) {
        const builtChunks = buildChunksFromSections(batchSections);
        let embeddings: Array<number[] | null> = builtChunks.map(() => null);

        if (builtChunks.length > 0 && keyChain.length > 0) {
          try {
            const embedResult = await runWithGeminiRotation(
              keyChain,
              async (apiKey) => {
                const models = getGeminiModels(apiKey);
                return embedMany({
                  model: models.embedding,
                  values: builtChunks.map((c) => c.content),
                  abortSignal: AbortSignal.timeout(30_000),
                });
              },
              { backoffMs: [1000] }
            );
            if (
              Array.isArray(embedResult.embeddings) &&
              embedResult.embeddings.length === builtChunks.length
            ) {
              embeddings = embedResult.embeddings;
            }
          } catch {
            embeddings = builtChunks.map(() => null);
          }
        }

        const baseChunkIndex = Number(existingChunkCountRows[0]?.cnt ?? 0);
        const now = new Date();
        chunkRowsToInsert = builtChunks.map((chunk, idx) => {
          const chunkId = crypto.randomUUID();
          if (!pageToChunkId.has(chunk.pageNumber)) {
            pageToChunkId.set(chunk.pageNumber, chunkId);
          }
          return {
            id: chunkId,
            documentId: doc.id,
            subjectId: doc.subjectId,
            userId: session.user.id,
            isSystem: false,
            chunkIndex: baseChunkIndex + idx,
            pageNumber: chunk.pageNumber,
            headingPath: chunk.headingPath,
            content: chunk.content,
            embedding: embeddings[idx] ?? null,
            tokenCount: chunk.tokenCount,
            createdAt: now,
          };
        });
      }

      const chunksCreated = chunkRowsToInsert.length;
      const studyItemsToInsert: Array<typeof studyItems.$inferInsert> = [];
      const fsrsCardsToInsert: Array<typeof fsrsCards.$inferInsert> = [];
      let itemsExtracted = 0;
      let itemsNeedingVerification = 0;
      let duplicatesSkipped = 0;

      if (body.extract_items) {
        const hasTextPayload = batchSections.some(
          (section) => section.text.trim().length > 0
        );

        let binaryFileBytes: Buffer | null = null;
        if (!hasTextPayload) {
          binaryFileBytes = await readStoredFileBytes(doc.storageKey);
          if (!binaryFileBytes) {
            await appDb
              .update(documents)
              .set({
                parseStatus: "failed",
                errorMessage:
                  "Không tìm thấy dữ liệu văn bản hoặc tệp gốc để phân tích AI.",
                updatedAt: new Date(),
              })
              .where(eq(documents.id, doc.id));

            throw new AppError(
              "NOT_FOUND",
              "Không tìm thấy nội dung trang hoặc tệp gốc để trích xuất câu hỏi.",
              404
            );
          }
        }

        const promptSourceType =
          doc.sourceType === "docx"
            ? "docx"
            : doc.sourceType === "image"
              ? "image"
              : "pdf";

        const systemPrompt = buildOcrExtractionSystemPrompt({
          subjectName,
          sourceType: promptSourceType,
          pageNumbers,
        });

        try {
          const extractedResult = await runWithGeminiRotation(
            keyChain,
            async (apiKey) => {
              const models = getGeminiModels(apiKey);
              if (hasTextPayload) {
                const batchText = batchSections
                  .map(
                    (section) =>
                      `=== TRANG ${section.pageNumber} ===\n${section.text}`
                  )
                  .join("\n\n");

                return generateObject({
                  model: models.lite,
                  schema: ocrExtractionObjectSchema,
                  system: systemPrompt,
                  prompt: `Hãy trích xuất tất cả câu hỏi từ nội dung các trang ${startPage} đến ${endPage} dưới đây:\n\n${batchText}`,
                  abortSignal: AbortSignal.timeout(30_000),
                });
              }

              const mediaType = guessMediaTypeFromStorageKey(
                doc.storageKey,
                doc.sourceType
              );
              return generateObject({
                model: models.standard,
                schema: ocrExtractionObjectSchema,
                system: systemPrompt,
                abortSignal: AbortSignal.timeout(30_000),
                messages: [
                  {
                    role: "user",
                    content: [
                      {
                        type: "text",
                        text: `Hãy đọc và trích xuất toàn bộ câu hỏi trong phạm vi trang ${startPage} đến ${endPage} của tài liệu đính kèm.`,
                      },
                      {
                        type: "file",
                        data: binaryFileBytes as Buffer,
                        mediaType,
                        filename: doc.title,
                      },
                    ],
                  },
                ],
              });
            }
          );

          const extractedItems = extractedResult.object.items ?? [];
          const now = new Date();

          // Nạp các câu hỏi hiện có của môn học (cả Kho dùng chung và cá nhân) để lọc trùng trước khi ghi DB
          const existingSubjectItems = await appDb
            .select({
              id: studyItems.id,
              itemType: studyItems.itemType,
              contentJson: studyItems.contentJson,
              isVerified: studyItems.isVerified,
              isSystem: studyItems.isSystem,
            })
            .from(studyItems)
            .where(
              and(
                eq(studyItems.subjectId, doc.subjectId),
                visibleStudyItemsWhere(session.user.id)
              )
            );

          const dedupChecker = createDuplicateChecker(
            existingSubjectItems.map((row) => ({
              id: row.id,
              itemType: row.itemType,
              contentJson: row.contentJson,
              isVerified: row.isVerified,
              isSystem: row.isSystem,
            }))
          );

          for (const rawItem of extractedItems) {
            const itemId = crypto.randomUUID();
            const clampedPage = Math.max(
              startPage,
              Math.min(endPage, rawItem.source_page || startPage)
            );
            const matchedChunkId = pageToChunkId.get(clampedPage);
            const sourceChunkIds = matchedChunkId
              ? [{ chunk_id: matchedChunkId, page_number: clampedPage }]
              : null;

            let hasValidAnswer = true;
            let hasValidLatex = hasValidLatexOnServer(rawItem.question_markdown);
            let contentJson: McqContent | EssayContent;

            if (rawItem.item_type === "mcq") {
              const rawOptions = Array.isArray(rawItem.options)
                ? rawItem.options.filter((o) => typeof o === "string" && o.trim())
                : [];
              const options =
                rawOptions.length >= 2
                  ? rawOptions.slice(0, 4)
                  : [...rawOptions, "", "", "", ""].slice(0, 4);

              const hasFourOptions = rawOptions.length === 4;
              const correctIdx = rawItem.correct_answer;
              const validCorrectIdx =
                typeof correctIdx === "number" &&
                Number.isInteger(correctIdx) &&
                correctIdx >= 0 &&
                correctIdx < rawOptions.length;

              if (!hasFourOptions || !validCorrectIdx) {
                hasValidAnswer = false;
              }

              const explanation = rawItem.explanation?.trim() ?? "";
              for (const opt of options) {
                if (!hasValidLatexOnServer(opt)) {
                  hasValidLatex = false;
                }
              }
              if (!hasValidLatexOnServer(explanation)) {
                hasValidLatex = false;
              }

              contentJson = {
                question_markdown: rawItem.question_markdown,
                options,
                correct_answer: validCorrectIdx ? (correctIdx as number) : 0,
                explanation,
                source_page: clampedPage,
              };
            } else {
              const modelAnswer = rawItem.model_answer_markdown?.trim() ?? "";
              if (!modelAnswer) {
                hasValidAnswer = false;
              }
              if (!hasValidLatexOnServer(modelAnswer)) {
                hasValidLatex = false;
              }

              contentJson = {
                prompt_markdown: rawItem.question_markdown,
                model_answer_markdown: modelAnswer,
                rubric_checklist: buildFallbackRubricChecklist({
                  modelAnswerMarkdown: modelAnswer,
                  sourceChunkId: matchedChunkId,
                  sourcePage: clampedPage,
                }),
              };
            }

            const isVerified =
              rawItem.confidence_score >= 0.85 &&
              hasValidAnswer &&
              hasValidLatex;

            const difficulty = Math.max(
              1,
              Math.min(3, Math.round(rawItem.difficulty_level || 2))
            );

            if (
              dedupChecker.isDuplicateAndRemember({
                id: itemId,
                itemType: rawItem.item_type,
                contentJson,
                isVerified,
                isSystem: false,
                confidenceScore: rawItem.confidence_score,
              })
            ) {
              duplicatesSkipped += 1;
              continue;
            }

            studyItemsToInsert.push({
              id: itemId,
              userId: session.user.id,
              isSystem: false,
              subjectId: doc.subjectId,
              documentId: doc.id,
              itemType: rawItem.item_type,
              topicTag: rawItem.topic_tag.trim().slice(0, 120) || "Chung",
              taxonomyTag: null,
              difficultyLevel: difficulty,
              confidenceScore: rawItem.confidence_score.toFixed(2),
              contentJson,
              sourceChunkIds,
              isVerified,
              createdAt: now,
              updatedAt: now,
            });

            if (isVerified) {
              fsrsCardsToInsert.push({
                id: crypto.randomUUID(),
                userId: session.user.id,
                studyItemId: itemId,
                state: "new",
                due: now,
                stability: 0,
                difficulty: 0,
                elapsedDays: 0,
                scheduledDays: 0,
                reps: 0,
                lapses: 0,
                consecutiveAgain: 0,
                lastReview: null,
                createdAt: now,
                updatedAt: now,
              });
            } else {
              itemsNeedingVerification += 1;
            }

            itemsExtracted += 1;
          }
        } catch (error) {
          if (error instanceof AppError && error.code === "GEMINI_RATE_LIMITED") {
            await appDb
              .update(documents)
              .set({
                parseStatus: "paused_rate_limit",
                errorMessage: error.message,
                updatedAt: new Date(),
              })
              .where(
                and(eq(documents.id, doc.id), eq(documents.userId, session.user.id))
              );
            throw error;
          }
          const msg =
            error instanceof Error
              ? error.message
              : "Lỗi không xác định khi trích xuất câu hỏi.";
          await appDb
            .update(documents)
            .set({
              parseStatus: "failed",
              errorMessage: msg.slice(0, 1000),
              updatedAt: new Date(),
            })
            .where(
              and(eq(documents.id, doc.id), eq(documents.userId, session.user.id))
            );
          if (error instanceof AppError) {
            throw error;
          }
          throw new AppError(
            "INTERNAL_SERVER_ERROR",
            `Lỗi xử lý AI: ${msg.slice(0, 400)}`,
            502
          );
        }
      }

      const nextStatus =
        endPage >= totalPages ? ("completed" as const) : ("processing" as const);
      const txNow = new Date();

      await appDb.transaction(async (tx) => {
        for (let i = 0; i < chunkRowsToInsert.length; i += INSERT_BATCH_SIZE) {
          await tx
            .insert(documentChunks)
            .values(chunkRowsToInsert.slice(i, i + INSERT_BATCH_SIZE));
        }

        for (let i = 0; i < studyItemsToInsert.length; i += INSERT_BATCH_SIZE) {
          await tx
            .insert(studyItems)
            .values(studyItemsToInsert.slice(i, i + INSERT_BATCH_SIZE));
        }

        for (let i = 0; i < fsrsCardsToInsert.length; i += INSERT_BATCH_SIZE) {
          await tx
            .insert(fsrsCards)
            .values(fsrsCardsToInsert.slice(i, i + INSERT_BATCH_SIZE))
            .onDuplicateKeyUpdate({
              set: { updatedAt: txNow },
            });
        }

        await tx
          .update(documents)
          .set({
            processedPages: endPage,
            parseStatus: nextStatus,
            errorMessage: null,
            updatedAt: txNow,
          })
          .where(
            and(eq(documents.id, doc.id), eq(documents.userId, session.user.id))
          );
      });

      return ok({
        document_id: doc.id,
        parse_status: nextStatus,
        processed_pages: endPage,
        total_pages: totalPages,
        chunks_created: chunksCreated,
        items_extracted: itemsExtracted,
        duplicates_skipped: duplicatesSkipped,
        items_needing_verification: itemsNeedingVerification,
        next_cooldown_ms: nextStatus === "completed" ? 0 : cooldownMs,
      });
    } finally {
      inFlightDocs.delete(doc.id);
    }
  } catch (error) {
    return handleApiError(error);
  }
}
