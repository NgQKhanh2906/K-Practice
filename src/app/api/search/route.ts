import type { NextRequest } from "next/server";
import { handleApiError, ok } from "@/lib/api-response";
import { requireSession } from "@/lib/auth/session";
import {
  searchQuerySchema,
  searchWorkspace,
} from "@/lib/search/workspace-search";

export async function GET(request: NextRequest) {
  try {
    const session = await requireSession();
    const { searchParams } = request.nextUrl;

    const parsed = searchQuerySchema.parse({
      q: searchParams.get("q") ?? "",
      type: searchParams.get("type") ?? undefined,
      limit: searchParams.get("limit") ?? undefined,
    });

    const data = await searchWorkspace({
      userId: session.user.id,
      query: parsed.q,
      type: parsed.type,
      limit: parsed.limit,
    });

    return ok(data, {
      type: parsed.type,
      limit: parsed.limit,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
