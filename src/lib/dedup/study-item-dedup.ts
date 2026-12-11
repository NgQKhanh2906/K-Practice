import crypto from "node:crypto";
import type {
  EssayContent,
  McqContent,
  SqlContent,
  StudyItemContent,
} from "@/lib/db/schema";

export type DedupItemType = "mcq" | "essay" | "sql";

export interface DedupCandidate<TMeta = unknown> {
  id: string;
  itemType: DedupItemType;
  contentJson: StudyItemContent;
  isVerified?: boolean;
  isSystem?: boolean;
  confidenceScore?: number;
  fsrsReps?: number;
  fsrsStability?: number;
  meta?: TMeta;
}

export interface DuplicateGroupResult<TMeta = unknown> {
  reason: string;
  winner: DedupCandidate<TMeta>;
  losers: Array<DedupCandidate<TMeta>>;
}

export interface DeduplicationResult<TMeta = unknown> {
  kept: Array<DedupCandidate<TMeta>>;
  removed: Array<{
    loser: DedupCandidate<TMeta>;
    winnerId: string;
    reason: string;
  }>;
  groups: Array<DuplicateGroupResult<TMeta>>;
  stats: {
    inputCount: number;
    keptCount: number;
    removedCount: number;
    byType: Record<
      DedupItemType,
      { input: number; kept: number; removed: number }
    >;
  };
}

function sha256Short(value: string): string {
  return crypto.createHash("sha256").update(value).digest("hex").slice(0, 32);
}

/**
 * Chuẩn hóa văn bản câu hỏi/đáp án để so khớp trùng lặp bất biến theo định dạng,
 * số thứ tự câu (VD: "Câu 12:", "Bài 3.", "12)"), dấu nhấn Markdown và khoảng trắng.
 */
export function normalizeStudyText(raw: string | null | undefined): string {
  if (!raw) return "";
  let s = raw.normalize("NFC").toLowerCase();

  // Strip markdown links [text](url) -> text and emphasis markers
  s = s.replace(/\[([^\]]+)\]\([^)]+\)/g, "$1");
  s = s.replace(/[*_`~#>]+/g, " ");

  // Strip repeated leading question/item prefixes ("Câu 12:", "Câu hỏi 5.", "Bài 3 -", "12)", "[12]")
  for (let i = 0; i < 3; i += 1) {
    const next = s
      .replace(
        /^\s*(?:câu\s*hỏi|câu|bài|question|q|ch|đề)\s*#?\s*\d+(?:\.\d+)?\s*[:.)\-–—/]*\s*/i,
        ""
      )
      .replace(/^\s*[\[(]?\d{1,4}(?:\.\d+)?[\])]?\s*[:.)\-–—]+\s*/, "");
    if (next === s) break;
    s = next;
  }

  // Normalize quotes, dashes, and punctuation to spaces (keep letters, Vietnamese diacritics, digits, math ops)
  s = s
    .replace(/[“”"'‘’`]/g, "")
    .replace(/[–—]/g, "-")
    .replace(/[^\p{L}\p{N}+\-*/=<>^%_]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();

  return s;
}

/**
 * Chuẩn hóa nội dung một phương án trắc nghiệm (bỏ nhãn A./B./C./D.).
 */
export function normalizeMcqOption(raw: string | null | undefined): string {
  if (!raw) return "";
  const stripped = raw
    .normalize("NFC")
    .trim()
    .replace(/^\s*[([]?[A-Fa-f][)\].:\-–—]+\s+/, "");
  return normalizeStudyText(stripped);
}

/**
 * Chuẩn hóa câu lệnh SQL (bỏ comment, gom khoảng trắng, bỏ dấu ; cuối).
 */
export function normalizeSqlCode(raw: string | null | undefined): string {
  if (!raw) return "";
  return raw
    .replace(/--[^\n]*/g, " ")
    .replace(/\/\*[\s\S]*?\*\//g, " ")
    .replace(/\s+/g, " ")
    .replace(/;\s*$/, "")
    .trim()
    .toLowerCase();
}

function tokenizeNormalized(normText: string): Set<string> {
  const tokens = normText
    .split(" ")
    .map((t) => t.trim())
    .filter((t) => t.length >= 2);
  return new Set(tokens);
}

export function jaccardSimilarity(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 && b.size === 0) return 1;
  if (a.size === 0 || b.size === 0) return 0;
  let intersection = 0;
  const [smaller, larger] = a.size <= b.size ? [a, b] : [b, a];
  for (const item of smaller) {
    if (larger.has(item)) intersection += 1;
  }
  const union = a.size + b.size - intersection;
  return union === 0 ? 0 : intersection / union;
}

interface IndexedItem<TMeta> {
  candidate: DedupCandidate<TMeta>;
  index: number;
  primaryKey: string;
  secondaryKey: string | null;
  normStem: string;
  stemTokens: Set<string>;
  mcqOptionsSet: Set<string>;
  mcqCorrectText: string;
  sqlRefNorm: string;
  sqlMode: string;
}

function buildIndexedItem<TMeta>(
  candidate: DedupCandidate<TMeta>,
  index: number
): IndexedItem<TMeta> {
  if (candidate.itemType === "mcq") {
    const mcq = candidate.contentJson as McqContent;
    const normStem = normalizeStudyText(mcq.question_markdown);
    const normOptions = (Array.isArray(mcq.options) ? mcq.options : [])
      .map(normalizeMcqOption)
      .filter(Boolean);
    const sortedOptions = [...normOptions].sort();
    const correctIdx =
      typeof mcq.correct_answer === "number" ? mcq.correct_answer : -1;
    const correctRaw =
      correctIdx >= 0 && Array.isArray(mcq.options)
        ? mcq.options[correctIdx]
        : "";
    const mcqCorrectText = normalizeMcqOption(correctRaw);

    return {
      candidate,
      index,
      primaryKey: `mcq:${sha256Short(`${normStem}||${sortedOptions.join("|")}`)}`,
      secondaryKey:
        normStem.length >= 20 ? `mcq_stem:${sha256Short(normStem)}` : null,
      normStem,
      stemTokens: tokenizeNormalized(normStem),
      mcqOptionsSet: new Set(normOptions),
      mcqCorrectText,
      sqlRefNorm: "",
      sqlMode: "",
    };
  }

  if (candidate.itemType === "essay") {
    const essay = candidate.contentJson as EssayContent;
    const normStem = normalizeStudyText(essay.prompt_markdown);
    return {
      candidate,
      index,
      primaryKey: `essay:${sha256Short(normStem)}`,
      secondaryKey: null,
      normStem,
      stemTokens: tokenizeNormalized(normStem),
      mcqOptionsSet: new Set(),
      mcqCorrectText: "",
      sqlRefNorm: "",
      sqlMode: "",
    };
  }

  const sqlItem = candidate.contentJson as SqlContent;
  const normPrompt = normalizeStudyText(sqlItem.prompt_markdown);
  const normTitle = normalizeStudyText(
    (sqlItem.title ?? "").replace(/^[A-Z]{2,8}[-_]?\d{1,5}\s*[:\-–—]?\s*/i, "")
  );
  const sqlRefNorm = normalizeSqlCode(sqlItem.reference_sql);
  const sqlMode = sqlItem.grading_mode ?? "dql";

  return {
    candidate,
    index,
    primaryKey: `sql:${sha256Short(`${sqlMode}||${normPrompt || normTitle}`)}`,
    secondaryKey:
      sqlRefNorm.length >= 16
        ? `sql_ref:${sha256Short(`${sqlMode}||${sqlRefNorm}`)}`
        : null,
    normStem: normPrompt || normTitle,
    stemTokens: tokenizeNormalized(normPrompt || normTitle),
    mcqOptionsSet: new Set(),
    mcqCorrectText: "",
    sqlRefNorm,
    sqlMode,
  };
}

/**
 * Chấm điểm chất lượng của một bản ghi trùng lặp để luôn giữ lại 1 bản đầy đủ và tốt nhất.
 */
export function scoreStudyItemQuality(candidate: DedupCandidate): number {
  let score = 0;

  if (candidate.isVerified) score += 1000;
  if (candidate.isSystem) score += 500;
  score += Math.min(200, (candidate.fsrsReps ?? 0) * 25);
  score += Math.min(100, Math.round((candidate.fsrsStability ?? 0) * 5));
  score += Math.round((candidate.confidenceScore ?? 0) * 80);

  if (candidate.itemType === "mcq") {
    const mcq = candidate.contentJson as McqContent;
    const nonEmptyOpts = (Array.isArray(mcq.options) ? mcq.options : []).filter(
      (o) => typeof o === "string" && o.trim().length > 0
    );
    if (nonEmptyOpts.length >= 4) score += 100;
    const explanationLen = (mcq.explanation ?? "").trim().length;
    if (explanationLen > 0) {
      score += 150 + Math.min(50, Math.floor(explanationLen / 10));
    }
    if (mcq.source_page != null) score += 20;
  } else if (candidate.itemType === "essay") {
    const essay = candidate.contentJson as EssayContent;
    if (essay.source_origin === "merged") score += 200;
    const answerLen = (essay.model_answer_markdown ?? "").trim().length;
    score += Math.min(200, Math.floor(answerLen / 15));
    if (
      /```(?:os-visual|mermaid)/i.test(essay.model_answer_markdown ?? "")
    ) {
      score += 120;
    }
    if (Array.isArray(essay.rubric_checklist) && essay.rubric_checklist.length > 0) {
      score += 100 + essay.rubric_checklist.length * 10;
    }
    if (essay.point_tier != null) score += 40;
    if (Array.isArray(essay.key_takeaways) && essay.key_takeaways.length > 0) {
      score += 30;
    }
  } else {
    const sqlItem = candidate.contentJson as SqlContent;
    if (sqlItem.sandbox_verified) score += 250;
    if ((sqlItem.setup_ddl_sql ?? "").trim().length > 0) score += 80;
    if ((sqlItem.seed_dml_sql ?? "").trim().length > 0) score += 60;
    if (Array.isArray(sqlItem.parsons_blocks) && sqlItem.parsons_blocks.length >= 2) {
      score += 50;
    }
    if ((sqlItem.explanation ?? "").trim().length > 0) score += 50;
  }

  return score;
}

/**
 * Bổ sung các trường metadata còn thiếu cho bản ghi thắng cuộc từ các bản ghi trùng bị loại.
 */
export function mergeWinnerMetadata<TMeta>(
  winner: DedupCandidate<TMeta>,
  losers: Array<DedupCandidate<TMeta>>
): DedupCandidate<TMeta> {
  if (losers.length === 0) return winner;

  if (winner.itemType === "mcq") {
    const base = { ...(winner.contentJson as McqContent) };
    for (const loser of losers) {
      const other = loser.contentJson as McqContent;
      if (!base.explanation?.trim() && other.explanation?.trim()) {
        base.explanation = other.explanation;
      }
      if (base.source_page == null && other.source_page != null) {
        base.source_page = other.source_page;
      }
    }
    return { ...winner, contentJson: base };
  }

  if (winner.itemType === "essay") {
    const base = { ...(winner.contentJson as EssayContent) };
    for (const loser of losers) {
      const other = loser.contentJson as EssayContent;
      if (
        (!Array.isArray(base.rubric_checklist) ||
          base.rubric_checklist.length === 0) &&
        Array.isArray(other.rubric_checklist) &&
        other.rubric_checklist.length > 0
      ) {
        base.rubric_checklist = other.rubric_checklist;
      }
      if (base.point_tier == null && other.point_tier != null) {
        base.point_tier = other.point_tier;
      }
      if (!base.question_code && other.question_code) {
        base.question_code = other.question_code;
      }
      if (
        (!Array.isArray(base.key_takeaways) || base.key_takeaways.length === 0) &&
        Array.isArray(other.key_takeaways) &&
        other.key_takeaways.length > 0
      ) {
        base.key_takeaways = other.key_takeaways;
      }
      if (base.source_page == null && other.source_page != null) {
        base.source_page = other.source_page;
      }
    }
    return { ...winner, contentJson: base };
  }

  const base = { ...(winner.contentJson as SqlContent) };
  for (const loser of losers) {
    const other = loser.contentJson as SqlContent;
    if (!base.explanation?.trim() && other.explanation?.trim()) {
      base.explanation = other.explanation;
    }
    if (!base.faded_template?.trim() && other.faded_template?.trim()) {
      base.faded_template = other.faded_template;
    }
    if (
      (!Array.isArray(base.parsons_blocks) || base.parsons_blocks.length === 0) &&
      Array.isArray(other.parsons_blocks) &&
      other.parsons_blocks.length > 0
    ) {
      base.parsons_blocks = other.parsons_blocks;
    }
  }
  return { ...winner, contentJson: base };
}

function matchPairReason<TMeta>(
  a: IndexedItem<TMeta>,
  b: IndexedItem<TMeta>
): string | null {
  if (a.candidate.itemType !== b.candidate.itemType) return null;

  if (a.primaryKey === b.primaryKey) {
    return "exact_canonical_match";
  }

  if (a.candidate.itemType === "mcq") {
    if (a.normStem.length >= 24 && a.normStem === b.normStem) {
      const optSim = jaccardSimilarity(a.mcqOptionsSet, b.mcqOptionsSet);
      const sameAnswer =
        a.mcqCorrectText.length > 0 && a.mcqCorrectText === b.mcqCorrectText;
      if (optSim >= 0.75 || sameAnswer) {
        return "mcq_same_stem_and_answer";
      }
    }
    if (
      a.normStem.length >= 32 &&
      b.normStem.length >= 32 &&
      a.mcqCorrectText.length > 0 &&
      a.mcqCorrectText === b.mcqCorrectText
    ) {
      const stemSim = jaccardSimilarity(a.stemTokens, b.stemTokens);
      const optSim = jaccardSimilarity(a.mcqOptionsSet, b.mcqOptionsSet);
      if (stemSim >= 0.88 && optSim >= 0.75) {
        return "mcq_near_duplicate";
      }
    }
    return null;
  }

  if (a.candidate.itemType === "essay") {
    if (a.normStem.length >= 36 && b.normStem.length >= 36) {
      const stemSim = jaccardSimilarity(a.stemTokens, b.stemTokens);
      if (stemSim >= 0.88) {
        return "essay_near_duplicate";
      }
    }
    return null;
  }

  // SQL
  if (
    a.secondaryKey &&
    b.secondaryKey &&
    a.secondaryKey === b.secondaryKey &&
    a.sqlMode === b.sqlMode
  ) {
    return "sql_same_reference_query";
  }
  return null;
}

/**
 * Lọc trùng danh sách study_items thuộc cùng một môn học, chỉ giữ lại 1 bản chất lượng nhất
 * cho mỗi nhóm trùng và hợp nhất metadata bổ trợ từ các bản bị loại.
 */
export function deduplicateStudyItems<TMeta = unknown>(
  candidates: Array<DedupCandidate<TMeta>>
): DeduplicationResult<TMeta> {
  const indexed = candidates.map((c, i) => buildIndexedItem(c, i));

  // Cluster items using exact hash buckets + safe near-duplicate pass per type
  const primaryMap = new Map<string, number>();
  const secondaryMap = new Map<string, number[]>();
  const clusters: Array<{
    representative: IndexedItem<TMeta>;
    members: Array<IndexedItem<TMeta>>;
    reason: string;
  }> = [];

  for (const item of indexed) {
    // Fast O(1) exact match lookup
    const exactClusterIdx = primaryMap.get(item.primaryKey);
    if (exactClusterIdx !== undefined) {
      clusters[exactClusterIdx].members.push(item);
      continue;
    }

    // Secondary hash bucket lookup (same MCQ stem or same SQL reference query)
    let matchedClusterIdx: number | undefined;
    let matchedReason: string | null = null;
    if (item.secondaryKey) {
      const bucket = secondaryMap.get(item.secondaryKey);
      if (bucket) {
        for (const cIdx of bucket) {
          const reason = matchPairReason(clusters[cIdx].representative, item);
          if (reason) {
            matchedClusterIdx = cIdx;
            matchedReason = reason;
            break;
          }
        }
      }
    }

    // Bounded near-duplicate check against existing clusters of same itemType
    if (matchedClusterIdx === undefined && item.normStem.length >= 32) {
      for (let cIdx = 0; cIdx < clusters.length; cIdx += 1) {
        const rep = clusters[cIdx].representative;
        if (rep.candidate.itemType !== item.candidate.itemType) continue;
        // Quick length-ratio filter to skip clearly unrelated items fast
        const lenRatio =
          Math.min(rep.normStem.length, item.normStem.length) /
          Math.max(rep.normStem.length, item.normStem.length);
        if (lenRatio < 0.72) continue;

        const reason = matchPairReason(rep, item);
        if (reason) {
          matchedClusterIdx = cIdx;
          matchedReason = reason;
          break;
        }
      }
    }

    if (matchedClusterIdx !== undefined) {
      clusters[matchedClusterIdx].members.push(item);
      if (
        matchedReason &&
        clusters[matchedClusterIdx].reason === "exact_canonical_match"
      ) {
        clusters[matchedClusterIdx].reason = matchedReason;
      }
      continue;
    }

    const newIdx = clusters.length;
    clusters.push({
      representative: item,
      members: [item],
      reason: "exact_canonical_match",
    });
    primaryMap.set(item.primaryKey, newIdx);
    if (item.secondaryKey) {
      const list = secondaryMap.get(item.secondaryKey) ?? [];
      list.push(newIdx);
      secondaryMap.set(item.secondaryKey, list);
    }
  }

  const kept: Array<DedupCandidate<TMeta>> = [];
  const removed: Array<{
    loser: DedupCandidate<TMeta>;
    winnerId: string;
    reason: string;
  }> = [];
  const groups: Array<DuplicateGroupResult<TMeta>> = [];

  const byType: Record<
    DedupItemType,
    { input: number; kept: number; removed: number }
  > = {
    mcq: { input: 0, kept: 0, removed: 0 },
    essay: { input: 0, kept: 0, removed: 0 },
    sql: { input: 0, kept: 0, removed: 0 },
  };

  for (const c of candidates) {
    byType[c.itemType].input += 1;
  }

  for (const cluster of clusters) {
    if (cluster.members.length === 1) {
      const only = cluster.members[0].candidate;
      kept.push(only);
      byType[only.itemType].kept += 1;
      continue;
    }

    const sorted = [...cluster.members].sort((a, b) => {
      const scoreDiff =
        scoreStudyItemQuality(b.candidate) - scoreStudyItemQuality(a.candidate);
      if (scoreDiff !== 0) return scoreDiff;
      return a.index - b.index;
    });

    const rawWinner = sorted[0].candidate;
    const losers = sorted.slice(1).map((m) => m.candidate);
    const mergedWinner = mergeWinnerMetadata(rawWinner, losers);

    kept.push(mergedWinner);
    byType[mergedWinner.itemType].kept += 1;

    for (const loser of losers) {
      removed.push({
        loser,
        winnerId: mergedWinner.id,
        reason: cluster.reason,
      });
      byType[loser.itemType].removed += 1;
    }

    groups.push({
      reason: cluster.reason,
      winner: mergedWinner,
      losers,
    });
  }

  return {
    kept,
    removed,
    groups,
    stats: {
      inputCount: candidates.length,
      keptCount: kept.length,
      removedCount: removed.length,
      byType,
    },
  };
}

/**
 * Kiểm tra nhanh xem một câu hỏi mới có bị trùng với tập câu hỏi đã tồn tại hay không.
 */
export function createDuplicateChecker(existing: DedupCandidate[]) {
  const indexedExisting = existing.map((c, idx) => buildIndexedItem(c, idx));
  const primarySet = new Set<string>(indexedExisting.map((x) => x.primaryKey));
  const secondaryMap = new Map<string, Array<IndexedItem<unknown>>>();
  for (const x of indexedExisting) {
    if (x.secondaryKey) {
      const list = secondaryMap.get(x.secondaryKey) ?? [];
      list.push(x);
      secondaryMap.set(x.secondaryKey, list);
    }
  }

  return {
    isDuplicateAndRemember(candidate: DedupCandidate): boolean {
      const idxItem = buildIndexedItem(candidate, indexedExisting.length);
      if (primarySet.has(idxItem.primaryKey)) {
        return true;
      }

      if (idxItem.secondaryKey) {
        const bucket = secondaryMap.get(idxItem.secondaryKey);
        if (bucket?.some((other) => Boolean(matchPairReason(other, idxItem)))) {
          return true;
        }
      }

      if (idxItem.normStem.length >= 32) {
        for (const other of indexedExisting) {
          if (other.candidate.itemType !== idxItem.candidate.itemType) continue;
          const lenRatio =
            Math.min(other.normStem.length, idxItem.normStem.length) /
            Math.max(other.normStem.length, idxItem.normStem.length);
          if (lenRatio < 0.72) continue;
          if (matchPairReason(other, idxItem)) {
            return true;
          }
        }
      }

      // Not a duplicate — register it so subsequent items in the same batch also dedup against it
      indexedExisting.push(idxItem);
      primarySet.add(idxItem.primaryKey);
      if (idxItem.secondaryKey) {
        const list = secondaryMap.get(idxItem.secondaryKey) ?? [];
        list.push(idxItem);
        secondaryMap.set(idxItem.secondaryKey, list);
      }
      return false;
    },
  };
}
