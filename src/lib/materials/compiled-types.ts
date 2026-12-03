import crypto from "node:crypto";
import type {
  EssayContent,
  McqContent,
  RubricChecklistItem,
  SqlContent,
  SqlTaxonomyTag,
} from "@/lib/db/schema";
import type { MarkdownChunk } from "@/lib/rag/chunker";

export const COMPILED_DIR_NAME = ".compiled";

export interface CompiledStudyItem {
  external_key: string;
  item_type: "mcq" | "essay" | "sql";
  topic_tag: string;
  taxonomy_tag: SqlTaxonomyTag | null;
  difficulty_level: number;
  confidence_score: number;
  source_page: number | null;
  content_json: McqContent | EssayContent | SqlContent;
}

export interface CompiledDocumentArtifact {
  relative_path: string;
  title: string;
  source_type: "pdf" | "image" | "docx" | "html_dblab";
  content_hash: string;
  total_pages: number;
  raw_markdown: string;
  chunks: Array<
    MarkdownChunk & {
      embedding: number[] | null;
    }
  >;
  items: CompiledStudyItem[];
  compiled_at: string;
  used_ai: boolean;
}

export interface SubjectManifestFileEntry {
  sha256: string;
  artifact_file: string;
  source_type: CompiledDocumentArtifact["source_type"];
  chunks_count: number;
  items_count: number;
  compiled_at: string;
}

export interface SubjectCompiledManifest {
  subject_name: string;
  subject_slug: string;
  config: {
    code: string | null;
    exam_date: string;
    buffer_days: number;
    severity_weight: number;
    daily_unit_minutes: number;
    color: string;
  };
  files: Record<string, SubjectManifestFileEntry>;
  updated_at: string;
}

/**
 * Sinh UUID v4-format tất định từ khóa định danh để đảm bảo upsert idempotent.
 */
export function deterministicUuid(namespaceKey: string): string {
  const hash = crypto.createHash("sha256").update(namespaceKey).digest();
  const bytes = Buffer.from(hash.subarray(0, 16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = bytes.toString("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
}

export function slugifySubjectName(name: string): string {
  const folded = name
    .normalize("NFC")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  if (folded) return folded.slice(0, 80);
  return `subj-${crypto.createHash("sha256").update(name).digest("hex").slice(0, 12)}`;
}

export function buildFallbackEssayChecklist(
  modelAnswer: string,
  firstChunkId: string | null,
  sourcePage: number
): RubricChecklistItem[] {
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
