import { and, eq, or } from "drizzle-orm";
import type { NextRequest } from "next/server";
import { z } from "zod";
import { AppError, handleApiError, ok } from "@/lib/api-response";
import { requireSession } from "@/lib/auth/session";
import { appDb } from "@/lib/db";
import { studyGuides } from "@/lib/db/schema";
import type { StudyGuideV1 } from "@/lib/study-guides/types";
import {
  runStudyGuideAudit,
  validateStudyGuideV1,
} from "@/lib/study-guides/validator";

const updateSchema = z.object({
  guide: z.unknown().optional(),
  pdf_preset: z.enum(["a4-source-of-truth", "compact-cheatsheet"]).optional(),
});

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const session = await requireSession();
    const { id } = await context.params;

    const [row] = await appDb
      .select()
      .from(studyGuides)
      .where(
        and(
          eq(studyGuides.id, id),
          or(
            eq(studyGuides.userId, session.user.id),
            eq(studyGuides.isSystem, true)
          )
        )
      )
      .limit(1);

    if (!row) {
      throw new AppError("NOT_FOUND", "Không tìm thấy đề cương.", 404);
    }

    return ok({
      id: row.id,
      subject_id: row.subjectId,
      slug: row.slug,
      subject_name: row.subjectName,
      profile: row.profile,
      pdf_preset: row.pdfPreset,
      is_system: row.isSystem,
      coverage_percent: row.coveragePercent,
      audit_status: row.auditStatus,
      guide: row.guideJson,
      bank_manifest: row.bankManifestJson,
      source_inventory: row.sourceInventoryJson,
      audit_report: row.auditReportJson,
      updated_at: row.updatedAt.toISOString(),
    });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const session = await requireSession();
    const { id } = await context.params;
    const body = await req.json();
    const parsed = updateSchema.safeParse(body);

    if (!parsed.success) {
      throw new AppError("VALIDATION_ERROR", "Dữ liệu cập nhật không hợp lệ.", 400);
    }

    const [existing] = await appDb
      .select()
      .from(studyGuides)
      .where(
        and(eq(studyGuides.id, id), eq(studyGuides.userId, session.user.id))
      )
      .limit(1);

    if (!existing) {
      throw new AppError(
        "FORBIDDEN",
        "Không tìm thấy đề cương hoặc bạn không có quyền chỉnh sửa.",
        403
      );
    }

    const nextGuide: StudyGuideV1 = parsed.data.guide
      ? (parsed.data.guide as StudyGuideV1)
      : existing.guideJson;
    if (parsed.data.pdf_preset) {
      nextGuide.metadata.pdfPreset = parsed.data.pdf_preset;
    }

    const validation = validateStudyGuideV1(
      nextGuide,
      existing.bankManifestJson.length > 0
        ? existing.bankManifestJson
        : undefined
    );
    const auditReport = runStudyGuideAudit(
      nextGuide,
      existing.bankManifestJson.length > 0
        ? existing.bankManifestJson
        : undefined
    );

    await appDb
      .update(studyGuides)
      .set({
        subjectName: nextGuide.metadata.subjectName,
        profile: nextGuide.metadata.profile,
        pdfPreset: nextGuide.metadata.pdfPreset,
        coveragePercent: validation.stats.coveragePercent,
        auditStatus: auditReport.overallStatus,
        guideJson: nextGuide,
        auditReportJson: auditReport,
        updatedAt: new Date(),
      })
      .where(eq(studyGuides.id, id));

    return ok({
      id,
      audit_status: auditReport.overallStatus,
      coverage_percent: validation.stats.coveragePercent,
      audit_report: auditReport,
      guide: nextGuide,
    });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const session = await requireSession();
    const { id } = await context.params;

    const [existing] = await appDb
      .select({ id: studyGuides.id })
      .from(studyGuides)
      .where(
        and(eq(studyGuides.id, id), eq(studyGuides.userId, session.user.id))
      )
      .limit(1);

    if (!existing) {
      throw new AppError(
        "FORBIDDEN",
        "Không thể xóa đề cương hệ thống hoặc đề cương không tồn tại.",
        403
      );
    }

    await appDb.delete(studyGuides).where(eq(studyGuides.id, id));
    return ok({ deleted: true, id });
  } catch (error) {
    return handleApiError(error);
  }
}
