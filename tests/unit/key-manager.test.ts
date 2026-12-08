import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AppError } from "@/lib/api-response";
import { encryptSecret } from "@/lib/crypto";
import {
  clearGeminiKeyCooldowns,
  getGeminiKeyCooldownRemainingMs,
  getGeminiModels,
  isGeminiRateLimitError,
  isGeminiServiceUnavailableError,
  resolveGeminiKeyChain,
  runWithGeminiRotation,
} from "@/lib/ai/key-manager";

describe("key-manager - BYOK Priority, Rotation & Rate-Limit Handling", () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    clearGeminiKeyCooldowns();
    process.env.ENCRYPTION_SECRET =
      "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
    process.env.GEMINI_API_KEY_PRIMARY = "env-primary-key";
    process.env.GEMINI_API_KEY_SQL = "env-sql-key";
    process.env.GEMINI_API_KEY_BACKUP = "env-backup-key";
  });

  afterEach(() => {
    process.env = { ...originalEnv };
    clearGeminiKeyCooldowns();
  });

  it("orders decrypted BYOK keys before server env keys according to purpose and deduplicates", () => {
    const encryptedByok = encryptSecret(
      JSON.stringify({
        primary: "user-primary-key",
        sql: "user-sql-key",
        backup: "user-backup-key",
      }),
      process.env.ENCRYPTION_SECRET
    );

    const ocrChain = resolveGeminiKeyChain({
      userEncryptedKeysJson: encryptedByok,
      purpose: "ocr_rag",
    });
    expect(ocrChain).toEqual([
      "user-primary-key",
      "user-backup-key",
      "user-sql-key",
      "env-primary-key",
      "env-sql-key",
      "env-backup-key",
    ]);

    const sqlChain = resolveGeminiKeyChain({
      userEncryptedKeysJson: encryptedByok,
      purpose: "sql",
    });
    expect(sqlChain).toEqual([
      "user-sql-key",
      "user-backup-key",
      "user-primary-key",
      "env-primary-key",
      "env-sql-key",
      "env-backup-key",
    ]);

    // Deduplicates duplicate/empty keys and falls back gracefully on invalid encrypted payload
    process.env.GEMINI_API_KEY_BACKUP = "user-primary-key";
    const dedupedChain = resolveGeminiKeyChain({
      userEncryptedKeysJson: encryptedByok,
      purpose: "ocr_rag",
    });
    expect(dedupedChain).toEqual([
      "user-primary-key",
      "user-backup-key",
      "user-sql-key",
      "env-primary-key",
      "env-sql-key",
    ]);

    const fallbackOnly = resolveGeminiKeyChain({
      userEncryptedKeysJson: "invalid:ciphertext:payload",
      purpose: "ocr_rag",
    });
    expect(fallbackOnly).toEqual([
      "env-primary-key",
      "env-sql-key",
      "user-primary-key",
    ]);
  });

  it("auto-rotates from Key 1 to Key 2 on HTTP 429 and records Key 1 cooldown", async () => {
    const sleepFn = vi.fn().mockResolvedValue(undefined);
    const attemptedKeys: string[] = [];

    const result = await runWithGeminiRotation(
      ["key-1", "key-2", "key-3"],
      async (apiKey) => {
        attemptedKeys.push(apiKey);
        if (apiKey === "key-1") {
          const rateLimitErr = Object.assign(
            new Error("Quota exceeded: RESOURCE_EXHAUSTED"),
            { status: 429 }
          );
          throw rateLimitErr;
        }
        return { ok: true, usedKey: apiKey };
      },
      { sleepFn, cooldownMs: 30_000 }
    );

    expect(result).toEqual({ ok: true, usedKey: "key-2" });
    expect(attemptedKeys).toEqual(["key-1", "key-2"]);
    expect(sleepFn).not.toHaveBeenCalled();
    expect(getGeminiKeyCooldownRemainingMs("key-1")).toBeGreaterThan(0);
    expect(getGeminiKeyCooldownRemainingMs("key-2")).toBe(0);

    // Next call skips key-1 while it is still cooling down and uses key-2 directly
    const secondRunKeys: string[] = [];
    await runWithGeminiRotation(
      ["key-1", "key-2"],
      async (apiKey) => {
        secondRunKeys.push(apiKey);
        return "done";
      },
      { sleepFn }
    );
    expect(secondRunKeys).toEqual(["key-2"]);
  });

  it("applies backoff schedule and throws AppError GEMINI_RATE_LIMITED (429) when all keys fail with 429", async () => {
    const sleepFn = vi.fn().mockResolvedValue(undefined);
    const key1 = "secret-key-alpha-1111";
    const key2 = "secret-key-beta-2222";

    const runnerFn = vi.fn(async (apiKey: string) => {
      if (apiKey === key1) {
        throw { statusCode: 429, message: "Too many requests" };
      }
      throw new Error("429 rate limit exceeded");
    });

    let caughtError: unknown;
    try {
      await runWithGeminiRotation([key1, key2], runnerFn, {
        backoffMs: [2000, 5000, 10000],
        sleepFn,
      });
    } catch (error) {
      caughtError = error;
    }

    expect(caughtError).toBeInstanceOf(AppError);
    const appError = caughtError as AppError;
    expect(appError.code).toBe("GEMINI_RATE_LIMITED");
    expect(appError.status).toBe(429);
    expect(appError.message).not.toContain(key1);
    expect(appError.message).not.toContain(key2);

    // 1 initial round + 3 backoff rounds = 4 rounds * 2 keys = 8 invocations
    expect(runnerFn).toHaveBeenCalledTimes(8);
    expect(sleepFn).toHaveBeenCalledTimes(3);
    expect(sleepFn.mock.calls.map((call) => call[0])).toEqual([
      2000, 5000, 10000,
    ]);
  });

  it("rethrows non-429 errors immediately without rotating", async () => {
    const sleepFn = vi.fn().mockResolvedValue(undefined);
    const runnerFn = vi.fn(async () => {
      throw new Error("Invalid JSON schema output");
    });

    await expect(
      runWithGeminiRotation(["key-1", "key-2"], runnerFn, { sleepFn })
    ).rejects.toThrow("Invalid JSON schema output");

    expect(runnerFn).toHaveBeenCalledTimes(1);
    expect(sleepFn).not.toHaveBeenCalled();
  });

  it("detects service-unavailable (503) errors across status, cause, and message", () => {
    expect(isGeminiServiceUnavailableError({ statusCode: 503 })).toBe(true);
    expect(
      isGeminiServiceUnavailableError({
        cause: { error: { code: "service_unavailable" } },
      })
    ).toBe(true);
    expect(
      isGeminiServiceUnavailableError(
        new Error("gemini-3.8-flash is currently experiencing high demand")
      )
    ).toBe(true);
    expect(
      isGeminiServiceUnavailableError(new Error("Validation failed"))
    ).toBe(false);
  });

  it("detects rate-limit errors across nested properties and returns configured Gemini models", () => {
    expect(isGeminiRateLimitError({ status: 429 })).toBe(true);
    expect(isGeminiRateLimitError({ statusCode: 429 })).toBe(true);
    expect(isGeminiRateLimitError({ cause: { message: "RESOURCE_EXHAUSTED" } })).toBe(true);
    expect(isGeminiRateLimitError(new Error("Validation failed"))).toBe(false);

    process.env.GEMINI_MODEL_LITE = "gemini-3.5-flash-lite";
    process.env.GEMINI_MODEL_STANDARD = "gemini-3.5-flash-lite";
    process.env.GEMINI_MODEL_EMBEDDING = "gemini-embedding-001";

    const models = getGeminiModels("test-api-key");
    expect(models.modelNames).toEqual({
      lite: "gemini-3.5-flash-lite",
      standard: "gemini-3.5-flash-lite",
      embedding: "gemini-embedding-001",
    });
    expect(models.lite.modelId).toBe("gemini-3.5-flash-lite");
    expect(models.standard.modelId).toBe("gemini-3.5-flash-lite");
    expect(models.embedding.modelId).toBe("gemini-embedding-001");
  });
});
