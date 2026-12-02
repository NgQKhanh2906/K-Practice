import "./load-env";
import { afterAll, describe, expect, it } from "vitest";
import { POST as mcpPost } from "@/app/api/mcp/route";
import { appPool } from "@/lib/db";
import {
  authenticateMcpBearerToken,
  createKPracticeMcpHandler,
} from "@/lib/mcp/server";
import { hybridSearchChunks } from "@/lib/rag/hybrid-search";

const shouldRunIntegration =
  Boolean(process.env.DATABASE_URL) &&
  process.env.RUN_DB_INTEGRATION === "true";

async function parseMcpToolResponse(res: Response): Promise<{
  status: number;
  payload: Record<string, unknown>;
}> {
  const raw = await res.text();
  const contentType = res.headers.get("content-type") ?? "";
  if (contentType.includes("text/event-stream") || raw.startsWith("event:")) {
    const dataLines = raw
      .split(/\r?\n/)
      .filter((line) => line.startsWith("data:"))
      .map((line) => line.slice(5).trim())
      .filter(Boolean);
    const lastLine = dataLines[dataLines.length - 1] ?? "{}";
    return {
      status: res.status,
      payload: JSON.parse(lastLine) as Record<string, unknown>,
    };
  }
  return {
    status: res.status,
    payload: (raw ? JSON.parse(raw) : {}) as Record<string, unknown>,
  };
}

function extractMcpTextResult(payload: Record<string, unknown>): Record<string, unknown> {
  const result = payload.result as
    | { content?: Array<{ type?: string; text?: string }>; isError?: boolean }
    | undefined;
  const text = result?.content?.[0]?.text ?? "{}";
  return JSON.parse(text) as Record<string, unknown>;
}

describe.skipIf(!shouldRunIntegration)(
  "RAG Hybrid Search & MCP Server MySQL 8.0 Integration",
  () => {
    afterAll(async () => {
      await appPool.end();
    });

    it("returns chunk_csdl_01 (page 42) as Top 1 for 'tính chất ACID chuyển khoản'", async () => {
      // Warmup query so pool connection setup does not skew search latency
      await appPool.query("SELECT 1");

      const start = performance.now();
      const results = await hybridSearchChunks({
        userId: "user_demo_kpractice",
        subjectId: "subj_csdl",
        query: "tính chất ACID chuyển khoản",
        limit: 6,
      });
      const elapsedMs = performance.now() - start;
      console.log(
        `[RAG_INTEGRATION] hybridSearchChunks elapsed=${elapsedMs.toFixed(2)}ms`
      );

      expect(results.length).toBeGreaterThanOrEqual(1);
      expect(results[0]?.chunk_id).toBe("chunk_csdl_01");
      expect(results[0]?.page_number).toBe(42);
      expect(elapsedMs).toBeLessThan(250);
    });

    it("authenticates MCP Bearer token and rejects unauthenticated requests with 401", async () => {
      const missingRes = await mcpPost(
        new Request("http://localhost:3000/api/mcp", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
        })
      );
      expect(missingRes.status).toBe(401);
      const missingJson = (await missingRes.json()) as {
        error: { code: string };
      };
      expect(missingJson.error.code).toBe("UNAUTHORIZED");

      const envToken = process.env.MCP_SERVER_TOKEN?.trim();
      if (envToken) {
        const auth = await authenticateMcpBearerToken(`Bearer ${envToken}`);
        expect(auth).toEqual({
          userId: "user_demo_kpractice",
          source: "env",
        });
      }
      expect(await authenticateMcpBearerToken("Bearer invalid_token")).toBeNull();
    });

    it("executes all 4 MCP tools against real MySQL 8.0 seed data", async () => {
      const handler = createKPracticeMcpHandler("user_demo_kpractice");

      const callTool = async (
        id: number,
        name: string,
        args: Record<string, unknown>
      ) => {
        const res = await handler(
          new Request("http://localhost:3000/api/mcp", {
            method: "POST",
            headers: {
              "content-type": "application/json",
              accept: "application/json, text/event-stream",
            },
            body: JSON.stringify({
              jsonrpc: "2.0",
              id,
              method: "tools/call",
              params: {
                name,
                arguments: args,
              },
            }),
          })
        );
        const parsed = await parseMcpToolResponse(res);
        expect(parsed.status).toBe(200);
        return extractMcpTextResult(parsed.payload);
      };

      const initRes = await handler(
        new Request("http://localhost:3000/api/mcp", {
          method: "POST",
          headers: {
            "content-type": "application/json",
            accept: "application/json, text/event-stream",
          },
          body: JSON.stringify({
            jsonrpc: "2.0",
            id: 1,
            method: "initialize",
            params: {
              protocolVersion: "2024-11-05",
              capabilities: {},
              clientInfo: { name: "kpractice-integration", version: "1.0.0" },
            },
          }),
        })
      );
      expect(initRes.status).toBe(200);

      const chunksResult = await callTool(2, "search_study_chunks", {
        subject_id: "subj_csdl",
        query: "tính chất ACID chuyển khoản",
        limit: 6,
      });
      expect(chunksResult.subject_id).toBe("subj_csdl");
      expect(Number(chunksResult.count)).toBeGreaterThanOrEqual(1);
      const chunks = chunksResult.chunks as Array<{ chunk_id: string }>;
      expect(chunks[0]?.chunk_id).toBe("chunk_csdl_01");

      const weakResult = await callTool(3, "get_weak_topics", {
        subject_id: "subj_csdl",
      });
      expect(weakResult.subject_id).toBe("subj_csdl");
      expect(Array.isArray(weakResult.weak_topics)).toBe(true);
      expect(Array.isArray(weakResult.weak_sql_taxonomies)).toBe(true);

      const sqlResult = await callTool(4, "list_sql_problems", {
        only_unsolved: false,
      });
      expect(Number(sqlResult.count)).toBeGreaterThanOrEqual(3);
      const problems = sqlResult.problems as Array<{ study_item_id: string }>;
      expect(problems.some((p) => p.study_item_id === "sql_demo_003")).toBe(
        true
      );

      const planResult = await callTool(5, "get_daily_study_plan", {});
      expect(typeof planResult.plan_date).toBe("string");
      expect(Array.isArray(planResult.allocations)).toBe(true);
      const allocations = planResult.allocations as Array<{ subject_id: string }>;
      expect(allocations.some((a) => a.subject_id === "subj_csdl")).toBe(true);
    });
  }
);
