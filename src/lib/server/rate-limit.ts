import { AppError } from "@/lib/api-response";

export interface RateLimitConfig {
  namespace: string;
  maxRequests: number;
  windowMs: number;
}

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSec: number;
}

const MAX_BUCKETS = 2000;

const globalForRateLimit = globalThis as unknown as {
  __kpracticeRateLimitBuckets?: Map<string, number[]>;
};

function getRateLimitBuckets(): Map<string, number[]> {
  if (!globalForRateLimit.__kpracticeRateLimitBuckets) {
    globalForRateLimit.__kpracticeRateLimitBuckets = new Map<string, number[]>();
  }
  return globalForRateLimit.__kpracticeRateLimitBuckets;
}

function sweepExpiredBuckets(
  buckets: Map<string, number[]>,
  cutoffMs: number
): void {
  for (const [bucketKey, timestamps] of buckets.entries()) {
    if (timestamps.length === 0) {
      buckets.delete(bucketKey);
      continue;
    }
    const latest = timestamps.reduce((max, ts) => (ts > max ? ts : max), -Infinity);
    if (latest <= cutoffMs) {
      buckets.delete(bucketKey);
    }
  }
}

function ensureBucketCapacity(
  buckets: Map<string, number[]>,
  bucketKey: string,
  cutoffMs: number
): void {
  if (buckets.has(bucketKey) || buckets.size < MAX_BUCKETS) {
    return;
  }

  sweepExpiredBuckets(buckets, cutoffMs);

  while (buckets.size >= MAX_BUCKETS) {
    const oldestKey = buckets.keys().next().value;
    if (oldestKey === undefined) {
      break;
    }
    buckets.delete(oldestKey);
  }
}

export function checkRateLimit(
  key: string,
  config: RateLimitConfig,
  nowMs = Date.now()
): RateLimitResult {
  const windowMs = Math.max(1, config.windowMs);
  const maxRequests = Math.floor(config.maxRequests);

  if (maxRequests <= 0) {
    return {
      allowed: false,
      remaining: 0,
      retryAfterSec: Math.ceil(windowMs / 1000),
    };
  }

  const buckets = getRateLimitBuckets();
  const bucketKey = `${config.namespace}:${key}`;
  const cutoffMs = nowMs - windowMs;

  const existing = buckets.get(bucketKey) ?? [];
  const active = existing.filter((ts) => ts > cutoffMs);

  if (active.length >= maxRequests) {
    const oldestActive = active.reduce(
      (min, ts) => (ts < min ? ts : min),
      active[0]
    );
    const retryAfterMs = Math.max(1, oldestActive + windowMs - nowMs);
    buckets.delete(bucketKey);
    buckets.set(bucketKey, active);

    return {
      allowed: false,
      remaining: 0,
      retryAfterSec: Math.ceil(retryAfterMs / 1000),
    };
  }

  ensureBucketCapacity(buckets, bucketKey, cutoffMs);
  active.push(nowMs);
  buckets.delete(bucketKey);
  buckets.set(bucketKey, active);

  return {
    allowed: true,
    remaining: Math.max(0, maxRequests - active.length),
    retryAfterSec: 0,
  };
}

export function enforceUserRateLimit(
  userId: string,
  config: RateLimitConfig,
  message?: string
): void {
  const result = checkRateLimit(userId, config);
  if (!result.allowed) {
    throw new AppError(
      "RATE_LIMITED",
      message ?? "Bạn gửi yêu cầu quá nhanh. Vui lòng thử lại sau ít phút.",
      429,
      { retry_after_sec: result.retryAfterSec }
    );
  }
}

export function clearRateLimits(): void {
  getRateLimitBuckets().clear();
}
