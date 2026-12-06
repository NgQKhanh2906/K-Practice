import { cache } from "react";
import { headers } from "next/headers";
import { auth } from "@/lib/auth/auth";
import { AppError } from "@/lib/api-response";

export interface AuthenticatedSession {
  user: {
    id: string;
    email: string;
    name: string;
    image?: string | null;
    dailyBudgetMins?: number;
  };
  session: {
    id: string;
    userId: string;
    token: string;
    expiresAt: Date;
  };
}

/**
 * Lấy phiên đăng nhập Better Auth hiện tại trên Server. Trả về `null` nếu chưa đăng nhập.
 */
export const getServerSession = cache(
  async (): Promise<AuthenticatedSession | null> => {
    try {
      const requestHeaders = await headers();
      const session = await auth.api.getSession({
        headers: requestHeaders,
      });

      if (!session || !session.user) {
        return null;
      }

      const userRecord = session.user as typeof session.user & {
        dailyBudgetMins?: number;
      };

      return {
        user: {
          id: userRecord.id,
          email: userRecord.email,
          name: userRecord.name,
          image: userRecord.image ?? null,
          dailyBudgetMins:
            typeof userRecord.dailyBudgetMins === "number"
              ? userRecord.dailyBudgetMins
              : undefined,
        },
        session: {
          id: session.session.id,
          userId: session.session.userId,
          token: session.session.token,
          expiresAt: session.session.expiresAt,
        },
      };
    } catch {
      return null;
    }
  }
);

/**
 * Bắt buộc có phiên đăng nhập hợp lệ, nếu không ném `AppError("UNAUTHORIZED", ..., 401)`.
 */
export async function requireSession(): Promise<AuthenticatedSession> {
  const session = await getServerSession();
  if (!session) {
    throw new AppError(
      "UNAUTHORIZED",
      "Bạn cần đăng nhập để thực hiện thao tác này.",
      401
    );
  }
  return session;
}
