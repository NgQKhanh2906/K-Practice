import crypto from "node:crypto";
import { and, asc, eq, or, sql } from "drizzle-orm";
import type { SQL } from "drizzle-orm";
import { AppError } from "@/lib/api-response";
import { appDb, type AppDatabase } from "@/lib/db";
import { withDbRetry } from "@/lib/db/retry";
import {
  documentChunks,
  documents,
  fsrsCards,
  studyItems,
  subjects,
  userSubjectSettings,
  users,
} from "@/lib/db/schema";
import { getEffectiveRetention } from "@/lib/fsrs/fsrs-engine";
import { calculateDaysLeft } from "@/lib/fsrs/scheduler";
import { computeDaysLeft, getTodayHcmDateString } from "@/lib/subjects/helpers";
import {
  ensureSharedCatalogReady,
  ensureSystemCatalogOwnerUser,
  SYSTEM_CATALOG_USER_ID,
} from "./bootstrap";

export { ensureSharedCatalogReady, SYSTEM_CATALOG_USER_ID };

const inFlightFsrsProvisions = new Map<string, Promise<void>>();
const FSRS_PROVISION_TTL_MS = 15 * 60 * 1000;
const MAX_PROVISIONED_USERS = 500;
const globalForProvisionCache = globalThis as unknown as {
  __kpracticeFsrsProvisionedUsers?: Map<string, number>;
};
const provisionedUsers =
  globalForProvisionCache.__kpracticeFsrsProvisionedUsers ?? new Map<string, number>();
globalForProvisionCache.__kpracticeFsrsProvisionedUsers = provisionedUsers;

export function invalidateFsrsProvisionCache(userId?: string): void {
  if (userId) {
    provisionedUsers.delete(userId);
    return;
  }
  provisionedUsers.clear();
}

function normalizeDateString(value: Date | string): string {
  if (value instanceof Date) {
    return value.toISOString().slice(0, 10);
  }
  return String(value).slice(0, 10);
}

export type SubjectRecord = typeof subjects.$inferSelect;
export type UserSubjectSettingsRecord = typeof userSubjectSettings.$inferSelect;
export type DbOrTx = Pick<AppDatabase, "select" | "insert" | "update" | "execute">;

export function visibleSubjectsWhere(userId: string): SQL {
  return or(eq(subjects.userId, userId), eq(subjects.isSystem, true))!;
}

export function visibleDocumentsWhere(userId: string): SQL {
  return or(eq(documents.userId, userId), eq(documents.isSystem, true))!;
}

export function visibleChunksWhere(userId: string): SQL {
  return or(eq(documentChunks.userId, userId), eq(documentChunks.isSystem, true))!;
}

export function visibleStudyItemsWhere(userId: string): SQL {
  return or(eq(studyItems.userId, userId), eq(studyItems.isSystem, true))!;
}

/**
 * Đảm bảo tài khoản chủ sở hữu kho học liệu hệ thống tồn tại trong bảng `users`.
 */
export async function ensureSystemCatalogUser(db: DbOrTx = appDb): Promise<void> {
  if (db === appDb) {
    await ensureSystemCatalogOwnerUser();
    return;
  }
  await db
    .insert(users)
    .values({
      id: SYSTEM_CATALOG_USER_ID,
      name: "Kho Học liệu Hệ thống",
      email: "system-catalog@kpractice.local",
      emailVerified: true,
      dailyBudgetMins: 240,
    })
    .onDuplicateKeyUpdate({
      set: {
        name: "Kho Học liệu Hệ thống",
      },
    });
}

async function runEnsureUserFsrsCardsSql(
  userId: string,
  db: DbOrTx
): Promise<void> {
  const sqlQuery = sql`
    INSERT IGNORE INTO fsrs_cards (
      id,
      user_id,
      study_item_id,
      state,
      due,
      stability,
      difficulty,
      elapsed_days,
      scheduled_days,
      reps,
      lapses,
      consecutive_again,
      last_review,
      created_at,
      updated_at
    )
    SELECT
      UUID(),
      ${userId},
      si.id,
      'new',
      NOW(3),
      0,
      0,
      0,
      0,
      0,
      0,
      0,
      NULL,
      NOW(3),
      NOW(3)
    FROM study_items si
    WHERE si.is_system = 1
      AND si.is_verified = 1
      AND NOT EXISTS (
        SELECT 1
        FROM fsrs_cards fc
        WHERE fc.user_id = ${userId}
          AND fc.study_item_id = si.id
      )
  `;

  await withDbRetry(() => db.execute(sqlQuery), {
    attempts: 3,
    baseDelayMs: 200,
  });
}

/**
 * Tự động cấp phát thẻ FSRS ở trạng thái `new` cho các câu hỏi/bài tập dùng chung
 * đã được kiểm chứng mà người dùng hiện tại chưa sở hữu thẻ.
 */
export async function ensureUserFsrsCards(
  userId: string,
  db: DbOrTx = appDb
): Promise<void> {
  if (!userId || userId === SYSTEM_CATALOG_USER_ID) {
    return;
  }

  if (db === appDb) {
    await ensureSharedCatalogReady();
    const now = Date.now();
    const cachedAt = provisionedUsers.get(userId);
    if (cachedAt !== undefined && now - cachedAt < FSRS_PROVISION_TTL_MS) {
      // LRU touch: xóa rồi ghi lại để đẩy user vừa dùng về cuối Map
      provisionedUsers.delete(userId);
      provisionedUsers.set(userId, cachedAt);
      return;
    }
    const existingPromise = inFlightFsrsProvisions.get(userId);
    if (existingPromise) {
      return existingPromise;
    }
    const task = runEnsureUserFsrsCardsSql(userId, db)
      .then(() => {
        const writeNow = Date.now();
        for (const [key, ts] of provisionedUsers.entries()) {
          if (writeNow - ts >= FSRS_PROVISION_TTL_MS) {
            provisionedUsers.delete(key);
          }
        }
        if (provisionedUsers.has(userId)) {
          provisionedUsers.delete(userId);
        }
        while (provisionedUsers.size >= MAX_PROVISIONED_USERS) {
          const oldestKey = provisionedUsers.keys().next().value;
          if (oldestKey === undefined) break;
          provisionedUsers.delete(oldestKey);
        }
        provisionedUsers.set(userId, writeNow);
      })
      .finally(() => {
        inFlightFsrsProvisions.delete(userId);
      });
    inFlightFsrsProvisions.set(userId, task);
    return task;
  }

  await runEnsureUserFsrsCardsSql(userId, db);
}

/**
 * Trộn bản ghi môn học mặc định với tùy chỉnh cá nhân của người dùng (nếu có).
 */
export function mergeSubjectWithSettings(
  subject: SubjectRecord,
  settings?: UserSubjectSettingsRecord | null
): SubjectRecord {
  if (!settings) {
    return {
      ...subject,
      examDate: normalizeDateString(subject.examDate),
    };
  }

  return {
    ...subject,
    examDate: normalizeDateString(settings.examDate),
    bufferDays: settings.bufferDays,
    severityWeight: settings.severityWeight,
    dailyUnitMinutes: settings.dailyUnitMinutes,
    targetRetention: settings.targetRetention,
    masteryScore: settings.masteryScore,
    color: settings.color,
    updatedAt:
      settings.updatedAt > subject.updatedAt
        ? settings.updatedAt
        : subject.updatedAt,
  };
}

export async function getEffectiveSubjectsForUser(
  userId: string,
  db: DbOrTx = appDb
): Promise<SubjectRecord[]> {
  if (db === appDb) {
    await ensureSharedCatalogReady();
  }
  const rows = await db
    .select({
      subject: subjects,
      setting: userSubjectSettings,
    })
    .from(subjects)
    .leftJoin(
      userSubjectSettings,
      and(
        eq(userSubjectSettings.subjectId, subjects.id),
        eq(userSubjectSettings.userId, userId)
      )
    )
    .where(visibleSubjectsWhere(userId))
    .orderBy(asc(subjects.examDate), asc(subjects.name));

  return rows
    .map((row) =>
      mergeSubjectWithSettings(
        row.subject,
        row.setting?.id ? row.setting : null
      )
    )
    .sort(
      (a, b) =>
        a.examDate.localeCompare(b.examDate) || a.name.localeCompare(b.name, "vi")
    );
}

export async function getEffectiveSubjectForUser(
  userId: string,
  subjectId: string,
  db: DbOrTx = appDb
): Promise<SubjectRecord | null> {
  if (db === appDb) {
    await ensureSharedCatalogReady();
  }
  const rows = await db
    .select({
      subject: subjects,
      setting: userSubjectSettings,
    })
    .from(subjects)
    .leftJoin(
      userSubjectSettings,
      and(
        eq(userSubjectSettings.subjectId, subjects.id),
        eq(userSubjectSettings.userId, userId)
      )
    )
    .where(and(eq(subjects.id, subjectId), visibleSubjectsWhere(userId)))
    .limit(1);

  if (!rows[0]) {
    return null;
  }

  return mergeSubjectWithSettings(
    rows[0].subject,
    rows[0].setting?.id ? rows[0].setting : null
  );
}

export function calculateMasteryFromCardStates(
  items: Array<{
    state: "new" | "learning" | "review" | "relearning" | null;
    lapses: number | null;
    stability: number | null;
  }>
): number {
  if (items.length === 0) return 0;
  let scoreSum = 0;
  for (const item of items) {
    if (item.state === "review") {
      scoreSum +=
        (item.lapses ?? 0) === 0 || (item.stability ?? 0) >= 5 ? 1.0 : 0.85;
    } else if (item.state === "learning" || item.state === "relearning") {
      scoreSum += 0.35;
    }
  }
  return Math.min(1, Math.max(0, scoreSum / items.length));
}

/**
 * Tính lại `masteryScore` và `targetRetention` cho một môn học của người dùng.
 * Nếu là môn hệ thống (`is_system = true`), lưu vào `user_subject_settings` thay vì ghi đè `subjects`.
 */
export async function recomputeAndSaveSubjectMastery(
  db: DbOrTx,
  userId: string,
  subjectId: string,
  fallbackExamDate: string,
  now: Date,
  prefetchedSubject?: SubjectRecord | null
): Promise<string> {
  const [effectiveSubject, aggRows] = await Promise.all([
    prefetchedSubject !== undefined
      ? Promise.resolve(prefetchedSubject)
      : getEffectiveSubjectForUser(userId, subjectId, db),
    db
      .select({
        totalCount: sql<number>`COUNT(*)`,
        scoreSum: sql<number>`COALESCE(SUM(
          CASE
            WHEN ${fsrsCards.state} = 'review' AND (${fsrsCards.lapses} = 0 OR ${fsrsCards.stability} >= 5) THEN 1.0
            WHEN ${fsrsCards.state} = 'review' THEN 0.85
            WHEN ${fsrsCards.state} IN ('learning', 'relearning') THEN 0.35
            ELSE 0
          END
        ), 0)`,
      })
      .from(studyItems)
      .leftJoin(
        fsrsCards,
        and(
          eq(fsrsCards.studyItemId, studyItems.id),
          eq(fsrsCards.userId, userId)
        )
      )
      .where(
        and(
          visibleStudyItemsWhere(userId),
          eq(studyItems.subjectId, subjectId),
          eq(studyItems.isVerified, true)
        )
      ),
  ]);

  const effectiveExamDate = effectiveSubject?.examDate ?? fallbackExamDate;
  const daysLeft = calculateDaysLeft(effectiveExamDate, now);
  const totalCount = Number(aggRows[0]?.totalCount ?? 0);
  const scoreSum = Number(aggRows[0]?.scoreSum ?? 0);
  const mastery =
    totalCount > 0 ? Math.min(1, Math.max(0, scoreSum / totalCount)) : 0;
  const masteryStr = mastery.toFixed(3);
  const retentionStr = getEffectiveRetention(daysLeft).toFixed(2);

  if (effectiveSubject?.isSystem) {
    await db
      .insert(userSubjectSettings)
      .values({
        id: crypto.randomUUID(),
        userId,
        subjectId,
        examDate: effectiveSubject.examDate,
        bufferDays: effectiveSubject.bufferDays,
        severityWeight: effectiveSubject.severityWeight,
        dailyUnitMinutes: effectiveSubject.dailyUnitMinutes,
        targetRetention: retentionStr,
        masteryScore: masteryStr,
        color: effectiveSubject.color,
        createdAt: now,
        updatedAt: now,
      })
      .onDuplicateKeyUpdate({
        set: {
          masteryScore: masteryStr,
          targetRetention: retentionStr,
          updatedAt: now,
        },
      });
  } else {
    await db
      .update(subjects)
      .set({
        masteryScore: masteryStr,
        targetRetention: retentionStr,
        updatedAt: now,
      })
      .where(and(eq(subjects.id, subjectId), eq(subjects.userId, userId)));
  }

  return masteryStr;
}

export interface UpdateSubjectPatch {
  name?: string;
  code?: string | null;
  exam_date?: string;
  buffer_days?: number;
  severity_weight?: number;
  daily_unit_minutes?: number;
  color?: string;
}

/**
 * Cập nhật thông số môn học cho người dùng.
 * Với môn hệ thống: chặn đổi tên/mã học phần (`403`) và lưu tùy chỉnh lịch thi vào `user_subject_settings`.
 */
export async function updateSubjectForUser(
  userId: string,
  subjectId: string,
  patch: UpdateSubjectPatch,
  db: DbOrTx = appDb
): Promise<SubjectRecord> {
  const existing = await getEffectiveSubjectForUser(userId, subjectId, db);
  if (!existing) {
    throw new AppError("NOT_FOUND", "Không tìm thấy môn học.", 404);
  }

  const todayStr = getTodayHcmDateString();
  const nextExamDate = patch.exam_date ?? existing.examDate;
  const daysLeft = computeDaysLeft(nextExamDate, todayStr);
  const nextTargetRetention = daysLeft <= 14 ? "0.95" : "0.90";
  const nextBufferDays = patch.buffer_days ?? existing.bufferDays;
  const nextSeverityWeight =
    patch.severity_weight !== undefined
      ? patch.severity_weight.toFixed(2)
      : existing.severityWeight;
  const nextDailyUnitMinutes =
    patch.daily_unit_minutes ?? existing.dailyUnitMinutes;
  const nextColor = patch.color ?? existing.color;
  const now = new Date();

  if (existing.isSystem) {
    const normalizedPatchCode =
      patch.code !== undefined ? patch.code || null : undefined;
    if (
      (patch.name !== undefined && patch.name.trim() !== existing.name) ||
      (normalizedPatchCode !== undefined &&
        normalizedPatchCode !== (existing.code ?? null))
    ) {
      throw new AppError(
        "FORBIDDEN",
        "Môn học dùng chung chỉ cho phép tự chỉnh ngày thi và tham số ôn tập, không thể đổi tên hoặc mã học phần.",
        403
      );
    }

    await db
      .insert(userSubjectSettings)
      .values({
        id: crypto.randomUUID(),
        userId,
        subjectId,
        examDate: nextExamDate,
        bufferDays: nextBufferDays,
        severityWeight: nextSeverityWeight,
        dailyUnitMinutes: nextDailyUnitMinutes,
        targetRetention: nextTargetRetention,
        masteryScore: existing.masteryScore,
        color: nextColor,
        createdAt: now,
        updatedAt: now,
      })
      .onDuplicateKeyUpdate({
        set: {
          examDate: nextExamDate,
          bufferDays: nextBufferDays,
          severityWeight: nextSeverityWeight,
          dailyUnitMinutes: nextDailyUnitMinutes,
          targetRetention: nextTargetRetention,
          color: nextColor,
          updatedAt: now,
        },
      });
    return {
      ...existing,
      examDate: nextExamDate,
      bufferDays: nextBufferDays,
      severityWeight: nextSeverityWeight,
      dailyUnitMinutes: nextDailyUnitMinutes,
      targetRetention: nextTargetRetention,
      color: nextColor,
      updatedAt: now,
    };
  } else {
    const nextName = patch.name ?? existing.name;
    const nextCode =
      patch.code !== undefined ? patch.code || null : existing.code;

    await db
      .update(subjects)
      .set({
        name: nextName,
        code: nextCode,
        examDate: nextExamDate,
        bufferDays: nextBufferDays,
        severityWeight: nextSeverityWeight,
        dailyUnitMinutes: nextDailyUnitMinutes,
        targetRetention: nextTargetRetention,
        color: nextColor,
        updatedAt: now,
      })
      .where(and(eq(subjects.id, subjectId), eq(subjects.userId, userId)));

    return {
      ...existing,
      name: nextName,
      code: nextCode,
      examDate: nextExamDate,
      bufferDays: nextBufferDays,
      severityWeight: nextSeverityWeight,
      dailyUnitMinutes: nextDailyUnitMinutes,
      targetRetention: nextTargetRetention,
      color: nextColor,
      updatedAt: now,
    };
  }
}
