import { z } from "zod";
import { SQL_TAXONOMY_TAGS } from "@/lib/ai/schemas";

export const ankiExportRequestSchema = z.object({
  subject_id: z.string().trim().min(1).optional(),
  item_types: z
    .array(z.enum(["mcq", "essay", "sql"]))
    .min(1, "Chọn ít nhất 1 loại thẻ để xuất.")
    .optional(),
  taxonomy_tag: z.enum(SQL_TAXONOMY_TAGS).optional(),
  only_weak: z.boolean().optional().default(false),
});

export type AnkiExportRequest = z.infer<typeof ankiExportRequestSchema>;

const dateLikeSchema = z.union([z.string().min(1), z.date()]);
const decimalLikeSchema = z.union([z.number(), z.string()]);

const backupSubjectSchema = z.object({
  id: z.string().trim().min(1).max(36),
  name: z.string().trim().min(1).max(160),
  code: z.string().max(32).nullable().optional().default(null),
  exam_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "exam_date phải có định dạng YYYY-MM-DD"),
  buffer_days: z.number().int().min(0).max(30).default(2),
  severity_weight: decimalLikeSchema.default("1.00"),
  daily_unit_minutes: z.number().int().min(1).max(180).default(3),
  target_retention: decimalLikeSchema.default("0.90"),
  mastery_score: decimalLikeSchema.default("0.000"),
  color: z.string().regex(/^#[0-9A-Fa-f]{6}$/).default("#2563EB"),
  created_at: dateLikeSchema.optional(),
  updated_at: dateLikeSchema.optional(),
});

const backupDocumentSchema = z.object({
  id: z.string().trim().min(1).max(36),
  subject_id: z.string().trim().min(1).max(36),
  title: z.string().trim().min(1).max(255),
  source_type: z.enum(["pdf", "image", "docx", "gdrive", "html_dblab"]),
  storage_key: z.string().max(500).nullable().optional().default(null),
  external_id: z.string().max(255).nullable().optional().default(null),
  content_hash: z.string().trim().min(1).max(64),
  parse_status: z
    .enum(["pending", "processing", "paused_rate_limit", "completed", "failed"])
    .default("completed"),
  total_pages: z.number().int().min(0).default(1),
  processed_pages: z.number().int().min(0).default(0),
  raw_markdown: z.string().nullable().optional().default(null),
  error_message: z.string().nullable().optional().default(null),
  created_at: dateLikeSchema.optional(),
  updated_at: dateLikeSchema.optional(),
});

const backupStudyItemSchema = z.object({
  id: z.string().trim().min(1).max(36),
  subject_id: z.string().trim().min(1).max(36),
  document_id: z.string().trim().min(1).max(36).nullable().optional().default(null),
  item_type: z.enum(["mcq", "essay", "sql"]),
  topic_tag: z.string().trim().min(1).max(120).default("Chung"),
  taxonomy_tag: z.enum(SQL_TAXONOMY_TAGS).nullable().optional().default(null),
  difficulty_level: z.number().int().min(1).max(5).default(2),
  confidence_score: decimalLikeSchema.default("1.00"),
  content_json: z.record(z.string(), z.unknown()),
  source_chunk_ids: z
    .array(
      z.object({
        chunk_id: z.string(),
        page_number: z.number().int().min(1),
      })
    )
    .nullable()
    .optional()
    .default(null),
  is_verified: z.boolean().default(true),
  created_at: dateLikeSchema.optional(),
  updated_at: dateLikeSchema.optional(),
});

const backupFsrsCardSchema = z.object({
  id: z.string().trim().min(1).max(36),
  study_item_id: z.string().trim().min(1).max(36),
  state: z.enum(["new", "learning", "review", "relearning"]).default("new"),
  due: dateLikeSchema,
  stability: z.number().default(0),
  difficulty: z.number().default(0),
  elapsed_days: z.number().int().min(0).default(0),
  scheduled_days: z.number().int().min(0).default(0),
  reps: z.number().int().min(0).default(0),
  lapses: z.number().int().min(0).default(0),
  consecutive_again: z.number().int().min(0).default(0),
  last_review: dateLikeSchema.nullable().optional().default(null),
  created_at: dateLikeSchema.optional(),
  updated_at: dateLikeSchema.optional(),
});

const backupReviewLogSchema = z.object({
  id: z.string().trim().min(1).max(36),
  card_id: z.string().trim().min(1).max(36),
  rating: z.number().int().min(1).max(4),
  state_before: z.enum(["new", "learning", "review", "relearning"]),
  elapsed_days: z.number().int().min(0).default(0),
  scheduled_days: z.number().int().min(0).default(0),
  duration_ms: z.number().int().min(0).default(0),
  feynman_explanation: z.string().nullable().optional().default(null),
  ai_feedback_json: z.record(z.string(), z.unknown()).nullable().optional().default(null),
  reviewed_at: dateLikeSchema,
});

const backupExamAttemptSchema = z.object({
  id: z.string().trim().min(1).max(36),
  subject_id: z.string().trim().min(1).max(36),
  mode: z.enum(["chapter", "mock", "weakness", "interleaved"]),
  config_json: z.record(z.string(), z.unknown()).default({}),
  item_ids: z.array(z.string()).default([]),
  answers_json: z.record(z.string(), z.unknown()).nullable().optional().default(null),
  score: decimalLikeSchema.nullable().optional().default(null),
  correct_count: z.number().int().min(0).default(0),
  total_count: z.number().int().min(0).default(0),
  time_spent_sec: z.number().int().min(0).default(0),
  started_at: dateLikeSchema,
  completed_at: dateLikeSchema.nullable().optional().default(null),
});

export const backupPayloadSchema = z.object({
  version: z.string().optional().default("1.0"),
  exported_at: z.string().optional(),
  subjects: z.array(backupSubjectSchema).default([]),
  documents: z.array(backupDocumentSchema).default([]),
  study_items: z.array(backupStudyItemSchema).default([]),
  fsrs_cards: z.array(backupFsrsCardSchema).default([]),
  review_logs: z.array(backupReviewLogSchema).default([]),
  exam_attempts: z.array(backupExamAttemptSchema).default([]),
});

export type BackupPayload = z.infer<typeof backupPayloadSchema>;
