import { NextResponse } from "next/server";
import { handleApiError } from "@/lib/api-response";
import { getValidGoogleAccessToken } from "@/lib/auth/google-token";
import { requireSession } from "@/lib/auth/session";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const session = await requireSession();
    const tokenInfo = await getValidGoogleAccessToken(session.user.id);

    return NextResponse.json(
      {
        data: {
          access_token: tokenInfo.accessToken,
          has_drive_scope: tokenInfo.hasDriveScope,
        },
        meta: {
          timestamp: new Date().toISOString(),
        },
      },
      {
        status: 200,
        headers: {
          "Cache-Control": "no-store",
        },
      }
    );
  } catch (error) {
    return handleApiError(error);
  }
}
