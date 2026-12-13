import crypto from "node:crypto";
import { desc, eq, or } from "drizzle-orm";
import type { NextRequest } from "next/server";
import { z } from "zod";
import { AppError, handleApiError, ok } from "@/lib/api-response";
import { requireSession } from "@/lib/auth/session";
import {
  ensureSystemCatalogUser,
  SYSTEM_CATALOG_USER_ID,
} from "@/lib/catalog/shared-catalog";
import { appDb } from "@/lib/db";
import { studyGuides } from "@/lib/db/schema";
import {
  SAMPLE_BANK_MANIFEST,
  SAMPLE_SOURCE_INVENTORY,
  SAMPLE_STUDY_GUIDE,
} from "@/lib/study-guides/sample-guide";
import type {
  BankManifestItem,
  SourceInventoryItem,
  StudyGuideV1,
} from "@/lib/study-guides/types";
import {
  runStudyGuideAudit,
  validateStudyGuideV1,
} from "@/lib/study-guides/validator";

const createStudyGuideSchema = z.object({
  subject_id: z.string().trim().optional().nullable(),
  guide: z.unknown(),
  bank_manifest: z.array(z.unknown()).optional(),
  source_inventory: z.array(z.unknown()).optional(),
});

async function ensureSampleStudyGuideSeeded(): Promise<void> {
  try {
    const existing = await appDb
      .select({ id: studyGuides.id })
      .from(studyGuides)
      .where(eq(studyGuides.slug, SAMPLE_STUDY_GUIDE.metadata.slug))
      .limit(1);

    if (existing.length > 0) return;

    await ensureSystemCatalogUser();
    const audit = runStudyGuideAudit(SAMPLE_STUDY_GUIDE, SAMPLE_BANK_MANIFEST);

    await appDb
      .insert(studyGuides)
      .values({
        id: crypto.randomUUID(),
        userId: SYSTEM_CATALOG_USER_ID,
        subjectId: null,
        slug: SAMPLE_STUDY_GUIDE.metadata.slug,
        subjectName: SAMPLE_STUDY_GUIDE.metadata.subjectName,
        profile: SAMPLE_STUDY_GUIDE.metadata.profile,
        pdfPreset: SAMPLE_STUDY_GUIDE.metadata.pdfPreset,
        isSystem: true,
        coveragePercent: SAMPLE_STUDY_GUIDE.metadata.stats.coveragePercent,
        auditStatus: audit.overallStatus,
        guideJson: SAMPLE_STUDY_GUIDE,
        bankManifestJson: SAMPLE_BANK_MANIFEST,
        sourceInventoryJson: SAMPLE_SOURCE_INVENTORY,
        auditReportJson: audit,
      })
      .onDuplicateKeyUpdate({
        set: {
          auditStatus: audit.overallStatus,
        },
      });
  } catch {
    // Non-blocking if DB is not yet migrated in cold environment
  }
}

export async function GET() {
  try {
    const session = await requireSession();
    const userId = session.user.id;

    await ensureSampleStudyGuideSeeded();

    const rows = await appDb
      .select()
      .from(studyGuides)
      .where(
        or(eq(studyGuides.userId, userId), eq(studyGuides.isSystem, true))
      )
      .orderBy(desc(studyGuides.isSystem), desc(studyGuides.updatedAt));

    return ok({
      guides: rows.map((row) => ({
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
      })),
    });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(req: NextRequest) {
  try {
    const session = await requireSession();
    const userId = session.user.id;
    const body = await req.json();
    const parsed = createStudyGuideSchema.safeParse(body);

    if (!parsed.success) {
      throw new AppError(
        "VALIDATION_ERROR",
        "Dữ liệu đề cương không hợp lệ.",
        400
      );
    }

    const guide = parsed.data.guide as StudyGuideV1;
    const bankManifest = (parsed.data.bank_manifest ?? []) as BankManifestItem[];
    const sourceInventory = (parsed.data.source_inventory ??
      guide.metadata?.sources ??
      []) as SourceInventoryItem[];

    const validation = validateStudyGuideV1(
      guide,
      bankManifest.length > 0 ? bankManifest : undefined
    );
    if (!validation.valid) {
      throw new AppError(
        "VALIDATION_ERROR",
        `Đề cương chưa đạt validator (${validation.errors.length} lỗi): ${validation.errors[0]}`,
        422,
        {
          errors: validation.errors,
          warnings: validation.warnings,
        }
      );
    }

    const auditReport = runStudyGuideAudit(
      guide,
      bankManifest.length > 0 ? bankManifest : undefined
    );
    const id = crypto.randomUUID();
    const baseSlug = guide.metadata.slug;
    const uniqueSlug = `${baseSlug}-${id.slice(0, 6)}`;
    const normalizedGuide: StudyGuideV1 = {
      ...guide,
      metadata: {
        ...guide.metadata,
        slug: uniqueSlug,
      },
    };

    await appDb.insert(studyGuides).values({
      id,
      userId,
      subjectId: parsed.data.subject_id || null,
      slug: uniqueSlug,
      subjectName: normalizedGuide.metadata.subjectName,
      profile: normalizedGuide.metadata.profile,
      pdfPreset: normalizedGuide.metadata.pdfPreset,
      isSystem: false,
      coveragePercent: validation.stats.coveragePercent,
      auditStatus: auditReport.overallStatus,
      guideJson: normalizedGuide,
      bankManifestJson: bankManifest,
      sourceInventoryJson: sourceInventory,
      auditReportJson: auditReport,
    });

    return ok(
      {
        id,
        slug: uniqueSlug,
        subject_name: normalizedGuide.metadata.subjectName,
        profile: normalizedGuide.metadata.profile,
        pdf_preset: normalizedGuide.metadata.pdfPreset,
        is_system: false,
        coverage_percent: validation.stats.coveragePercent,
        audit_status: auditReport.overallStatus,
        guide: normalizedGuide,
        bank_manifest: bankManifest,
        source_inventory: sourceInventory,
        audit_report: auditReport,
        updated_at: new Date().toISOString(),
      },
      undefined,
      201
    );
  } catch (error) {
    return handleApiError(error);
  }
}
