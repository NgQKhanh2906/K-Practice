import { describe, expect, it, vi } from "vitest";
import { buildMysqlPoolOptions } from "@/lib/db/pool-options";
import {
  extractDbErrorDiagnostic,
  isRetryableDbError,
  withDbRetry,
} from "@/lib/db/retry";

describe("db/pool-options", () => {
  it("đặt connectTimeout 20s, idleTimeout 30s và bật allowPublicKeyRetrieval cho localhost không TLS", () => {
    const opts = buildMysqlPoolOptions(
      "mysql://root:pass@localhost:3306/kpractice_app",
      { includeDatabase: true }
    );
    expect(opts.connectTimeout).toBe(20_000);
    expect(opts.idleTimeout).toBe(30_000);
    expect(opts.database).toBe("kpractice_app");
    expect(opts.ssl).toBeUndefined();
    expect(opts.allowPublicKeyRetrieval).toBe(true);
  });

  it("tự động bật TLS cho TiDB Cloud khi không truyền tham số ssl", () => {
    const opts = buildMysqlPoolOptions(
      "mysql://user:pass@gateway01.ap-southeast-1.prod.aws.tidbcloud.com:4000/kpractice_app",
      { includeDatabase: true }
    );
    expect(opts.ssl).toEqual({
      minVersion: "TLSv1.2",
      rejectUnauthorized: true,
    });
    expect(opts.allowPublicKeyRetrieval).toBeUndefined();
  });

  it("hỗ trợ tham số sslmode=REQUIRED và cho phép tắt bằng ssl=false", () => {
    const requiredOpts = buildMysqlPoolOptions(
      "mysql://user:pass@db.example.com:3306/app?sslmode=REQUIRED"
    );
    expect(requiredOpts.ssl).toEqual({
      minVersion: "TLSv1.2",
      rejectUnauthorized: true,
    });

    const disabledOpts = buildMysqlPoolOptions(
      "mysql://user:pass@gateway01.ap-southeast-1.prod.aws.tidbcloud.com:4000/app?ssl=false"
    );
    expect(disabledOpts.ssl).toBeUndefined();
  });
});

describe("db/retry", () => {
  it("nhận diện lỗi tạm thời bọc trong DrizzleQueryError.cause", () => {
    const writeConflictErr = Object.assign(new Error("Failed query"), {
      cause: { errno: 9007, message: "Write conflict" },
    });
    const socketResetErr = Object.assign(new Error("Failed query"), {
      cause: { code: "ECONNRESET", message: "read ECONNRESET" },
    });
    const syntaxErr = Object.assign(new Error("Failed query"), {
      cause: { errno: 1064, code: "ER_PARSE_ERROR", message: "You have an error in your SQL syntax" },
    });

    expect(isRetryableDbError(writeConflictErr)).toBe(true);
    expect(isRetryableDbError(socketResetErr)).toBe(true);
    expect(isRetryableDbError(syntaxErr)).toBe(false);
  });

  it("trích xuất mã chẩn đoán an toàn không lộ SQL hay thông tin kết nối", () => {
    const err = Object.assign(
      new Error("Failed query: SELECT * FROM users mysql://secret:pass@host/db"),
      { cause: { code: "ETIMEDOUT", errno: -110 } }
    );
    expect(extractDbErrorDiagnostic(err)).toEqual({
      code: "ETIMEDOUT",
      errno: -110,
    });
    expect(extractDbErrorDiagnostic(new Error("Unknown"))).toEqual({
      code: "DB_LOAD_FAILED",
    });
  });

  it("thử lại khi gặp lỗi tạm thời và thành công ở lần thứ 2, không thử lại lỗi cú pháp", async () => {
    const transient = Object.assign(new Error("Wrapper"), {
      cause: { code: "ECONNRESET" },
    });
    const opOk = vi
      .fn<() => Promise<string>>()
      .mockRejectedValueOnce(transient)
      .mockResolvedValueOnce("ok");

    await expect(
      withDbRetry(opOk, { attempts: 2, baseDelayMs: 0 })
    ).resolves.toBe("ok");
    expect(opOk).toHaveBeenCalledTimes(2);

    const fatal = Object.assign(new Error("Wrapper"), {
      cause: { code: "ER_PARSE_ERROR", errno: 1064 },
    });
    const opFail = vi.fn<() => Promise<string>>().mockRejectedValue(fatal);

    await expect(
      withDbRetry(opFail, { attempts: 3, baseDelayMs: 0 })
    ).rejects.toBe(fatal);
    expect(opFail).toHaveBeenCalledTimes(1);
  });
});
