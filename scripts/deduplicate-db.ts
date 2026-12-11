import dotenv from "dotenv";
import { and, eq, inArray, sql } from "drizzle-orm";
import {
  deduplicateStudyItems,
  type DedupCandidate,
} from "../src/lib/dedup/study-item-dedup";

interface CliOptions {
  apply: boolean;
  envPath: string;
  subjectId?: string;
}

function parseArgs(argv: string[]): CliOptions {
  const opts: CliOptions = {
    apply: false,
    envPath: ".env.local",
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--apply") opts.apply = true;
    else if (arg === "--dry-run") opts.apply = false;
    else if (arg === "--env" && argv[i + 1]) opts.envPath = argv[++i];
    else if (arg === "--subject-id" && argv[i + 1]) opts.subjectId = argv[++i];
  }
  return opts;
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  dotenv.config({ path: opts.envPath, override: true });
  if (!process.env.SKIP_ENV_VALIDATION) {
    process.env.SKIP_ENV_VALIDATION = "true";
  }

  const [
    { appDb, appPool },
    { fsrsCards, questionReports, reviewLogs, studyItems, subjects },
    { ensureSharedCatalogSchema },
  ] = await Promise.all([
    import("../src/lib/db"),
    import("../src/lib/db/schema"),
    import("../src/lib/catalog/bootstrap"),
  ]);

  let targetLabel = "unknown";
  try {
    const rawUrl = process.env.DATABASE_URL;
    if (rawUrl) {
      const parsedUrl = new URL(rawUrl);
      targetLabel = `${parsedUrl.hostname}:${parsedUrl.port || "3306"}${parsedUrl.pathname}`;
    }
  } catch {
    targetLabel = "configured-db";
  }

  console.log(
    `[DB_DEDUP] Mục tiêu: ${targetLabel} | Chế độ: ${opts.apply ? "APPLY (Gộp FSRS/Reports & Xóa bản trùng)" : "DRY-RUN (Chỉ kiểm tra, không sửa DB)"}`
  );

  try {
    if (opts.apply) {
      await ensureSharedCatalogSchema(appPool);
    }
    const subjectRows = await appDb
      .select({
        id: subjects.id,
        name: subjects.name,
        code: subjects.code,
        isSystem: subjects.isSystem,
      })
      .from(subjects);

    const targetSubjects = opts.subjectId
      ? subjectRows.filter((s) => s.id === opts.subjectId)
      : subjectRows;

    let totalScanned = 0;
    let totalDuplicates = 0;
    let totalDeleted = 0;
    let totalFsrsMigrated = 0;

    for (const subj of targetSubjects) {
      const rows = await appDb
        .select({
          id: studyItems.id,
          userId: studyItems.userId,
          isSystem: studyItems.isSystem,
          itemType: studyItems.itemType,
          contentJson: studyItems.contentJson,
          isVerified: studyItems.isVerified,
          confidenceScore: studyItems.confidenceScore,
          totalReps: sql<number>`COALESCE(SUM(${fsrsCards.reps}), 0)`,
          maxStability: sql<number>`COALESCE(MAX(${fsrsCards.stability}), 0)`,
        })
        .from(studyItems)
        .leftJoin(fsrsCards, eq(fsrsCards.studyItemId, studyItems.id))
        .where(eq(studyItems.subjectId, subj.id))
        .groupBy(
          studyItems.id,
          studyItems.userId,
          studyItems.isSystem,
          studyItems.itemType,
          studyItems.contentJson,
          studyItems.isVerified,
          studyItems.confidenceScore
        );

      if (rows.length === 0) continue;
      totalScanned += rows.length;

      // Group by scope (system items together; personal items per userId)
      const byScope = new Map<string, typeof rows>();
      for (const r of rows) {
        const scopeKey = r.isSystem ? "system" : `user:${r.userId}`;
        const list = byScope.get(scopeKey) ?? [];
        list.push(r);
        byScope.set(scopeKey, list);
      }

      for (const [scopeKey, scopeRows] of byScope.entries()) {
        const candidates: DedupCandidate[] = scopeRows.map((r) => ({
          id: r.id,
          itemType: r.itemType,
          contentJson: r.contentJson,
          isVerified: r.isVerified,
          isSystem: r.isSystem,
          confidenceScore: Number(r.confidenceScore ?? 0),
          fsrsReps: Number(r.totalReps ?? 0),
          fsrsStability: Number(r.maxStability ?? 0),
        }));

        const result = deduplicateStudyItems(candidates);
        if (result.stats.removedCount === 0) continue;

        totalDuplicates += result.stats.removedCount;
        console.log(
          `- Môn "${subj.name}" [${scopeKey}]: tổng=${result.stats.inputCount}, giữ=${result.stats.keptCount}, trùng=${result.stats.removedCount} (MCQ -${result.stats.byType.mcq.removed}, Essay -${result.stats.byType.essay.removed}, SQL -${result.stats.byType.sql.removed})`
        );

        if (!opts.apply) continue;

        await appDb.transaction(async (tx) => {
          for (const group of result.groups) {
            const winnerId = group.winner.id;
            const loserIds = group.losers.map((l) => l.id);

            // 1. Update winner with any merged metadata (explanation, rubric, point_tier...)
            await tx
              .update(studyItems)
              .set({
                contentJson: group.winner.contentJson,
                updatedAt: new Date(),
              })
              .where(eq(studyItems.id, winnerId));

            // 2. Migrate question_reports from losers -> winner
            await tx
              .update(questionReports)
              .set({ studyItemId: winnerId })
              .where(inArray(questionReports.studyItemId, loserIds));

            // 3. Migrate FSRS cards & review_logs safely per user
            const loserCards = await tx
              .select()
              .from(fsrsCards)
              .where(inArray(fsrsCards.studyItemId, loserIds));

            for (const loserCard of loserCards) {
              const winnerCardRows = await tx
                .select()
                .from(fsrsCards)
                .where(
                  and(
                    eq(fsrsCards.userId, loserCard.userId),
                    eq(fsrsCards.studyItemId, winnerId)
                  )
                )
                .limit(1);

              const winnerCard = winnerCardRows[0];
              if (!winnerCard) {
                // Move card directly to winner studyItemId
                await tx
                  .update(fsrsCards)
                  .set({ studyItemId: winnerId, updatedAt: new Date() })
                  .where(eq(fsrsCards.id, loserCard.id));
                totalFsrsMigrated += 1;
              } else {
                // Re-point review_logs to winnerCard and preserve best FSRS progress
                await tx
                  .update(reviewLogs)
                  .set({ cardId: winnerCard.id })
                  .where(eq(reviewLogs.cardId, loserCard.id));

                const shouldUpgradeWinner =
                  loserCard.reps > winnerCard.reps ||
                  loserCard.stability > winnerCard.stability;

                if (shouldUpgradeWinner) {
                  await tx
                    .update(fsrsCards)
                    .set({
                      state: loserCard.state,
                      due: loserCard.due,
                      stability: Math.max(
                        winnerCard.stability,
                        loserCard.stability
                      ),
                      difficulty: loserCard.difficulty,
                      reps: Math.max(winnerCard.reps, loserCard.reps),
                      lapses: Math.max(winnerCard.lapses, loserCard.lapses),
                      lastReview:
                        loserCard.lastReview &&
                        (!winnerCard.lastReview ||
                          loserCard.lastReview > winnerCard.lastReview)
                          ? loserCard.lastReview
                          : winnerCard.lastReview,
                      updatedAt: new Date(),
                    })
                    .where(eq(fsrsCards.id, winnerCard.id));
                }
                totalFsrsMigrated += 1;
              }
            }

            // 4. Delete duplicate study_items (cascades remaining redundant loser cards)
            await tx
              .delete(studyItems)
              .where(inArray(studyItems.id, loserIds));
            totalDeleted += loserIds.length;
          }
        });
      }
    }

    console.log(
      `[DB_DEDUP_SUMMARY] Đã quét=${totalScanned} | Bản trùng phát hiện=${totalDuplicates} | Đã xóa=${totalDeleted} | Thẻ FSRS được bảo toàn/gộp=${totalFsrsMigrated}`
    );
  } finally {
    await appPool.end();
  }
}

main().catch((err) => {
  console.error("[DB_DEDUP_ERROR]", err);
  process.exitCode = 1;
});
