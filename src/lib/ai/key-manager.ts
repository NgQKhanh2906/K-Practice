import crypto from "node:crypto";
import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { AppError } from "@/lib/api-response";
import { decryptSecret } from "@/lib/crypto";
import { env } from "@/lib/env";

export type GeminiKeyPurpose = "ocr_rag" | "sql";

export interface StoredUserGeminiKeys {
  primary?: string;
  sql?: string;
  backup?: string;
}

export interface ResolveGeminiKeyChainParams {
  userEncryptedKeysJson?: string | null;
  purpose?: GeminiKeyPurpose;
}

export interface GeminiRotationOptions {
  backoffMs?: number[];
  sleepFn?: (ms: number) => Promise<void>;
  cooldownMs?: number;
  nowFn?: () => number;
}

export interface GeminiRotationContext {
  attempt: number;
  keyIndex: number;
}

const DEFAULT_BACKOFF_MS = [2000, 5000, 10000];
const DEFAULT_KEY_COOLDOWN_MS = 60_000;
const MAX_COOLDOWN_ENTRIES = 500;
const RATE_LIMIT_ERROR_PATTERN =
  /(?:status|code|http|error)[\s:=]*429\b|\b429\s+(?:too many|rate|quota)|resource_exhausted|rate[\s_-]?limit|too many requests/i;

const keyCooldownUntilMap = new Map<string, number>();

function hashCooldownKey(apiKey: string): string {
  return crypto.createHash("sha256").update(apiKey.trim()).digest("hex");
}

function setKeyCooldown(apiKey: string, untilMs: number, nowMs: number): void {
  const hashedKey = hashCooldownKey(apiKey);
  if (
    !keyCooldownUntilMap.has(hashedKey) &&
    keyCooldownUntilMap.size >= MAX_COOLDOWN_ENTRIES
  ) {
    for (const [entryKey, expiresAt] of keyCooldownUntilMap.entries()) {
      if (expiresAt <= nowMs) {
        keyCooldownUntilMap.delete(entryKey);
      }
    }
    while (keyCooldownUntilMap.size >= MAX_COOLDOWN_ENTRIES) {
      const oldestKey = keyCooldownUntilMap.keys().next().value;
      if (oldestKey === undefined) break;
      keyCooldownUntilMap.delete(oldestKey);
    }
  }
  keyCooldownUntilMap.delete(hashedKey);
  keyCooldownUntilMap.set(hashedKey, untilMs);
}

const defaultSleep = (ms: number): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, ms);
  });

function getRuntimeEnvValue(key: keyof typeof env): string {
  const runtimeVal = process.env[key];
  if (typeof runtimeVal === "string") {
    return runtimeVal;
  }
  const parsedVal = env[key];
  return typeof parsedVal === "string" ? parsedVal : String(parsedVal);
}

function isValidHexEncryptionSecret(secret: string): boolean {
  return /^[0-9a-fA-F]{64}$/.test(secret);
}

function parseUserEncryptedKeys(
  userEncryptedKeysJson: string | null | undefined
): StoredUserGeminiKeys {
  if (!userEncryptedKeysJson || !userEncryptedKeysJson.trim()) {
    return {};
  }

  const encryptionSecret = getRuntimeEnvValue("ENCRYPTION_SECRET");
  if (!isValidHexEncryptionSecret(encryptionSecret)) {
    return {};
  }

  try {
    const plainJson = decryptSecret(userEncryptedKeysJson, encryptionSecret);
    const parsed = JSON.parse(plainJson) as Record<string, unknown>;
    return {
      primary: typeof parsed.primary === "string" ? parsed.primary : undefined,
      sql: typeof parsed.sql === "string" ? parsed.sql : undefined,
      backup: typeof parsed.backup === "string" ? parsed.backup : undefined,
    };
  } catch {
    console.warn(
      "[GEMINI_KEY_MANAGER] Không thể giải mã BYOK keys của người dùng."
    );
    return {};
  }
}

function deduplicateKeys(candidates: Array<string | undefined | null>): string[] {
  const seen = new Set<string>();
  const result: string[] = [];

  for (const candidate of candidates) {
    if (typeof candidate !== "string") continue;
    const trimmed = candidate.trim();
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    result.push(trimmed);
  }

  return result;
}

/**
 * Giải mã chuỗi khóa BYOK của người dùng (nếu hợp lệ) theo thứ tự mục đích sử dụng,
 * sau đó nối thêm các khóa dự phòng của máy chủ và loại bỏ giá trị rỗng/trùng lặp.
 */
export function resolveGeminiKeyChain({
  userEncryptedKeysJson,
  purpose = "ocr_rag",
}: ResolveGeminiKeyChainParams = {}): string[] {
  const byok = parseUserEncryptedKeys(userEncryptedKeysJson);

  const orderedByok =
    purpose === "sql"
      ? [byok.sql, byok.backup, byok.primary]
      : [byok.primary, byok.backup, byok.sql];

  const serverFallback =
    purpose === "sql"
      ? [
          getRuntimeEnvValue("GEMINI_API_KEY_SQL"),
          getRuntimeEnvValue("GEMINI_API_KEY_BACKUP"),
          getRuntimeEnvValue("GEMINI_API_KEY_PRIMARY"),
        ]
      : [
          getRuntimeEnvValue("GEMINI_API_KEY_PRIMARY"),
          getRuntimeEnvValue("GEMINI_API_KEY_SQL"),
          getRuntimeEnvValue("GEMINI_API_KEY_BACKUP"),
        ];

  return deduplicateKeys([...orderedByok, ...serverFallback]);
}

/**
 * Kiểm tra xem lỗi từ Gemini API / AI SDK có phải giới hạn RPM/RPD (HTTP 429) hay không.
 */
export function isGeminiRateLimitError(error: unknown, depth = 0): boolean {
  if (!error || depth > 3) {
    return false;
  }

  if (typeof error === "string") {
    return RATE_LIMIT_ERROR_PATTERN.test(error);
  }

  if (typeof error !== "object") {
    return false;
  }

  const record = error as Record<string, unknown>;

  if (
    record.status === 429 ||
    record.statusCode === 429 ||
    record.code === 429
  ) {
    return true;
  }

  const messageFields = [
    record.message,
    record.statusText,
    record.responseBody,
    record.reason,
  ];
  for (const field of messageFields) {
    if (typeof field === "string" && RATE_LIMIT_ERROR_PATTERN.test(field)) {
      return true;
    }
  }

  if (record.cause && isGeminiRateLimitError(record.cause, depth + 1)) {
    return true;
  }

  if (record.lastError && isGeminiRateLimitError(record.lastError, depth + 1)) {
    return true;
  }

  if (Array.isArray(record.errors)) {
    for (const nestedError of record.errors) {
      if (isGeminiRateLimitError(nestedError, depth + 1)) {
        return true;
      }
    }
  }

  return false;
}

const SERVICE_UNAVAILABLE_PATTERN =
  /\b503\b|service_unavailable|high demand|overloaded|service unavailable/i;

/**
 * Kiểm tra xem lỗi từ Gemini API có phải quá tải tạm thời (HTTP 503) hay không.
 */
export function isGeminiServiceUnavailableError(
  error: unknown,
  depth = 0
): boolean {
  if (!error || depth > 3) {
    return false;
  }

  if (typeof error === "string") {
    return SERVICE_UNAVAILABLE_PATTERN.test(error);
  }

  if (typeof error !== "object") {
    return false;
  }

  const record = error as Record<string, unknown>;

  if (
    record.status === 503 ||
    record.statusCode === 503 ||
    record.code === 503 ||
    record.code === "service_unavailable"
  ) {
    return true;
  }

  const messageFields = [
    record.message,
    record.statusText,
    record.responseBody,
    record.body,
    record.reason,
  ];
  for (const field of messageFields) {
    if (typeof field === "string" && SERVICE_UNAVAILABLE_PATTERN.test(field)) {
      return true;
    }
  }

  if (record.cause && isGeminiServiceUnavailableError(record.cause, depth + 1)) {
    return true;
  }

  if (record.error && isGeminiServiceUnavailableError(record.error, depth + 1)) {
    return true;
  }

  if (
    record.lastError &&
    isGeminiServiceUnavailableError(record.lastError, depth + 1)
  ) {
    return true;
  }

  if (Array.isArray(record.errors)) {
    for (const nestedError of record.errors) {
      if (isGeminiServiceUnavailableError(nestedError, depth + 1)) {
        return true;
      }
    }
  }

  return false;
}

export function clearGeminiKeyCooldowns(): void {
  keyCooldownUntilMap.clear();
}

export function getGeminiKeyCooldownRemainingMs(
  apiKey: string,
  now = Date.now()
): number {
  const hashedKey = hashCooldownKey(apiKey);
  const until = keyCooldownUntilMap.get(hashedKey);
  if (!until) return 0;
  const remaining = until - now;
  if (remaining <= 0) {
    keyCooldownUntilMap.delete(hashedKey);
    return 0;
  }
  return remaining;
}

function classifyKeysByAvailability(
  keyChain: string[],
  now: number
): { ready: string[]; ordered: string[] } {
  const ready: string[] = [];
  const cooling: Array<{ key: string; until: number }> = [];

  for (const key of keyChain) {
    const remaining = getGeminiKeyCooldownRemainingMs(key, now);
    if (remaining <= 0) {
      ready.push(key);
    } else {
      cooling.push({ key, until: now + remaining });
    }
  }

  cooling.sort((a, b) => a.until - b.until);
  return {
    ready,
    ordered: [...ready, ...cooling.map((item) => item.key)],
  };
}

function orderKeysByAvailability(keyChain: string[], now: number): string[] {
  return classifyKeysByAvailability(keyChain, now).ordered;
}

/**
 * Thực thi tác vụ AI với cơ chế xoay vòng chuỗi khóa Gemini Free,
 * theo dõi cooldown từng khóa trong bộ nhớ và thử lùi theo cấp số nhân khi gặp HTTP 429.
 */
export async function runWithGeminiRotation<T>(
  keyChain: string[],
  runnerFn: (apiKey: string, context: GeminiRotationContext) => Promise<T>,
  options: GeminiRotationOptions = {}
): Promise<T> {
  const normalizedChain = deduplicateKeys(keyChain);
  if (normalizedChain.length === 0) {
    throw new AppError(
      "GEMINI_RATE_LIMITED",
      "Chưa có khóa Gemini API Free khả dụng. Vui lòng cấu hình khóa trong phần Cài đặt.",
      429
    );
  }

  const backoffMs = options.backoffMs ?? DEFAULT_BACKOFF_MS;
  const sleepFn = options.sleepFn ?? defaultSleep;
  const cooldownMs = options.cooldownMs ?? DEFAULT_KEY_COOLDOWN_MS;
  const nowFn = options.nowFn ?? Date.now;

  const totalRounds = 1 + backoffMs.length;
  let attempt = 0;

  for (let round = 0; round < totalRounds; round += 1) {
    const roundNow = nowFn();
    const orderedKeys = orderKeysByAvailability(normalizedChain, roundNow);
    const keysToTry =
      round === 0
        ? (() => {
            const readyKeys = orderedKeys.filter(
              (key) => getGeminiKeyCooldownRemainingMs(key, roundNow) <= 0
            );
            return readyKeys.length > 0 ? readyKeys : orderedKeys;
          })()
        : orderedKeys;

    for (let i = 0; i < keysToTry.length; i += 1) {
      const apiKey = keysToTry[i];
      attempt += 1;

      try {
        const result = await runnerFn(apiKey, {
          attempt,
          keyIndex: normalizedChain.indexOf(apiKey),
        });
        keyCooldownUntilMap.delete(hashCooldownKey(apiKey));
        return result;
      } catch (error) {
        if (!isGeminiRateLimitError(error)) {
          throw error;
        }
        const cooldownNow = nowFn();
        setKeyCooldown(apiKey, cooldownNow + cooldownMs, cooldownNow);
      }
    }

    if (round < backoffMs.length) {
      const waitMs = backoffMs[round];
      if (waitMs > 0) {
        await sleepFn(waitMs);
      }
    }
  }

  throw new AppError(
    "GEMINI_RATE_LIMITED",
    "Toàn bộ khóa Gemini API Free đều chạm giới hạn RPM/RPD. Hàng đợi đã lưu tiến độ và tạm dừng.",
    429
  );
}

/**
 * Trả về tên các model Gemini đã cấu hình từ biến môi trường.
 */
export function getGeminiModelNames() {
  return {
    lite: getRuntimeEnvValue("GEMINI_MODEL_LITE") || "gemini-3.5-flash-lite",
    standard: getRuntimeEnvValue("GEMINI_MODEL_STANDARD") || "gemini-3.5-flash-lite",
    embedding:
      getRuntimeEnvValue("GEMINI_MODEL_EMBEDDING") || "gemini-embedding-001",
  } as const;
}

/**
 * Khởi tạo provider `@ai-sdk/google` cùng 3 model chuẩn của hệ thống (lite, standard, embedding).
 */
export function getGeminiModels(apiKey?: string) {
  const modelNames = getGeminiModelNames();
  const resolvedApiKey =
    apiKey?.trim() ||
    getRuntimeEnvValue("GEMINI_API_KEY_PRIMARY").trim() ||
    getRuntimeEnvValue("GEMINI_API_KEY_SQL").trim() ||
    getRuntimeEnvValue("GEMINI_API_KEY_BACKUP").trim();

  const provider = createGoogleGenerativeAI({ apiKey: resolvedApiKey });

  return {
    modelNames,
    provider,
    lite: provider(modelNames.lite),
    standard: provider(modelNames.standard),
    embedding: provider.embeddingModel(modelNames.embedding),
  };
}

export function getGeminiBatchCooldownMs(): number {
  const raw = process.env.GEMINI_BATCH_COOLDOWN_MS;
  if (raw !== undefined) {
    const parsed = Number(raw);
    if (Number.isFinite(parsed) && parsed >= 0) {
      return parsed;
    }
  }
  return env.GEMINI_BATCH_COOLDOWN_MS;
}
