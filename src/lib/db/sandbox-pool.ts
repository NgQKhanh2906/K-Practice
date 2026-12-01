import mysql from "mysql2/promise";
import { env } from "@/lib/env";

function buildSandboxPoolOptions(connectionString: string): mysql.PoolOptions {
  const url = new URL(connectionString);
  const sslParam = url.searchParams.get("ssl");
  let ssl: mysql.SslOptions | undefined;

  if (sslParam) {
    try {
      ssl = JSON.parse(sslParam) as mysql.SslOptions;
    } catch {
      if (sslParam === "true" || sslParam === "1") {
        ssl = { rejectUnauthorized: true };
      }
    }
  }

  return {
    host: url.hostname,
    port: url.port ? Number(url.port) : 3306,
    user: decodeURIComponent(url.username),
    password: decodeURIComponent(url.password),
    multipleStatements: true,
    waitForConnections: true,
    connectionLimit: 5,
    queueLimit: 0,
    charset: "utf8mb4",
    ...(ssl ? { ssl } : {}),
  };
}

const globalForSandbox = globalThis as unknown as {
  sandboxPool?: mysql.Pool;
};

export const sandboxPool =
  globalForSandbox.sandboxPool ??
  mysql.createPool(buildSandboxPoolOptions(env.SANDBOX_DATABASE_URL));

if (process.env.NODE_ENV !== "production") {
  globalForSandbox.sandboxPool = sandboxPool;
}
