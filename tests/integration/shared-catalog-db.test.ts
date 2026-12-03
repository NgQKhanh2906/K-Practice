import "./load-env";
import crypto from "node:crypto";
import { eq } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { AppError } from "@/lib/api-response";
import {
  ensureSystemCatalogUser,
  ensureUserFsrsCards,
  getEffectiveSubjectForUser,
  getEffectiveSubjectsForUser,
  recomputeAndSaveSubjectMastery,
  SYSTEM_CATALOG_USER_ID,
  updateSubjectForUser,
} from "@/lib/catalog/shared-catalog";
import { appDb, appPool } from "@/lib/db";
import {
  fsrsCards,
  studyItems,
  subjects,
  userSubjectSettings,
  users,
} from "@/lib/db/schema";

const shouldRunIntegration =
  Boolean(process.env.DATABASE_URL) &&
  process.env.RUN_DB_INTEGRATION === "true";

describe.skipIf(!shouldRunIntegration)(
  "Shared Catalog MySQL 8.0 Integration",
  () => {
    const testUserId = `test_user_${crypto.randomUUID().slice(0, 8)}`;
    const testSubjectId = `test_sys_subj_${crypto.randomUUID().slice(0, 8)}`;
    const testItemId = `test_sys_item_${crypto.randomUUID().slice(0, 8)}`;

    afterAll(async () => {
      await appDb.delete(fsrsCards).where(eq(fsrsCards.userId, testUserId));
      await appDb
        .delete(userSubjectSettings)
        .where(eq(userSubjectSettings.userId, testUserId));
      await appDb.delete(studyItems).where(eq(studyItems.id, testItemId));
      await appDb.delete(subjects).where(eq(subjects.id, testSubjectId));
      await appDb.delete(users).where(eq(users.id, testUserId));
      await appPool.end();
    });

    it("provisions FSRS cards for a brand-new user and isolates per-user schedule overrides", async () => {
      await ensureSystemCatalogUser(appDb);
      const now = new Date();

      await appDb.insert(users).values({
        id: testUserId,
        name: "Test New User",
        email: `${testUserId}@example.local`,
        emailVerified: true,
        dailyBudgetMins: 180,
      });

      await appDb.insert(subjects).values({
        id: testSubjectId,
        userId: SYSTEM_CATALOG_USER_ID,
        isSystem: true,
        name: "Môn Thử Nghiệm Dùng Chung",
        code: "TEST101",
        examDate: "2026-12-30",
        bufferDays: 2,
        severityWeight: "1.00",
        dailyUnitMinutes: 3,
        targetRetention: "0.90",
        masteryScore: "0.000",
        color: "#2563EB",
        createdAt: now,
        updatedAt: now,
      });

      await appDb.insert(studyItems).values({
        id: testItemId,
        userId: SYSTEM_CATALOG_USER_ID,
        subjectId: testSubjectId,
        documentId: null,
        isSystem: true,
        itemType: "mcq",
        topicTag: "Kiểm thử",
        taxonomyTag: null,
        difficultyLevel: 1,
        confidenceScore: "1.00",
        contentJson: {
          question_markdown: "1 + 1 bằng mấy?",
          options: ["1", "2", "3", "4"],
          correct_answer: 1,
          explanation: "1 + 1 = 2",
          source_page: 1,
        },
        sourceChunkIds: null,
        isVerified: true,
        createdAt: now,
        updatedAt: now,
      });

      // 1. New user receives FSRS card for the system item and sees the system subject
      await ensureUserFsrsCards(testUserId);
      const visibleSubjects = await getEffectiveSubjectsForUser(testUserId);
      const foundSubj = visibleSubjects.find((s) => s.id === testSubjectId);
      expect(foundSubj).toBeDefined();
      expect(foundSubj?.isSystem).toBe(true);
      expect(foundSubj?.examDate).toBe("2026-12-30");

      const cards = await appDb
        .select()
        .from(fsrsCards)
        .where(eq(fsrsCards.userId, testUserId));
      expect(cards.some((c) => c.studyItemId === testItemId)).toBe(true);

      // 2. User cannot rename a system subject (403 FORBIDDEN)
      await expect(
        updateSubjectForUser(testUserId, testSubjectId, {
          name: "Tên Bị Sửa Trái Phép",
        })
      ).rejects.toBeInstanceOf(AppError);

      // 3. User can customize their own exam_date and buffer_days without mutating system row
      const updated = await updateSubjectForUser(testUserId, testSubjectId, {
        exam_date: "2026-12-15",
        buffer_days: 4,
        color: "#0D9488",
      });
      expect(updated.examDate).toBe("2026-12-15");
      expect(updated.bufferDays).toBe(4);
      expect(updated.color).toBe("#0D9488");

      const rawSystemRows = await appDb
        .select()
        .from(subjects)
        .where(eq(subjects.id, testSubjectId));
      expect(rawSystemRows[0]?.examDate).toBe("2026-12-30");
      expect(rawSystemRows[0]?.bufferDays).toBe(2);

      // 4. Mastery recomputation saves into user_subject_settings for system subjects
      await appDb
        .update(fsrsCards)
        .set({ state: "review", stability: 8, lapses: 0 })
        .where(eq(fsrsCards.userId, testUserId));

      const masteryStr = await recomputeAndSaveSubjectMastery(
        appDb,
        testUserId,
        testSubjectId,
        "2026-12-15",
        new Date()
      );
      expect(Number(masteryStr)).toBe(1);

      const userView = await getEffectiveSubjectForUser(testUserId, testSubjectId);
      expect(userView?.masteryScore).toBe("1.000");
      expect(rawSystemRows[0]?.masteryScore).toBe("0.000");
    }, 15_000);
  }
);
