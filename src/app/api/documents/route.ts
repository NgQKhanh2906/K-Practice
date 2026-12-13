import crypto from "node:crypto";
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import { AppError, handleApiError, ok } from "@/lib/api-response";
import { getValidGoogleAccessToken } from "@/lib/auth/google-token";
import { requireSession } from "@/lib/auth/session";
import {
  visibleDocumentsWhere,
  visibleSubjectsWhere,
} from "@/lib/catalog/shared-catalog";
import { appDb } from "@/lib/db";
import { documents, studyItems, subjects } from "@/lib/db/schema";
import { parseDocxBuffer } from "@/lib/parsers/docx-parser";
import { parsePdfBuffer } from "@/lib/parsers/pdf-parser";
import {
  computeContentHash,
  getMaxUploadBytes,
  storeUploadedFile,
  validateUploadSize,
  type DocumentSourceType,
} from "@/lib/storage";

const gdriveCreateSchema = z.object({
  subject_id: z.string().trim().min(1, "Thiếu subject_id."),
  title: z.string().trim().min(1).max(255).optional(),
  source_type: z.literal("gdrive"),
  external_id: z.string().trim().min(1, "Thiếu external_id của Google Drive."),
});

const multipartSourceSchema = z.enum(["pdf", "image", "docx", "text"]);

const MAX_TEXT_CHARS_PER_PAGE = 3000;

function splitPlainTextIntoPagedMarkdown(rawText: string): {
  pagedMarkdown: string;
  totalPages: number;
} {
  const normalized = rawText.replace(/\r\n/g, "\n").trim();
  if (!normalized) {
    throw new AppError(
      "VALIDATION_ERROR",
      "Tệp văn bản không có nội dung hợp lệ.",
      400
    );
  }

  if (normalized.length <= MAX_TEXT_CHARS_PER_PAGE) {
    return {
      pagedMarkdown: `<!-- PAGE:1 -->\n${normalized}`,
      totalPages: 1,
    };
  }

  const paragraphs = normalized.split(/\n{2,}/);
  const pages: string[] = [];
  let buffer = "";

  for (const para of paragraphs) {
    const piece = para.trim();
    if (!piece) continue;
    if (buffer && buffer.length + piece.length + 2 > MAX_TEXT_CHARS_PER_PAGE) {
      pages.push(buffer);
      buffer = piece;
    } else {
      buffer = buffer ? `${buffer}\n\n${piece}` : piece;
    }
  }
  if (buffer) {
    pages.push(buffer);
  }

  const safePages = pages.length > 0 ? pages : [normalized];
  return {
    pagedMarkdown: safePages
      .map((content, idx) => `<!-- PAGE:${idx + 1} -->\n${content}`)
      .join("\n\n"),
    totalPages: safePages.length,
  };
}

function inferSourceTypeFromFile(
  filename: string,
  mimeType: string
): "pdf" | "image" | "docx" | "text" {
  const lowerName = filename.toLowerCase();
  const lowerMime = mimeType.toLowerCase();

  if (lowerMime === "application/pdf" || lowerName.endsWith(".pdf")) {
    return "pdf";
  }
  if (
    lowerMime.includes("wordprocessingml") ||
    lowerName.endsWith(".docx")
  ) {
    return "docx";
  }
  if (
    lowerMime === "text/plain" ||
    lowerMime === "text/markdown" ||
    /\.(txt|md|markdown)$/i.test(lowerName)
  ) {
    return "text";
  }
  if (lowerMime.startsWith("image/") || /\.(png|jpe?g|webp)$/i.test(lowerName)) {
    return "image";
  }

  throw new AppError(
    "VALIDATION_ERROR",
    "Định dạng tệp không được hỗ trợ. Chỉ chấp nhận PDF, DOCX, TXT/MD hoặc PNG/JPG/WebP.",
    400
  );
}

function isDuplicateKeyError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const record = error as Record<string, unknown>;
  if (record.code === "ER_DUP_ENTRY" || record.errno === 1062) return true;
  if (record.cause && isDuplicateKeyError(record.cause)) return true;
  return false;
}

async function assertUserCanAccessSubject(userId: string, subjectId: string) {
  const rows = await appDb
    .select({ id: subjects.id, name: subjects.name })
    .from(subjects)
    .where(and(eq(subjects.id, subjectId), visibleSubjectsWhere(userId)))
    .limit(1);

  if (!rows[0]) {
    throw new AppError("NOT_FOUND", "Không tìm thấy môn học phù hợp.", 404);
  }
  return rows[0];
}

async function assertNoDuplicateDocument(
  userId: string,
  subjectId: string,
  contentHash: string
) {
  const existing = await appDb
    .select({ id: documents.id, title: documents.title })
    .from(documents)
    .where(
      and(
        eq(documents.userId, userId),
        eq(documents.isSystem, false),
        eq(documents.subjectId, subjectId),
        eq(documents.contentHash, contentHash)
      )
    )
    .limit(1);

  if (existing[0]) {
    throw new AppError(
      "DUPLICATE_DOCUMENT",
      `Tài liệu "${existing[0].title}" đã tồn tại trong môn học này.`,
      409
    );
  }
}

async function downloadGoogleDriveFile(
  userId: string,
  fileId: string
): Promise<{
  buffer: Buffer;
  filename: string;
  mimeType: string;
  effectiveType: "pdf" | "image" | "docx" | "text";
}> {
  const { accessToken } = await getValidGoogleAccessToken(userId);

  const headers = {
    Authorization: `Bearer ${accessToken}`,
  };

  const metaRes = await fetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?fields=id,name,mimeType,size`,
    { headers }
  );

  if (metaRes.status === 401 || metaRes.status === 403) {
    throw new AppError(
      "UNAUTHORIZED",
      "Token truy cập Google Drive đã hết hạn hoặc thiếu quyền đọc tệp. Vui lòng đăng nhập lại.",
      401
    );
  }
  if (metaRes.status === 404) {
    throw new AppError(
      "NOT_FOUND",
      "Không tìm thấy tệp trên Google Drive.",
      404
    );
  }
  if (!metaRes.ok) {
    throw new AppError(
      "INTERNAL_SERVER_ERROR",
      "Không thể đọc thông tin tệp từ Google Drive.",
      500
    );
  }

  const meta = (await metaRes.json()) as {
    id: string;
    name?: string;
    mimeType?: string;
    size?: string;
  };

  const isGoogleDoc =
    meta.mimeType === "application/vnd.google-apps.document";
  const resolvedMime = isGoogleDoc
    ? "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
    : meta.mimeType || "application/pdf";
  const resolvedName = isGoogleDoc
    ? `${meta.name || "google-doc"}.docx`
    : meta.name || `gdrive-${fileId}`;

  const inferred = inferSourceTypeFromFile(resolvedName, resolvedMime);
  const limitType: DocumentSourceType =
    inferred === "text" ? "html_dblab" : inferred;
  const maxBytes = getMaxUploadBytes(limitType);

  if (meta.size !== undefined && meta.size !== null && meta.size !== "") {
    const declaredSize = Number(meta.size);
    if (Number.isFinite(declaredSize)) {
      validateUploadSize(declaredSize, limitType);
    }
  }

  const downloadUrl = isGoogleDoc
    ? `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}/export?mimeType=${encodeURIComponent(
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
      )}`
    : `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media`;

  const fileRes = await fetch(downloadUrl, { headers });
  if (!fileRes.ok) {
    throw new AppError(
      "INTERNAL_SERVER_ERROR",
      "Không thể tải nội dung tệp từ Google Drive.",
      500
    );
  }

  const contentLengthHeader = fileRes.headers.get("content-length");
  if (contentLengthHeader !== null) {
    const contentLength = Number(contentLengthHeader);
    if (Number.isFinite(contentLength) && contentLength > maxBytes) {
      await fileRes.body?.cancel().catch(() => {});
      const limitMb = Math.round(maxBytes / (1024 * 1024));
      throw new AppError(
        "PAYLOAD_TOO_LARGE",
        `Dung lượng tệp vượt ngưỡng tối đa ${limitMb} MB cho định dạng ${limitType.toUpperCase()}.`,
        413
      );
    }
  }

  let buffer: Buffer;
  if (!fileRes.body) {
    const arrayBuf = await fileRes.arrayBuffer();
    if (arrayBuf.byteLength > maxBytes) {
      const limitMb = Math.round(maxBytes / (1024 * 1024));
      throw new AppError(
        "PAYLOAD_TOO_LARGE",
        `Dung lượng tệp vượt ngưỡng tối đa ${limitMb} MB cho định dạng ${limitType.toUpperCase()}.`,
        413
      );
    }
    buffer = Buffer.from(arrayBuf);
  } else {
    const reader = fileRes.body.getReader();
    const chunks: Uint8Array[] = [];
    let totalBytes = 0;

    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (!value || value.byteLength === 0) continue;

        totalBytes += value.byteLength;
        if (totalBytes > maxBytes) {
          await reader.cancel().catch(() => {});
          const limitMb = Math.round(maxBytes / (1024 * 1024));
          throw new AppError(
            "PAYLOAD_TOO_LARGE",
            `Dung lượng tệp vượt ngưỡng tối đa ${limitMb} MB cho định dạng ${limitType.toUpperCase()}.`,
            413
          );
        }
        chunks.push(value);
      }
    } finally {
      reader.releaseLock();
    }

    buffer = Buffer.concat(chunks, totalBytes);
  }

  return {
    buffer,
    filename: resolvedName,
    mimeType: resolvedMime,
    effectiveType: inferred,
  };
}

async function prepareDocumentContent(params: {
  userId: string;
  buffer: Buffer;
  filename: string;
  mimeType: string;
  contentHash: string;
  effectiveType: "pdf" | "image" | "docx" | "text";
  storedSourceType: DocumentSourceType;
}) {
  let rawMarkdown: string | null = null;
  let storageKey: string | null = null;
  let totalPages = 1;
  let preParsedMode = "raw";

  if (params.effectiveType === "text") {
    const split = splitPlainTextIntoPagedMarkdown(params.buffer.toString("utf8"));
    rawMarkdown = split.pagedMarkdown;
    totalPages = split.totalPages;
    preParsedMode = "plain_text";
  } else if (params.effectiveType === "docx") {
    const parsed = await parseDocxBuffer(params.buffer, {
      filename: params.filename,
    });
    rawMarkdown = parsed.markdown;
    totalPages = Math.max(1, parsed.totalPages);
    preParsedMode = parsed.hasOleFormulas
      ? "docx_omml_with_ole"
      : "docx_omml";

    if (parsed.hasOleFormulas && parsed.embeddedFormulaImages.length > 0) {
      const stored = await storeUploadedFile({
        userId: params.userId,
        filename: params.filename,
        mimeType: params.mimeType,
        data: params.buffer,
        contentHash: params.contentHash,
        sourceType: params.storedSourceType,
      });
      storageKey = stored.storageKey;
    }
  } else if (params.effectiveType === "pdf") {
    const parsed = await parsePdfBuffer(params.buffer);
    totalPages = Math.max(1, parsed.totalPages);
    preParsedMode = parsed.mode;

    if (parsed.mode === "pdfjs_text") {
      rawMarkdown = parsed.pagedMarkdown;
    } else {
      const stored = await storeUploadedFile({
        userId: params.userId,
        filename: params.filename,
        mimeType: params.mimeType,
        data: params.buffer,
        contentHash: params.contentHash,
        sourceType: params.storedSourceType,
      });
      storageKey = stored.storageKey;
    }
  } else {
    const stored = await storeUploadedFile({
      userId: params.userId,
      filename: params.filename,
      mimeType: params.mimeType,
      data: params.buffer,
      contentHash: params.contentHash,
      sourceType: "image",
    });
    storageKey = stored.storageKey;
    totalPages = 1;
    preParsedMode = "gemini_vision_image";
  }

  return { rawMarkdown, storageKey, totalPages, preParsedMode };
}

export async function GET(request: Request) {
  try {
    const session = await requireSession();
    const { searchParams } = new URL(request.url);
    const subjectId = searchParams.get("subject_id")?.trim() || null;
    const statusParam = searchParams.get("status")?.trim() || null;
    const scopeParam = searchParams.get("scope")?.trim() || "all";
    const page = Math.max(1, Math.trunc(Number(searchParams.get("page") ?? 1) || 1));
    const limit = Math.min(
      200,
      Math.max(1, Math.trunc(Number(searchParams.get("limit") ?? 100) || 100))
    );
    const offset = (page - 1) * limit;

    const conditions =
      scopeParam === "personal"
        ? [eq(documents.userId, session.user.id), eq(documents.isSystem, false)]
        : [visibleDocumentsWhere(session.user.id)];

    if (subjectId) {
      conditions.push(eq(documents.subjectId, subjectId));
    }
    if (statusParam) {
      const validStatus = z
        .enum([
          "pending",
          "processing",
          "paused_rate_limit",
          "completed",
          "failed",
        ])
        .parse(statusParam);
      conditions.push(eq(documents.parseStatus, validStatus));
    }

    const rows = await appDb
      .select({
        id: documents.id,
        subjectId: documents.subjectId,
        isSystem: documents.isSystem,
        subjectName: subjects.name,
        title: documents.title,
        sourceType: documents.sourceType,
        storageKey: documents.storageKey,
        externalId: documents.externalId,
        parseStatus: documents.parseStatus,
        totalPages: documents.totalPages,
        processedPages: documents.processedPages,
        errorMessage: documents.errorMessage,
        createdAt: documents.createdAt,
        updatedAt: documents.updatedAt,
      })
      .from(documents)
      .leftJoin(subjects, eq(documents.subjectId, subjects.id))
      .where(and(...conditions))
      .orderBy(desc(documents.createdAt))
      .limit(limit)
      .offset(offset);

    const docIds = rows.map((row) => row.id);
    const itemStatsMap = new Map<
      string,
      { extractedCount: number; unverifiedCount: number }
    >();

    if (docIds.length > 0) {
      const statsRows = await appDb
        .select({
          documentId: studyItems.documentId,
          extractedCount: sql<number>`COUNT(*)`,
          unverifiedCount: sql<number>`SUM(CASE WHEN ${studyItems.isVerified} = 0 THEN 1 ELSE 0 END)`,
        })
        .from(studyItems)
        .where(
          and(
            eq(studyItems.userId, session.user.id),
            eq(studyItems.isSystem, false),
            inArray(studyItems.documentId, docIds)
          )
        )
        .groupBy(studyItems.documentId);

      for (const s of statsRows) {
        if (s.documentId) {
          itemStatsMap.set(s.documentId, {
            extractedCount: Number(s.extractedCount ?? 0),
            unverifiedCount: Number(s.unverifiedCount ?? 0),
          });
        }
      }
    }

    return ok(
      rows.map((row) => {
        const stats = itemStatsMap.get(row.id);
        return {
          id: row.id,
          subject_id: row.subjectId,
          is_system: row.isSystem,
          subject_name: row.subjectName ?? "Môn học",
          title: row.title,
          source_type: row.sourceType,
          storage_key: row.storageKey,
          external_id: row.externalId,
          parse_status: row.parseStatus,
          total_pages: row.totalPages,
          processed_pages: row.processedPages,
          extracted_items_count: stats?.extractedCount ?? 0,
          unverified_items_count: stats?.unverifiedCount ?? 0,
          error_message: row.errorMessage,
          created_at: row.createdAt.toISOString(),
          updated_at: row.updatedAt.toISOString(),
        };
      }),
      {
        page,
        limit,
      }
    );
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: Request) {
  try {
    const session = await requireSession();
    const contentType = request.headers.get("content-type") ?? "";

    let subjectId = "";
    let title = "";
    let sourceType: DocumentSourceType = "pdf";
    let externalId: string | null = null;
    let effectiveType: "pdf" | "image" | "docx" | "text" = "pdf";
    let buffer: Buffer;
    let filename = "document";
    let mimeType = "application/octet-stream";

    if (contentType.includes("multipart/form-data")) {
      const formData = await request.formData();
      const rawSubjectId = formData.get("subject_id");
      const rawTitle = formData.get("title");
      const rawSourceType = formData.get("source_type");
      const rawFile = formData.get("file");

      if (typeof rawSubjectId !== "string" || !rawSubjectId.trim()) {
        throw new AppError("VALIDATION_ERROR", "Thiếu mã môn học (subject_id).", 400);
      }
      if (!(rawFile instanceof File)) {
        throw new AppError("VALIDATION_ERROR", "Thiếu tệp tải lên (file).", 400);
      }

      subjectId = rawSubjectId.trim();
      await assertUserCanAccessSubject(session.user.id, subjectId);

      filename = rawFile.name || "document";
      mimeType = rawFile.type || "application/octet-stream";

      if (typeof rawSourceType === "string" && rawSourceType.trim()) {
        effectiveType = multipartSourceSchema.parse(rawSourceType.trim());
      } else {
        effectiveType = inferSourceTypeFromFile(filename, mimeType);
      }
      sourceType = effectiveType === "text" ? "docx" : effectiveType;
      title =
        typeof rawTitle === "string" && rawTitle.trim()
          ? rawTitle.trim().slice(0, 255)
          : filename.slice(0, 255);

      const uploadLimitType: DocumentSourceType =
        effectiveType === "text" ? "html_dblab" : sourceType;
      validateUploadSize(rawFile.size, uploadLimitType);
      buffer = Buffer.from(await rawFile.arrayBuffer());
      validateUploadSize(buffer.byteLength, uploadLimitType);
    } else {
      const rawBody: unknown = await request.json();
      const parsedBody = gdriveCreateSchema.parse(rawBody);
      subjectId = parsedBody.subject_id;
      await assertUserCanAccessSubject(session.user.id, subjectId);

      sourceType = "gdrive";
      externalId = parsedBody.external_id;

      const downloaded = await downloadGoogleDriveFile(
        session.user.id,
        externalId
      );
      buffer = downloaded.buffer;
      filename = downloaded.filename;
      mimeType = downloaded.mimeType;
      effectiveType = downloaded.effectiveType;
      title = (parsedBody.title || filename).slice(0, 255);

      validateUploadSize(
        buffer.byteLength,
        effectiveType === "text" ? "html_dblab" : effectiveType
      );
    }

    const contentHash = computeContentHash(buffer);
    await assertNoDuplicateDocument(session.user.id, subjectId, contentHash);

    const prepared = await prepareDocumentContent({
      userId: session.user.id,
      buffer,
      filename,
      mimeType,
      contentHash,
      effectiveType,
      storedSourceType: sourceType,
    });

    const docId = crypto.randomUUID();
    const now = new Date();

    try {
      await appDb.insert(documents).values({
        id: docId,
        userId: session.user.id,
        isSystem: false,
        subjectId,
        title,
        sourceType,
        storageKey: prepared.storageKey,
        externalId,
        contentHash,
        parseStatus: "pending",
        totalPages: prepared.totalPages,
        processedPages: 0,
        rawMarkdown: prepared.rawMarkdown,
        errorMessage: null,
        createdAt: now,
        updatedAt: now,
      });
    } catch (insertError) {
      if (isDuplicateKeyError(insertError)) {
        throw new AppError(
          "DUPLICATE_DOCUMENT",
          "Tài liệu này đã tồn tại trong môn học.",
          409
        );
      }
      throw insertError;
    }

    return ok(
      {
        id: docId,
        parse_status: "pending" as const,
        total_pages: prepared.totalPages,
        processed_pages: 0,
        pre_parsed_mode: prepared.preParsedMode,
      },
      undefined,
      201
    );
  } catch (error) {
    return handleApiError(error);
  }
}
