import crypto from "node:crypto";
import { and, desc, eq, or, sql } from "drizzle-orm";
import type { NextRequest } from "next/server";
import { z } from "zod";
import { AppError, handleApiError, ok } from "@/lib/api-response";
import { requireSession } from "@/lib/auth/session";
import { ensureSharedCatalogReady } from "@/lib/catalog/bootstrap";
import {
  getEffectiveSubjectForUser,
  visibleStudyItemsWhere,
} from "@/lib/catalog/shared-catalog";
import { appDb } from "@/lib/db";
import {
  mockContestEntries,
  mockContests,
  studyItems,
  subjects,
  users,
} from "@/lib/db/schema";

const createContestSchema = z.object({
  subject_id: z.string().trim().min(1, "Vui lòng chọn môn học."),
  title: z
    .string()
    .trim()
    .min(3, "Tên phòng thi tối thiểu 3 ký tự.")
    .max(160, "Tên phòng thi tối đa 160 ký tự."),
  question_count: z.number().int().min(5).max(100).default(40),
  duration_mins: z.number().int().min(5).max(180).default(45),
  shuffle_options: z.boolean().optional().default(true),
  is_public: z.boolean().optional().default(true),
});

function isDuplicateEntryError(error: unknown, depth = 0): boolean {
  if (!error || typeof error !== "object" || depth > 3) return false;
  const errObj = error as { errno?: number; code?: string; cause?: unknown };
  if (errObj.errno === 1062 || errObj.code === "ER_DUP_ENTRY") {
    return true;
  }
  return errObj.cause ? isDuplicateEntryError(errObj.cause, depth + 1) : false;
}

function generateShareCode(): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let code = "KP";
  for (let i = 0; i < 6; i++) {
    code += alphabet[crypto.randomInt(0, alphabet.length)];
  }
  return code;
}

function fisherYatesShuffle<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = crypto.randomInt(0, i + 1);
    const tmp = copy[i];
    copy[i] = copy[j];
    copy[j] = tmp;
  }
  return copy;
}

export async function GET() {
  try {
    await ensureSharedCatalogReady();
    const session = await requireSession();
    const userId = session.user.id;

    const rows = await appDb
      .select({
        id: mockContests.id,
        shareCode: mockContests.shareCode,
        title: mockContests.title,
        subjectId: mockContests.subjectId,
        subjectName: subjects.name,
        subjectCode: subjects.code,
        creatorName: users.name,
        creatorUserId: mockContests.creatorUserId,
        itemIds: mockContests.itemIds,
        durationMins: mockContests.durationMins,
        isPublic: mockContests.isPublic,
        createdAt: mockContests.createdAt,
        participants: sql<number>`COUNT(${mockContestEntries.id})`,
      })
      .from(mockContests)
      .innerJoin(subjects, eq(mockContests.subjectId, subjects.id))
      .innerJoin(users, eq(mockContests.creatorUserId, users.id))
      .leftJoin(
        mockContestEntries,
        eq(mockContestEntries.contestId, mockContests.id)
      )
      .where(
        or(
          eq(mockContests.isPublic, true),
          eq(mockContests.creatorUserId, userId)
        )
      )
      .groupBy(
        mockContests.id,
        mockContests.shareCode,
        mockContests.title,
        mockContests.subjectId,
        subjects.name,
        subjects.code,
        users.name,
        mockContests.creatorUserId,
        mockContests.itemIds,
        mockContests.durationMins,
        mockContests.isPublic,
        mockContests.createdAt
      )
      .orderBy(desc(mockContests.createdAt))
      .limit(40);

    return ok(
      rows.map((r) => ({
        id: r.id,
        share_code: r.shareCode,
        title: r.title,
        subject_id: r.subjectId,
        subject_name: r.subjectName,
        subject_code: r.subjectCode,
        creator_name: r.creatorName,
        is_mine: r.creatorUserId === userId,
        question_count: Array.isArray(r.itemIds) ? r.itemIds.length : 0,
        duration_mins: r.durationMins,
        is_public: r.isPublic,
        participants: Number(r.participants ?? 0),
        created_at: r.createdAt.toISOString(),
      }))
    );
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    await ensureSharedCatalogReady();
    const session = await requireSession();
    const userId = session.user.id;

    const rawBody: unknown = await request.json();
    const parsed = createContestSchema.parse(rawBody);

    const subject = await getEffectiveSubjectForUser(userId, parsed.subject_id);
    if (!subject) {
      throw new AppError("NOT_FOUND", "Không tìm thấy môn học.", 404);
    }

    if (parsed.is_public === true && !subject.isSystem) {
      throw new AppError(
        "VALIDATION_ERROR",
        "Chỉ có thể tạo phòng thi công khai cho môn học dùng chung của hệ thống.",
        400
      );
    }

    const candidateConditions = [
      visibleStudyItemsWhere(userId),
      eq(studyItems.subjectId, subject.id),
      eq(studyItems.itemType, "mcq"),
      eq(studyItems.isVerified, true),
    ];
    if (parsed.is_public === true) {
      candidateConditions.push(eq(studyItems.isSystem, true));
    }

    const candidates = await appDb
      .select({ id: studyItems.id })
      .from(studyItems)
      .where(and(...candidateConditions));

    if (candidates.length < 5) {
      throw new AppError(
        "VALIDATION_ERROR",
        "Môn học cần tối thiểu 5 câu hỏi trắc nghiệm đã duyệt để tạo phòng thi thử.",
        400
      );
    }

    const pickedIds = fisherYatesShuffle(candidates)
      .slice(0, Math.min(parsed.question_count, candidates.length))
      .map((c) => c.id);

    const id = crypto.randomUUID();
    const now = new Date();
    const maxAttempts = 5;
    let shareCode = "";

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      shareCode = generateShareCode();
      try {
        await appDb.insert(mockContests).values({
          id,
          creatorUserId: userId,
          subjectId: subject.id,
          title: parsed.title,
          shareCode,
          itemIds: pickedIds,
          durationMins: parsed.duration_mins,
          shuffleOptions: parsed.shuffle_options,
          startsAt: now,
          isPublic: parsed.is_public,
          createdAt: now,
        });
        break;
      } catch (insertError) {
        if (isDuplicateEntryError(insertError) && attempt < maxAttempts) {
          continue;
        }
        throw insertError;
      }
    }

    return ok(
      {
        id,
        share_code: shareCode,
        title: parsed.title,
        subject_id: subject.id,
        subject_name: subject.name,
        question_count: pickedIds.length,
        duration_mins: parsed.duration_mins,
      },
      undefined,
      201
    );
  } catch (error) {
    return handleApiError(error);
  }
}
