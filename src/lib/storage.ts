import crypto from "node:crypto";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { AppError } from "@/lib/api-response";
import { env } from "@/lib/env";

export type DocumentSourceType =
  | "pdf"
  | "image"
  | "docx"
  | "gdrive"
  | "html_dblab";

export const MAX_DOCUMENT_BYTES = 25 * 1024 * 1024; // 25 MB (PDF, DOCX)
export const MAX_IMAGE_HTML_BYTES = 5 * 1024 * 1024; // 5 MB (Image, HTML)

const LOCAL_STORAGE_SCHEME = "local://";
const STORAGE_KEY_MAX_LENGTH = 500;
const SUPABASE_KEY_REGEX =
  /^kpractice-uploads\/[a-zA-Z0-9._-]{1,64}\/[a-zA-Z0-9._-]{1,64}\.[a-z0-9]{1,10}$/;

function isPathInsideRoot(root: string, targetPath: string): boolean {
  const rel = path.relative(root, targetPath);
  return rel !== "" && !rel.startsWith("..") && !path.isAbsolute(rel);
}

/**
 * Returns the maximum allowed byte size for a given document source type.
 */
export function getMaxUploadBytes(sourceType: DocumentSourceType): number {
  if (sourceType === "image" || sourceType === "html_dblab") {
    return MAX_IMAGE_HTML_BYTES;
  }
  return MAX_DOCUMENT_BYTES;
}

/**
 * Enforces FR-02 / API upload size thresholds and throws HTTP 413 PAYLOAD_TOO_LARGE when exceeded.
 */
export function validateUploadSize(
  sizeBytes: number,
  sourceType: DocumentSourceType
): void {
  if (sizeBytes <= 0) {
    throw new AppError(
      "VALIDATION_ERROR",
      "Tệp tải lên rỗng hoặc không có nội dung hợp lệ.",
      400
    );
  }

  const limit = getMaxUploadBytes(sourceType);
  if (sizeBytes > limit) {
    const limitMb = Math.round(limit / (1024 * 1024));
    throw new AppError(
      "PAYLOAD_TOO_LARGE",
      `Dung lượng tệp vượt ngưỡng tối đa ${limitMb} MB cho định dạng ${sourceType.toUpperCase()}.`,
      413
    );
  }
}

/**
 * Computes deterministic lowercase SHA-256 hex digest (64 chars) for duplicate detection.
 */
export function computeContentHash(
  data: Buffer | Uint8Array | string
): string {
  const hash = crypto.createHash("sha256");
  if (typeof data === "string") {
    hash.update(data, "utf8");
  } else {
    hash.update(data);
  }
  return hash.digest("hex");
}

function resolveLocalStorageRoot(): string {
  const configured = process.env.KPRACTICE_STORAGE_DIR?.trim();
  if (configured) {
    return path.resolve(configured);
  }
  return path.join(os.tmpdir(), "kpractice-storage");
}

function sanitizeSegment(input: string): string {
  return input.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 64) || "file";
}

function inferExtension(filename?: string, mimeType?: string): string {
  if (filename) {
    const ext = path.extname(filename).toLowerCase().replace(/[^a-z0-9.]/g, "");
    if (ext && ext.length <= 10) {
      return ext;
    }
  }

  const mimeMap: Record<string, string> = {
    "application/pdf": ".pdf",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document":
      ".docx",
    "image/png": ".png",
    "image/jpeg": ".jpg",
    "image/webp": ".webp",
    "text/html": ".html",
  };
  return mimeMap[mimeType?.toLowerCase() ?? ""] ?? ".bin";
}

export interface StoreUploadedFileParams {
  userId: string;
  filename?: string;
  mimeType?: string;
  data: Buffer | Uint8Array;
  contentHash: string;
  sourceType: DocumentSourceType;
}

export interface StoredFileResult {
  storageKey: string | null;
  previewDataUrl: string | null;
}

/**
 * Builds an inline base64 data URL preview for image buffers (useful for immediate UI rendering).
 */
export function buildImageDataUrl(
  data: Buffer | Uint8Array,
  mimeType = "image/png"
): string {
  const buf = Buffer.isBuffer(data) ? data : Buffer.from(data);
  return `data:${mimeType};base64,${buf.toString("base64")}`;
}

async function tryUploadToSupabaseStorage(
  objectPath: string,
  data: Buffer,
  mimeType: string
): Promise<string | null> {
  const baseUrl = env.SUPABASE_URL?.trim().replace(/\/+$/, "");
  const serviceKey = env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!baseUrl || !serviceKey) {
    return null;
  }

  try {
    const bucket = "kpractice-uploads";
    const uploadUrl = `${baseUrl}/storage/v1/object/${bucket}/${objectPath}`;
    const res = await fetch(uploadUrl, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${serviceKey}`,
        apikey: serviceKey,
        "Content-Type": mimeType || "application/octet-stream",
        "x-upsert": "true",
      },
      body: new Uint8Array(data),
    });

    if (!res.ok) {
      return null;
    }

    const storageRef = `supabase://${bucket}/${objectPath}`;
    return storageRef.length <= STORAGE_KEY_MAX_LENGTH ? storageRef : null;
  } catch {
    return null;
  }
}

/**
 * Stores binary upload artifacts cleanly with zero paid cloud dependencies.
 * Keeps `storageKey` strictly <= 500 chars to satisfy MySQL VARCHAR(500) constraints.
 */
export async function storeUploadedFile(
  params: StoreUploadedFileParams
): Promise<StoredFileResult> {
  const buffer = Buffer.isBuffer(params.data)
    ? params.data
    : Buffer.from(params.data);
  const ext = inferExtension(params.filename, params.mimeType);
  const safeUser = sanitizeSegment(params.userId);
  const safeHash = sanitizeSegment(params.contentHash);
  const relativeObjectPath = `${safeUser}/${safeHash}${ext}`;
  const mimeType = params.mimeType || "application/octet-stream";

  const previewDataUrl =
    params.sourceType === "image"
      ? buildImageDataUrl(buffer, mimeType.startsWith("image/") ? mimeType : "image/png")
      : null;

  const supabaseKey = await tryUploadToSupabaseStorage(
    relativeObjectPath,
    buffer,
    mimeType
  );
  if (supabaseKey) {
    return { storageKey: supabaseKey, previewDataUrl };
  }

  try {
    const root = resolveLocalStorageRoot();
    const targetPath = path.resolve(root, relativeObjectPath);
    if (!isPathInsideRoot(root, targetPath)) {
      throw new Error("Invalid storage target path");
    }
    await fs.mkdir(path.dirname(targetPath), { recursive: true });
    await fs.writeFile(targetPath, buffer);
    const localKey = `${LOCAL_STORAGE_SCHEME}${relativeObjectPath}`;
    return {
      storageKey:
        localKey.length <= STORAGE_KEY_MAX_LENGTH ? localKey : null,
      previewDataUrl,
    };
  } catch {
    return {
      storageKey: null,
      previewDataUrl,
    };
  }
}

/**
 * Reads raw file bytes back from a previously persisted `storageKey` (`local://` or `supabase://`).
 */
export async function readStoredFileBytes(
  storageKey: string | null | undefined
): Promise<Buffer | null> {
  if (!storageKey) return null;

  if (storageKey.startsWith(LOCAL_STORAGE_SCHEME)) {
    const relative = storageKey.slice(LOCAL_STORAGE_SCHEME.length);
    const root = resolveLocalStorageRoot();
    const targetPath = path.resolve(root, relative);
    if (!isPathInsideRoot(root, targetPath)) {
      return null;
    }
    try {
      return await fs.readFile(targetPath);
    } catch {
      return null;
    }
  }

  if (storageKey.startsWith("supabase://")) {
    const rest = storageKey.slice("supabase://".length);
    if (!SUPABASE_KEY_REGEX.test(rest) || rest.includes("..")) {
      return null;
    }

    const baseUrl = env.SUPABASE_URL?.trim().replace(/\/+$/, "");
    const serviceKey = env.SUPABASE_SERVICE_ROLE_KEY?.trim();
    if (!baseUrl || !serviceKey) return null;

    try {
      const res = await fetch(`${baseUrl}/storage/v1/object/${rest}`, {
        headers: {
          Authorization: `Bearer ${serviceKey}`,
          apikey: serviceKey,
        },
      });
      if (!res.ok) return null;
      const ab = await res.arrayBuffer();
      return Buffer.from(ab);
    } catch {
      return null;
    }
  }

  return null;
}

/**
 * Reads a stored image artifact as a base64 data URL for Split-View source preview.
 */
export async function readStoredImageDataUrl(
  storageKey: string | null | undefined
): Promise<string | null> {
  const bytes = await readStoredFileBytes(storageKey);
  if (!bytes) return null;

  const lower = (storageKey ?? "").toLowerCase();
  const mimeType = lower.endsWith(".png")
    ? "image/png"
    : lower.endsWith(".webp")
      ? "image/webp"
      : "image/jpeg";

  return buildImageDataUrl(bytes, mimeType);
}
