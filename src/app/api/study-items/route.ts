import crypto from "node:crypto";
import { and, desc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { AppError, handleApiError, ok } from "@/lib/api-response";
import { SQL_TAXONOMY_TAGS } from "@/lib/ai/schemas";
import { requireSession } from "@/lib/auth/session";
import {
  ensureUserFsrsCards,
  visibleStudyItemsWhere,
  visibleSubjectsWhere,
} from "@/lib/catalog/shared-catalog";
import { appDb } from "@/lib/db";
import {
  documents,
  fsrsCards,
  studyItems,
  subjects,
  users,
  type EssayContent,
  type McqContent,
  type SqlContent,
  type StudyItemContent,
} from "@/lib/db/schema";
import {
  getFeynmanUnlockedCardIds,
  isCardCurrentlyFeynmanLocked,
  redactContentForFeynmanLock,
} from "@/lib/fsrs/feynman-guard";
import {
  sqlContentSchema,
  validateSqlContentScripts,
} from "@/lib/sql-judge/content-schema";
import { readStoredImageDataUrl } from "@/lib/storage";

const itemTypeSchema = z.enum(["mcq", "essay", "sql"]);
const fsrsStateSchema = z.enum(["new", "learning", "review", "relearning"]);

const mcqContentSchema = z.object({
  question_markdown: z.string().trim().min(1, "Thiếu nội dung câu hỏi."),
  options: z.array(z.string().trim().min(1)).min(2).max(6),
  correct_answer: z.number().int().min(0).max(5),
  explanation: z.string().optional().default(""),
  source_page: z.number().int().min(1).nullable().optional(),
});

const essayContentSchema = z.object({
  prompt_markdown: z.string().trim().min(1, "Thiếu đề tự luận."),
  model_answer_markdown: z.string().trim().min(1, "Thiếu đáp án mẫu."),
  rubric_checklist: z
    .array(
      z.object({
        id: z.string().min(1),
        key_concept: z.string().min(1),
        point_weight: z.number().positive().max(1),
        source_chunk_id: z.string().min(1),
        source_page: z.number().int().min(1),
      })
    )
    .default([]),
  point_tier: z
    .union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)])
    .nullable()
    .optional(),
  question_code: z.string().trim().max(120).nullable().optional(),
  source_origin: z.enum(["pdf", "word", "merged"]).nullable().optional(),
  chapter: z.string().trim().max(255).nullable().optional(),
  key_takeaways: z.array(z.string().trim().min(1)).max(50).optional(),
  source_page: z.number().int().min(1).nullable().optional(),
});

const createStudyItemSchema = z.object({
  subject_id: z.string().trim().min(1, "Thiếu subject_id."),
  item_type: itemTypeSchema,
  topic_tag: z.string().trim().min(1).max(120).default("Chung"),
  taxonomy_tag: z.enum(SQL_TAXONOMY_TAGS).nullable().optional(),
  difficulty_level: z.number().int().min(1).max(3).default(2),
  content_json: z.record(z.string(), z.unknown()),
});

export async function GET(request: Request) {
  try {
    const session = await requireSession();
    const { searchParams } = new URL(request.url);

    await ensureUserFsrsCards(session.user.id);

    const subjectId = searchParams.get("subject_id")?.trim() || null;
    const topicTagParam = searchParams.get("topic_tag")?.trim() || null;
    const itemTypeParam = searchParams.get("item_type")?.trim() || null;
    const taxonomyParam = searchParams.get("taxonomy_tag")?.trim() || null;
    const isVerifiedParam = searchParams.get("is_verified")?.trim() || null;
    const fsrsStateParam = searchParams.get("fsrs_state")?.trim() || null;
    const queryParam = searchParams.get("q")?.trim() || null;
    const scopeParam = searchParams.get("scope")?.trim() || "all";

    const page = Math.max(1, Number(searchParams.get("page") ?? 1) || 1);
    const limit = Math.min(
      100,
      Math.max(1, Number(searchParams.get("limit") ?? 20) || 20)
    );
    const offset = (page - 1) * limit;

    const conditions =
      scopeParam === "personal"
        ? [
            eq(studyItems.userId, session.user.id),
            eq(studyItems.isSystem, false),
          ]
        : [visibleStudyItemsWhere(session.user.id)];

    if (subjectId) {
      conditions.push(eq(studyItems.subjectId, subjectId));
    }
    if (topicTagParam) {
      conditions.push(eq(studyItems.topicTag, topicTagParam));
    }
    if (itemTypeParam) {
      conditions.push(eq(studyItems.itemType, itemTypeSchema.parse(itemTypeParam)));
    }
    if (taxonomyParam) {
      conditions.push(
        eq(studyItems.taxonomyTag, z.enum(SQL_TAXONOMY_TAGS).parse(taxonomyParam))
      );
    }
    if (isVerifiedParam === "true") {
      conditions.push(eq(studyItems.isVerified, true));
    } else if (isVerifiedParam === "false") {
      conditions.push(eq(studyItems.isVerified, false));
    }
    if (fsrsStateParam) {
      conditions.push(eq(fsrsCards.state, fsrsStateSchema.parse(fsrsStateParam)));
    }
    if (queryParam) {
      const likePattern = `%${queryParam.replace(/[%_\\]/g, (m) => `\\${m}`).toLowerCase()}%`;
      conditions.push(
        sql`(LOWER(${studyItems.topicTag}) LIKE ${likePattern} OR LOWER(COALESCE(JSON_UNQUOTE(JSON_EXTRACT(${studyItems.contentJson}, '$.question_markdown')), JSON_UNQUOTE(JSON_EXTRACT(${studyItems.contentJson}, '$.prompt_markdown')), JSON_UNQUOTE(JSON_EXTRACT(${studyItems.contentJson}, '$.title')), '')) LIKE ${likePattern})`
      );
    }

    const whereClause = and(...conditions);

    const [countRows, rows, userRows] = await Promise.all([
      appDb
        .select({ total: sql<number>`COUNT(*)` })
        .from(studyItems)
        .leftJoin(
          fsrsCards,
          and(
            eq(fsrsCards.studyItemId, studyItems.id),
            eq(fsrsCards.userId, session.user.id)
          )
        )
        .where(whereClause),
      appDb
        .select({
          id: studyItems.id,
          subjectId: studyItems.subjectId,
          isSystem: studyItems.isSystem,
          subjectName: subjects.name,
          documentId: studyItems.documentId,
          documentTitle: documents.title,
          documentSourceType: documents.sourceType,
          documentStorageKey: documents.storageKey,
          documentRawMarkdown: sql<string | null>`CASE WHEN ${studyItems.isVerified} = 0 THEN ${documents.rawMarkdown} ELSE NULL END`,
          itemType: studyItems.itemType,
          topicTag: studyItems.topicTag,
          taxonomyTag: studyItems.taxonomyTag,
          difficultyLevel: studyItems.difficultyLevel,
          confidenceScore: studyItems.confidenceScore,
          contentJson: studyItems.contentJson,
          sourceChunkIds: studyItems.sourceChunkIds,
          isVerified: studyItems.isVerified,
          fsrsCardId: fsrsCards.id,
          fsrsState: fsrsCards.state,
          fsrsDue: fsrsCards.due,
          fsrsLapses: fsrsCards.lapses,
          fsrsConsecutiveAgain: fsrsCards.consecutiveAgain,
          createdAt: studyItems.createdAt,
          updatedAt: studyItems.updatedAt,
        })
        .from(studyItems)
        .leftJoin(subjects, eq(studyItems.subjectId, subjects.id))
        .leftJoin(documents, eq(studyItems.documentId, documents.id))
        .leftJoin(
          fsrsCards,
          and(
            eq(fsrsCards.studyItemId, studyItems.id),
            eq(fsrsCards.userId, session.user.id)
          )
        )
        .where(whereClause)
        .orderBy(desc(studyItems.createdAt))
        .limit(limit)
        .offset(offset),
      appDb
        .select({ feynmanGateEnabled: users.feynmanGateEnabled })
        .from(users)
        .where(eq(users.id, session.user.id))
        .limit(1),
    ]);

    const total = Number(countRows[0]?.total ?? 0);
    const feynmanGateEnabled = Boolean(userRows[0]?.feynmanGateEnabled);
    const unlockedCardIds = feynmanGateEnabled
      ? await getFeynmanUnlockedCardIds(
          session.user.id,
          rows
            .map((row) => row.fsrsCardId)
            .filter((cardId): cardId is string => Boolean(cardId))
        )
      : new Set<string>();

    // Preload image data URLs only for unverified/image items when needed, deduplicated by Promise
    const imagePreviewCache = new Map<string, Promise<string | null>>();
    const getImagePreview = (storageKey: string): Promise<string | null> => {
      let cached = imagePreviewCache.get(storageKey);
      if (!cached) {
        cached = readStoredImageDataUrl(storageKey);
        imagePreviewCache.set(storageKey, cached);
      }
      return cached;
    };

    const serialized = await Promise.all(
      rows.map(async (row) => {
        let sourceImagePreviewUrl: string | null = null;
        if (
          row.documentSourceType === "image" &&
          row.documentStorageKey &&
          !row.isVerified
        ) {
          sourceImagePreviewUrl = await getImagePreview(row.documentStorageKey);
        }

        const feynmanLocked = isCardCurrentlyFeynmanLocked({
          feynmanGateEnabled,
          isVerified: row.isVerified,
          lapses: row.fsrsLapses ?? 0,
          consecutiveAgain: row.fsrsConsecutiveAgain ?? 0,
          hasFeynmanUnlock: row.fsrsCardId
            ? unlockedCardIds.has(row.fsrsCardId)
            : false,
        });
        const contentJson = feynmanLocked
          ? redactContentForFeynmanLock(row.itemType, row.contentJson)
          : row.contentJson;

        return {
          id: row.id,
          subject_id: row.subjectId,
          is_system: row.isSystem,
          subject_name: row.subjectName ?? "Môn học",
          document_id: row.documentId,
          document_title: row.documentTitle ?? null,
          document_source_type: row.documentSourceType ?? null,
          source_image_preview_url: sourceImagePreviewUrl,
          document_raw_markdown: !row.isVerified
            ? (row.documentRawMarkdown ?? null)
            : null,
          item_type: row.itemType,
          topic_tag: row.topicTag,
          taxonomy_tag: row.taxonomyTag,
          difficulty_level: row.difficultyLevel,
          confidence_score: Number(row.confidenceScore),
          content_json: contentJson,
          feynman_locked: feynmanLocked,
          source_chunk_ids: row.sourceChunkIds,
          is_verified: row.isVerified,
          fsrs_state: row.fsrsState ?? null,
          fsrs_due: row.fsrsDue ? row.fsrsDue.toISOString() : null,
          fsrs_lapses: row.fsrsLapses ?? 0,
          created_at: row.createdAt.toISOString(),
          updated_at: row.updatedAt.toISOString(),
        };
      })
    );

    return ok(serialized, {
      total,
      page,
      limit,
      total_pages: Math.max(1, Math.ceil(total / limit)),
    });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: Request) {
  try {
    const session = await requireSession();
    const rawBody: unknown = await request.json();
    const parsed = createStudyItemSchema.parse(rawBody);

    const subjectRows = await appDb
      .select({ id: subjects.id })
      .from(subjects)
      .where(
        and(
          eq(subjects.id, parsed.subject_id),
          visibleSubjectsWhere(session.user.id)
        )
      )
      .limit(1);

    if (!subjectRows[0]) {
      throw new AppError("NOT_FOUND", "Không tìm thấy môn học.", 404);
    }

    let validatedContent: StudyItemContent;
    if (parsed.item_type === "mcq") {
      const mcq = mcqContentSchema.parse(parsed.content_json);
      if (mcq.correct_answer >= mcq.options.length) {
        throw new AppError(
          "VALIDATION_ERROR",
          "Chỉ số correct_answer vượt quá số lượng phương án.",
          400
        );
      }
      validatedContent = mcq satisfies McqContent;
    } else if (parsed.item_type === "essay") {
      validatedContent = essayContentSchema.parse(
        parsed.content_json
      ) satisfies EssayContent;
    } else {
      if (!parsed.taxonomy_tag) {
        throw new AppError(
          "VALIDATION_ERROR",
          "Bài tập SQL bắt buộc có taxonomy_tag.",
          400
        );
      }
      const parsedSql = sqlContentSchema.parse(
        parsed.content_json
      ) satisfies SqlContent;
      validateSqlContentScripts(parsedSql);
      validatedContent = parsedSql;
    }

    const id = crypto.randomUUID();
    const cardId = crypto.randomUUID();
    const now = new Date();

    await appDb.transaction(async (tx) => {
      await tx.insert(studyItems).values({
        id,
        userId: session.user.id,
        isSystem: false,
        subjectId: parsed.subject_id,
        documentId: null,
        itemType: parsed.item_type,
        topicTag: parsed.topic_tag,
        taxonomyTag:
          parsed.item_type === "sql" ? (parsed.taxonomy_tag ?? null) : null,
        difficultyLevel: parsed.difficulty_level,
        confidenceScore: "1.00",
        contentJson: validatedContent,
        sourceChunkIds: null,
        isVerified: true,
        createdAt: now,
        updatedAt: now,
      });

      await tx.insert(fsrsCards).values({
        id: cardId,
        userId: session.user.id,
        studyItemId: id,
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
    });

    return ok(
      {
        id,
        subject_id: parsed.subject_id,
        item_type: parsed.item_type,
        topic_tag: parsed.topic_tag,
        taxonomy_tag: parsed.taxonomy_tag ?? null,
        difficulty_level: parsed.difficulty_level,
        confidence_score: 1,
        content_json: validatedContent,
        is_verified: true,
        fsrs_card_id: cardId,
        fsrs_state: "new",
        created_at: now.toISOString(),
        updated_at: now.toISOString(),
      },
      undefined,
      201
    );
  } catch (error) {
    return handleApiError(error);
  }
}
