import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { appDb } from "@/lib/db";
import {
  ensureSharedCatalogReady,
  getEffectiveSubjectsForUser,
} from "@/lib/catalog/shared-catalog";
import {
  documents,
  studyItems,
  subjects,
  type SqlTaxonomyTag,
} from "@/lib/db/schema";
import { SQL_TAXONOMY_MAP } from "@/lib/sql-judge/taxonomy";

export const SEARCH_TYPES = [
  "all",
  "subject",
  "mcq",
  "essay",
  "sql",
  "document",
] as const;

export type WorkspaceSearchType = (typeof SEARCH_TYPES)[number];
export type WorkspaceSearchKind = Exclude<WorkspaceSearchType, "all">;

export const searchQuerySchema = z.object({
  q: z.string().trim().max(200).optional().default(""),
  type: z.enum(SEARCH_TYPES).optional().default("all"),
  limit: z.coerce.number().int().min(1).max(50).optional().default(20),
});

export interface WorkspaceSearchCandidate {
  id: string;
  kind: WorkspaceSearchKind;
  title: string;
  subtitle: string;
  href: string;
  badge: string;
  subject_name: string | null;
  searchable_extra?: string;
}

export interface WorkspaceSearchResult {
  id: string;
  kind: WorkspaceSearchKind;
  title: string;
  subtitle: string;
  href: string;
  badge: string;
  subject_name: string | null;
}

export interface WorkspaceSearchResponse {
  query: string;
  total: number;
  results: WorkspaceSearchResult[];
}

/**
 * Chuẩn hóa chuỗi tiếng Việt: chuyển chữ thường, loại bỏ dấu thanh/dấu mũ và đưa đ -> d.
 */
export function normalizeSearchText(text: string): string {
  return text
    .normalize("NFC")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/\s+/g, " ")
    .trim();
}

function normalizeCaseOnly(text: string): string {
  return text.normalize("NFC").toLowerCase().replace(/\s+/g, " ").trim();
}

function truncateText(text: string, maxLen = 140): string {
  const compact = text.replace(/\s+/g, " ").trim();
  if (compact.length <= maxLen) return compact;
  return `${compact.slice(0, maxLen - 3).trimEnd()}...`;
}

function scoreCandidate(
  candidate: WorkspaceSearchCandidate,
  rawQuery: string,
  foldedQuery: string,
  foldedTokens: string[]
): number {
  const rawTitle = normalizeCaseOnly(candidate.title);
  const foldedTitle = normalizeSearchText(candidate.title);

  const secondaryJoined = [
    candidate.subtitle,
    candidate.subject_name ?? "",
    candidate.badge,
    candidate.searchable_extra ?? "",
  ]
    .filter(Boolean)
    .join(" ");

  const rawSecondary = normalizeCaseOnly(secondaryJoined);
  const foldedSecondary = normalizeSearchText(secondaryJoined);

  // 1. Khớp chính xác tiêu đề (exact)
  if (rawTitle === rawQuery) {
    return 1000;
  }
  if (foldedTitle === foldedQuery) {
    return 950;
  }

  // 2. Khớp tiền tố tiêu đề (prefix)
  if (rawTitle.startsWith(rawQuery)) {
    return 800 - Math.min(50, rawTitle.length - rawQuery.length);
  }
  if (foldedTitle.startsWith(foldedQuery)) {
    return 750 - Math.min(50, foldedTitle.length - foldedQuery.length);
  }

  // 3. Khớp chuỗi con trong tiêu đề (substring)
  const rawTitleIdx = rawTitle.indexOf(rawQuery);
  if (rawTitleIdx !== -1) {
    return 620 - Math.min(80, rawTitleIdx);
  }
  const foldedTitleIdx = foldedTitle.indexOf(foldedQuery);
  if (foldedTitleIdx !== -1) {
    return 570 - Math.min(80, foldedTitleIdx);
  }

  // 4. Khớp chuỗi con ở thông tin phụ (subtitle, subject_name, badge, extra)
  if (rawSecondary.includes(rawQuery)) {
    return 380;
  }
  if (foldedSecondary.includes(foldedQuery)) {
    return 340;
  }

  // 5. Khớp toàn bộ từ khóa rời rạc trên tiêu đề + thông tin phụ
  if (foldedTokens.length > 1) {
    const combinedFolded = `${foldedTitle} ${foldedSecondary}`;
    const allPresent = foldedTokens.every((token) =>
      combinedFolded.includes(token)
    );
    if (allPresent) {
      const titleTokenHits = foldedTokens.filter((token) =>
        foldedTitle.includes(token)
      ).length;
      return 200 + titleTokenHits * 25;
    }
  }

  return 0;
}

/**
 * Xếp hạng kết quả tìm kiếm không phân biệt dấu tiếng Việt và hoa/thường:
 * Ưu tiên Khớp chính xác -> Khớp tiền tố -> Khớp chuỗi con -> Khớp phụ/từ khóa.
 */
export function rankSearchResults(
  query: string,
  candidates: ReadonlyArray<WorkspaceSearchCandidate>,
  limit = 20
): WorkspaceSearchResult[] {
  const rawQuery = normalizeCaseOnly(query);
  const foldedQuery = normalizeSearchText(query);
  if (!foldedQuery || candidates.length === 0 || limit <= 0) {
    return [];
  }

  const foldedTokens = foldedQuery.split(" ").filter((t) => t.length > 0);
  const scored: Array<{
    score: number;
    result: WorkspaceSearchResult;
  }> = [];

  for (const candidate of candidates) {
    const score = scoreCandidate(candidate, rawQuery, foldedQuery, foldedTokens);
    if (score > 0) {
      scored.push({
        score,
        result: {
          id: candidate.id,
          kind: candidate.kind,
          title: candidate.title,
          subtitle: candidate.subtitle,
          href: candidate.href,
          badge: candidate.badge,
          subject_name: candidate.subject_name,
        },
      });
    }
  }

  scored.sort((a, b) => {
    if (b.score !== a.score) {
      return b.score - a.score;
    }
    return a.result.title.localeCompare(b.result.title, "vi");
  });

  return scored.slice(0, limit).map((entry) => entry.result);
}

function buildStudyItemCandidateFromProjected(row: {
  id: string;
  itemType: "mcq" | "essay" | "sql";
  topicTag: string;
  taxonomyTag: SqlTaxonomyTag | null;
  isVerified: boolean;
  subjectName: string | null;
  sqlTitle: string | null;
  promptPreview: string | null;
  questionPreview: string | null;
}): WorkspaceSearchCandidate {
  const subjectName = row.subjectName ?? null;
  const verifySuffix = row.isVerified ? "" : " (Chờ hậu kiểm)";

  if (row.itemType === "sql") {
    const taxName = row.taxonomyTag
      ? (SQL_TAXONOMY_MAP[row.taxonomyTag]?.name ?? row.taxonomyTag)
      : null;
    return {
      id: row.id,
      kind: "sql",
      title: truncateText(row.sqlTitle || row.topicTag),
      subtitle: taxName
        ? `${row.topicTag} · ${taxName}${verifySuffix}`
        : `${row.topicTag}${verifySuffix}`,
      href: `/sql-lab/${row.id}`,
      badge: row.taxonomyTag ?? "SQL Lab",
      subject_name: subjectName,
      searchable_extra: `${row.promptPreview ?? ""} ${taxName ?? ""}`,
    };
  }

  if (row.itemType === "essay") {
    return {
      id: row.id,
      kind: "essay",
      title: truncateText(row.promptPreview || row.topicTag),
      subtitle: `${row.topicTag}${verifySuffix}`,
      href: row.isVerified ? "/essay" : "/verify",
      badge: "Tự luận",
      subject_name: subjectName,
      searchable_extra: row.topicTag,
    };
  }

  return {
    id: row.id,
    kind: "mcq",
    title: truncateText(row.questionPreview || row.topicTag),
    subtitle: `${row.topicTag}${verifySuffix}`,
    href: row.isVerified ? "/quiz" : "/verify",
    badge: "Trắc nghiệm",
    subject_name: subjectName,
    searchable_extra: row.topicTag,
  };
}

function buildDocumentCandidate(doc: {
  id: string;
  title: string;
  sourceType: string;
  parseStatus: string;
  processedPages: number;
  totalPages: number;
  subjectName: string | null;
}): WorkspaceSearchCandidate {
  return {
    id: doc.id,
    kind: "document",
    title: doc.title,
    subtitle: `${doc.sourceType.toUpperCase()} · ${doc.processedPages}/${doc.totalPages} trang (${doc.parseStatus})`,
    href: "/ingest",
    badge: "Tài liệu",
    subject_name: doc.subjectName ?? null,
  };
}

export const SEARCH_CANDIDATES_TTL_MS = 45_000;
export const MAX_SEARCH_CACHE_USERS = 20;

export interface SearchCacheEntry {
  expiresAt: number;
  candidates: WorkspaceSearchCandidate[];
}

const globalForSearchCache = globalThis as typeof globalThis & {
  __kpracticeSystemSearchCache?: Map<WorkspaceSearchType, SearchCacheEntry>;
  __kpracticePersonalSearchCache?: Map<string, SearchCacheEntry>;
};

function getSystemSearchCache() {
  if (!globalForSearchCache.__kpracticeSystemSearchCache) {
    globalForSearchCache.__kpracticeSystemSearchCache = new Map();
  }
  return globalForSearchCache.__kpracticeSystemSearchCache;
}

function getPersonalSearchCache() {
  if (!globalForSearchCache.__kpracticePersonalSearchCache) {
    globalForSearchCache.__kpracticePersonalSearchCache = new Map();
  }
  return globalForSearchCache.__kpracticePersonalSearchCache;
}

export function getValidPersonalSearchCacheEntry(
  cache: Map<string, SearchCacheEntry>,
  key: string,
  nowMs: number
): SearchCacheEntry | null {
  const cached = cache.get(key);
  if (!cached) {
    return null;
  }
  if (cached.expiresAt <= nowMs) {
    cache.delete(key);
    return null;
  }
  // LRU touch: xóa rồi ghi lại để đẩy key vừa truy cập về cuối Map
  cache.delete(key);
  cache.set(key, cached);
  return cached;
}

export function setBoundedPersonalSearchCacheEntry(
  cache: Map<string, SearchCacheEntry>,
  key: string,
  candidates: WorkspaceSearchCandidate[],
  nowMs: number,
  maxEntries = MAX_SEARCH_CACHE_USERS,
  ttlMs = SEARCH_CANDIDATES_TTL_MS
): void {
  for (const [entryKey, entry] of cache.entries()) {
    if (entry.expiresAt <= nowMs) {
      cache.delete(entryKey);
    }
  }
  if (cache.has(key)) {
    cache.delete(key);
  }
  while (cache.size >= maxEntries) {
    const oldestKey = cache.keys().next().value;
    if (oldestKey === undefined) break;
    cache.delete(oldestKey);
  }
  cache.set(key, {
    expiresAt: nowMs + ttlMs,
    candidates,
  });
}

/**
 * Tìm kiếm toàn bộ tài nguyên thuộc người dùng hiện tại (`subjects`, `study_items`, `documents`).
 */
export async function searchWorkspace(params: {
  userId: string;
  query: string;
  type?: WorkspaceSearchType;
  limit?: number;
}): Promise<WorkspaceSearchResponse> {
  const trimmedQuery = params.query.trim();
  const searchType: WorkspaceSearchType = params.type ?? "all";
  const limit = Math.max(1, Math.min(50, params.limit ?? 20));

  if (!trimmedQuery) {
    return {
      query: "",
      total: 0,
      results: [],
    };
  }

  const includeSubjects = searchType === "all" || searchType === "subject";
  const includeDocuments = searchType === "all" || searchType === "document";
  const includeItems =
    searchType === "all" ||
    searchType === "mcq" ||
    searchType === "essay" ||
    searchType === "sql";

  const nowMs = Date.now();
  const systemCache = getSystemSearchCache();
  const personalCache = getPersonalSearchCache();
  const personalCacheKey = `${params.userId}:${searchType}`;

  let systemCandidates: WorkspaceSearchCandidate[] | null = null;
  if (!includeDocuments && !includeItems) {
    systemCandidates = [];
  } else {
    const cachedSystem = systemCache.get(searchType);
    if (cachedSystem && cachedSystem.expiresAt > nowMs) {
      systemCandidates = cachedSystem.candidates;
    } else if (cachedSystem) {
      systemCache.delete(searchType);
    }
  }

  let personalCandidates: WorkspaceSearchCandidate[] | null =
    getValidPersonalSearchCacheEntry(personalCache, personalCacheKey, nowMs)
      ?.candidates ?? null;

  if (systemCandidates === null || personalCandidates === null) {
    await ensureSharedCatalogReady();

    const itemTypeCondition =
      searchType === "mcq" || searchType === "essay" || searchType === "sql"
        ? eq(studyItems.itemType, searchType)
        : null;

    const selectDocumentColumns = {
      id: documents.id,
      title: documents.title,
      sourceType: documents.sourceType,
      parseStatus: documents.parseStatus,
      processedPages: documents.processedPages,
      totalPages: documents.totalPages,
      subjectName: subjects.name,
    };

    const selectItemColumns = {
      id: studyItems.id,
      itemType: studyItems.itemType,
      topicTag: studyItems.topicTag,
      taxonomyTag: studyItems.taxonomyTag,
      isVerified: studyItems.isVerified,
      subjectName: subjects.name,
      sqlTitle: sql<string | null>`JSON_UNQUOTE(JSON_EXTRACT(${studyItems.contentJson}, '$.title'))`,
      promptPreview: sql<string | null>`LEFT(JSON_UNQUOTE(JSON_EXTRACT(${studyItems.contentJson}, '$.prompt_markdown')), 300)`,
      questionPreview: sql<string | null>`LEFT(JSON_UNQUOTE(JSON_EXTRACT(${studyItems.contentJson}, '$.question_markdown')), 300)`,
    };

    const [
      systemDocRows,
      systemItemRows,
      subjectRows,
      personalDocRows,
      personalItemRows,
    ] = await Promise.all([
      systemCandidates === null && includeDocuments
        ? appDb
            .select(selectDocumentColumns)
            .from(documents)
            .leftJoin(subjects, eq(documents.subjectId, subjects.id))
            .where(eq(documents.isSystem, true))
        : Promise.resolve([]),
      systemCandidates === null && includeItems
        ? appDb
            .select(selectItemColumns)
            .from(studyItems)
            .leftJoin(subjects, eq(studyItems.subjectId, subjects.id))
            .where(
              itemTypeCondition
                ? and(eq(studyItems.isSystem, true), itemTypeCondition)
                : eq(studyItems.isSystem, true)
            )
        : Promise.resolve([]),
      personalCandidates === null && includeSubjects
        ? getEffectiveSubjectsForUser(params.userId)
        : Promise.resolve([]),
      personalCandidates === null && includeDocuments
        ? appDb
            .select(selectDocumentColumns)
            .from(documents)
            .leftJoin(subjects, eq(documents.subjectId, subjects.id))
            .where(
              and(
                eq(documents.userId, params.userId),
                eq(documents.isSystem, false)
              )
            )
        : Promise.resolve([]),
      personalCandidates === null && includeItems
        ? appDb
            .select(selectItemColumns)
            .from(studyItems)
            .leftJoin(subjects, eq(studyItems.subjectId, subjects.id))
            .where(
              itemTypeCondition
                ? and(
                    eq(studyItems.userId, params.userId),
                    eq(studyItems.isSystem, false),
                    itemTypeCondition
                  )
                : and(
                    eq(studyItems.userId, params.userId),
                    eq(studyItems.isSystem, false)
                  )
            )
        : Promise.resolve([]),
    ]);

    const writeNow = Date.now();

    if (systemCandidates === null) {
      const builtSystem: WorkspaceSearchCandidate[] = [];
      for (const doc of systemDocRows) {
        builtSystem.push(buildDocumentCandidate(doc));
      }
      for (const item of systemItemRows) {
        builtSystem.push(buildStudyItemCandidateFromProjected(item));
      }
      systemCandidates = builtSystem;
      systemCache.set(searchType, {
        expiresAt: writeNow + SEARCH_CANDIDATES_TTL_MS,
        candidates: systemCandidates,
      });
    }

    if (personalCandidates === null) {
      const builtPersonal: WorkspaceSearchCandidate[] = [];
      for (const subj of subjectRows) {
        builtPersonal.push({
          id: subj.id,
          kind: "subject",
          title: subj.name,
          subtitle: subj.code
            ? `Mã HP: ${subj.code} · Ngày thi ${subj.examDate}`
            : `Ngày thi ${subj.examDate}`,
          href: "/subjects",
          badge: "Môn học",
          subject_name: subj.name,
          searchable_extra: subj.code ?? undefined,
        });
      }
      for (const doc of personalDocRows) {
        builtPersonal.push(buildDocumentCandidate(doc));
      }
      for (const item of personalItemRows) {
        builtPersonal.push(buildStudyItemCandidateFromProjected(item));
      }
      personalCandidates = builtPersonal;
      setBoundedPersonalSearchCacheEntry(
        personalCache,
        personalCacheKey,
        personalCandidates,
        writeNow
      );
    }
  }

  const candidates = [...personalCandidates, ...systemCandidates];
  const allMatches = rankSearchResults(
    trimmedQuery,
    candidates,
    candidates.length
  );

  return {
    query: trimmedQuery,
    total: allMatches.length,
    results: allMatches.slice(0, limit),
  };
}
