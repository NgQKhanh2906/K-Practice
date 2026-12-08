export interface DbErrorDiagnostic {
  code: string;
  errno?: number;
}

const RETRYABLE_DB_ERRNOS = new Set([1213, 1205, 9007, 8028, 2006, 2013, 1040]);

const RETRYABLE_DB_CODES = new Set([
  "ECONNRESET",
  "ETIMEDOUT",
  "EPIPE",
  "PROTOCOL_CONNECTION_LOST",
  "PROTOCOL_ENQUEUE_AFTER_FATAL_ERROR",
  "PROTOCOL_ENQUEUE_AFTER_QUIT",
  "ER_LOCK_DEADLOCK",
  "ER_LOCK_WAIT_TIMEOUT",
]);

const RETRYABLE_DB_MESSAGE_PATTERN =
  /write conflict|deadlock|lock wait timeout|connection lost|server has gone away|econnreset|etimedout|closed state|information schema is changed/i;

/**
 * Trích xuất mã lỗi ngắn gọn, an toàn (không chứa SQL hay chuỗi kết nối) từ lỗi DB hoặc lỗi lồng trong `cause`.
 */
export function extractDbErrorDiagnostic(
  error: unknown,
  depth = 0
): DbErrorDiagnostic {
  if (!error || typeof error !== "object" || depth > 4) {
    return { code: "DB_LOAD_FAILED" };
  }

  const record = error as {
    code?: unknown;
    errno?: unknown;
    cause?: unknown;
  };

  const ownCode =
    typeof record.code === "string" && record.code.trim().length > 0
      ? record.code.trim()
      : undefined;
  const ownErrno =
    typeof record.errno === "number" && Number.isFinite(record.errno)
      ? record.errno
      : undefined;

  if (record.cause && depth < 4) {
    const nested = extractDbErrorDiagnostic(record.cause, depth + 1);
    if (nested.code !== "DB_LOAD_FAILED" || nested.errno !== undefined) {
      return {
        code: nested.code !== "DB_LOAD_FAILED" ? nested.code : (ownCode ?? nested.code),
        errno: nested.errno ?? ownErrno,
      };
    }
  }

  if (ownCode) {
    return { code: ownCode, ...(ownErrno !== undefined ? { errno: ownErrno } : {}) };
  }

  if (ownErrno !== undefined) {
    return { code: `DB_ERR_${ownErrno}`, errno: ownErrno };
  }

  return { code: "DB_LOAD_FAILED" };
}

/**
 * Kiểm tra lỗi MySQL/TiDB có phải lỗi kết nối hoặc xung đột giao dịch tạm thời để thử lại an toàn.
 */
export function isRetryableDbError(error: unknown, depth = 0): boolean {
  if (!error || typeof error !== "object" || depth > 4) {
    return false;
  }

  const record = error as {
    code?: unknown;
    errno?: unknown;
    message?: unknown;
    cause?: unknown;
  };

  if (typeof record.errno === "number" && RETRYABLE_DB_ERRNOS.has(record.errno)) {
    return true;
  }

  if (typeof record.code === "string" && RETRYABLE_DB_CODES.has(record.code)) {
    return true;
  }

  if (
    typeof record.message === "string" &&
    RETRYABLE_DB_MESSAGE_PATTERN.test(record.message)
  ) {
    return true;
  }

  if (record.cause && depth < 4) {
    return isRetryableDbError(record.cause, depth + 1);
  }

  return false;
}

/**
 * Thực thi thao tác DB có thử lại khi gặp lỗi mạng tạm thời hoặc xung đột giao dịch (hỗ trợ DrizzleQueryError.cause).
 */
export async function withDbRetry<T>(
  fn: () => Promise<T>,
  options?: {
    attempts?: number;
    baseDelayMs?: number;
  }
): Promise<T> {
  const maxAttempts = Math.max(1, options?.attempts ?? 2);
  const baseDelayMs = Math.max(0, options?.baseDelayMs ?? 250);

  let lastError: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (error) {
      lastError = error;
      if (attempt >= maxAttempts || !isRetryableDbError(error)) {
        throw error;
      }
      const delayMs = baseDelayMs * attempt;
      if (delayMs > 0) {
        await new Promise((resolve) => setTimeout(resolve, delayMs));
      }
    }
  }

  throw lastError;
}
