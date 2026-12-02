import { and, eq } from "drizzle-orm";
import { AppError } from "@/lib/api-response";
import { appDb } from "@/lib/db";
import { accounts } from "@/lib/db/schema";
import { env } from "@/lib/env";

const TOKEN_REFRESH_BUFFER_MS = 60_000;

export interface GoogleTokenResult {
  accessToken: string;
  hasDriveScope: boolean;
}

interface GoogleOAuthTokenResponse {
  access_token?: string;
  expires_in?: number;
  scope?: string;
  error?: string;
}

/**
 * Lấy Google OAuth Access Token hợp lệ cho người dùng hiện tại,
 * tự động làm mới qua refresh_token khi sắp hết hạn.
 */
export async function getValidGoogleAccessToken(
  userId: string
): Promise<GoogleTokenResult> {
  const rows = await appDb
    .select({
      id: accounts.id,
      accessToken: accounts.accessToken,
      refreshToken: accounts.refreshToken,
      accessTokenExpiresAt: accounts.accessTokenExpiresAt,
      scope: accounts.scope,
    })
    .from(accounts)
    .where(and(eq(accounts.userId, userId), eq(accounts.providerId, "google")))
    .limit(1);

  const account = rows[0];
  if (!account || (!account.accessToken && !account.refreshToken)) {
    throw new AppError(
      "UNAUTHORIZED",
      "Tài khoản chưa liên kết Google hoặc chưa có quyền Google Drive. Vui lòng đăng nhập bằng Google.",
      401
    );
  }

  const hasDriveScope = Boolean(account.scope?.includes("drive.file"));
  const expiresAtMs = account.accessTokenExpiresAt
    ? account.accessTokenExpiresAt.getTime()
    : null;
  const isNearExpiry =
    expiresAtMs !== null && expiresAtMs <= Date.now() + TOKEN_REFRESH_BUFFER_MS;
  const needsRefresh = !account.accessToken || isNearExpiry;

  if (
    needsRefresh &&
    account.refreshToken &&
    env.GOOGLE_CLIENT_ID &&
    env.GOOGLE_CLIENT_SECRET
  ) {
    try {
      const formBody = new URLSearchParams({
        client_id: env.GOOGLE_CLIENT_ID,
        client_secret: env.GOOGLE_CLIENT_SECRET,
        refresh_token: account.refreshToken,
        grant_type: "refresh_token",
      });

      const refreshRes = await fetch("https://oauth2.googleapis.com/token", {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body: formBody.toString(),
      });

      if (refreshRes.ok) {
        const tokenPayload =
          (await refreshRes.json()) as GoogleOAuthTokenResponse;
        if (tokenPayload.access_token) {
          const expiresInSec =
            typeof tokenPayload.expires_in === "number" &&
            tokenPayload.expires_in > 0
              ? tokenPayload.expires_in
              : 3600;
          const nextExpiresAt = new Date(Date.now() + expiresInSec * 1000);
          const nextScope = tokenPayload.scope ?? account.scope;

          await appDb
            .update(accounts)
            .set({
              accessToken: tokenPayload.access_token,
              accessTokenExpiresAt: nextExpiresAt,
              scope: nextScope,
              updatedAt: new Date(),
            })
            .where(eq(accounts.id, account.id));

          return {
            accessToken: tokenPayload.access_token,
            hasDriveScope: Boolean(nextScope?.includes("drive.file")),
          };
        }
      }
    } catch {
      // Fallback sang kiem tra accessToken cu ben duoi
    }

    if (!account.accessToken || isNearExpiry) {
      throw new AppError(
        "UNAUTHORIZED",
        "Phiên kết nối Google Drive đã hết hạn. Vui lòng đăng nhập lại bằng Google.",
        401
      );
    }
  }

  if (!account.accessToken) {
    throw new AppError(
      "UNAUTHORIZED",
      "Phiên kết nối Google Drive đã hết hạn. Vui lòng đăng nhập lại bằng Google.",
      401
    );
  }

  return {
    accessToken: account.accessToken,
    hasDriveScope,
  };
}
