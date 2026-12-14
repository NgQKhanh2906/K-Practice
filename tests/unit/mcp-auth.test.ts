import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { hashTokenSha256 } from "@/lib/crypto";

const mockSelectLimit = vi.fn();

vi.mock("@/lib/db", () => {
  const makeChain = () => ({
    from: () => makeChain(),
    innerJoin: () => makeChain(),
    leftJoin: () => makeChain(),
    where: () => makeChain(),
    orderBy: () => makeChain(),
    limit: (...args: unknown[]) => mockSelectLimit(...args),
  });
  return {
    appDb: {
      select: () => makeChain(),
    },
  };
});

vi.mock("@/lib/rag/hybrid-search", () => ({
  hybridSearchChunks: vi.fn(async () => []),
}));

import { POST } from "@/app/api/mcp/route";
import { shouldSkipEnvValidation } from "@/lib/env";
import {
  authenticateMcpBearerToken,
  extractBearerToken,
  getDailyStudyPlanInputSchema,
  getWeakTopicsInputSchema,
  listSqlProblemsInputSchema,
  searchStudyChunksInputSchema,
} from "@/lib/mcp/server";

describe("MCP Bearer Auth & Schemas", () => {
  const originalEnvToken = process.env.MCP_SERVER_TOKEN;
  const originalDefaultMcpUserId = process.env.MCP_DEFAULT_USER_ID;

  beforeEach(() => {
    mockSelectLimit.mockReset();
    mockSelectLimit.mockResolvedValue([]);
    delete process.env.MCP_SERVER_TOKEN;
    delete process.env.MCP_DEFAULT_USER_ID;
  });

  afterEach(() => {
    if (originalEnvToken === undefined) {
      delete process.env.MCP_SERVER_TOKEN;
    } else {
      process.env.MCP_SERVER_TOKEN = originalEnvToken;
    }
    if (originalDefaultMcpUserId === undefined) {
      delete process.env.MCP_DEFAULT_USER_ID;
    } else {
      process.env.MCP_DEFAULT_USER_ID = originalDefaultMcpUserId;
    }
  });

  describe("extractBearerToken", () => {
    it("returns null for missing, malformed, or non-Bearer headers", () => {
      expect(extractBearerToken(null)).toBeNull();
      expect(extractBearerToken(undefined)).toBeNull();
      expect(extractBearerToken("")).toBeNull();
      expect(extractBearerToken("   ")).toBeNull();
      expect(extractBearerToken("Basic dXNlcjpwYXNz")).toBeNull();
      expect(extractBearerToken("Bearer")).toBeNull();
      expect(extractBearerToken("Bearer   ")).toBeNull();
      expect(extractBearerToken("Bearer token1 token2")).toBeNull();
    });

    it("extracts token case-insensitively with extra surrounding whitespace", () => {
      expect(extractBearerToken("Bearer kp_secret_123")).toBe("kp_secret_123");
      expect(extractBearerToken("  bearer   kp_secret_abc  ")).toBe(
        "kp_secret_abc"
      );
    });
  });

  describe("authenticateMcpBearerToken", () => {
    it("rejects missing or invalid tokens", async () => {
      process.env.MCP_SERVER_TOKEN = "mcp_env_super_secret";

      expect(await authenticateMcpBearerToken(null)).toBeNull();
      expect(await authenticateMcpBearerToken("Basic abc")).toBeNull();
      expect(
        await authenticateMcpBearerToken("Bearer wrong_token")
      ).toBeNull();
    });

    it("authenticates valid MCP_SERVER_TOKEN via timingSafeEqual and resolves demo user or fails closed", async () => {
      process.env.MCP_SERVER_TOKEN = "mcp_env_super_secret";
      mockSelectLimit.mockResolvedValueOnce([{ id: "user_demo_kpractice" }]);

      const auth = await authenticateMcpBearerToken(
        "Bearer mcp_env_super_secret"
      );
      expect(auth).toEqual({
        userId: "user_demo_kpractice",
        source: "env",
      });

      // Fails closed when neither MCP_DEFAULT_USER_ID nor user_demo_kpractice exists
      mockSelectLimit.mockResolvedValueOnce([]);
      const fallbackAuth = await authenticateMcpBearerToken(
        "Bearer mcp_env_super_secret"
      );
      expect(fallbackAuth).toBeNull();

      // Fails closed when DB query fails and MCP_DEFAULT_USER_ID is not set
      mockSelectLimit.mockRejectedValueOnce(new Error("DB unavailable"));
      const dbErrorAuth = await authenticateMcpBearerToken(
        "Bearer mcp_env_super_secret"
      );
      expect(dbErrorAuth).toBeNull();
    });

    it("resolves MCP_DEFAULT_USER_ID directly when configured", async () => {
      process.env.MCP_SERVER_TOKEN = "mcp_env_super_secret";
      process.env.MCP_DEFAULT_USER_ID = "  user_custom_mcp_42  ";

      const auth = await authenticateMcpBearerToken(
        "Bearer mcp_env_super_secret"
      );
      expect(auth).toEqual({
        userId: "user_custom_mcp_42",
        source: "env",
      });
      expect(mockSelectLimit).not.toHaveBeenCalled();
    });

    it("authenticates personal user mcpTokenHash stored in DB", async () => {
      const personalToken = "kp_personal_user_token_999";
      const tokenHash = hashTokenSha256(personalToken);

      mockSelectLimit.mockResolvedValueOnce([
        {
          id: "user_student_42",
          mcpTokenHash: tokenHash,
        },
      ]);

      const auth = await authenticateMcpBearerToken(`Bearer ${personalToken}`);
      expect(auth).toEqual({
        userId: "user_student_42",
        source: "user_token",
      });
    });
  });

  describe("POST /api/mcp HTTP route", () => {
    it("returns HTTP 401 when Bearer token is missing or invalid", async () => {
      process.env.MCP_SERVER_TOKEN = "mcp_env_super_secret";

      const reqMissing = new Request("http://localhost:3000/api/mcp", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
      });

      const resMissing = await POST(reqMissing);
      expect(resMissing.status).toBe(401);
      const bodyMissing = (await resMissing.json()) as {
        error: { code: string; message: string };
        meta: { timestamp: string };
      };
      expect(bodyMissing.error.code).toBe("UNAUTHORIZED");
      expect(bodyMissing.error.message).toBe(
        "Thiếu hoặc sai Bearer Token cho cổng MCP."
      );
      expect(typeof bodyMissing.meta.timestamp).toBe("string");

      const reqInvalid = new Request("http://localhost:3000/api/mcp", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: "Bearer invalid_secret",
        },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
      });

      const resInvalid = await POST(reqInvalid);
      expect(resInvalid.status).toBe(401);
    });

    it("handles authenticated MCP tools/list request and exposes all 4 tools", async () => {
      process.env.MCP_SERVER_TOKEN = "mcp_env_super_secret";
      mockSelectLimit.mockResolvedValueOnce([{ id: "user_demo_kpractice" }]);

      const req = new Request("http://localhost:3000/api/mcp", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          accept: "application/json, text/event-stream",
          authorization: "Bearer mcp_env_super_secret",
        },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "tools/list",
        }),
      });

      const res = await POST(req);
      expect(res.status).toBe(200);
      const text = await res.text();
      expect(text).toContain("search_study_chunks");
      expect(text).toContain("get_weak_topics");
      expect(text).toContain("list_sql_problems");
      expect(text).toContain("get_daily_study_plan");
    });
  });

  describe("MCP tool Zod input schemas", () => {
    it("validates searchStudyChunksInputSchema with default limit=6 and bounds 1..10", () => {
      const parsedDefault = searchStudyChunksInputSchema.parse({
        subject_id: "subj_csdl",
        query: "tinh chat ACID",
      });
      expect(parsedDefault).toEqual({
        subject_id: "subj_csdl",
        query: "tinh chat ACID",
        limit: 6,
      });

      expect(
        searchStudyChunksInputSchema.safeParse({
          subject_id: "",
          query: "ACID",
        }).success
      ).toBe(false);

      expect(
        searchStudyChunksInputSchema.safeParse({
          subject_id: "subj_csdl",
          query: "   ",
        }).success
      ).toBe(false);

      expect(
        searchStudyChunksInputSchema.safeParse({
          subject_id: "subj_csdl",
          query: "ACID",
          limit: 0,
        }).success
      ).toBe(false);

      expect(
        searchStudyChunksInputSchema.safeParse({
          subject_id: "subj_csdl",
          query: "ACID",
          limit: 11,
        }).success
      ).toBe(false);
    });

    it("validates getWeakTopicsInputSchema", () => {
      expect(getWeakTopicsInputSchema.parse({})).toEqual({});
      expect(
        getWeakTopicsInputSchema.parse({ subject_id: "subj_csdl" })
      ).toEqual({ subject_id: "subj_csdl" });
      expect(
        getWeakTopicsInputSchema.safeParse({ subject_id: "" }).success
      ).toBe(false);
    });

    it("validates listSqlProblemsInputSchema with default only_unsolved=false", () => {
      expect(listSqlProblemsInputSchema.parse({})).toEqual({
        only_unsolved: false,
      });
      expect(
        listSqlProblemsInputSchema.parse({
          taxonomy_tag: "02_aggregation",
          only_unsolved: true,
        })
      ).toEqual({
        taxonomy_tag: "02_aggregation",
        only_unsolved: true,
      });
      expect(
        listSqlProblemsInputSchema.safeParse({
          taxonomy_tag: "",
        }).success
      ).toBe(false);
      expect(
        listSqlProblemsInputSchema.safeParse({
          only_unsolved: "true",
        }).success
      ).toBe(false);
    });

    it("validates getDailyStudyPlanInputSchema YYYY-MM-DD format", () => {
      expect(getDailyStudyPlanInputSchema.parse({})).toEqual({});
      expect(
        getDailyStudyPlanInputSchema.parse({ plan_date: "2026-12-01" })
      ).toEqual({ plan_date: "2026-12-01" });
      expect(
        getDailyStudyPlanInputSchema.safeParse({ plan_date: "01-12-2026" })
          .success
      ).toBe(false);
      expect(
        getDailyStudyPlanInputSchema.safeParse({ plan_date: "2026/12/01" })
          .success
      ).toBe(false);
    });
  });

  describe("shouldSkipEnvValidation", () => {
    it("returns true in test environment", () => {
      expect(shouldSkipEnvValidation({ NODE_ENV: "test" })).toBe(true);
    });

    it("returns false in production runtime even when SKIP_ENV_VALIDATION=true", () => {
      expect(
        shouldSkipEnvValidation({
          NODE_ENV: "production",
          SKIP_ENV_VALIDATION: "true",
        })
      ).toBe(false);
    });

    it("returns true in production build phase when SKIP_ENV_VALIDATION=true", () => {
      expect(
        shouldSkipEnvValidation({
          NODE_ENV: "production",
          SKIP_ENV_VALIDATION: "true",
          NEXT_PHASE: "phase-production-build",
        })
      ).toBe(true);
    });

    it("returns true in development when SKIP_ENV_VALIDATION=true and false otherwise", () => {
      expect(
        shouldSkipEnvValidation({
          NODE_ENV: "development",
          SKIP_ENV_VALIDATION: "true",
        })
      ).toBe(true);
      expect(
        shouldSkipEnvValidation({
          NODE_ENV: "development",
        })
      ).toBe(false);
      expect(
        shouldSkipEnvValidation({
          NODE_ENV: "production",
        })
      ).toBe(false);
    });
  });
});
