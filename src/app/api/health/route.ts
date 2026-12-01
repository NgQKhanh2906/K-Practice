import { appPool } from "@/lib/db";
import { sandboxPool } from "@/lib/db/sandbox-pool";
import { ok } from "@/lib/api-response";

async function pingPool(pool: { query: (sql: string) => Promise<unknown> }): Promise<"connected" | "disconnected"> {
  try {
    await pool.query("SELECT 1");
    return "connected";
  } catch {
    return "disconnected";
  }
}

export async function GET() {
  const [appDbStatus, sandboxDbStatus] = await Promise.all([
    pingPool(appPool),
    pingPool(sandboxPool),
  ]);

  const isHealthy =
    appDbStatus === "connected" && sandboxDbStatus === "connected";

  return ok(
    {
      status: isHealthy ? "healthy" : "degraded",
      app_db: appDbStatus,
      sandbox_db: sandboxDbStatus,
      uptime_sec: Math.floor(process.uptime()),
    },
    undefined,
    isHealthy ? 200 : 503
  );
}
