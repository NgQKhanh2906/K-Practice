import { and, asc, eq } from "drizzle-orm";
import { createMcpHandler } from "mcp-handler";
import { z } from "zod";
import { hashTokenSha256, verifyTokenTimingSafe } from "@/lib/crypto";
import { appDb } from "@/lib/db";
import {
  fsrsCards,
  studyItems,
  studyPlansDaily,
  subjects,
  users,
  type AllocationItem,
  type SqlContent,
  type SqlTaxonomyTag,
} from "@/lib/db/schema";
import {
  buildSchedulerInputsFromRecords,
  computeDailySchedule,
  getEndOfVietnamDay,
  getVietnamDateString,
  type RecoveryMode,
} from "@/lib/fsrs/scheduler";
import { hybridSearchChunks } from "@/lib/rag/hybrid-search";
import { SQL_TAXONOMY_MAP } from "@/lib/sql-judge/taxonomy";

export const searchStudyChunksInputSchema = z.object({
  subject_id: z.string().trim().min(1, "Thiếu mã môn học subject_id."),
  query: z.string().trim().min(1, "Thiếu từ khóa tìm kiếm query."),
  limit: z.number().int().min(1).max(10).default(6),
});

export const getWeakTopicsInputSchema = z.object({
  subject_id: z.string().trim().min(1).optional(),
});

export const listSqlProblemsInputSchema = z.object({
  taxonomy_tag: z.string().trim().min(1).optional(),
  only_unsolved: z.boolean().default(false),
});

export const getDailyStudyPlanInputSchema = z.object({
  plan_date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "plan_date phải có định dạng YYYY-MM-DD.")
    .optional(),
});

export interface McpAuthResult {
  userId: string;
  source: "env" | "user_token";
}

const FALLBACK_MCP_USER_ID = "user_demo_kpractice";

/**
 * Trích xuất Bearer token từ header Authorization.
 */
export function extractBearerToken(
  authHeader: string | null | undefined
): string | null {
  if (!authHeader) {
    return null;
  }

  const match = /^Bearer\s+(\S+)$/i.exec(authHeader.trim());
  if (!match) {
    return null;
  }

  const token = match[1]?.trim();
  return token && token.length > 0 ? token : null;
}

async function resolveDefaultMcpUserId(): Promise<string> {
  try {
    const demoRows = await appDb
      .select({ id: users.id })
      .from(users)
      .where(eq(users.id, FALLBACK_MCP_USER_ID))
      .limit(1);

    if (demoRows[0]?.id) {
      return demoRows[0].id;
    }

    const firstRows = await appDb
      .select({ id: users.id })
      .from(users)
      .orderBy(asc(users.createdAt))
      .limit(1);

    return firstRows[0]?.id ?? FALLBACK_MCP_USER_ID;
  } catch {
    return FALLBACK_MCP_USER_ID;
  }
}

/**
 * Xác thực Bearer Token cổng MCP bằng timingSafeEqual với MCP_SERVER_TOKEN
 * hoặc đối chiếu mã băm SHA-256 trên users.mcpTokenHash.
 */
export async function authenticateMcpBearerToken(
  authHeader: string | null | undefined
): Promise<McpAuthResult | null> {
  const token = extractBearerToken(authHeader);
  if (!token) {
    return null;
  }

  const envToken = process.env.MCP_SERVER_TOKEN?.trim();
  if (envToken) {
    const expectedEnvHash = hashTokenSha256(envToken);
    if (verifyTokenTimingSafe(token, expectedEnvHash)) {
      const userId = await resolveDefaultMcpUserId();
      return { userId, source: "env" };
    }
  }

  const candidateHash = hashTokenSha256(token);
  try {
    const userRows = await appDb
      .select({
        id: users.id,
        mcpTokenHash: users.mcpTokenHash,
      })
      .from(users)
      .where(eq(users.mcpTokenHash, candidateHash))
      .limit(1);

    const matchedUser = userRows[0];
    if (
      matchedUser?.mcpTokenHash &&
      verifyTokenTimingSafe(token, matchedUser.mcpTokenHash)
    ) {
      return { userId: matchedUser.id, source: "user_token" };
    }
  } catch {
    return null;
  }

  return null;
}

function jsonTextResult(payload: unknown) {
  return {
    content: [
      {
        type: "text" as const,
        text: JSON.stringify(payload, null, 2),
      },
    ],
  };
}

function isSqlTaxonomyTag(value: string): value is SqlTaxonomyTag {
  return Object.prototype.hasOwnProperty.call(SQL_TAXONOMY_MAP, value);
}

async function computeDailyStudyPlan(
  userId: string,
  targetDate: string,
  now: Date
) {
  const [userRows, subjectRows, itemRows, cardRows, existingPlanRows] =
    await Promise.all([
      appDb
        .select({
          id: users.id,
          dailyBudgetMins: users.dailyBudgetMins,
        })
        .from(users)
        .where(eq(users.id, userId))
        .limit(1),
      appDb
        .select({
          id: subjects.id,
          name: subjects.name,
          code: subjects.code,
          examDate: subjects.examDate,
          bufferDays: subjects.bufferDays,
          severityWeight: subjects.severityWeight,
          dailyUnitMinutes: subjects.dailyUnitMinutes,
          masteryScore: subjects.masteryScore,
          color: subjects.color,
        })
        .from(subjects)
        .where(eq(subjects.userId, userId)),
      appDb
        .select({
          id: studyItems.id,
          subjectId: studyItems.subjectId,
          itemType: studyItems.itemType,
          topicTag: studyItems.topicTag,
          taxonomyTag: studyItems.taxonomyTag,
        })
        .from(studyItems)
        .where(
          and(eq(studyItems.userId, userId), eq(studyItems.isVerified, true))
        ),
      appDb
        .select({
          id: fsrsCards.id,
          studyItemId: fsrsCards.studyItemId,
          state: fsrsCards.state,
          due: fsrsCards.due,
          lapses: fsrsCards.lapses,
        })
        .from(fsrsCards)
        .where(eq(fsrsCards.userId, userId)),
      appDb
        .select()
        .from(studyPlansDaily)
        .where(
          and(
            eq(studyPlansDaily.userId, userId),
            eq(studyPlansDaily.planDate, targetDate)
          )
        )
        .limit(1),
    ]);

  const referenceDate =
    targetDate === getVietnamDateString(now)
      ? now
      : new Date(`${targetDate}T00:00:00.000Z`);
  const endOfTargetDay = getEndOfVietnamDay(referenceDate);

  const subjectNameById = new Map<string, string>();
  for (const subj of subjectRows) {
    subjectNameById.set(subj.id, subj.name);
  }

  const itemById = new Map(itemRows.map((item) => [item.id, item]));
  const dueCards = cardRows
    .filter(
      (card) =>
        itemById.has(card.studyItemId) &&
        (card.state === "new" || card.due.getTime() <= endOfTargetDay.getTime())
    )
    .map((card) => {
      const item = itemById.get(card.studyItemId)!;
      return {
        card_id: card.id,
        study_item_id: card.studyItemId,
        subject_id: item.subjectId,
        subject_name: subjectNameById.get(item.subjectId) ?? item.subjectId,
        item_type: item.itemType,
        topic_tag: item.topicTag,
        taxonomy_tag: item.taxonomyTag,
        state: card.state,
        due: card.due.toISOString(),
        lapses: card.lapses,
      };
    })
    .sort((a, b) => a.due.localeCompare(b.due));

  const existingPlan = existingPlanRows[0];
  if (existingPlan) {
    return {
      plan_date: existingPlan.planDate,
      source: "stored_plan" as const,
      daily_budget_mins: existingPlan.dailyBudgetMins,
      completed_mins: existingPlan.completedMins,
      overload_ratio: Number(existingPlan.overloadRatio),
      recovery_mode: existingPlan.recoveryMode as RecoveryMode,
      allocations: (existingPlan.allocationsJson ?? []) as AllocationItem[],
      due_cards_count: dueCards.length,
      due_cards: dueCards,
    };
  }

  const dailyBudgetMins = userRows[0]?.dailyBudgetMins ?? 240;
  const schedulerInputs = buildSchedulerInputsFromRecords(
    subjectRows,
    itemRows,
    cardRows,
    referenceDate
  );
  const schedule = computeDailySchedule(schedulerInputs, dailyBudgetMins, {
    planDate: targetDate,
  });
  const completedMins = schedule.allocations.reduce(
    (sum, item) => sum + item.completed_mins,
    0
  );

  return {
    plan_date: schedule.planDate,
    source: "computed" as const,
    daily_budget_mins: schedule.dailyBudgetMins,
    completed_mins: completedMins,
    overload_ratio: schedule.overloadRatio,
    recovery_mode: schedule.recoveryMode,
    recovery_options: schedule.recoveryOptions,
    allocations: schedule.allocations,
    due_cards_count: dueCards.length,
    due_cards: dueCards,
  };
}

/**
 * Khởi tạo Streamable HTTP MCP handler cho một userId xác thực.
 */
export function createKPracticeMcpHandler(userId: string) {
  return createMcpHandler(
    (server) => {
      server.registerTool(
        "search_study_chunks",
        {
          title: "Tìm kiếm đoạn giáo trình (Hybrid Search)",
          description:
            "Tìm kiếm kết hợp FULLTEXT MySQL và Cosine Similarity (RRF k=60) trên kho đề cương của môn học.",
          inputSchema: searchStudyChunksInputSchema,
          annotations: { readOnlyHint: true },
        },
        async ({ subject_id, query, limit }) => {
          const subjectRows = await appDb
            .select({ id: subjects.id, name: subjects.name })
            .from(subjects)
            .where(
              and(eq(subjects.id, subject_id), eq(subjects.userId, userId))
            )
            .limit(1);

          const subject = subjectRows[0];
          if (!subject) {
            return jsonTextResult({
              subject_id,
              query,
              count: 0,
              chunks: [],
              message: "Không tìm thấy môn học thuộc người dùng hiện tại.",
            });
          }

          const chunks = await hybridSearchChunks({
            userId,
            subjectId: subject_id,
            query,
            limit,
          });

          return jsonTextResult({
            subject_id: subject.id,
            subject_name: subject.name,
            query,
            count: chunks.length,
            chunks,
          });
        }
      );

      server.registerTool(
        "get_weak_topics",
        {
          title: "Thống kê chủ đề yếu và nhóm SQL Taxonomy hay sai",
          description:
            "Tổng hợp các chủ đề trắc nghiệm/tự luận và các nhóm SQL Taxonomy (01..10) có lapses hoặc số thẻ quá hạn cao nhất kèm danh sách ID thẻ yếu.",
          inputSchema: getWeakTopicsInputSchema,
          annotations: { readOnlyHint: true },
        },
        async ({ subject_id }) => {
          const now = new Date();
          const conditions = [
            eq(fsrsCards.userId, userId),
            eq(studyItems.userId, userId),
          ];
          if (subject_id) {
            conditions.push(eq(studyItems.subjectId, subject_id));
          }

          const rows = await appDb
            .select({
              cardId: fsrsCards.id,
              studyItemId: fsrsCards.studyItemId,
              state: fsrsCards.state,
              due: fsrsCards.due,
              lapses: fsrsCards.lapses,
              consecutiveAgain: fsrsCards.consecutiveAgain,
              subjectId: subjects.id,
              subjectName: subjects.name,
              itemType: studyItems.itemType,
              topicTag: studyItems.topicTag,
              taxonomyTag: studyItems.taxonomyTag,
            })
            .from(fsrsCards)
            .innerJoin(studyItems, eq(fsrsCards.studyItemId, studyItems.id))
            .innerJoin(subjects, eq(studyItems.subjectId, subjects.id))
            .where(and(...conditions));

          interface TopicAggregate {
            subject_id: string;
            subject_name: string;
            topic_tag: string;
            item_types: Set<string>;
            total_cards: number;
            total_lapses: number;
            due_cards_count: number;
            weak_cards_count: number;
            leech_cards_count: number;
            weak_card_ids: string[];
            weak_study_item_ids: string[];
          }

          interface TaxonomyAggregate {
            taxonomy_tag: SqlTaxonomyTag;
            taxonomy_name: string;
            total_problems: number;
            total_lapses: number;
            due_problems_count: number;
            weak_cards_count: number;
            weak_card_ids: string[];
            weak_study_item_ids: string[];
          }

          const topicMap = new Map<string, TopicAggregate>();
          const taxonomyMap = new Map<SqlTaxonomyTag, TaxonomyAggregate>();

          for (const row of rows) {
            const isOverdue =
              row.state !== "new" && row.due.getTime() <= now.getTime();
            const isLeech = row.lapses >= 2 || row.consecutiveAgain >= 2;
            const isWeak =
              row.lapses > 0 ||
              row.consecutiveAgain > 0 ||
              row.state === "relearning" ||
              isOverdue;

            const topicKey = `${row.subjectId}::${row.topicTag}`;
            let topicEntry = topicMap.get(topicKey);
            if (!topicEntry) {
              topicEntry = {
                subject_id: row.subjectId,
                subject_name: row.subjectName,
                topic_tag: row.topicTag,
                item_types: new Set<string>(),
                total_cards: 0,
                total_lapses: 0,
                due_cards_count: 0,
                weak_cards_count: 0,
                leech_cards_count: 0,
                weak_card_ids: [],
                weak_study_item_ids: [],
              };
              topicMap.set(topicKey, topicEntry);
            }

            topicEntry.item_types.add(row.itemType);
            topicEntry.total_cards += 1;
            topicEntry.total_lapses += row.lapses;
            if (isOverdue) topicEntry.due_cards_count += 1;
            if (isLeech) topicEntry.leech_cards_count += 1;
            if (isWeak) {
              topicEntry.weak_cards_count += 1;
              topicEntry.weak_card_ids.push(row.cardId);
              topicEntry.weak_study_item_ids.push(row.studyItemId);
            }

            if (row.itemType === "sql" && row.taxonomyTag) {
              let taxEntry = taxonomyMap.get(row.taxonomyTag);
              if (!taxEntry) {
                taxEntry = {
                  taxonomy_tag: row.taxonomyTag,
                  taxonomy_name:
                    SQL_TAXONOMY_MAP[row.taxonomyTag]?.name ?? row.taxonomyTag,
                  total_problems: 0,
                  total_lapses: 0,
                  due_problems_count: 0,
                  weak_cards_count: 0,
                  weak_card_ids: [],
                  weak_study_item_ids: [],
                };
                taxonomyMap.set(row.taxonomyTag, taxEntry);
              }
              taxEntry.total_problems += 1;
              taxEntry.total_lapses += row.lapses;
              if (isOverdue) taxEntry.due_problems_count += 1;
              if (isWeak) {
                taxEntry.weak_cards_count += 1;
                taxEntry.weak_card_ids.push(row.cardId);
                taxEntry.weak_study_item_ids.push(row.studyItemId);
              }
            }
          }

          const weakTopics = Array.from(topicMap.values())
            .map((entry) => ({
              subject_id: entry.subject_id,
              subject_name: entry.subject_name,
              topic_tag: entry.topic_tag,
              item_types: Array.from(entry.item_types),
              total_cards: entry.total_cards,
              total_lapses: entry.total_lapses,
              due_cards_count: entry.due_cards_count,
              weak_cards_count: entry.weak_cards_count,
              leech_cards_count: entry.leech_cards_count,
              weak_card_ids: entry.weak_card_ids,
              weak_study_item_ids: entry.weak_study_item_ids,
            }))
            .sort((a, b) => {
              if (b.total_lapses !== a.total_lapses) {
                return b.total_lapses - a.total_lapses;
              }
              if (b.due_cards_count !== a.due_cards_count) {
                return b.due_cards_count - a.due_cards_count;
              }
              return b.weak_cards_count - a.weak_cards_count;
            });

          const weakSqlTaxonomies = Array.from(taxonomyMap.values()).sort(
            (a, b) => {
              if (b.total_lapses !== a.total_lapses) {
                return b.total_lapses - a.total_lapses;
              }
              if (b.due_problems_count !== a.due_problems_count) {
                return b.due_problems_count - a.due_problems_count;
              }
              return b.weak_cards_count - a.weak_cards_count;
            }
          );

          return jsonTextResult({
            subject_id: subject_id ?? null,
            evaluated_cards_count: rows.length,
            weak_topics: weakTopics,
            weak_sql_taxonomies: weakSqlTaxonomies,
          });
        }
      );

      server.registerTool(
        "list_sql_problems",
        {
          title: "Danh sách bài tập SQL Lab",
          description:
            "Lọc danh sách bài tập SQL theo nhóm Taxonomy (01..10) và trạng thái hoàn thành.",
          inputSchema: listSqlProblemsInputSchema,
          annotations: { readOnlyHint: true },
        },
        async ({ taxonomy_tag, only_unsolved }) => {
          if (taxonomy_tag && !isSqlTaxonomyTag(taxonomy_tag)) {
            return jsonTextResult({
              taxonomy_tag,
              only_unsolved,
              count: 0,
              problems: [],
              message: "Nhãn taxonomy_tag không thuộc bộ 10 nhóm SQL chuẩn.",
            });
          }

          const conditions = [
            eq(studyItems.userId, userId),
            eq(studyItems.itemType, "sql"),
          ];
          if (taxonomy_tag && isSqlTaxonomyTag(taxonomy_tag)) {
            conditions.push(eq(studyItems.taxonomyTag, taxonomy_tag));
          }

          const rows = await appDb
            .select({
              id: studyItems.id,
              subjectId: studyItems.subjectId,
              subjectName: subjects.name,
              topicTag: studyItems.topicTag,
              taxonomyTag: studyItems.taxonomyTag,
              difficultyLevel: studyItems.difficultyLevel,
              isVerified: studyItems.isVerified,
              contentJson: studyItems.contentJson,
              fsrsState: fsrsCards.state,
              fsrsReps: fsrsCards.reps,
              fsrsLapses: fsrsCards.lapses,
              fsrsDue: fsrsCards.due,
            })
            .from(studyItems)
            .leftJoin(subjects, eq(studyItems.subjectId, subjects.id))
            .leftJoin(
              fsrsCards,
              and(
                eq(fsrsCards.studyItemId, studyItems.id),
                eq(fsrsCards.userId, userId)
              )
            )
            .where(and(...conditions));

          const problems = rows
            .map((row) => {
              const content = row.contentJson as SqlContent;
              const isSolved = row.fsrsState === "review";
              return {
                study_item_id: row.id,
                title: content.title,
                subject_id: row.subjectId,
                subject_name: row.subjectName ?? row.subjectId,
                topic_tag: row.topicTag,
                taxonomy_tag: row.taxonomyTag,
                taxonomy_name: row.taxonomyTag
                  ? (SQL_TAXONOMY_MAP[row.taxonomyTag]?.name ?? row.taxonomyTag)
                  : null,
                grading_mode: content.grading_mode,
                difficulty_level: row.difficultyLevel,
                is_verified: row.isVerified,
                fsrs_state: row.fsrsState ?? "new",
                reps: row.fsrsReps ?? 0,
                lapses: row.fsrsLapses ?? 0,
                due: row.fsrsDue ? row.fsrsDue.toISOString() : null,
                is_solved: isSolved,
              };
            })
            .filter((problem) => (only_unsolved ? !problem.is_solved : true));

          return jsonTextResult({
            taxonomy_tag: taxonomy_tag ?? null,
            only_unsolved,
            count: problems.length,
            problems,
          });
        }
      );

      server.registerTool(
        "get_daily_study_plan",
        {
          title: "Kế hoạch học tập trong ngày",
          description:
            "Trả về kế hoạch học tập ngày hôm nay (hoặc plan_date chỉ định) gồm Overload Ratio, phân bổ phút theo môn, khối Pomodoro 25 phút và danh sách thẻ đến hạn.",
          inputSchema: getDailyStudyPlanInputSchema,
          annotations: { readOnlyHint: true },
        },
        async ({ plan_date }) => {
          const now = new Date();
          const targetDate = plan_date ?? getVietnamDateString(now);
          const plan = await computeDailyStudyPlan(userId, targetDate, now);
          return jsonTextResult(plan);
        }
      );
    },
    {
      telemetry: false,
      serverInfo: {
        name: "k-practice-mcp",
        version: "1.0.0",
      },
    }
  );
}
