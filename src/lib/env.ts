import { z } from "zod";

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  NEXT_PUBLIC_APP_URL: z.string().url().default("http://localhost:3000"),
  BETTER_AUTH_URL: z.string().url().default("http://localhost:3000"),
  BETTER_AUTH_SECRET: z
    .string()
    .min(32, "BETTER_AUTH_SECRET phải có ít nhất 32 ký tự"),
  ENCRYPTION_SECRET: z
    .string()
    .regex(/^[0-9a-fA-F]{64}$/, "ENCRYPTION_SECRET phải gồm đúng 64 ký tự hex (32 bytes)"),

  DATABASE_URL: z.string().min(1, "Thiếu biến DATABASE_URL"),
  SANDBOX_DATABASE_URL: z.string().min(1, "Thiếu biến SANDBOX_DATABASE_URL"),

  GEMINI_API_KEY_PRIMARY: z.string().optional().default(""),
  GEMINI_API_KEY_SQL: z.string().optional().default(""),
  GEMINI_API_KEY_BACKUP: z.string().optional().default(""),
  GEMINI_MODEL_LITE: z.string().default("gemini-3.5-flash-lite"),
  GEMINI_MODEL_STANDARD: z.string().default("gemini-3.5-flash-lite"),
  GEMINI_MODEL_TUTOR: z.string().optional().default(""),
  GEMINI_MODEL_EMBEDDING: z.string().default("gemini-embedding-001"),
  GEMINI_BATCH_COOLDOWN_MS: z.coerce.number().int().nonnegative().default(5000),

  GOOGLE_CLIENT_ID: z.string().optional().default(""),
  GOOGLE_CLIENT_SECRET: z.string().optional().default(""),
  NEXT_PUBLIC_GOOGLE_API_KEY: z.string().optional().default(""),
  NEXT_PUBLIC_GOOGLE_APP_ID: z.string().optional().default(""),

  UPLOADTHING_TOKEN: z.string().optional().default(""),
  SUPABASE_URL: z.string().optional().default(""),
  SUPABASE_SERVICE_ROLE_KEY: z.string().optional().default(""),

  MCP_SERVER_TOKEN: z.string().optional().default(""),
  MCP_DEFAULT_USER_ID: z.string().optional().default(""),
  CRON_SECRET: z.string().optional().default(""),
});

export type AppEnv = z.infer<typeof envSchema>;

const fallbackEnv: AppEnv = {
  NODE_ENV: (process.env.NODE_ENV as AppEnv["NODE_ENV"]) || "development",
  NEXT_PUBLIC_APP_URL: process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000",
  BETTER_AUTH_URL: process.env.BETTER_AUTH_URL || "http://localhost:3000",
  BETTER_AUTH_SECRET:
    process.env.BETTER_AUTH_SECRET || "dev_fallback_secret_minimum_32_characters_long",
  ENCRYPTION_SECRET:
    process.env.ENCRYPTION_SECRET ||
    "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef",
  DATABASE_URL: process.env.DATABASE_URL || "mysql://root:password@localhost:3306/kpractice_app",
  SANDBOX_DATABASE_URL:
    process.env.SANDBOX_DATABASE_URL || "mysql://kpractice_sandbox:password@localhost:3306",
  GEMINI_API_KEY_PRIMARY: process.env.GEMINI_API_KEY_PRIMARY || "",
  GEMINI_API_KEY_SQL: process.env.GEMINI_API_KEY_SQL || "",
  GEMINI_API_KEY_BACKUP: process.env.GEMINI_API_KEY_BACKUP || "",
  GEMINI_MODEL_LITE: process.env.GEMINI_MODEL_LITE || "gemini-3.5-flash-lite",
  GEMINI_MODEL_STANDARD: process.env.GEMINI_MODEL_STANDARD || "gemini-3.5-flash-lite",
  GEMINI_MODEL_TUTOR: process.env.GEMINI_MODEL_TUTOR || "",
  GEMINI_MODEL_EMBEDDING: process.env.GEMINI_MODEL_EMBEDDING || "gemini-embedding-001",
  GEMINI_BATCH_COOLDOWN_MS: Number(process.env.GEMINI_BATCH_COOLDOWN_MS ?? 5000) || 5000,
  GOOGLE_CLIENT_ID: process.env.GOOGLE_CLIENT_ID || "",
  GOOGLE_CLIENT_SECRET: process.env.GOOGLE_CLIENT_SECRET || "",
  NEXT_PUBLIC_GOOGLE_API_KEY: process.env.NEXT_PUBLIC_GOOGLE_API_KEY || "",
  NEXT_PUBLIC_GOOGLE_APP_ID: process.env.NEXT_PUBLIC_GOOGLE_APP_ID || "",
  UPLOADTHING_TOKEN: process.env.UPLOADTHING_TOKEN || "",
  SUPABASE_URL: process.env.SUPABASE_URL || "",
  SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY || "",
  MCP_SERVER_TOKEN: process.env.MCP_SERVER_TOKEN || "",
  MCP_DEFAULT_USER_ID: process.env.MCP_DEFAULT_USER_ID || "",
  CRON_SECRET: process.env.CRON_SECRET || "",
};

export function shouldSkipEnvValidation(
  sourceEnv: Record<string, string | undefined> = process.env
): boolean {
  if (sourceEnv.NODE_ENV === "test") {
    return true;
  }

  if (sourceEnv.SKIP_ENV_VALIDATION !== "true") {
    return false;
  }

  return (
    sourceEnv.NODE_ENV !== "production" ||
    sourceEnv.NEXT_PHASE === "phase-production-build"
  );
}

function parseEnv(): AppEnv {
  const skipValidation = shouldSkipEnvValidation(process.env);

  if (skipValidation) {
    const parsed = envSchema.safeParse({
      ...fallbackEnv,
      ...process.env,
    });
    return parsed.success ? parsed.data : fallbackEnv;
  }

  const parsed = envSchema.safeParse(process.env);
  if (!parsed.success) {
    const details = parsed.error.issues
      .map((issue) => `${issue.path.join(".")}: ${issue.message}`)
      .join("; ");
    throw new Error(`Cấu hình biến môi trường không hợp lệ: ${details}`);
  }

  return parsed.data;
}

export const env = parseEnv();
