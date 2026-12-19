import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { generateObject } from "ai";
import katex from "katex";
import { z } from "zod";
import {
  getGeminiBatchCooldownMs,
  getGeminiModels,
  resolveGeminiKeyChain,
  runWithGeminiRotation,
} from "@/lib/ai/key-manager";
import {
  buildOcrExtractionSystemPrompt,
  buildSqlSandboxGenerationSystemPrompt,
} from "@/lib/ai/prompts";
import {
  ddlAssertionsSchema,
  ocrExtractedItemSchema,
  ocrExtractionObjectSchema,
  parsonsBlockSchema,
  rubricChecklistItemSchema,
  SQL_TAXONOMY_TAGS,
  sqlSandboxGenerationSchema,
  type OcrExtractedItem,
} from "@/lib/ai/schemas";
import type {
  EssayContent,
  McqContent,
  SqlContent,
} from "@/lib/db/schema";
import { parseDblabHtml } from "@/lib/parsers/dblab-html-parser";
import {
  formatPagedMarkdown,
  parseDocxBuffer,
  splitMarkdownIntoSections,
} from "@/lib/parsers/docx-parser";
import { parsePdfBuffer, slicePageBatches } from "@/lib/parsers/pdf-parser";
import { chunkMarkdownByHeadings } from "@/lib/rag/chunker";
import { filterUsableGeminiKeys } from "@/lib/rag/hybrid-search";
import { judgeSqlSubmission } from "@/lib/sql-judge/comparator";
import { validateUserSql } from "@/lib/sql-judge/guard";
import {
  getTodayHcmDateString,
  isValidCalendarDate,
  SUBJECT_COLOR_PRESETS,
} from "@/lib/subjects/helpers";
import {
  COMPILED_DIR_NAME,
  deterministicUuid,
  slugifySubjectName,
  type CompiledDocumentArtifact,
  type CompiledStudyItem,
  type SubjectCompiledManifest,
  type SubjectManifestFileEntry,
} from "./compiled-types";

export {
  COMPILED_DIR_NAME,
  deterministicUuid,
  slugifySubjectName,
  type CompiledDocumentArtifact,
  type CompiledStudyItem,
  type SubjectCompiledManifest,
  type SubjectManifestFileEntry,
};

export const DEFAULT_MATERIALS_DIR = "materials";

const SUPPORTED_EXTENSIONS = new Set([
  ".pdf",
  ".docx",
  ".png",
  ".jpg",
  ".jpeg",
  ".webp",
  ".html",
  ".htm",
  ".md",
  ".txt",
  ".json",
]);

export const subjectConfigSchema = z.object({
  code: z.string().trim().max(32).nullable().optional(),
  exam_date: z
    .string()
    .refine(isValidCalendarDate, "exam_date phải theo định dạng YYYY-MM-DD.")
    .optional(),
  buffer_days: z.number().int().min(0).max(7).optional(),
  severity_weight: z.number().min(0.8).max(1.5).optional(),
  daily_unit_minutes: z.number().int().min(1).max(60).optional(),
  color: z.enum(SUBJECT_COLOR_PRESETS).optional(),
  skip_auto_extract_items: z.boolean().optional(),
});

export type SubjectFolderConfig = z.infer<typeof subjectConfigSchema>;

const visionOcrDocumentSchema = z.object({
  pages: z
    .array(
      z.object({
        page_number: z.number().int().min(1),
        heading: z.string().optional(),
        markdown: z.string(),
      })
    )
    .default([]),
  items: z.array(ocrExtractedItemSchema).default([]),
});

const curatedMcqItemSchema = z.object({
  item_type: z.literal("mcq"),
  topic_tag: z.string().trim().min(1).max(120).default("Chung"),
  difficulty_level: z.number().int().min(1).max(3).default(2),
  question_markdown: z.string().trim().min(1),
  options: z.array(z.string().trim().min(1)).min(2).max(6),
  correct_answer: z.number().int().min(0).max(5),
  explanation: z.string().optional().default(""),
  source_page: z.number().int().min(1).nullable().optional(),
});

const curatedEssayItemSchema = z.object({
  item_type: z.literal("essay"),
  topic_tag: z.string().trim().min(1).max(120).default("Chung"),
  difficulty_level: z.number().int().min(1).max(3).default(2),
  prompt_markdown: z.string().trim().min(1),
  model_answer_markdown: z.string().trim().min(1),
  rubric_checklist: z.array(rubricChecklistItemSchema).optional().default([]),
  point_tier: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]).nullable().optional(),
  question_code: z.string().trim().max(32).nullable().optional(),
  source_origin: z.enum(["pdf", "word", "merged"]).nullable().optional(),
  chapter: z.string().trim().max(120).nullable().optional(),
  key_takeaways: z.array(z.string().trim().min(1)).optional(),
  source_page: z.number().int().min(1).nullable().optional(),
});

const curatedSqlItemSchema = z.object({
  item_type: z.literal("sql"),
  topic_tag: z.string().trim().min(1).max(120).default("SQL"),
  taxonomy_tag: z.enum(SQL_TAXONOMY_TAGS),
  difficulty_level: z.number().int().min(1).max(3).default(2),
  title: z.string().trim().min(1),
  prompt_markdown: z.string().trim().min(1),
  grading_mode: z.enum(["dql", "dml", "ddl"]),
  check_order: z.boolean().default(false),
  strict_column_names: z.boolean().default(true),
  target_tables: z.array(z.string().min(1)).default([]),
  setup_ddl_sql: z.string().default(""),
  seed_dml_sql: z.string().default(""),
  ddl_assertions: ddlAssertionsSchema.nullable().default(null),
  reference_sql: z.string().min(1),
  faded_template: z.string().default(""),
  parsons_blocks: z.array(parsonsBlockSchema).default([]),
  explanation: z.string().default(""),
});

const curatedStudyItemSchema = z.discriminatedUnion("item_type", [
  curatedMcqItemSchema,
  curatedEssayItemSchema,
  curatedSqlItemSchema,
]);

const curatedItemsFileSchema = z.union([
  z.array(curatedStudyItemSchema),
  z.object({
    items: z.array(curatedStudyItemSchema),
  }),
]);

export interface DiscoveredSubjectFolder {
  name: string;
  slug: string;
  dirPath: string;
  config: SubjectCompiledManifest["config"];
  skipAutoExtractItems: boolean;
  files: Array<{
    absolutePath: string;
    relativePath: string;
    ext: string;
  }>;
}

export interface CompileMaterialsOptions {
  materialsRoot?: string;
  subjectFilter?: string;
  useAi?: boolean;
  verifySqlSandbox?: boolean;
  force?: boolean;
  cooldownMs?: number;
  logger?: Pick<Console, "log" | "warn" | "error">;
}

export interface CompileSummary {
  subjectsScanned: number;
  filesCompiled: number;
  filesSkippedFromCache: number;
  totalChunks: number;
  totalItems: number;
  warnings: string[];
}

export function addDaysFromTodayHcm(days: number): string {
  const today = getTodayHcmDateString();
  const [y, m, d] = today.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return dt.toISOString().slice(0, 10);
}

function isEscaped(text: string, index: number): boolean {
  let count = 0;
  for (let i = index - 1; i >= 0 && text[i] === "\\"; i -= 1) {
    count += 1;
  }
  return count % 2 === 1;
}

export function isValidLatexMarkdown(text: string): boolean {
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
      if (!validateKatexExpr(expr, true)) return false;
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
      if (expr && !validateKatexExpr(expr, false)) return false;
      i = closeIdx + 1;
      continue;
    }

    i += 1;
  }

  return true;
}

function validateKatexExpr(expr: string, displayMode: boolean): boolean {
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

async function collectFilesRecursively(
  dirPath: string,
  baseDir: string
): Promise<Array<{ absolutePath: string; relativePath: string; ext: string }>> {
  const entries = await fs.readdir(dirPath, { withFileTypes: true });
  const results: Array<{ absolutePath: string; relativePath: string; ext: string }> =
    [];

  for (const entry of entries) {
    if (entry.name.startsWith(".") || entry.name === "_subject.json") {
      continue;
    }
    const abs = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      const nested = await collectFilesRecursively(abs, baseDir);
      results.push(...nested);
      continue;
    }
    if (!entry.isFile()) continue;

    const ext = path.extname(entry.name).toLowerCase();
    if (!SUPPORTED_EXTENSIONS.has(ext)) continue;

    // Skip plain .json files unless named *.items.json so metadata files aren't ingested
    if (ext === ".json" && !entry.name.toLowerCase().endsWith(".items.json")) {
      continue;
    }

    const rel = path.relative(baseDir, abs).replace(/\\/g, "/");
    results.push({
      absolutePath: abs,
      relativePath: rel,
      ext,
    });
  }

  return results.sort((a, b) => a.relativePath.localeCompare(b.relativePath));
}

function pickSubjectColor(slug: string): (typeof SUBJECT_COLOR_PRESETS)[number] {
  const hash = crypto.createHash("sha256").update(slug).digest();
  return SUBJECT_COLOR_PRESETS[hash[0] % SUBJECT_COLOR_PRESETS.length];
}

export async function discoverSubjectFolders(
  materialsRoot: string,
  subjectFilter?: string
): Promise<DiscoveredSubjectFolder[]> {
  let entries: Array<import("node:fs").Dirent>;
  try {
    entries = await fs.readdir(materialsRoot, { withFileTypes: true });
  } catch {
    return [];
  }

  const folders: DiscoveredSubjectFolder[] = [];
  const normalizedFilter = subjectFilter?.trim().toLowerCase();

  for (const entry of entries) {
    if (!entry.isDirectory() || entry.name.startsWith(".")) {
      continue;
    }
    if (
      normalizedFilter &&
      entry.name.toLowerCase() !== normalizedFilter &&
      slugifySubjectName(entry.name) !== normalizedFilter
    ) {
      continue;
    }

    const dirPath = path.join(materialsRoot, entry.name);
    const slug = slugifySubjectName(entry.name);
    const configPath = path.join(dirPath, "_subject.json");

    let rawConfig: SubjectFolderConfig = {};
    try {
      const rawJson = await fs.readFile(configPath, "utf8");
      rawConfig = subjectConfigSchema.parse(JSON.parse(rawJson));
    } catch {
      rawConfig = {};
    }

    const config: SubjectCompiledManifest["config"] = {
      code: rawConfig.code ?? null,
      exam_date: rawConfig.exam_date ?? addDaysFromTodayHcm(30),
      buffer_days: rawConfig.buffer_days ?? 2,
      severity_weight: rawConfig.severity_weight ?? 1.0,
      daily_unit_minutes: rawConfig.daily_unit_minutes ?? 3,
      color: rawConfig.color ?? pickSubjectColor(slug),
    };

    const files = await collectFilesRecursively(dirPath, dirPath);
    folders.push({
      name: entry.name,
      slug,
      dirPath,
      config,
      skipAutoExtractItems: rawConfig.skip_auto_extract_items ?? false,
      files,
    });
  }

  return folders.sort((a, b) => a.name.localeCompare(b.name, "vi"));
}

function mapOcrItemToCompiled(
  raw: OcrExtractedItem,
  keyPrefix: string,
  idx: number,
  maxPage: number
): CompiledStudyItem | null {
  const sourcePage = Math.max(1, Math.min(maxPage, raw.source_page || 1));
  const difficulty = Math.max(1, Math.min(3, Math.round(raw.difficulty_level || 2)));
  const topicTag = raw.topic_tag.trim().slice(0, 120) || "Chung";

  if (!isValidLatexMarkdown(raw.question_markdown)) {
    return null;
  }

  if (raw.item_type === "mcq") {
    const rawOptions = Array.isArray(raw.options)
      ? raw.options.map((o) => o.trim()).filter(Boolean)
      : [];
    if (rawOptions.length < 2) return null;

    const options = rawOptions.slice(0, 4);
    for (const opt of options) {
      if (!isValidLatexMarkdown(opt)) return null;
    }

    const correctAnswer =
      typeof raw.correct_answer === "number" &&
      raw.correct_answer >= 0 &&
      raw.correct_answer < options.length
        ? raw.correct_answer
        : 0;
    const explanation = (raw.explanation ?? "").trim();
    if (!isValidLatexMarkdown(explanation)) return null;

    const content: McqContent = {
      question_markdown: raw.question_markdown.trim(),
      options,
      correct_answer: correctAnswer,
      explanation,
      source_page: sourcePage,
    };

    return {
      external_key: `${keyPrefix}:mcq:${idx}`,
      item_type: "mcq",
      topic_tag: topicTag,
      taxonomy_tag: null,
      difficulty_level: difficulty,
      confidence_score: Number(raw.confidence_score.toFixed(2)),
      source_page: sourcePage,
      content_json: content,
    };
  }

  const modelAnswer = (raw.model_answer_markdown ?? "").trim();
  if (!modelAnswer || !isValidLatexMarkdown(modelAnswer)) {
    return null;
  }

  const content: EssayContent = {
    prompt_markdown: raw.question_markdown.trim(),
    model_answer_markdown: modelAnswer,
    rubric_checklist: [],
  };

  return {
    external_key: `${keyPrefix}:essay:${idx}`,
    item_type: "essay",
    topic_tag: topicTag,
    taxonomy_tag: null,
    difficulty_level: difficulty,
    confidence_score: Number(raw.confidence_score.toFixed(2)),
    source_page: sourcePage,
    content_json: content,
  };
}

function parsePagedSectionsSimple(
  rawMarkdown: string,
  totalPages: number
): Array<{ pageNumber: number; text: string }> {
  if (!rawMarkdown.trim()) return [];
  const markerRegex = /<!--\s*PAGE:\s*(\d+)\s*-->/g;
  const matches = Array.from(rawMarkdown.matchAll(markerRegex));
  if (matches.length === 0) {
    return [{ pageNumber: 1, text: rawMarkdown.trim() }];
  }

  const sections: Array<{ pageNumber: number; text: string }> = [];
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

function guessImageMediaType(ext: string): string {
  if (ext === ".jpg" || ext === ".jpeg") return "image/jpeg";
  if (ext === ".webp") return "image/webp";
  return "image/png";
}

function sleepMs(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

async function extractItemsFromTextBatches(params: {
  subjectName: string;
  sourceType: "pdf" | "docx";
  rawMarkdown: string;
  totalPages: number;
  keyPrefix: string;
  keyChain: string[];
  cooldownMs: number;
}): Promise<{ items: CompiledStudyItem[]; usedAi: boolean }> {
  if (params.keyChain.length === 0) {
    return { items: [], usedAi: false };
  }

  const sections = parsePagedSectionsSimple(params.rawMarkdown, params.totalPages);
  const batches = slicePageBatches(sections, 12);
  const items: CompiledStudyItem[] = [];
  let globalIdx = 0;

  for (let b = 0; b < batches.length; b += 1) {
    const batch = batches[b];
    const pageNumbers = batch.map((s) => s.pageNumber);
    const batchText = batch
      .map((s) => `=== TRANG ${s.pageNumber} ===\n${s.text}`)
      .join("\n\n");

    const systemPrompt = buildOcrExtractionSystemPrompt({
      subjectName: params.subjectName,
      sourceType: params.sourceType,
      pageNumbers,
    });

    const result = await runWithGeminiRotation(params.keyChain, async (apiKey) => {
      const models = getGeminiModels(apiKey);
      return generateObject({
        model: models.lite,
        schema: ocrExtractionObjectSchema,
        system: systemPrompt,
        prompt: `Trích xuất toàn bộ câu hỏi trắc nghiệm và tự luận từ nội dung trang ${pageNumbers[0]}..${pageNumbers[pageNumbers.length - 1]}:\n\n${batchText}`,
      });
    });

    for (const rawItem of result.object.items ?? []) {
      const mapped = mapOcrItemToCompiled(
        rawItem,
        params.keyPrefix,
        globalIdx,
        params.totalPages
      );
      if (mapped) {
        items.push(mapped);
        globalIdx += 1;
      }
    }

    if (b + 1 < batches.length && params.cooldownMs > 0) {
      await sleepMs(params.cooldownMs);
    }
  }

  return { items, usedAi: true };
}

function extractStableKeyPrefixFromArtifact(
  artifact: CompiledDocumentArtifact
): string | undefined {
  for (const item of artifact.items ?? []) {
    if (typeof item.external_key !== "string") continue;
    const match = item.external_key.match(/^(.+):(?:mcq|essay|sql):\d+$/);
    if (match?.[1]) {
      return match[1];
    }
  }
  return undefined;
}

async function compileSingleFile(params: {
  subjectName: string;
  subjectSlug: string;
  relativePath: string;
  absolutePath: string;
  ext: string;
  existingKeyPrefix?: string;
  keyChain: string[];
  useAi: boolean;
  verifySqlSandbox: boolean;
  cooldownMs: number;
  warnings: string[];
}): Promise<CompiledDocumentArtifact> {
  const buffer = await fs.readFile(params.absolutePath);
  const contentHash = crypto.createHash("sha256").update(buffer).digest("hex");
  const title = path.basename(params.relativePath, params.ext);
  const keyPrefix =
    params.ext === ".json" && params.existingKeyPrefix
      ? params.existingKeyPrefix
      : `${params.subjectSlug}:${params.relativePath}:${contentHash.slice(0, 12)}`;

  let sourceType: CompiledDocumentArtifact["source_type"] = "pdf";
  let rawMarkdown = "";
  let totalPages = 1;
  let items: CompiledStudyItem[] = [];
  let usedAi = false;

  if (params.ext === ".md" || params.ext === ".txt") {
    sourceType = "docx";
    const text = buffer.toString("utf8").replace(/\r\n/g, "\n").trim();
    const sections = splitMarkdownIntoSections(text);
    totalPages = Math.max(1, sections.length);
    rawMarkdown = formatPagedMarkdown(sections);
    if (params.useAi && params.keyChain.length > 0 && rawMarkdown.trim()) {
      const extracted = await extractItemsFromTextBatches({
        subjectName: params.subjectName,
        sourceType: "docx",
        rawMarkdown,
        totalPages,
        keyPrefix,
        keyChain: params.keyChain,
        cooldownMs: params.cooldownMs,
      });
      items = extracted.items;
      usedAi = extracted.usedAi;
    }
  } else if (params.ext === ".docx") {
    sourceType = "docx";
    const parsed = await parseDocxBuffer(buffer, {
      filename: path.basename(params.relativePath),
    });
    totalPages = Math.max(1, parsed.totalPages);
    rawMarkdown = parsed.markdown;

    if (
      params.useAi &&
      params.keyChain.length > 0 &&
      parsed.hasOleFormulas &&
      parsed.embeddedFormulaImages.length > 0
    ) {
      try {
        const formulaNotes: string[] = [];
        for (const img of parsed.embeddedFormulaImages.slice(0, 8)) {
          if (img.mimeType !== "image/png" && img.mimeType !== "image/jpeg" && img.mimeType !== "image/webp") {
            continue;
          }
          const imgRes = await runWithGeminiRotation(
            params.keyChain,
            async (apiKey) => {
              const models = getGeminiModels(apiKey);
              return generateObject({
                model: models.standard,
                schema: z.object({ latex_markdown: z.string() }),
                system:
                  "Chuyển công thức toán học trong ảnh thành LaTeX hợp lệ đặt trong $...$ hoặc $$...$$.",
                messages: [
                  {
                    role: "user",
                    content: [
                      { type: "text", text: `Ảnh công thức ${img.filename}` },
                      {
                        type: "file",
                        data: Buffer.from(img.base64, "base64"),
                        mediaType: img.mimeType,
                        filename: img.filename,
                      },
                    ],
                  },
                ],
              });
            }
          );
          if (imgRes.object.latex_markdown.trim()) {
            formulaNotes.push(`- ${img.filename}: ${imgRes.object.latex_markdown.trim()}`);
          }
        }
        if (formulaNotes.length > 0) {
          totalPages += 1;
          rawMarkdown = `${rawMarkdown}\n\n<!-- PAGE:${totalPages} -->\n## Công thức trích xuất OCR\n\n${formulaNotes.join("\n")}`;
        }
      } catch (err) {
        params.warnings.push(
          `[${params.relativePath}] Không OCR được ảnh công thức OLE nhúng: ${err instanceof Error ? err.message : String(err)}`
        );
      }
    }

    if (params.useAi && params.keyChain.length > 0 && rawMarkdown.trim()) {
      const extracted = await extractItemsFromTextBatches({
        subjectName: params.subjectName,
        sourceType: "docx",
        rawMarkdown,
        totalPages,
        keyPrefix,
        keyChain: params.keyChain,
        cooldownMs: params.cooldownMs,
      });
      items = extracted.items;
      usedAi = extracted.usedAi;
    }
  } else if (params.ext === ".pdf") {
    sourceType = "pdf";
    const parsed = await parsePdfBuffer(buffer);
    totalPages = Math.max(1, parsed.totalPages);

    if (parsed.mode === "pdfjs_text") {
      rawMarkdown = parsed.pagedMarkdown;
      if (params.useAi && params.keyChain.length > 0 && rawMarkdown.trim()) {
        const extracted = await extractItemsFromTextBatches({
          subjectName: params.subjectName,
          sourceType: "pdf",
          rawMarkdown,
          totalPages,
          keyPrefix,
          keyChain: params.keyChain,
          cooldownMs: params.cooldownMs,
        });
        items = extracted.items;
        usedAi = extracted.usedAi;
      }
    } else if (params.useAi && params.keyChain.length > 0) {
      const visionResult = await runWithGeminiRotation(
        params.keyChain,
        async (apiKey) => {
          const models = getGeminiModels(apiKey);
          return generateObject({
            model: models.standard,
            schema: visionOcrDocumentSchema,
            system:
              "Bạn là chuyên gia OCR tài liệu PDF đại học. Hãy vừa chuyển toàn bộ nội dung từng trang sang Markdown + LaTeX ($...$ / $$...$$) trong mảng `pages`, vừa trích xuất đầy đủ câu hỏi trắc nghiệm (`mcq`) và tự luận (`essay`) vào mảng `items`. Không dùng emoji.",
            messages: [
              {
                role: "user",
                content: [
                  {
                    type: "text",
                    text: `Môn học: ${params.subjectName}. Tệp: ${path.basename(params.relativePath)} (${totalPages} trang). Hãy OCR toàn bộ nội dung và trích xuất câu hỏi.`,
                  },
                  {
                    type: "file",
                    data: buffer,
                    mediaType: "application/pdf",
                    filename: path.basename(params.relativePath),
                  },
                ],
              },
            ],
          });
        }
      );

      usedAi = true;
      const pages = visionResult.object.pages ?? [];
      if (pages.length > 0) {
        rawMarkdown = pages
          .map((p) => {
            const header = p.heading?.trim() ? `# ${p.heading.trim()}\n\n` : "";
            return `<!-- PAGE:${p.page_number} -->\n${header}${p.markdown.trim()}`;
          })
          .join("\n\n");
      }

      let idx = 0;
      for (const rawItem of visionResult.object.items ?? []) {
        const mapped = mapOcrItemToCompiled(rawItem, keyPrefix, idx, totalPages);
        if (mapped) {
          items.push(mapped);
          idx += 1;
        }
      }
    } else {
      params.warnings.push(
        `[${params.relativePath}] PDF dạng scan cần Gemini API Key để OCR nội dung.`
      );
    }
  } else if (
    params.ext === ".png" ||
    params.ext === ".jpg" ||
    params.ext === ".jpeg" ||
    params.ext === ".webp"
  ) {
    sourceType = "image";
    totalPages = 1;
    if (params.useAi && params.keyChain.length > 0) {
      const mediaType = guessImageMediaType(params.ext);
      const visionResult = await runWithGeminiRotation(
        params.keyChain,
        async (apiKey) => {
          const models = getGeminiModels(apiKey);
          return generateObject({
            model: models.standard,
            schema: visionOcrDocumentSchema,
            system:
              "Bạn là chuyên gia OCR ảnh đề thi/tài liệu đại học. Hãy chép lại sạch nội dung sang Markdown + LaTeX ($...$ / $$...$$) vào `pages` (page_number=1) và trích xuất toàn bộ câu hỏi `mcq`/`essay` vào `items`. Không dùng emoji.",
            messages: [
              {
                role: "user",
                content: [
                  {
                    type: "text",
                    text: `Môn học: ${params.subjectName}. Hãy OCR ảnh tài liệu ${path.basename(params.relativePath)}.`,
                  },
                  {
                    type: "file",
                    data: buffer,
                    mediaType,
                    filename: path.basename(params.relativePath),
                  },
                ],
              },
            ],
          });
        }
      );

      usedAi = true;
      const pages = visionResult.object.pages ?? [];
      if (pages.length > 0) {
        rawMarkdown = pages
          .map((p) => {
            const header = p.heading?.trim() ? `# ${p.heading.trim()}\n\n` : "";
            return `<!-- PAGE:1 -->\n${header}${p.markdown.trim()}`;
          })
          .join("\n\n");
      }

      let idx = 0;
      for (const rawItem of visionResult.object.items ?? []) {
        const mapped = mapOcrItemToCompiled(rawItem, keyPrefix, idx, 1);
        if (mapped) {
          items.push(mapped);
          idx += 1;
        }
      }
    } else {
      params.warnings.push(
        `[${params.relativePath}] Tệp ảnh cần Gemini API Key để OCR.`
      );
    }
  } else if (params.ext === ".html" || params.ext === ".htm") {
    sourceType = "html_dblab";
    const parsedProblem = parseDblabHtml(
      buffer.toString("utf8"),
      path.basename(params.relativePath)
    );
    rawMarkdown = `<!-- PAGE:1 -->\n# ${parsedProblem.title}\n\n${parsedProblem.promptMarkdown}`;
    totalPages = 1;

    if (params.useAi && params.keyChain.length > 0) {
      const tablesSummary = parsedProblem.sampleTables
        .map(
          (tbl) =>
            `Bảng ${tbl.tableName} (${tbl.headers.join(", ")}):\n${tbl.rows
              .slice(0, 10)
              .map((r) => `  - ${r.join(" | ")}`)
              .join("\n")}`
        )
        .join("\n\n");

      const systemPrompt = buildSqlSandboxGenerationSystemPrompt({
        subjectName: params.subjectName,
      });

      const aiResult = await runWithGeminiRotation(
        params.keyChain,
        async (apiKey) => {
          const models = getGeminiModels(apiKey);
          return generateObject({
            model: models.standard,
            schema: sqlSandboxGenerationSchema,
            system: systemPrompt,
            prompt: [
              `Mã bài: ${parsedProblem.code}`,
              `Tiêu đề: ${parsedProblem.title}`,
              "",
              parsedProblem.promptMarkdown,
              tablesSummary ? `\nDỮ LIỆU BẢNG MẪU:\n${tablesSummary}` : "",
            ]
              .filter(Boolean)
              .join("\n"),
          });
        }
      );

      usedAi = true;
      const generated = aiResult.object;
      const sqlContent: SqlContent = {
        title: generated.title,
        prompt_markdown: generated.prompt_markdown,
        grading_mode: generated.grading_mode,
        check_order: generated.check_order,
        strict_column_names: generated.strict_column_names,
        target_tables: generated.target_tables,
        setup_ddl_sql: generated.setup_ddl_sql,
        seed_dml_sql: generated.seed_dml_sql,
        ddl_assertions: generated.ddl_assertions,
        reference_sql: generated.reference_sql,
        faded_template: generated.faded_template,
        parsons_blocks: generated.parsons_blocks,
        explanation: generated.explanation,
        sandbox_verified: false,
      };

      validateUserSql(generated.reference_sql, generated.grading_mode);

      if (params.verifySqlSandbox) {
        const verification = await judgeSqlSubmission({
          userSql: generated.reference_sql,
          content: sqlContent,
          timeoutMs: 3000,
        });
        if (verification.verdict !== "Accepted") {
          throw new Error(
            verification.diff?.summary ??
              `Bài SQL '${parsedProblem.title}' không vượt qua kiểm chứng MySQL Sandbox.`
          );
        }
        sqlContent.sandbox_verified = true;
      }

      items.push({
        external_key: `${keyPrefix}:sql:0`,
        item_type: "sql",
        topic_tag: parsedProblem.code,
        taxonomy_tag: generated.taxonomy_tag,
        difficulty_level: 2,
        confidence_score: 1.0,
        source_page: 1,
        content_json: sqlContent,
      });
    }
  } else if (params.ext === ".json") {
    sourceType = "docx";
    const parsedJson = curatedItemsFileSchema.parse(
      JSON.parse(buffer.toString("utf8"))
    );
    const rawList = Array.isArray(parsedJson) ? parsedJson : parsedJson.items;

    const mdLines: string[] = [`# Bộ câu hỏi biên soạn: ${title}`];

    for (let idx = 0; idx < rawList.length; idx += 1) {
      const entry = rawList[idx];
      if (entry.item_type === "mcq") {
        if (!isValidLatexMarkdown(entry.question_markdown)) {
          throw new Error(`Lỗi cú pháp LaTeX trong câu MCQ #${idx + 1}.`);
        }
        if (!isValidLatexMarkdown(entry.explanation)) {
          throw new Error(`Lỗi cú pháp LaTeX trong lời giải thích câu MCQ #${idx + 1}.`);
        }
        const correctIdx =
          entry.correct_answer < entry.options.length ? entry.correct_answer : 0;
        items.push({
          external_key: `${keyPrefix}:mcq:${idx}`,
          item_type: "mcq",
          topic_tag: entry.topic_tag,
          taxonomy_tag: null,
          difficulty_level: entry.difficulty_level,
          confidence_score: 1.0,
          source_page: entry.source_page ?? 1,
          content_json: {
            question_markdown: entry.question_markdown,
            options: entry.options,
            correct_answer: correctIdx,
            explanation: entry.explanation,
            source_page: entry.source_page ?? 1,
          },
        });
        mdLines.push(`- [MCQ] ${entry.question_markdown}`);
      } else if (entry.item_type === "essay") {
        if (
          !isValidLatexMarkdown(entry.prompt_markdown) ||
          !isValidLatexMarkdown(entry.model_answer_markdown)
        ) {
          throw new Error(`Lỗi cú pháp LaTeX trong câu Tự luận #${idx + 1}.`);
        }
        const sourcePage = entry.source_page ?? 1;
        const contentJson: EssayContent = {
          prompt_markdown: entry.prompt_markdown,
          model_answer_markdown: entry.model_answer_markdown,
          rubric_checklist: entry.rubric_checklist,
        };
        if (entry.point_tier !== undefined) {
          contentJson.point_tier = entry.point_tier;
        }
        if (entry.question_code !== undefined) {
          contentJson.question_code = entry.question_code;
        }
        if (entry.source_origin !== undefined) {
          contentJson.source_origin = entry.source_origin;
        }
        if (entry.chapter !== undefined) {
          contentJson.chapter = entry.chapter;
        }
        if (entry.key_takeaways !== undefined && entry.key_takeaways.length > 0) {
          contentJson.key_takeaways = entry.key_takeaways;
        }
        if (entry.source_page !== undefined) {
          contentJson.source_page = entry.source_page;
        }

        items.push({
          external_key: `${keyPrefix}:essay:${idx}`,
          item_type: "essay",
          topic_tag: entry.topic_tag,
          taxonomy_tag: null,
          difficulty_level: entry.difficulty_level,
          confidence_score: 1.0,
          source_page: sourcePage,
          content_json: contentJson,
        });
        mdLines.push(`- [Tự luận] ${entry.prompt_markdown}`);
      } else {
        const sqlContent: SqlContent = {
          title: entry.title,
          prompt_markdown: entry.prompt_markdown,
          grading_mode: entry.grading_mode,
          check_order: entry.check_order,
          strict_column_names: entry.strict_column_names,
          target_tables: entry.target_tables,
          setup_ddl_sql: entry.setup_ddl_sql,
          seed_dml_sql: entry.seed_dml_sql,
          ddl_assertions: entry.ddl_assertions,
          reference_sql: entry.reference_sql,
          faded_template: entry.faded_template,
          parsons_blocks: entry.parsons_blocks,
          explanation: entry.explanation,
          sandbox_verified: false,
        };
        validateUserSql(entry.reference_sql, entry.grading_mode);
        if (params.verifySqlSandbox) {
          const verification = await judgeSqlSubmission({
            userSql: entry.reference_sql,
            content: sqlContent,
            timeoutMs: 3000,
          });
          if (verification.verdict !== "Accepted") {
            throw new Error(
              verification.diff?.summary ??
                `Bài SQL '${entry.title}' không vượt qua kiểm chứng MySQL Sandbox.`
            );
          }
          sqlContent.sandbox_verified = true;
        }
        items.push({
          external_key: `${keyPrefix}:sql:${idx}`,
          item_type: "sql",
          topic_tag: entry.topic_tag,
          taxonomy_tag: entry.taxonomy_tag,
          difficulty_level: entry.difficulty_level,
          confidence_score: 1.0,
          source_page: 1,
          content_json: sqlContent,
        });
        mdLines.push(`- [SQL] ${entry.title}`);
      }
    }

    const sections = splitMarkdownIntoSections(mdLines.join("\n"));
    totalPages = Math.max(1, sections.length);
    rawMarkdown = formatPagedMarkdown(sections);
  }

  const chunks = chunkMarkdownByHeadings(rawMarkdown).map((chunk) => ({
    ...chunk,
    embedding: null,
  }));

  return {
    relative_path: params.relativePath,
    title,
    source_type: sourceType,
    content_hash: contentHash,
    total_pages: totalPages,
    raw_markdown: rawMarkdown,
    chunks,
    items,
    compiled_at: new Date().toISOString(),
    used_ai: usedAi,
  };
}

/**
 * Biên soạn toàn bộ thư mục `materials/<Tên môn học>/` sang checkpoint JSON tại `materials/.compiled/`.
 */
export async function compileMaterialsDirectory(
  options: CompileMaterialsOptions = {}
): Promise<CompileSummary> {
  const materialsRoot = path.resolve(
    options.materialsRoot ?? DEFAULT_MATERIALS_DIR
  );
  const compiledRoot = path.join(materialsRoot, COMPILED_DIR_NAME);
  const log = options.logger ?? console;
  const useAi = options.useAi ?? true;
  const verifySqlSandbox = options.verifySqlSandbox ?? true;
  const cooldownMs = options.cooldownMs ?? getGeminiBatchCooldownMs();

  const keyChain = useAi
    ? filterUsableGeminiKeys(resolveGeminiKeyChain({ purpose: "ocr_rag" }))
    : [];

  const folders = await discoverSubjectFolders(
    materialsRoot,
    options.subjectFilter
  );

  const summary: CompileSummary = {
    subjectsScanned: folders.length,
    filesCompiled: 0,
    filesSkippedFromCache: 0,
    totalChunks: 0,
    totalItems: 0,
    warnings: [],
  };

  await fs.mkdir(compiledRoot, { recursive: true });

  for (const folder of folders) {
    const subjOutDir = path.join(compiledRoot, folder.slug);
    await fs.mkdir(subjOutDir, { recursive: true });

    const manifestPath = path.join(subjOutDir, "manifest.json");
    const manifest: SubjectCompiledManifest = {
      subject_name: folder.name,
      subject_slug: folder.slug,
      config: folder.config,
      files: {},
      updated_at: new Date().toISOString(),
    };

    try {
      const existingRaw = await fs.readFile(manifestPath, "utf8");
      const existing = JSON.parse(existingRaw) as SubjectCompiledManifest;
      manifest.files = existing.files ?? {};
    } catch {
      // Fresh manifest
    }

    manifest.subject_name = folder.name;
    manifest.config = folder.config;

    for (const fileInfo of folder.files) {
      const fileBytes = await fs.readFile(fileInfo.absolutePath);
      const fileSha = crypto
        .createHash("sha256")
        .update(fileBytes)
        .digest("hex");
      const cached = manifest.files[fileInfo.relativePath];

      if (!options.force && cached && cached.sha256 === fileSha) {
        const artifactPath = path.join(subjOutDir, cached.artifact_file);
        try {
          await fs.access(artifactPath);
          summary.filesSkippedFromCache += 1;
          summary.totalChunks += cached.chunks_count;
          summary.totalItems += cached.items_count;
          continue;
        } catch {
          // Artifact missing; recompile
        }
      }

      let existingKeyPrefix: string | undefined;
      if (cached && fileInfo.ext === ".json") {
        try {
          const prevRaw = await fs.readFile(
            path.join(subjOutDir, cached.artifact_file),
            "utf8"
          );
          const prevArtifact = JSON.parse(prevRaw) as CompiledDocumentArtifact;
          existingKeyPrefix = extractStableKeyPrefixFromArtifact(prevArtifact);
        } catch {
          // Previous artifact missing or unreadable; fall back to new keyPrefix
        }
      }

      log.log(`[COMPILE] ${folder.name} -> ${fileInfo.relativePath}`);
      const artifact = await compileSingleFile({
        subjectName: folder.name,
        subjectSlug: folder.slug,
        relativePath: fileInfo.relativePath,
        absolutePath: fileInfo.absolutePath,
        ext: fileInfo.ext,
        existingKeyPrefix,
        keyChain,
        useAi: folder.skipAutoExtractItems ? false : useAi,
        verifySqlSandbox,
        cooldownMs,
        warnings: summary.warnings,
      });

      const artifactFilename = `${fileSha.slice(0, 16)}.json`;
      await fs.writeFile(
        path.join(subjOutDir, artifactFilename),
        JSON.stringify(artifact, null, 2),
        "utf8"
      );

      manifest.files[fileInfo.relativePath] = {
        sha256: fileSha,
        artifact_file: artifactFilename,
        source_type: artifact.source_type,
        chunks_count: artifact.chunks.length,
        items_count: artifact.items.length,
        compiled_at: artifact.compiled_at,
      };
      manifest.updated_at = new Date().toISOString();

      await fs.writeFile(
        manifestPath,
        JSON.stringify(manifest, null, 2),
        "utf8"
      );

      if (cached && cached.artifact_file !== artifactFilename) {
        await fs
          .unlink(path.join(subjOutDir, cached.artifact_file))
          .catch(() => undefined);
      }

      summary.filesCompiled += 1;
      summary.totalChunks += artifact.chunks.length;
      summary.totalItems += artifact.items.length;
    }

    // Prune deleted files from manifest
    const activeRelPaths = new Set(folder.files.map((f) => f.relativePath));
    let pruned = false;
    for (const relPath of Object.keys(manifest.files)) {
      if (!activeRelPaths.has(relPath)) {
        delete manifest.files[relPath];
        pruned = true;
      }
    }
    if (pruned || folder.files.length === 0) {
      manifest.updated_at = new Date().toISOString();
      await fs.writeFile(
        manifestPath,
        JSON.stringify(manifest, null, 2),
        "utf8"
      );
    }
  }

  return summary;
}
