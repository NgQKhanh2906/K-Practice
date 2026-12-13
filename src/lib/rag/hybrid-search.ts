import { embed } from "ai";
import { and, desc, eq, isNotNull, like, or, sql } from "drizzle-orm";
import type { EssayChecklistGradeItem } from "@/lib/ai/schemas";
import {
  getGeminiModels,
  resolveGeminiKeyChain,
  runWithGeminiRotation,
} from "@/lib/ai/key-manager";
import { appDb } from "@/lib/db";
import { visibleChunksWhere } from "@/lib/catalog/shared-catalog";
import {
  documentChunks,
  documents,
  type RubricChecklistItem,
} from "@/lib/db/schema";
import {
  validateFeynmanExplanation,
  type FeynmanValidationResult,
} from "@/lib/rag/feynman-validation";

export { validateFeynmanExplanation, type FeynmanValidationResult };

export interface HybridCandidate {
  chunk_id: string;
  document_id: string;
  document_title: string;
  page_number: number;
  heading_path: string | null;
  content: string;
  embedding?: number[] | null;
  fts_score?: number | null;
}

export interface HybridSearchResult {
  chunk_id: string;
  document_id: string;
  document_title: string;
  page_number: number;
  heading_path: string | null;
  content: string;
  score: number;
}

export interface RrfMergeItem {
  id: string;
  score: number;
}

export interface VerifiedChecklistResult {
  checklist_id: string;
  key_concept: string;
  point_weight: number;
  status: "full" | "partial" | "missing";
  student_quote: string;
  comment: string;
  source_chunk_id: string;
  source_page: number;
  evidence_verified: boolean;
}

const DEFAULT_RRF_K = 60;
const DEFAULT_SEARCH_LIMIT = 6;
const FULLTEXT_FALLBACK_PATTERN =
  /FULLTEXT|not supported|TiDB|syntax error near|cannot find fulltext/i;

function escapeLikePattern(token: string): string {
  return token.replace(/[\\%_]/g, "\\$&");
}

function checkFulltextFallbackError(
  error: unknown,
  depth: number,
  seen: Set<object>
): boolean {
  if (!error || depth > 5) {
    return false;
  }

  if (typeof error === "string") {
    return FULLTEXT_FALLBACK_PATTERN.test(error);
  }

  if (typeof error !== "object") {
    return false;
  }

  if (seen.has(error)) {
    return false;
  }
  seen.add(error);

  const record = error as Record<string, unknown>;
  if (record.errno === 1191 || record.errno === 1064) {
    return true;
  }

  for (const field of [record.message, record.sqlMessage]) {
    if (typeof field === "string" && FULLTEXT_FALLBACK_PATTERN.test(field)) {
      return true;
    }
  }

  if (record.cause && checkFulltextFallbackError(record.cause, depth + 1, seen)) {
    return true;
  }

  return false;
}

/**
 * Returns true only for missing/unsupported FULLTEXT errors (errno 1191/1064 or FTS parser/TiDB messages),
 * so real database connection/timeout errors are propagated rather than swallowed.
 */
export function isFulltextFallbackError(error: unknown): boolean {
  return checkFulltextFallbackError(error, 0, new Set());
}

export function isPlaceholderGeminiKey(key: string): boolean {
  const trimmed = key.trim();
  if (!trimmed) return true;
  if (/^your_/i.test(trimmed)) return true;
  if (/^replace_with/i.test(trimmed)) return true;
  return false;
}

export function filterUsableGeminiKeys(keyChain: string[]): string[] {
  return keyChain.filter((key) => !isPlaceholderGeminiKey(key));
}

function normalizeVietnameseText(text: string, foldDiacritics = false): string {
  let normalized = text.normalize("NFC").toLowerCase();
  if (foldDiacritics) {
    normalized = normalized
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/đ/g, "d");
  }
  return normalized
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function tokenizeVietnamese(text: string, foldDiacritics = false): string[] {
  const norm = normalizeVietnameseText(text, foldDiacritics);
  if (!norm) return [];
  return norm.split(" ").filter((token) => token.length > 0);
}

/**
 * Computes cosine similarity between two numeric vectors.
 * Returns 0 for empty, mismatched, or zero-norm vectors.
 */
export function cosineSimilarity(a: number[], b: number[]): number {
  if (!Array.isArray(a) || !Array.isArray(b)) return 0;
  if (a.length === 0 || a.length !== b.length) return 0;

  let dot = 0;
  let normA = 0;
  let normB = 0;

  for (let i = 0; i < a.length; i += 1) {
    const va = a[i];
    const vb = b[i];
    if (!Number.isFinite(va) || !Number.isFinite(vb)) return 0;
    dot += va * vb;
    normA += va * va;
    normB += vb * vb;
  }

  if (normA <= 0 || normB <= 0) return 0;
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

/**
 * Merges two ranked ID lists using Reciprocal Rank Fusion:
 * score(d) = sum(1 / (k + rank_i(d))), with default k = 60.
 */
export function mergeRrf(
  ftsRankedIds: string[],
  vecRankedIds: string[],
  k = DEFAULT_RRF_K
): RrfMergeItem[] {
  const safeK = Math.max(1, k);
  const scores = new Map<string, number>();

  const addRanking = (rankedIds: string[]) => {
    const seenInList = new Set<string>();
    let rank = 0;
    for (const id of rankedIds) {
      if (!id || seenInList.has(id)) continue;
      seenInList.add(id);
      rank += 1;
      const prev = scores.get(id) ?? 0;
      scores.set(id, prev + 1 / (safeK + rank));
    }
  };

  addRanking(ftsRankedIds);
  addRanking(vecRankedIds);

  return Array.from(scores.entries())
    .map(([id, score]) => ({ id, score }))
    .sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      return a.id.localeCompare(b.id);
    });
}

/**
 * Computes Vietnamese-aware keyword overlap + bigram phrase match score in [0, 1].
 */
export function computeKeywordOverlapScore(query: string, text: string): number {
  const queryTokens = tokenizeVietnamese(query, false);
  const textTokens = tokenizeVietnamese(text, false);
  if (queryTokens.length === 0 || textTokens.length === 0) {
    return 0;
  }

  const uniqueQueryTokens = Array.from(new Set(queryTokens));
  const textTokenSet = new Set(textTokens);

  let exactMatches = 0;
  for (const token of uniqueQueryTokens) {
    if (textTokenSet.has(token)) {
      exactMatches += 1;
    }
  }
  const exactRatio = exactMatches / uniqueQueryTokens.length;

  const foldedQueryTokens = Array.from(
    new Set(tokenizeVietnamese(query, true))
  );
  const foldedTextTokenSet = new Set(tokenizeVietnamese(text, true));
  let foldedMatches = 0;
  for (const token of foldedQueryTokens) {
    if (foldedTextTokenSet.has(token)) {
      foldedMatches += 1;
    }
  }
  const foldedRatio =
    foldedQueryTokens.length > 0
      ? foldedMatches / foldedQueryTokens.length
      : 0;

  let bigramBonus = 0;
  if (queryTokens.length >= 2) {
    const normText = ` ${textTokens.join(" ")} `;
    let bigramHits = 0;
    const totalBigrams = queryTokens.length - 1;
    for (let i = 0; i < totalBigrams; i += 1) {
      const bigram = ` ${queryTokens[i]} ${queryTokens[i + 1]} `;
      if (normText.includes(bigram)) {
        bigramHits += 1;
      }
    }
    bigramBonus = bigramHits / totalBigrams;
  }

  const rawScore = 0.65 * exactRatio + 0.15 * foldedRatio + 0.2 * bigramBonus;
  return Number(Math.min(1, Math.max(0, rawScore)).toFixed(6));
}

/**
 * Pure offline ranker combining FTS/keyword overlap and vector cosine similarity via RRF (k = 60).
 */
export function rankHybridCandidates(
  candidates: HybridCandidate[],
  query: string,
  queryEmbedding: number[] | null = null,
  limit = DEFAULT_SEARCH_LIMIT
): HybridSearchResult[] {
  if (!query.trim() || candidates.length === 0 || limit <= 0) {
    return [];
  }

  const candidateMap = new Map<string, HybridCandidate>();
  const ftsScored: Array<{ id: string; score: number }> = [];
  const vecScored: Array<{ id: string; score: number }> = [];

  for (const candidate of candidates) {
    candidateMap.set(candidate.chunk_id, candidate);

    const searchableText = candidate.heading_path
      ? `${candidate.heading_path} ${candidate.content}`
      : candidate.content;
    const overlapScore = computeKeywordOverlapScore(query, searchableText);
    const mysqlFts =
      typeof candidate.fts_score === "number" &&
      Number.isFinite(candidate.fts_score) &&
      candidate.fts_score > 0
        ? candidate.fts_score
        : 0;

    if (mysqlFts > 0 || overlapScore > 0) {
      // Combine MySQL natural-language FTS score with Vietnamese token overlap
      const combinedLexicalScore = mysqlFts * 2 + overlapScore * 10;
      ftsScored.push({ id: candidate.chunk_id, score: combinedLexicalScore });
    }

    if (
      queryEmbedding &&
      queryEmbedding.length > 0 &&
      Array.isArray(candidate.embedding) &&
      candidate.embedding.length === queryEmbedding.length
    ) {
      const sim = cosineSimilarity(queryEmbedding, candidate.embedding);
      if (sim > 0) {
        vecScored.push({ id: candidate.chunk_id, score: sim });
      }
    }
  }

  ftsScored.sort((a, b) => b.score - a.score);
  vecScored.sort((a, b) => b.score - a.score);

  const merged = mergeRrf(
    ftsScored.map((item) => item.id),
    vecScored.map((item) => item.id),
    DEFAULT_RRF_K
  );

  const results: HybridSearchResult[] = [];
  for (const item of merged.slice(0, limit)) {
    const candidate = candidateMap.get(item.id);
    if (!candidate) continue;
    results.push({
      chunk_id: candidate.chunk_id,
      document_id: candidate.document_id,
      document_title: candidate.document_title,
      page_number: candidate.page_number,
      heading_path: candidate.heading_path,
      content: candidate.content,
      score: Number(item.score.toFixed(6)),
    });
  }

  return results;
}

/**
 * Shared Hybrid Search contract for Essay RAG & MCP Server (`search_study_chunks`).
 * Combines MySQL FULLTEXT search + Vietnamese token overlap + in-memory Cosine Similarity via RRF (k = 60).
 */
export async function hybridSearchChunks(params: {
  userId: string;
  subjectId: string;
  query: string;
  limit?: number;
  userEncryptedKeysJson?: string | null;
}): Promise<
  Array<{
    chunk_id: string;
    document_id: string;
    document_title: string;
    page_number: number;
    heading_path: string | null;
    content: string;
    score: number;
  }>
> {
  const trimmedQuery = params.query.trim();
  const limit = Math.max(1, Math.min(50, params.limit ?? DEFAULT_SEARCH_LIMIT));
  if (!trimmedQuery) {
    return [];
  }

  type DbChunkRow = {
    chunkId: string;
    documentId: string;
    documentTitle: string;
    pageNumber: number;
    headingPath: string | null;
    content: string;
    embedding: number[] | null;
    ftsScore: number;
  };

  let rows: DbChunkRow[] = [];

  const mergeDeduplicatedRows = (
    primaryRows: DbChunkRow[],
    extraRows: DbChunkRow[]
  ): DbChunkRow[] => {
    const seen = new Set(primaryRows.map((row) => row.chunkId));
    const merged = [...primaryRows];
    for (const row of extraRows) {
      if (seen.has(row.chunkId)) continue;
      seen.add(row.chunkId);
      merged.push(row);
    }
    return merged;
  };

  try {
    const ftsExpr = sql<number>`MATCH(${documentChunks.content}) AGAINST(${trimmedQuery} IN NATURAL LANGUAGE MODE)`;
    rows = await appDb
      .select({
        chunkId: documentChunks.id,
        documentId: documentChunks.documentId,
        documentTitle: documents.title,
        pageNumber: documentChunks.pageNumber,
        headingPath: documentChunks.headingPath,
        content: documentChunks.content,
        embedding: documentChunks.embedding,
        ftsScore: ftsExpr,
      })
      .from(documentChunks)
      .innerJoin(documents, eq(documentChunks.documentId, documents.id))
      .where(
        and(
          visibleChunksWhere(params.userId),
          eq(documentChunks.subjectId, params.subjectId)
        )
      )
      .orderBy(desc(ftsExpr))
      .limit(40);

    const positiveFtsCount = rows.filter(
      (row) => Number(row.ftsScore ?? 0) > 0
    ).length;

    if (positiveFtsCount < limit * 3) {
      const embeddedRows = await appDb
        .select({
          chunkId: documentChunks.id,
          documentId: documentChunks.documentId,
          documentTitle: documents.title,
          pageNumber: documentChunks.pageNumber,
          headingPath: documentChunks.headingPath,
          content: documentChunks.content,
          embedding: documentChunks.embedding,
        })
        .from(documentChunks)
        .innerJoin(documents, eq(documentChunks.documentId, documents.id))
        .where(
          and(
            visibleChunksWhere(params.userId),
            eq(documentChunks.subjectId, params.subjectId),
            isNotNull(documentChunks.embedding)
          )
        )
        .limit(80);

      rows = mergeDeduplicatedRows(
        rows,
        embeddedRows.map((row) => ({ ...row, ftsScore: 0 }))
      );
    }
  } catch (error) {
    if (!isFulltextFallbackError(error)) {
      throw error;
    }

    // Graceful fallback when FULLTEXT index is absent or query triggers FTS parser error
    const fallbackTokens = Array.from(
      new Set(tokenizeVietnamese(trimmedQuery, false))
    )
      .sort((a, b) => b.length - a.length)
      .slice(0, 5);

    let likeMatchedRows: DbChunkRow[] = [];
    if (fallbackTokens.length > 0) {
      const likeClauses = fallbackTokens.map((token) =>
        like(documentChunks.content, `%${escapeLikePattern(token)}%`)
      );
      const likeRows = await appDb
        .select({
          chunkId: documentChunks.id,
          documentId: documentChunks.documentId,
          documentTitle: documents.title,
          pageNumber: documentChunks.pageNumber,
          headingPath: documentChunks.headingPath,
          content: documentChunks.content,
          embedding: documentChunks.embedding,
        })
        .from(documentChunks)
        .innerJoin(documents, eq(documentChunks.documentId, documents.id))
        .where(
          and(
            visibleChunksWhere(params.userId),
            eq(documentChunks.subjectId, params.subjectId),
            or(...likeClauses)
          )
        )
        .limit(120);

      likeMatchedRows = likeRows.map((row) => ({ ...row, ftsScore: 0 }));
    }

    if (likeMatchedRows.length < 10) {
      const supplementRows = await appDb
        .select({
          chunkId: documentChunks.id,
          documentId: documentChunks.documentId,
          documentTitle: documents.title,
          pageNumber: documentChunks.pageNumber,
          headingPath: documentChunks.headingPath,
          content: documentChunks.content,
          embedding: documentChunks.embedding,
        })
        .from(documentChunks)
        .innerJoin(documents, eq(documentChunks.documentId, documents.id))
        .where(
          and(
            visibleChunksWhere(params.userId),
            eq(documentChunks.subjectId, params.subjectId)
          )
        )
        .limit(60);

      rows = mergeDeduplicatedRows(
        likeMatchedRows,
        supplementRows.map((row) => ({ ...row, ftsScore: 0 }))
      );
    } else {
      rows = likeMatchedRows;
    }
  }

  if (rows.length === 0) {
    return [];
  }

  const hasAnyEmbeddings = rows.some(
    (row) => Array.isArray(row.embedding) && row.embedding.length > 0
  );

  let queryEmbedding: number[] | null = null;
  if (hasAnyEmbeddings) {
    const keyChain = filterUsableGeminiKeys(
      resolveGeminiKeyChain({
        userEncryptedKeysJson: params.userEncryptedKeysJson,
        purpose: "ocr_rag",
      })
    );

    if (keyChain.length > 0) {
      try {
        queryEmbedding = await runWithGeminiRotation(
          keyChain,
          async (apiKey) => {
            const models = getGeminiModels(apiKey);
            const result = await embed({
              model: models.embedding,
              value: trimmedQuery,
              abortSignal: AbortSignal.timeout(15_000),
            });
            return result.embedding;
          },
          { backoffMs: [500] }
        );
      } catch {
        queryEmbedding = null;
      }
    }
  }

  const candidates: HybridCandidate[] = rows.map((row) => ({
    chunk_id: row.chunkId,
    document_id: row.documentId,
    document_title: row.documentTitle,
    page_number: row.pageNumber,
    heading_path: row.headingPath,
    content: row.content,
    embedding: row.embedding,
    fts_score: Number(row.ftsScore ?? 0),
  }));

  return rankHybridCandidates(candidates, trimmedQuery, queryEmbedding, limit);
}

/**
 * Verifies AI checklist quotes against the student's actual answer.
 * Any `full` item whose `student_quote` is empty or fabricated (missing from student_answer
 * and < 60% token overlap) is downgraded to `partial`.
 */
export function verifyChecklistEvidence(
  studentAnswer: string,
  checklist: RubricChecklistItem[],
  rawResults: EssayChecklistGradeItem[]
): VerifiedChecklistResult[] {
  const normAnswer = normalizeVietnameseText(studentAnswer, false);
  const answerTokens = new Set(tokenizeVietnamese(studentAnswer, false));
  const rawMap = new Map(rawResults.map((r) => [r.checklist_id, r]));

  return checklist.map((item) => {
    const raw = rawMap.get(item.id);
    if (!raw) {
      return {
        checklist_id: item.id,
        key_concept: item.key_concept,
        point_weight: item.point_weight,
        status: "missing",
        student_quote: "",
        comment: "Chưa tìm thấy nội dung tương ứng trong bài làm.",
        source_chunk_id: item.source_chunk_id,
        source_page: item.source_page,
        evidence_verified: false,
      };
    }

    const quote = (raw.student_quote ?? "").trim();
    const normQuote = normalizeVietnameseText(quote, false);

    let evidenceVerified = false;
    if (normQuote.length > 0 && normAnswer.length > 0) {
      if (normAnswer.includes(normQuote)) {
        evidenceVerified = true;
      } else {
        const quoteTokens = tokenizeVietnamese(normQuote, false);
        if (quoteTokens.length > 0) {
          let matched = 0;
          for (const token of quoteTokens) {
            if (answerTokens.has(token)) {
              matched += 1;
            }
          }
          const overlapRatio = matched / quoteTokens.length;
          evidenceVerified =
            quoteTokens.length === 1 ? matched === 1 : overlapRatio >= 0.6;
        }
      }
    }

    if (raw.status === "missing") {
      return {
        checklist_id: item.id,
        key_concept: item.key_concept,
        point_weight: item.point_weight,
        status: "missing",
        student_quote: "",
        comment: raw.comment,
        source_chunk_id: item.source_chunk_id,
        source_page: item.source_page,
        evidence_verified: false,
      };
    }

    if (raw.status === "full" && !evidenceVerified) {
      return {
        checklist_id: item.id,
        key_concept: item.key_concept,
        point_weight: item.point_weight,
        status: "partial",
        student_quote: "",
        comment: `${raw.comment} (Hạ xuống Đạt một phần do thiếu trích dẫn nguyên văn khớp với bài làm.)`,
        source_chunk_id: item.source_chunk_id,
        source_page: item.source_page,
        evidence_verified: false,
      };
    }

    return {
      checklist_id: item.id,
      key_concept: item.key_concept,
      point_weight: item.point_weight,
      status: raw.status,
      student_quote: evidenceVerified ? quote : "",
      comment: raw.comment,
      source_chunk_id: item.source_chunk_id,
      source_page: item.source_page,
      evidence_verified: evidenceVerified,
    };
  });
}

/**
 * Builds a balanced 1..3 point analytic rubric checklist from a reference model
 * answer when an imported/OCR essay question lacks an explicit checklist.
 */
export function buildFallbackRubricChecklist(params: {
  modelAnswerMarkdown: string;
  sourceChunkId?: string | null;
  sourcePage?: number | null;
}): RubricChecklistItem[] {
  const clean = params.modelAnswerMarkdown.replace(/\s+/g, " ").trim();
  if (!clean) return [];

  const segments = clean
    .split(/[.!?\n;]+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 8)
    .slice(0, 3);

  const items = segments.length > 0 ? segments : [clean.slice(0, 220)];
  const baseWeight = Number((1 / items.length).toFixed(4));
  const chunkId = params.sourceChunkId?.trim() || "manual_rubric";
  const sourcePage =
    typeof params.sourcePage === "number" && params.sourcePage >= 1
      ? Math.round(params.sourcePage)
      : 1;

  return items.map((concept, idx) => ({
    id: `chk_auto_${idx + 1}`,
    key_concept: concept.slice(0, 240),
    point_weight:
      idx === items.length - 1
        ? Number((1 - baseWeight * (items.length - 1)).toFixed(4))
        : baseWeight,
    source_chunk_id: chunkId,
    source_page: sourcePage,
  }));
}
