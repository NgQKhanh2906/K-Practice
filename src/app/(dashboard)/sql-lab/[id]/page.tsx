import Link from "next/link";
import { redirect } from "next/navigation";
import { and, eq, gte, isNotNull, or } from "drizzle-orm";
import { ArrowLeft } from "lucide-react";
import { SqlLabWorkspace } from "@/components/sql-lab/sql-lab-workspace";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { getServerSession } from "@/lib/auth/session";
import { ensureSharedCatalogReady } from "@/lib/catalog/bootstrap";
import {
  ensureUserFsrsCards,
  visibleStudyItemsWhere,
} from "@/lib/catalog/shared-catalog";
import { appDb } from "@/lib/db";
import {
  fsrsCards,
  reviewLogs,
  studyItems,
  subjects,
  users,
  type SqlContent,
} from "@/lib/db/schema";

export const dynamic = "force-dynamic";

interface SqlLabDetailPageProps {
  params: Promise<{ id: string }>;
}

export default async function SqlLabDetailPage({
  params,
}: SqlLabDetailPageProps) {
  const [session, { id }] = await Promise.all([getServerSession(), params]);
  if (!session) {
    redirect("/login");
  }

  const userId = session.user.id;
  await ensureSharedCatalogReady();
  await ensureUserFsrsCards(userId);

  const [itemRows, cardRows, userRows] = await Promise.all([
    appDb
      .select({
        item: studyItems,
        subjectName: subjects.name,
        subjectColor: subjects.color,
      })
      .from(studyItems)
      .innerJoin(subjects, eq(studyItems.subjectId, subjects.id))
      .where(
        and(
          eq(studyItems.id, id),
          visibleStudyItemsWhere(userId),
          eq(studyItems.itemType, "sql")
        )
      )
      .limit(1),
    appDb
      .select()
      .from(fsrsCards)
      .where(
        and(
          eq(fsrsCards.studyItemId, id),
          eq(fsrsCards.userId, userId)
        )
      )
      .limit(1),
    appDb
      .select({ feynmanGateEnabled: users.feynmanGateEnabled })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1),
  ]);

  const found = itemRows[0];
  if (!found) {
    return (
      <div className="mx-auto max-w-2xl space-y-4 py-8">
        <Alert variant="warning">
          <AlertTitle>Không tìm thấy bài tập SQL</AlertTitle>
          <AlertDescription>
            Bài tập bạn yêu cầu không tồn tại hoặc không thuộc tài khoản hiện
            tại.
          </AlertDescription>
        </Alert>
        <Link
          href="/sql-lab"
          className="inline-flex h-10 items-center gap-2 rounded-md bg-[var(--brand-primary)] px-4 text-sm font-medium text-white hover:bg-[var(--brand-primary-hover)]"
        >
          <ArrowLeft className="h-4 w-4" />
          Quay lại danh sách SQL Lab
        </Link>
      </div>
    );
  }

  const sqlContent = found.item.contentJson as SqlContent;
  const card = cardRows[0];

  const unlockRows = card
    ? await appDb
        .select({ id: reviewLogs.id })
        .from(reviewLogs)
        .where(
          and(
            eq(reviewLogs.userId, userId),
            eq(reviewLogs.cardId, card.id),
            or(
              gte(reviewLogs.rating, 3),
              isNotNull(reviewLogs.feynmanExplanation)
            )
          )
        )
        .limit(1)
    : [];

  const hasUnlockedSolution = unlockRows.length > 0;
  const safeSqlContent: SqlContent = hasUnlockedSolution
    ? sqlContent
    : {
        ...sqlContent,
        reference_sql: "",
        explanation: "",
      };

  return (
    <SqlLabWorkspace
      studyItemId={found.item.id}
      subjectName={found.subjectName}
      subjectColor={found.subjectColor}
      taxonomyTag={found.item.taxonomyTag}
      difficultyLevel={found.item.difficultyLevel}
      sqlContent={safeSqlContent}
      fsrsCard={
        card
          ? {
              id: card.id,
              state: card.state,
              due: card.due.toISOString(),
              reps: card.reps,
              lapses: card.lapses,
              consecutiveAgain: card.consecutiveAgain,
            }
          : null
      }
      feynmanGateEnabled={Boolean(userRows[0]?.feynmanGateEnabled)}
    />
  );
}
