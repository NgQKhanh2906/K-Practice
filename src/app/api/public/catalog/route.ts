import type { NextRequest } from "next/server";
import { AppError, handleApiError, ok } from "@/lib/api-response";
import {
  getCachedPublicCatalogSummaries,
  getCachedPublicSubjectTrial,
} from "@/lib/catalog/cached-catalog";

export async function GET(request: NextRequest) {
  try {
    const slug = request.nextUrl.searchParams.get("slug")?.trim();
    if (slug) {
      const trial = await getCachedPublicSubjectTrial(slug);
      if (!trial) {
        throw new AppError("NOT_FOUND", "Không tìm thấy môn học công khai.", 404);
      }
      return ok(trial);
    }

    const subjects = await getCachedPublicCatalogSummaries();
    return ok(subjects);
  } catch (error) {
    return handleApiError(error);
  }
}
