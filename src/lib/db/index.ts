import mysql from "mysql2/promise";
import { drizzle } from "drizzle-orm/mysql2";
import * as schema from "./schema";
import { env } from "@/lib/env";

function buildPoolOptions(connectionString: string): mysql.PoolOptions {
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
    database: url.pathname.replace(/^\//, "") || undefined,
    waitForConnections: true,
    connectionLimit: 10,
    queueLimit: 0,
    charset: "utf8mb4",
    ...(ssl ? { ssl } : {}),
  };
}

const globalForDb = globalThis as unknown as {
  appPool?: mysql.Pool;
};

export const appPool =
  globalForDb.appPool ?? mysql.createPool(buildPoolOptions(env.DATABASE_URL));

if (process.env.NODE_ENV !== "production") {
  globalForDb.appPool = appPool;
}

export const appDb = drizzle(appPool, { schema, mode: "default" });
export type AppDatabase = typeof appDb;
