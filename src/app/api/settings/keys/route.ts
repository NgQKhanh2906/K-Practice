import crypto from "node:crypto";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { AppError, handleApiError, ok } from "@/lib/api-response";
import { requireSession } from "@/lib/auth/session";
import { ensureSharedCatalogReady } from "@/lib/catalog/bootstrap";
import {
  decryptSecret,
  encryptSecret,
  hashTokenSha256,
  maskApiKey,
} from "@/lib/crypto";
import { appDb } from "@/lib/db";
import { users } from "@/lib/db/schema";

interface StoredGeminiKeys {
  primary?: string;
  sql?: string;
  backup?: string;
}

const keyInputSchema = z.string().trim().max(256, "Khóa API quá dài.").nullable().optional();

const updateSettingsSchema = z.object({
  daily_budget_mins: z
    .number()
    .int("Quỹ thời gian phải là số nguyên.")
    .min(30, "Quỹ học mỗi ngày tối thiểu 30 phút.")
    .max(960, "Quỹ học mỗi ngày tối đa 960 phút.")
    .optional(),
  gemini_keys: z
    .object({
      primary: keyInputSchema,
      sql: keyInputSchema,
      backup: keyInputSchema,
    })
    .optional(),
  regenerate_mcp_token: z.boolean().optional(),
  feynman_gate_enabled: z.boolean().optional(),
  class_code: z
    .string()
    .trim()
    .max(24, "Mã lớp tối đa 24 ký tự.")
    .nullable()
    .optional(),
  leaderboard_opt_in: z.boolean().optional(),
});

function parseStoredGeminiKeys(encrypted: string | null): StoredGeminiKeys {
  if (!encrypted) return {};
  try {
    const plain = decryptSecret(encrypted);
    const parsed = JSON.parse(plain) as Record<string, unknown>;
    return {
      primary: typeof parsed.primary === "string" ? parsed.primary : undefined,
      sql: typeof parsed.sql === "string" ? parsed.sql : undefined,
      backup: typeof parsed.backup === "string" ? parsed.backup : undefined,
    };
  } catch {
    return {};
  }
}

function formatMaskedKeys(keys: StoredGeminiKeys) {
  return {
    primary: maskApiKey(keys.primary),
    sql: maskApiKey(keys.sql),
    backup: maskApiKey(keys.backup),
  };
}

export async function GET() {
  try {
    await ensureSharedCatalogReady();
    const session = await requireSession();
    const rows = await appDb
      .select({
        id: users.id,
        dailyBudgetMins: users.dailyBudgetMins,
        feynmanGateEnabled: users.feynmanGateEnabled,
        classCode: users.classCode,
        leaderboardOptIn: users.leaderboardOptIn,
        encryptedGeminiKeys: users.encryptedGeminiKeys,
        mcpTokenHash: users.mcpTokenHash,
      })
      .from(users)
      .where(eq(users.id, session.user.id))
      .limit(1);

    const user = rows[0];
    if (!user) {
      throw new AppError("NOT_FOUND", "Không tìm thấy thông tin tài khoản.", 404);
    }

    const keys = parseStoredGeminiKeys(user.encryptedGeminiKeys);

    return ok({
      daily_budget_mins: user.dailyBudgetMins,
      feynman_gate_enabled: Boolean(user.feynmanGateEnabled),
      class_code: user.classCode ?? null,
      leaderboard_opt_in: Boolean(user.leaderboardOptIn),
      gemini_keys_masked: formatMaskedKeys(keys),
      has_mcp_token: Boolean(user.mcpTokenHash),
    });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PUT(request: Request) {
  try {
    await ensureSharedCatalogReady();
    const session = await requireSession();
    const rawBody: unknown = await request.json();
    const parsed = updateSettingsSchema.parse(rawBody);

    const rows = await appDb
      .select({
        id: users.id,
        dailyBudgetMins: users.dailyBudgetMins,
        feynmanGateEnabled: users.feynmanGateEnabled,
        classCode: users.classCode,
        leaderboardOptIn: users.leaderboardOptIn,
        encryptedGeminiKeys: users.encryptedGeminiKeys,
        mcpTokenHash: users.mcpTokenHash,
      })
      .from(users)
      .where(eq(users.id, session.user.id))
      .limit(1);

    const user = rows[0];
    if (!user) {
      throw new AppError("NOT_FOUND", "Không tìm thấy thông tin tài khoản.", 404);
    }

    const currentKeys = parseStoredGeminiKeys(user.encryptedGeminiKeys);
    const mergedKeys: StoredGeminiKeys = { ...currentKeys };

    if (parsed.gemini_keys) {
      const slots: Array<keyof StoredGeminiKeys> = ["primary", "sql", "backup"];
      for (const slot of slots) {
        const incoming = parsed.gemini_keys[slot];
        if (incoming === undefined) continue;
        if (incoming === null || incoming === "") {
          delete mergedKeys[slot];
        } else {
          mergedKeys[slot] = incoming;
        }
      }
    }

    const hasAnyKey = Boolean(
      mergedKeys.primary || mergedKeys.sql || mergedKeys.backup
    );
    const nextEncryptedKeys = hasAnyKey
      ? encryptSecret(JSON.stringify(mergedKeys))
      : null;

    const nextDailyBudget =
      parsed.daily_budget_mins ?? user.dailyBudgetMins;
    const nextFeynmanGateEnabled =
      parsed.feynman_gate_enabled ?? user.feynmanGateEnabled;
    const nextClassCode =
      parsed.class_code === undefined
        ? user.classCode
        : parsed.class_code === null || parsed.class_code === ""
          ? null
          : parsed.class_code.toUpperCase();
    const nextLeaderboardOptIn =
      parsed.leaderboard_opt_in ?? user.leaderboardOptIn;

    let plainMcpToken: string | undefined;
    let nextMcpTokenHash = user.mcpTokenHash;

    if (parsed.regenerate_mcp_token) {
      plainMcpToken = `kp_${crypto.randomBytes(24).toString("hex")}`;
      nextMcpTokenHash = hashTokenSha256(plainMcpToken);
    }

    await appDb
      .update(users)
      .set({
        dailyBudgetMins: nextDailyBudget,
        feynmanGateEnabled: nextFeynmanGateEnabled,
        classCode: nextClassCode,
        leaderboardOptIn: nextLeaderboardOptIn,
        encryptedGeminiKeys: nextEncryptedKeys,
        mcpTokenHash: nextMcpTokenHash,
        updatedAt: new Date(),
      })
      .where(eq(users.id, session.user.id));

    return ok({
      daily_budget_mins: nextDailyBudget,
      feynman_gate_enabled: Boolean(nextFeynmanGateEnabled),
      class_code: nextClassCode ?? null,
      leaderboard_opt_in: Boolean(nextLeaderboardOptIn),
      gemini_keys_masked: formatMaskedKeys(mergedKeys),
      has_mcp_token: Boolean(nextMcpTokenHash),
      ...(plainMcpToken ? { plain_mcp_token: plainMcpToken } : {}),
    });
  } catch (error) {
    return handleApiError(error);
  }
}
