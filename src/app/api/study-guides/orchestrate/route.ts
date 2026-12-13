import crypto from "node:crypto";
import { asc, eq, inArray } from "drizzle-orm";
import type { NextRequest } from "next/server";
import { z } from "zod";
import { AppError, handleApiError, ok } from "@/lib/api-response";
import { resolveGeminiKeyChain } from "@/lib/ai/key-manager";
import { requireSession } from "@/lib/auth/session";
import { appDb } from "@/lib/db";
import { documentChunks, documents, studyGuides, users } from "@/lib/db/schema";
import {
  runStage2SourceMapper,
  runStage3AuthorGuide,
} from "@/lib/study-guides/orchestrator";
import type {
  BankManifestItem,
  DiscrepancyLogEntry,
  SourceInventoryItem,
  StudyGuideV1,
} from "@/lib/study-guides/types";
import {
  runStudyGuideAudit,
  validateStudyGuideV1,
} from "@/lib/study-guides/validator";

const orchestrateSchema = z.object({
  stage: z.enum(["source_map", "author", "audit", "full"]).default("full"),
  subject_id: z.string().trim().optional().nullable(),
  subject_name: z.string().trim().min(2, "Tên môn học tối thiểu 2 ký tự."),
  subject_code: z.string().trim().optional(),
  profile: z
    .enum(["A_STEM_ESSAY", "B_THEORY_MCQ", "C_STEM_MIXED"])
    .default("A_STEM_ESSAY"),
  pdf_preset: z
    .enum(["a4-source-of-truth", "compact-cheatsheet"])
    .default("a4-source-of-truth"),
  document_ids: z.array(z.string()).optional().default([]),
  source_text: z.string().optional().default(""),
  question_bank_text: z.string().optional().default(""),
  bank_manifest: z.array(z.unknown()).optional(),
  discrepancy_log: z.array(z.unknown()).optional(),
  guide: z.unknown().optional(),
  save_to_db: z.boolean().optional().default(true),
});

export async function POST(req: NextRequest) {
  try {
    const session = await requireSession();
    const userId = session.user.id;
    const body = await req.json();
    const parsed = orchestrateSchema.safeParse(body);

    if (!parsed.success) {
      throw new AppError(
        "VALIDATION_ERROR",
        parsed.error.issues[0]?.message || "Tham số điều phối không hợp lệ.",
        400
      );
    }

    const data = parsed.data;

    if (data.stage === "audit") {
      if (!data.guide) {
        throw new AppError("VALIDATION_ERROR", "Thiếu JSON đề cương để kiểm định.", 400);
      }
      const guide = data.guide as StudyGuideV1;
      const manifest = (data.bank_manifest ?? []) as BankManifestItem[];
      const validation = validateStudyGuideV1(
        guide,
        manifest.length > 0 ? manifest : undefined
      );
      const auditReport = runStudyGuideAudit(
        guide,
        manifest.length > 0 ? manifest : undefined
      );
      return ok({ validation, audit_report: auditReport });
    }

    const [userRow] = await appDb
      .select({ encryptedGeminiKeys: users.encryptedGeminiKeys })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1);

    const apiKeys = resolveGeminiKeyChain({
      userEncryptedKeysJson: userRow?.encryptedGeminiKeys,
      purpose: "ocr_rag",
    });

    if (apiKeys.length === 0) {
      throw new AppError(
        "GEMINI_RATE_LIMITED",
        "Chưa cấu hình khóa Gemini API Free BYOK. Vui lòng thêm khóa trong mục Cài đặt.",
        400
      );
    }

    const sourceInventory: SourceInventoryItem[] = [];
    let combinedSourceText = data.source_text.trim();

    if (data.document_ids.length > 0) {
      const docRows = await appDb
        .select()
        .from(documents)
        .where(inArray(documents.id, data.document_ids));

      const chunkRows = await appDb
        .select()
        .from(documentChunks)
        .where(inArray(documentChunks.documentId, data.document_ids))
        .orderBy(asc(documentChunks.pageNumber), asc(documentChunks.chunkIndex));

      for (const d of docRows) {
        sourceInventory.push({
          id: d.id,
          title: d.title,
          type: "textbook",
          fileName: d.title,
          pageCount: d.totalPages,
        });
      }

      const chunkText = chunkRows
        .map(
          (c) =>
            `[Trang ${c.pageNumber}${c.headingPath ? ` | ${c.headingPath}` : ""}]\n${c.content}`
        )
        .join("\n\n");

      combinedSourceText = [combinedSourceText, chunkText]
        .filter(Boolean)
        .join("\n\n");
    }

    if (sourceInventory.length === 0) {
      sourceInventory.push({
        id: "src-manual",
        title: `Tài liệu ${data.subject_name}`,
        type: "textbook",
        fileName: "tai-lieu-nhap-tay.txt",
      });
    }

    if (data.question_bank_text.trim()) {
      sourceInventory.push({
        id: "src-bank",
        title: `Ngân hàng câu hỏi ${data.subject_name}`,
        type: "question_bank",
        fileName: "ngan-hang-cau-hoi.txt",
      });
    }

    if (!combinedSourceText) {
      throw new AppError(
        "VALIDATION_ERROR",
        "Vui lòng chọn ít nhất 1 tài liệu đã nạp hoặc dán nội dung giáo trình.",
        400
      );
    }

    let bankManifest = (data.bank_manifest ?? []) as BankManifestItem[];
    let discrepancyLog = (data.discrepancy_log ?? []) as DiscrepancyLogEntry[];

    if (data.stage === "source_map" || data.stage === "full") {
      const bankInput =
        data.question_bank_text.trim() ||
        "Trích xuất các câu hỏi trọng tâm từ chính tài liệu nguồn trên.";
      const mapped = await runStage2SourceMapper({
        apiKeys,
        subjectName: data.subject_name,
        sourceMaterialText: combinedSourceText,
        questionBankText: bankInput,
      });
      bankManifest = mapped.bankManifest;
      discrepancyLog = mapped.discrepancyLog;

      if (data.stage === "source_map") {
        return ok({
          stage: "source_map",
          source_inventory: sourceInventory,
          bank_manifest: bankManifest,
          discrepancy_log: discrepancyLog,
        });
      }
    }

    const guide = await runStage3AuthorGuide({
      apiKeys,
      subjectName: data.subject_name,
      subjectCode: data.subject_code,
      profile: data.profile,
      pdfPreset: data.pdf_preset,
      sourceInventory,
      sourceMaterialText: combinedSourceText,
      bankManifest,
      discrepancyLog,
    });

    const validation = validateStudyGuideV1(
      guide,
      bankManifest.length > 0 ? bankManifest : undefined
    );
    const auditReport = runStudyGuideAudit(
      guide,
      bankManifest.length > 0 ? bankManifest : undefined
    );

    let savedId: string | null = null;
    if (data.save_to_db) {
      savedId = crypto.randomUUID();
      const uniqueSlug = `${guide.metadata.slug}-${savedId.slice(0, 6)}`;
      guide.metadata.slug = uniqueSlug;

      await appDb.insert(studyGuides).values({
        id: savedId,
        userId,
        subjectId: data.subject_id || null,
        slug: uniqueSlug,
        subjectName: guide.metadata.subjectName,
        profile: guide.metadata.profile,
        pdfPreset: guide.metadata.pdfPreset,
        isSystem: false,
        coveragePercent: validation.stats.coveragePercent,
        auditStatus: auditReport.overallStatus,
        guideJson: guide,
        bankManifestJson: bankManifest,
        sourceInventoryJson: sourceInventory,
        auditReportJson: auditReport,
      });
    }

    return ok({
      stage: "full",
      id: savedId,
      source_inventory: sourceInventory,
      bank_manifest: bankManifest,
      discrepancy_log: discrepancyLog,
      guide,
      validation,
      audit_report: auditReport,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
