import { appPool } from "@/lib/db";
import { sandboxPool } from "@/lib/db/sandbox-pool";
import { ok } from "@/lib/api-response";

interface PoolProbeResult {
  status: "connected" | "disconnected";
  latencyMs: number;
}

async function pingPool(pool: {
  query: (sql: string) => Promise<unknown>;
}): Promise<PoolProbeResult> {
  const start = performance.now();
  try {
    await pool.query("SELECT 1");
    return {
      status: "connected",
      latencyMs: Math.max(0, Math.round(performance.now() - start)),
    };
  } catch {
    return {
      status: "disconnected",
      latencyMs: Math.max(0, Math.round(performance.now() - start)),
    };
  }
}

export async function GET() {
  const [appProbe, sandboxProbe] = await Promise.all([
    pingPool(appPool),
    pingPool(sandboxPool),
  ]);

  const isHealthy =
    appProbe.status === "connected" && sandboxProbe.status === "connected";

  return ok(
    {
      status: isHealthy ? "healthy" : "degraded",
      app_db: appProbe.status,
      sandbox_db: sandboxProbe.status,
      app_db_ms: appProbe.latencyMs,
      sandbox_db_ms: sandboxProbe.latencyMs,
      uptime_sec: Math.floor(process.uptime()),
    },
    undefined,
    isHealthy ? 200 : 503
  );
}
