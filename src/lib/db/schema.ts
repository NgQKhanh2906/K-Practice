import { sql } from "drizzle-orm";
import type {
  BankManifestItem,
  PdfPreset,
  SourceInventoryItem,
  StudyGuideAuditReport,
  StudyGuideV1,
  SubjectProfile,
} from "../study-guides/types";
import {
  boolean,
  char,
  date,
  datetime,
  decimal,
  double,
  index,
  int,
  json,
  longtext,
  mysqlEnum,
  mysqlTable,
  text,
  tinyint,
  uniqueIndex,
  varchar,
} from "drizzle-orm/mysql-core";

// ==========================================
// 1. Exported JSON Payload & Domain Types
// ==========================================

export type SqlTaxonomyTag =
  | "01_modification"
  | "02_aggregation"
  | "03_grouping_having"
  | "04_pivoting"
  | "05_set_operations"
  | "06_relational_division"
  | "07_complex_join"
  | "08_filtering"
  | "09_retrieval"
  | "10_complex";

export interface McqContent {
  question_markdown: string;
  options: string[];
  correct_answer: number;
  explanation: string;
  source_page?: number | null;
}

export interface RubricChecklistItem {
  id: string;
  key_concept: string;
  point_weight: number;
  source_chunk_id: string;
  source_page: number;
}

export type EssaySourceOrigin = "pdf" | "word" | "merged";

export interface EssayContent {
  prompt_markdown: string;
  model_answer_markdown: string;
  rubric_checklist: RubricChecklistItem[];
  point_tier?: 1 | 2 | 3 | 4 | null;
  question_code?: string | null;
  source_origin?: EssaySourceOrigin | null;
  chapter?: string | null;
  key_takeaways?: string[];
  source_page?: number | null;
}

export interface DdlAssertions {
  expected_tables: string[];
  valid_inserts: string[];
  invalid_inserts_must_fail: string[];
}

export interface ParsonsBlock {
  id: string;
  code: string;
  order_index: number | null;
  is_distractor: boolean;
}

export interface SqlContent {
  title: string;
  prompt_markdown: string;
  grading_mode: "dql" | "dml" | "ddl";
  check_order: boolean;
  strict_column_names: boolean;
  target_tables: string[];
  setup_ddl_sql: string;
  seed_dml_sql: string;
  ddl_assertions: DdlAssertions | null;
  reference_sql: string;
  faded_template: string;
  parsons_blocks: ParsonsBlock[];
  explanation: string;
  sandbox_verified?: boolean;
}

export type StudyItemContent = McqContent | EssayContent | SqlContent;

export interface PomodoroBlock {
  label: string;
  minutes: number;
  focus_task: string;
  done: boolean;
}

export interface AllocationItem {
  subject_id: string;
  subject_name: string;
  days_left: number;
  effective_days: number;
  target_retention: number;
  allocated_mins: number;
  completed_mins: number;
  pomodoro_blocks: PomodoroBlock[];
}

export interface EssayChecklistFeedbackItem {
  checklist_id: string;
  status: "full" | "partial" | "missing";
  student_quote: string;
  comment: string;
}

export interface AiFeedbackJson {
  feedback_type: "essay_checklist" | "sql_diff" | "feynman";
  total_score_pct?: number;
  items?: EssayChecklistFeedbackItem[];
  verdict?: string;
  summary?: string;
}

// ==========================================
// 2. Auth Tables (Better Auth + K-Practice)
// ==========================================

export const users = mysqlTable("users", {
  id: varchar("id", { length: 36 }).primaryKey(),
  name: varchar("name", { length: 120 }).notNull(),
  email: varchar("email", { length: 255 }).notNull().unique(),
  emailVerified: boolean("email_verified").notNull().default(false),
  image: varchar("image", { length: 500 }),
  dailyBudgetMins: int("daily_budget_mins", { unsigned: true })
    .notNull()
    .default(240),
  feynmanGateEnabled: boolean("feynman_gate_enabled")
    .notNull()
    .default(false),
  classCode: varchar("class_code", { length: 24 }),
  leaderboardOptIn: boolean("leaderboard_opt_in").notNull().default(false),
  encryptedGeminiKeys: text("encrypted_gemini_keys"),
  mcpTokenHash: varchar("mcp_token_hash", { length: 128 }),
  createdAt: datetime("created_at", { fsp: 3 })
    .notNull()
    .default(sql`CURRENT_TIMESTAMP(3)`),
  updatedAt: datetime("updated_at", { fsp: 3 })
    .notNull()
    .default(sql`CURRENT_TIMESTAMP(3)`),
});

export const sessions = mysqlTable("sessions", {
  id: varchar("id", { length: 36 }).primaryKey(),
  userId: varchar("user_id", { length: 36 })
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  token: varchar("token", { length: 255 }).notNull().unique(),
  expiresAt: datetime("expires_at", { fsp: 3 }).notNull(),
  ipAddress: varchar("ip_address", { length: 64 }),
  userAgent: varchar("user_agent", { length: 500 }),
  createdAt: datetime("created_at", { fsp: 3 })
    .notNull()
    .default(sql`CURRENT_TIMESTAMP(3)`),
  updatedAt: datetime("updated_at", { fsp: 3 })
    .notNull()
    .default(sql`CURRENT_TIMESTAMP(3)`),
});

export const accounts = mysqlTable("accounts", {
  id: varchar("id", { length: 36 }).primaryKey(),
  userId: varchar("user_id", { length: 36 })
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  accountId: varchar("account_id", { length: 255 }).notNull(),
  providerId: varchar("provider_id", { length: 50 }).notNull(),
  accessToken: text("access_token"),
  refreshToken: text("refresh_token"),
  idToken: text("id_token"),
  accessTokenExpiresAt: datetime("access_token_expires_at", { fsp: 3 }),
  refreshTokenExpiresAt: datetime("refresh_token_expires_at", { fsp: 3 }),
  scope: varchar("scope", { length: 500 }),
  password: varchar("password", { length: 255 }),
  createdAt: datetime("created_at", { fsp: 3 })
    .notNull()
    .default(sql`CURRENT_TIMESTAMP(3)`),
  updatedAt: datetime("updated_at", { fsp: 3 })
    .notNull()
    .default(sql`CURRENT_TIMESTAMP(3)`),
});

export const verifications = mysqlTable("verifications", {
  id: varchar("id", { length: 36 }).primaryKey(),
  identifier: varchar("identifier", { length: 255 }).notNull(),
  value: text("value").notNull(),
  expiresAt: datetime("expires_at", { fsp: 3 }).notNull(),
  createdAt: datetime("created_at", { fsp: 3 })
    .notNull()
    .default(sql`CURRENT_TIMESTAMP(3)`),
  updatedAt: datetime("updated_at", { fsp: 3 })
    .notNull()
    .default(sql`CURRENT_TIMESTAMP(3)`),
});

// ==========================================
// 3. Core Business Tables (8 Tables)
// ==========================================

export const subjects = mysqlTable(
  "subjects",
  {
    id: varchar("id", { length: 36 }).primaryKey(),
    userId: varchar("user_id", { length: 36 })
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    isSystem: boolean("is_system").notNull().default(false),
    name: varchar("name", { length: 160 }).notNull(),
    code: varchar("code", { length: 32 }),
    slug: varchar("slug", { length: 120 }),
    departmentPrefix: varchar("department_prefix", { length: 16 }),
    examDate: date("exam_date", { mode: "string" }).notNull(),
    bufferDays: tinyint("buffer_days", { unsigned: true }).notNull().default(2),
    severityWeight: decimal("severity_weight", { precision: 3, scale: 2 })
      .notNull()
      .default("1.00"),
    dailyUnitMinutes: tinyint("daily_unit_minutes", { unsigned: true })
      .notNull()
      .default(3),
    targetRetention: decimal("target_retention", { precision: 3, scale: 2 })
      .notNull()
      .default("0.90"),
    masteryScore: decimal("mastery_score", { precision: 4, scale: 3 })
      .notNull()
      .default("0.000"),
    color: varchar("color", { length: 7 }).notNull().default("#2563EB"),
    createdAt: datetime("created_at", { fsp: 3 })
      .notNull()
      .default(sql`CURRENT_TIMESTAMP(3)`),
    updatedAt: datetime("updated_at", { fsp: 3 })
      .notNull()
      .default(sql`CURRENT_TIMESTAMP(3)`),
  },
  (table) => [
    index("idx_subjects_user_system").on(table.userId, table.isSystem),
    index("idx_subjects_system").on(table.isSystem),
    index("idx_subjects_slug").on(table.slug),
  ]
);

export const userSubjectSettings = mysqlTable(
  "user_subject_settings",
  {
    id: varchar("id", { length: 36 }).primaryKey(),
    userId: varchar("user_id", { length: 36 })
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    subjectId: varchar("subject_id", { length: 36 })
      .notNull()
      .references(() => subjects.id, { onDelete: "cascade" }),
    examDate: date("exam_date", { mode: "string" }).notNull(),
    bufferDays: tinyint("buffer_days", { unsigned: true }).notNull().default(2),
    severityWeight: decimal("severity_weight", { precision: 3, scale: 2 })
      .notNull()
      .default("1.00"),
    dailyUnitMinutes: tinyint("daily_unit_minutes", { unsigned: true })
      .notNull()
      .default(3),
    targetRetention: decimal("target_retention", { precision: 3, scale: 2 })
      .notNull()
      .default("0.90"),
    masteryScore: decimal("mastery_score", { precision: 4, scale: 3 })
      .notNull()
      .default("0.000"),
    color: varchar("color", { length: 7 }).notNull().default("#2563EB"),
    createdAt: datetime("created_at", { fsp: 3 })
      .notNull()
      .default(sql`CURRENT_TIMESTAMP(3)`),
    updatedAt: datetime("updated_at", { fsp: 3 })
      .notNull()
      .default(sql`CURRENT_TIMESTAMP(3)`),
  },
  (table) => [
    uniqueIndex("uq_user_subj_settings").on(table.userId, table.subjectId),
  ]
);

export const documents = mysqlTable(
  "documents",
  {
    id: varchar("id", { length: 36 }).primaryKey(),
    userId: varchar("user_id", { length: 36 })
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    subjectId: varchar("subject_id", { length: 36 })
      .notNull()
      .references(() => subjects.id, { onDelete: "cascade" }),
    isSystem: boolean("is_system").notNull().default(false),
    title: varchar("title", { length: 255 }).notNull(),
    sourceType: mysqlEnum("source_type", [
      "pdf",
      "image",
      "docx",
      "gdrive",
      "html_dblab",
    ]).notNull(),
    storageKey: varchar("storage_key", { length: 500 }),
    externalId: varchar("external_id", { length: 255 }),
    contentHash: char("content_hash", { length: 64 }).notNull(),
    parseStatus: mysqlEnum("parse_status", [
      "pending",
      "processing",
      "paused_rate_limit",
      "completed",
      "failed",
    ])
      .notNull()
      .default("pending"),
    totalPages: int("total_pages", { unsigned: true }).notNull().default(1),
    processedPages: int("processed_pages", { unsigned: true })
      .notNull()
      .default(0),
    rawMarkdown: longtext("raw_markdown"),
    errorMessage: text("error_message"),
    createdAt: datetime("created_at", { fsp: 3 })
      .notNull()
      .default(sql`CURRENT_TIMESTAMP(3)`),
    updatedAt: datetime("updated_at", { fsp: 3 })
      .notNull()
      .default(sql`CURRENT_TIMESTAMP(3)`),
  },
  (table) => [
    uniqueIndex("uq_docs_user_subject_hash").on(
      table.userId,
      table.subjectId,
      table.contentHash
    ),
    index("idx_docs_system_subject").on(table.isSystem, table.subjectId),
  ]
);

export const documentChunks = mysqlTable(
  "document_chunks",
  {
    id: varchar("id", { length: 36 }).primaryKey(),
    documentId: varchar("document_id", { length: 36 })
      .notNull()
      .references(() => documents.id, { onDelete: "cascade" }),
    subjectId: varchar("subject_id", { length: 36 })
      .notNull()
      .references(() => subjects.id, { onDelete: "cascade" }),
    userId: varchar("user_id", { length: 36 })
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    isSystem: boolean("is_system").notNull().default(false),
    chunkIndex: int("chunk_index", { unsigned: true }).notNull(),
    pageNumber: int("page_number", { unsigned: true }).notNull().default(1),
    headingPath: varchar("heading_path", { length: 500 }),
    content: text("content").notNull(),
    embedding: json("embedding").$type<number[] | null>(),
    tokenCount: int("token_count", { unsigned: true }).notNull().default(0),
    createdAt: datetime("created_at", { fsp: 3 })
      .notNull()
      .default(sql`CURRENT_TIMESTAMP(3)`),
  },
  (table) => [
    // Luu y: drizzle-orm/mysql-core 0.45.4 chua ho tro cu phap FULLTEXT INDEX trong builder.
    // Chi muc FULLTEXT INDEX idx_chunks_content_ft (content) duoc tao bo sung trong seed.ts / SQL migration.
    index("idx_chunks_user_subject").on(
      table.userId,
      table.subjectId,
      table.documentId
    ),
    index("idx_chunks_system_subject").on(table.isSystem, table.subjectId),
  ]
);

export const studyItems = mysqlTable(
  "study_items",
  {
    id: varchar("id", { length: 36 }).primaryKey(),
    userId: varchar("user_id", { length: 36 })
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    subjectId: varchar("subject_id", { length: 36 })
      .notNull()
      .references(() => subjects.id, { onDelete: "cascade" }),
    documentId: varchar("document_id", { length: 36 }).references(
      () => documents.id,
      { onDelete: "set null" }
    ),
    isSystem: boolean("is_system").notNull().default(false),
    itemType: mysqlEnum("item_type", ["mcq", "essay", "sql"]).notNull(),
    topicTag: varchar("topic_tag", { length: 120 }).notNull().default("Chung"),
    taxonomyTag: mysqlEnum("taxonomy_tag", [
      "01_modification",
      "02_aggregation",
      "03_grouping_having",
      "04_pivoting",
      "05_set_operations",
      "06_relational_division",
      "07_complex_join",
      "08_filtering",
      "09_retrieval",
      "10_complex",
    ]),
    difficultyLevel: tinyint("difficulty_level", { unsigned: true })
      .notNull()
      .default(2),
    confidenceScore: decimal("confidence_score", { precision: 3, scale: 2 })
      .notNull()
      .default("1.00"),
    contentJson: json("content_json").$type<StudyItemContent>().notNull(),
    sourceChunkIds: json("source_chunk_ids").$type<Array<{
      chunk_id: string;
      page_number: number;
    }> | null>(),
    isVerified: boolean("is_verified").notNull().default(false),
    createdAt: datetime("created_at", { fsp: 3 })
      .notNull()
      .default(sql`CURRENT_TIMESTAMP(3)`),
    updatedAt: datetime("updated_at", { fsp: 3 })
      .notNull()
      .default(sql`CURRENT_TIMESTAMP(3)`),
  },
  (table) => [
    index("idx_items_user_subject_type").on(
      table.userId,
      table.subjectId,
      table.itemType,
      table.isVerified
    ),
    index("idx_items_sql_taxonomy").on(
      table.userId,
      table.itemType,
      table.taxonomyTag
    ),
    index("idx_items_system_subject_type").on(
      table.isSystem,
      table.subjectId,
      table.itemType,
      table.isVerified
    ),
    index("idx_items_system_type_verified_created").on(
      table.isSystem,
      table.itemType,
      table.isVerified,
      table.createdAt
    ),
    index("idx_items_user_type_verified_created").on(
      table.userId,
      table.itemType,
      table.isVerified,
      table.createdAt
    ),
  ]
);

export const fsrsCards = mysqlTable(
  "fsrs_cards",
  {
    id: varchar("id", { length: 36 }).primaryKey(),
    userId: varchar("user_id", { length: 36 })
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    studyItemId: varchar("study_item_id", { length: 36 })
      .notNull()
      .references(() => studyItems.id, { onDelete: "cascade" }),
    state: mysqlEnum("state", ["new", "learning", "review", "relearning"])
      .notNull()
      .default("new"),
    due: datetime("due", { fsp: 3 })
      .notNull()
      .default(sql`CURRENT_TIMESTAMP(3)`),
    stability: double("stability").notNull().default(0),
    difficulty: double("difficulty").notNull().default(0),
    elapsedDays: int("elapsed_days", { unsigned: true }).notNull().default(0),
    scheduledDays: int("scheduled_days", { unsigned: true })
      .notNull()
      .default(0),
    reps: int("reps", { unsigned: true }).notNull().default(0),
    lapses: int("lapses", { unsigned: true }).notNull().default(0),
    consecutiveAgain: tinyint("consecutive_again", { unsigned: true })
      .notNull()
      .default(0),
    lastReview: datetime("last_review", { fsp: 3 }),
    createdAt: datetime("created_at", { fsp: 3 })
      .notNull()
      .default(sql`CURRENT_TIMESTAMP(3)`),
    updatedAt: datetime("updated_at", { fsp: 3 })
      .notNull()
      .default(sql`CURRENT_TIMESTAMP(3)`),
  },
  (table) => [
    uniqueIndex("uq_fsrs_user_item").on(table.userId, table.studyItemId),
    index("idx_fsrs_user_due").on(table.userId, table.state, table.due),
    index("idx_fsrs_user_due_at").on(table.userId, table.due),
  ]
);

export const reviewLogs = mysqlTable(
  "review_logs",
  {
    id: varchar("id", { length: 36 }).primaryKey(),
    cardId: varchar("card_id", { length: 36 })
      .notNull()
      .references(() => fsrsCards.id, { onDelete: "cascade" }),
    userId: varchar("user_id", { length: 36 })
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    rating: tinyint("rating", { unsigned: true }).notNull(),
    stateBefore: mysqlEnum("state_before", [
      "new",
      "learning",
      "review",
      "relearning",
    ]).notNull(),
    elapsedDays: int("elapsed_days", { unsigned: true }).notNull().default(0),
    scheduledDays: int("scheduled_days", { unsigned: true })
      .notNull()
      .default(0),
    durationMs: int("duration_ms", { unsigned: true }).notNull().default(0),
    feynmanExplanation: text("feynman_explanation"),
    aiFeedbackJson: json("ai_feedback_json").$type<AiFeedbackJson | null>(),
    reviewedAt: datetime("reviewed_at", { fsp: 3 })
      .notNull()
      .default(sql`CURRENT_TIMESTAMP(3)`),
  },
  (table) => [
    index("idx_logs_user_card_time").on(
      table.userId,
      table.cardId,
      table.reviewedAt
    ),
    index("idx_logs_user_reviewed_at").on(table.userId, table.reviewedAt),
  ]
);

export const examAttempts = mysqlTable(
  "exam_attempts",
  {
    id: varchar("id", { length: 36 }).primaryKey(),
    userId: varchar("user_id", { length: 36 })
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    subjectId: varchar("subject_id", { length: 36 })
      .notNull()
      .references(() => subjects.id, { onDelete: "cascade" }),
    mode: mysqlEnum("mode", [
      "chapter",
      "mock",
      "weakness",
      "interleaved",
    ]).notNull(),
    configJson: json("config_json").$type<Record<string, unknown>>().notNull(),
    itemIds: json("item_ids").$type<string[]>().notNull(),
    answersJson: json("answers_json").$type<Record<string, unknown> | null>(),
    score: decimal("score", { precision: 5, scale: 2 }),
    correctCount: int("correct_count", { unsigned: true }).notNull().default(0),
    totalCount: int("total_count", { unsigned: true }).notNull().default(0),
    timeSpentSec: int("time_spent_sec", { unsigned: true })
      .notNull()
      .default(0),
    startedAt: datetime("started_at", { fsp: 3 })
      .notNull()
      .default(sql`CURRENT_TIMESTAMP(3)`),
    completedAt: datetime("completed_at", { fsp: 3 }),
  },
  (table) => [
    index("idx_attempts_user_subject_mode").on(
      table.userId,
      table.subjectId,
      table.mode,
      table.completedAt
    ),
    index("idx_attempts_user_started").on(table.userId, table.startedAt),
    index("idx_attempts_user_mode_started").on(
      table.userId,
      table.mode,
      table.startedAt
    ),
  ]
);

export const studyPlansDaily = mysqlTable(
  "study_plans_daily",
  {
    id: varchar("id", { length: 36 }).primaryKey(),
    userId: varchar("user_id", { length: 36 })
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    planDate: date("plan_date", { mode: "string" }).notNull(),
    dailyBudgetMins: int("daily_budget_mins", { unsigned: true })
      .notNull()
      .default(240),
    overloadRatio: decimal("overload_ratio", { precision: 5, scale: 3 })
      .notNull()
      .default("0.000"),
    recoveryMode: mysqlEnum("recovery_mode", [
      "none",
      "increase_budget",
      "compress_buffer",
      "core_80_20",
    ])
      .notNull()
      .default("none"),
    allocationsJson: json("allocations_json")
      .$type<AllocationItem[]>()
      .notNull(),
    completedMins: int("completed_mins", { unsigned: true })
      .notNull()
      .default(0),
    createdAt: datetime("created_at", { fsp: 3 })
      .notNull()
      .default(sql`CURRENT_TIMESTAMP(3)`),
    updatedAt: datetime("updated_at", { fsp: 3 })
      .notNull()
      .default(sql`CURRENT_TIMESTAMP(3)`),
  },
  (table) => [
    uniqueIndex("uq_plan_user_date").on(table.userId, table.planDate),
  ]
);

// ==========================================
// 4. Question Quality Reports & Mock Contests
// ==========================================

export type QuestionReportReason =
  | "wrong_answer"
  | "typo_formula"
  | "outdated"
  | "sql_test_bug"
  | "other";

export type QuestionReportStatus =
  | "open"
  | "reviewing"
  | "resolved"
  | "dismissed";

export const questionReports = mysqlTable(
  "question_reports",
  {
    id: varchar("id", { length: 36 }).primaryKey(),
    userId: varchar("user_id", { length: 36 })
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    studyItemId: varchar("study_item_id", { length: 36 })
      .notNull()
      .references(() => studyItems.id, { onDelete: "cascade" }),
    subjectId: varchar("subject_id", { length: 36 })
      .notNull()
      .references(() => subjects.id, { onDelete: "cascade" }),
    reason: mysqlEnum("reason", [
      "wrong_answer",
      "typo_formula",
      "outdated",
      "sql_test_bug",
      "other",
    ]).notNull(),
    description: text("description").notNull(),
    status: mysqlEnum("status", [
      "open",
      "reviewing",
      "resolved",
      "dismissed",
    ])
      .notNull()
      .default("open"),
    createdAt: datetime("created_at", { fsp: 3 })
      .notNull()
      .default(sql`CURRENT_TIMESTAMP(3)`),
    resolvedAt: datetime("resolved_at", { fsp: 3 }),
  },
  (table) => [
    index("idx_qreports_item_status").on(table.studyItemId, table.status),
    index("idx_qreports_user_created").on(table.userId, table.createdAt),
  ]
);

export const mockContests = mysqlTable(
  "mock_contests",
  {
    id: varchar("id", { length: 36 }).primaryKey(),
    creatorUserId: varchar("creator_user_id", { length: 36 })
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    subjectId: varchar("subject_id", { length: 36 })
      .notNull()
      .references(() => subjects.id, { onDelete: "cascade" }),
    title: varchar("title", { length: 160 }).notNull(),
    shareCode: varchar("share_code", { length: 16 }).notNull().unique(),
    itemIds: json("item_ids").$type<string[]>().notNull(),
    durationMins: int("duration_mins", { unsigned: true })
      .notNull()
      .default(45),
    shuffleOptions: boolean("shuffle_options").notNull().default(true),
    startsAt: datetime("starts_at", { fsp: 3 })
      .notNull()
      .default(sql`CURRENT_TIMESTAMP(3)`),
    endsAt: datetime("ends_at", { fsp: 3 }),
    isPublic: boolean("is_public").notNull().default(true),
    createdAt: datetime("created_at", { fsp: 3 })
      .notNull()
      .default(sql`CURRENT_TIMESTAMP(3)`),
  },
  (table) => [
    index("idx_contests_subject_created").on(table.subjectId, table.createdAt),
    index("idx_contests_creator").on(table.creatorUserId, table.createdAt),
  ]
);

export const mockContestEntries = mysqlTable(
  "mock_contest_entries",
  {
    id: varchar("id", { length: 36 }).primaryKey(),
    contestId: varchar("contest_id", { length: 36 })
      .notNull()
      .references(() => mockContests.id, { onDelete: "cascade" }),
    userId: varchar("user_id", { length: 36 })
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    examAttemptId: varchar("exam_attempt_id", { length: 36 })
      .notNull()
      .references(() => examAttempts.id, { onDelete: "cascade" }),
    score: decimal("score", { precision: 5, scale: 2 })
      .notNull()
      .default("0.00"),
    correctCount: int("correct_count", { unsigned: true })
      .notNull()
      .default(0),
    totalCount: int("total_count", { unsigned: true }).notNull().default(0),
    timeSpentSec: int("time_spent_sec", { unsigned: true })
      .notNull()
      .default(0),
    submittedAt: datetime("submitted_at", { fsp: 3 }),
    createdAt: datetime("created_at", { fsp: 3 })
      .notNull()
      .default(sql`CURRENT_TIMESTAMP(3)`),
  },
  (table) => [
    uniqueIndex("uq_contest_user").on(table.contestId, table.userId),
    index("idx_contest_entries_rank").on(
      table.contestId,
      table.score,
      table.timeSpentSec
    ),
  ]
);
// ==========================================
// 5. Canonical Study Guides (study-guide.v1.json)
// ==========================================

export const studyGuides = mysqlTable(
  "study_guides",
  {
    id: varchar("id", { length: 36 }).primaryKey(),
    userId: varchar("user_id", { length: 36 })
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    subjectId: varchar("subject_id", { length: 36 }).references(
      () => subjects.id,
      { onDelete: "set null" }
    ),
    slug: varchar("slug", { length: 120 }).notNull(),
    subjectName: varchar("subject_name", { length: 160 }).notNull(),
    profile: mysqlEnum("profile", [
      "A_STEM_ESSAY",
      "B_THEORY_MCQ",
      "C_STEM_MIXED",
    ])
      .$type<SubjectProfile>()
      .notNull()
      .default("A_STEM_ESSAY"),
    pdfPreset: mysqlEnum("pdf_preset", [
      "a4-source-of-truth",
      "compact-cheatsheet",
    ])
      .$type<PdfPreset>()
      .notNull()
      .default("a4-source-of-truth"),
    isSystem: boolean("is_system").notNull().default(false),
    coveragePercent: int("coverage_percent", { unsigned: true })
      .notNull()
      .default(100),
    auditStatus: mysqlEnum("audit_status", ["PASS", "FAIL"])
      .notNull()
      .default("PASS"),
    guideJson: json("guide_json").$type<StudyGuideV1>().notNull(),
    bankManifestJson: json("bank_manifest_json")
      .$type<BankManifestItem[]>()
      .notNull(),
    sourceInventoryJson: json("source_inventory_json")
      .$type<SourceInventoryItem[]>()
      .notNull(),
    auditReportJson: json("audit_report_json")
      .$type<StudyGuideAuditReport>()
      .notNull(),
    createdAt: datetime("created_at", { fsp: 3 })
      .notNull()
      .default(sql`CURRENT_TIMESTAMP(3)`),
    updatedAt: datetime("updated_at", { fsp: 3 })
      .notNull()
      .default(sql`CURRENT_TIMESTAMP(3)`),
  },
  (table) => [
    uniqueIndex("uq_study_guides_user_slug").on(table.userId, table.slug),
    index("idx_study_guides_subject").on(table.subjectId),
    index("idx_study_guides_system").on(table.isSystem, table.updatedAt),
  ]
);
