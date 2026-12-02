import mysql from "mysql2/promise";
import { drizzle } from "drizzle-orm/mysql2";
import * as schema from "./schema";
import { env } from "@/lib/env";
import { buildMysqlPoolOptions } from "./pool-options";

const globalForDb = globalThis as unknown as {
  appPool?: mysql.Pool;
};

export const appPool =
  globalForDb.appPool ??
  mysql.createPool(
    buildMysqlPoolOptions(env.DATABASE_URL, {
      includeDatabase: true,
      connectionLimit: 10,
    })
  );

if (process.env.NODE_ENV !== "production") {
  globalForDb.appPool = appPool;
}

export const appDb = drizzle(appPool, { schema, mode: "default" });
export type AppDatabase = typeof appDb;
