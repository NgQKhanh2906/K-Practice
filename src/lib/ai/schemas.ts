import { z } from "zod";

export const SQL_TAXONOMY_TAGS = [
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
] as const;

export const ocrExtractedItemSchema = z.object({
  item_type: z.enum(["mcq", "essay"]),
  question_markdown: z.string().min(1),
  options: z.array(z.string()).optional(),
  correct_answer: z.number().int().min(0).max(3).optional(),
  explanation: z.string().optional(),
  model_answer_markdown: z.string().optional(),
  topic_tag: z.string().min(1),
  difficulty_level: z.number().int().min(1).max(5),
  source_page: z.number().int().min(1),
  confidence_score: z.number().min(0).max(1),
});

export const ocrExtractionResponseSchema = z.array(ocrExtractedItemSchema);

export const ocrExtractionObjectSchema = z.object({
  items: ocrExtractionResponseSchema,
});

export type OcrExtractedItem = z.infer<typeof ocrExtractedItemSchema>;
export type OcrExtractionResponse = z.infer<typeof ocrExtractionResponseSchema>;

export const rubricChecklistItemSchema = z.object({
  id: z.string().min(1),
  key_concept: z.string().min(1),
  point_weight: z.number().positive().max(1),
  source_chunk_id: z.string().min(1),
  source_page: z.number().int().min(1),
});

export const generatedEssayQuestionSchema = z.object({
  topic_tag: z.string().min(1),
  difficulty_level: z.number().int().min(1).max(5),
  prompt_markdown: z.string().min(1),
  model_answer_markdown: z.string().min(1),
  rubric_checklist: z.array(rubricChecklistItemSchema).min(3).max(6),
});

export const essayGenerationResponseSchema = z.object({
  questions: z.array(generatedEssayQuestionSchema).min(1),
});

export type RubricChecklistItemSchema = z.infer<typeof rubricChecklistItemSchema>;
export type GeneratedEssayQuestion = z.infer<typeof generatedEssayQuestionSchema>;
export type EssayGenerationResponse = z.infer<typeof essayGenerationResponseSchema>;

export const essayChecklistGradeItemSchema = z.object({
  checklist_id: z.string().min(1),
  status: z.enum(["full", "partial", "missing"]),
  student_quote: z.string(),
  comment: z.string().min(1),
});

export const essayGradingResponseSchema = z.object({
  checklist_results: z.array(essayChecklistGradeItemSchema).min(1),
  overall_comment: z.string().optional(),
});

export type EssayChecklistGradeItem = z.infer<typeof essayChecklistGradeItemSchema>;
export type EssayGradingResponse = z.infer<typeof essayGradingResponseSchema>;

export const ddlAssertionsSchema = z.object({
  expected_tables: z.array(z.string().min(1)),
  valid_inserts: z.array(z.string().min(1)),
  invalid_inserts_must_fail: z.array(z.string().min(1)),
});

export const parsonsBlockSchema = z.object({
  id: z.string().min(1),
  code: z.string().min(1),
  order_index: z.number().int().min(0).nullable(),
  is_distractor: z.boolean(),
});

export const sqlSandboxGenerationSchema = z.object({
  title: z.string().min(1),
  prompt_markdown: z.string().min(1),
  taxonomy_tag: z.enum(SQL_TAXONOMY_TAGS),
  grading_mode: z.enum(["dql", "dml", "ddl"]),
  check_order: z.boolean(),
  strict_column_names: z.boolean(),
  target_tables: z.array(z.string().min(1)),
  setup_ddl_sql: z.string(),
  seed_dml_sql: z.string(),
  ddl_assertions: ddlAssertionsSchema.nullable(),
  reference_sql: z.string().min(1),
  faded_template: z.string().min(1),
  parsons_blocks: z.array(parsonsBlockSchema).min(2),
  explanation: z.string().min(1),
});

export type SqlSandboxGeneration = z.infer<typeof sqlSandboxGenerationSchema>;

export const feynmanFeedbackSchema = z.object({
  is_sound: z.boolean(),
  feedback_markdown: z.string().min(1),
  missing_link: z.string().nullable(),
});

export type FeynmanFeedback = z.infer<typeof feynmanFeedbackSchema>;

export const socraticHintSchema = z.object({
  hint_level: z.union([z.literal(1), z.literal(2), z.literal(3)]),
  hint_markdown: z.string().min(1),
});

export type SocraticHint = z.infer<typeof socraticHintSchema>;
