import type mysql from "mysql2/promise";

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "::1"]);

/**
 * Xây dựng tùy chọn kết nối mysql2 từ URI chuẩn, hỗ trợ cấu hình SSL (TiDB Cloud)
 * và tự động bật allowPublicKeyRetrieval cho MySQL 8.0 Local không TLS.
 */
export function buildMysqlPoolOptions(
  connectionString: string,
  options?: {
    includeDatabase?: boolean;
    multipleStatements?: boolean;
    connectionLimit?: number;
  }
): mysql.PoolOptions {
  const url = new URL(connectionString);
  const sslParam = url.searchParams.get("ssl");
  const sslMode = url.searchParams.get("sslmode")?.toUpperCase();
  const allowPublicKeyParam = url.searchParams.get("allowPublicKeyRetrieval");
  let ssl: mysql.SslOptions | undefined;

  const explicitlyDisabledSsl =
    sslParam === "false" || sslParam === "0" || sslMode === "DISABLED";

  if (!explicitlyDisabledSsl) {
    if (sslParam) {
      try {
        ssl = JSON.parse(sslParam) as mysql.SslOptions;
      } catch {
        if (sslParam === "true" || sslParam === "1") {
          ssl = { minVersion: "TLSv1.2", rejectUnauthorized: true };
        }
      }
    } else if (
      sslMode === "REQUIRED" ||
      sslMode === "VERIFY_CA" ||
      sslMode === "VERIFY_IDENTITY" ||
      url.hostname.toLowerCase().endsWith(".tidbcloud.com")
    ) {
      ssl = { minVersion: "TLSv1.2", rejectUnauthorized: true };
    }
  }

  const isLocalHost = LOCAL_HOSTS.has(url.hostname.toLowerCase());
  const allowPublicKeyRetrieval =
    allowPublicKeyParam === "true" ||
    allowPublicKeyParam === "1" ||
    (!ssl && isLocalHost && allowPublicKeyParam !== "false");

  return {
    host: url.hostname,
    port: url.port ? Number(url.port) : 3306,
    user: decodeURIComponent(url.username),
    password: decodeURIComponent(url.password),
    ...(options?.includeDatabase
      ? { database: url.pathname.replace(/^\//, "") || undefined }
      : {}),
    ...(options?.multipleStatements ? { multipleStatements: true } : {}),
    waitForConnections: true,
    connectionLimit: options?.connectionLimit ?? 10,
    maxIdle: Math.min(5, options?.connectionLimit ?? 10),
    connectTimeout: 20_000,
    idleTimeout: 30_000,
    enableKeepAlive: true,
    keepAliveInitialDelay: 10_000,
    queueLimit: 0,
    charset: "utf8mb4",
    ...(ssl ? { ssl } : {}),
    ...(allowPublicKeyRetrieval ? { allowPublicKeyRetrieval: true } : {}),
  };
}
