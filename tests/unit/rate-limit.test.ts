import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AppError } from "@/lib/api-response";
import {
  checkRateLimit,
  clearRateLimits,
  enforceUserRateLimit,
  type RateLimitConfig,
} from "@/lib/server/rate-limit";

describe("In-Memory Sliding-Window Rate Limiter", () => {
  beforeEach(() => {
    clearRateLimits();
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-01-01T00:00:00.000Z"));
  });

  afterEach(() => {
    clearRateLimits();
    vi.useRealTimers();
  });

  it("enforces window limit and throws AppError(RATE_LIMITED, 429) when exceeded", () => {
    const config: RateLimitConfig = {
      namespace: "ai-essay-gen",
      maxRequests: 3,
      windowMs: 60_000,
    };

    enforceUserRateLimit("user-1", config);
    enforceUserRateLimit("user-1", config);
    enforceUserRateLimit("user-1", config);

    let caught: unknown;
    try {
      enforceUserRateLimit("user-1", config);
    } catch (error) {
      caught = error;
    }

    expect(caught).toBeInstanceOf(AppError);
    const appError = caught as AppError;
    expect(appError.code).toBe("RATE_LIMITED");
    expect(appError.status).toBe(429);
    expect(appError.message).toBe(
      "Bạn gửi yêu cầu quá nhanh. Vui lòng thử lại sau ít phút."
    );

    // Independent user and independent namespace remain unaffected
    expect(() => enforceUserRateLimit("user-2", config)).not.toThrow();
    expect(() =>
      enforceUserRateLimit("user-1", { ...config, namespace: "sql-sandbox" })
    ).not.toThrow();
  });

  it("resets allowance after window expires and reports retryAfterSec while blocked", () => {
    const config: RateLimitConfig = {
      namespace: "sql-sandbox",
      maxRequests: 2,
      windowMs: 10_000,
    };

    const r1 = checkRateLimit("user-1", config, 1_000);
    expect(r1).toEqual({ allowed: true, remaining: 1, retryAfterSec: 0 });

    const r2 = checkRateLimit("user-1", config, 4_000);
    expect(r2).toEqual({ allowed: true, remaining: 0, retryAfterSec: 0 });

    const blocked = checkRateLimit("user-1", config, 5_000);
    expect(blocked.allowed).toBe(false);
    expect(blocked.remaining).toBe(0);
    expect(blocked.retryAfterSec).toBe(6);

    // At t = 11_000, timestamp 1_000 is expired (11_000 - 10_000 = 1_000), freeing 1 slot
    const afterFirstExpiry = checkRateLimit("user-1", config, 11_000);
    expect(afterFirstExpiry).toEqual({
      allowed: true,
      remaining: 0,
      retryAfterSec: 0,
    });

    // At t = 25_000, all prior timestamps expired
    const fullReset = checkRateLimit("user-1", config, 25_000);
    expect(fullReset).toEqual({
      allowed: true,
      remaining: 1,
      retryAfterSec: 0,
    });
  });

  it("sweeps expired buckets first when at MAX_BUCKETS (2000) and evicts oldest if still full", () => {
    const config: RateLimitConfig = {
      namespace: "sweep-test",
      maxRequests: 2,
      windowMs: 10_000,
    };

    // Populate 2000 expired buckets at t = 1_000
    for (let i = 0; i < 2000; i += 1) {
      checkRateLimit(`expired-user-${i}`, config, 1_000);
    }

    const globalBuckets = (
      globalThis as unknown as {
        __kpracticeRateLimitBuckets?: Map<string, number[]>;
      }
    ).__kpracticeRateLimitBuckets;
    expect(globalBuckets?.size).toBe(2000);

    // Adding a new bucket after expiry triggers sweep of expired buckets
    checkRateLimit("fresh-user-1", config, 20_000);
    expect(globalBuckets?.size).toBe(1);
    expect(globalBuckets?.has("sweep-test:fresh-user-1")).toBe(true);

    // Now fill 2000 active buckets at t = 20_000 (1 already exists -> add 1999 more)
    for (let i = 2; i <= 2000; i += 1) {
      checkRateLimit(`fresh-user-${i}`, config, 20_000);
    }
    expect(globalBuckets?.size).toBe(2000);

    // Adding one more active bucket within window evicts the oldest active bucket ("fresh-user-1")
    checkRateLimit("fresh-user-2001", config, 20_500);
    expect(globalBuckets?.size).toBe(2000);
    expect(globalBuckets?.has("sweep-test:fresh-user-1")).toBe(false);
    expect(globalBuckets?.has("sweep-test:fresh-user-2001")).toBe(true);
  });
});
