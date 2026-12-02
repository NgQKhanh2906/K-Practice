import mysql from "mysql2/promise";
import { env } from "@/lib/env";
import { buildMysqlPoolOptions } from "./pool-options";

const globalForSandbox = globalThis as unknown as {
  sandboxPool?: mysql.Pool;
};

export const sandboxPool =
  globalForSandbox.sandboxPool ??
  mysql.createPool(
    buildMysqlPoolOptions(env.SANDBOX_DATABASE_URL, {
      includeDatabase: false,
      multipleStatements: true,
      connectionLimit: 5,
    })
  );

if (process.env.NODE_ENV !== "production") {
  globalForSandbox.sandboxPool = sandboxPool;
}
