import crypto from "node:crypto";
import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { and, eq } from "drizzle-orm";
import {
  AlertTriangle,
  BookOpen,
  CalendarClock,
  LayoutDashboard,
  RefreshCw,
} from "lucide-react";
import { AppError } from "@/lib/api-response";
import { requireSession } from "@/lib/auth/session";
import { appDb } from "@/lib/db";
import {
  fsrsCards,
  studyItems,
  studyPlansDaily,
  subjects,
  users,
  type AllocationItem,
  type PomodoroBlock,
} from "@/lib/db/schema";
import {
  buildSchedulerInputsFromRecords,
  computeDailySchedule,
  getVietnamDateString,
  type DailyScheduleResult,
  type RecoveryMode,
} from "@/lib/fsrs/scheduler";
import { BacklogRecoveryBanner } from "@/components/planner/backlog-recovery-banner";
import { CountdownCard } from "@/components/planner/countdown-card";
import { PomodoroActionList } from "@/components/planner/pomodoro-action-list";
import { EmptyState } from "@/components/shared/empty-state";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

export const dynamic = "force-dynamic";

interface LoadedDashboardData {
  hasSubjects: boolean;
  schedule: DailyScheduleResult | null;
  totalCompletedMins: number;
}

function DashboardSkeleton() {
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
        {[1, 2, 3].map((i) => (
          <Card key={i}>
            <CardHeader className="space-y-2">
              <Skeleton className="h-4 w-20" />
              <Skeleton className="h-5 w-44" />
            </CardHeader>
            <CardContent className="space-y-4">
              <Skeleton className="h-16 w-full" />
              <Skeleton className="h-2 w-full" />
              <Skeleton className="h-4 w-32" />
            </CardContent>
          </Card>
        ))}
      </div>
      <Card>
        <CardHeader className="space-y-2">
          <Skeleton className="h-6 w-64" />
          <Skeleton className="h-16 w-full" />
        </CardHeader>
        <CardContent className="space-y-3">
          <Skeleton className="h-14 w-full" />
          <Skeleton className="h-14 w-full" />
        </CardContent>
      </Card>
    </div>
  );
}

async function loadDashboardData(userId: string): Promise<LoadedDashboardData> {
  const now = new Date();
  const planDate = getVietnamDateString(now);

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
          taxonomyTag: studyItems.taxonomyTag,
        })
        .from(studyItems)
        .where(
          and(eq(studyItems.userId, userId), eq(studyItems.isVerified, true))
        ),
      appDb
        .select({
          studyItemId: fsrsCards.studyItemId,
          state: fsrsCards.state,
          due: fsrsCards.due,
        })
        .from(fsrsCards)
        .where(eq(fsrsCards.userId, userId)),
      appDb
        .select()
        .from(studyPlansDaily)
        .where(
          and(
            eq(studyPlansDaily.userId, userId),
            eq(studyPlansDaily.planDate, planDate)
          )
        )
        .limit(1),
    ]);

  if (subjectRows.length === 0) {
    return {
      hasSubjects: false,
      schedule: null,
      totalCompletedMins: 0,
    };
  }

  const user = userRows[0];
  const existingPlan = existingPlanRows[0];
  const previousBlocksBySubject = new Map<string, PomodoroBlock[]>();
  if (existingPlan && Array.isArray(existingPlan.allocationsJson)) {
    for (const alloc of existingPlan.allocationsJson) {
      if (alloc?.subject_id && Array.isArray(alloc.pomodoro_blocks)) {
        previousBlocksBySubject.set(alloc.subject_id, alloc.pomodoro_blocks);
      }
    }
  }

  const activeRecoveryMode: RecoveryMode =
    existingPlan?.recoveryMode ?? "none";
  const dailyBudgetMins =
    existingPlan?.dailyBudgetMins && activeRecoveryMode === "increase_budget"
      ? existingPlan.dailyBudgetMins
      : (user?.dailyBudgetMins ?? 240);

  const schedulerInputs = buildSchedulerInputsFromRecords(
    subjectRows,
    itemRows,
    cardRows,
    now
  );

  const schedule = computeDailySchedule(schedulerInputs, dailyBudgetMins, {
    planDate,
    recoveryMode: activeRecoveryMode,
    previousBlocksBySubject,
  });

  const totalCompletedMins = schedule.allocations.reduce(
    (sum, item) => sum + item.completed_mins,
    0
  );
  const clampedOverloadRatio = Math.min(99.999, schedule.overloadRatio).toFixed(
    3
  );
  const planId = existingPlan?.id ?? crypto.randomUUID();

  await appDb
    .insert(studyPlansDaily)
    .values({
      id: planId,
      userId,
      planDate,
      dailyBudgetMins: schedule.dailyBudgetMins,
      overloadRatio: clampedOverloadRatio,
      recoveryMode: schedule.recoveryMode,
      allocationsJson: schedule.allocations as AllocationItem[],
      completedMins: totalCompletedMins,
    })
    .onDuplicateKeyUpdate({
      set: {
        dailyBudgetMins: schedule.dailyBudgetMins,
        overloadRatio: clampedOverloadRatio,
        recoveryMode: schedule.recoveryMode,
        allocationsJson: schedule.allocations as AllocationItem[],
        completedMins: totalCompletedMins,
        updatedAt: now,
      },
    });

  return {
    hasSubjects: true,
    schedule,
    totalCompletedMins,
  };
}

async function DashboardContent({ userId }: { userId: string }) {
  let data: LoadedDashboardData | null = null;
  let loadFailed = false;

  try {
    data = await loadDashboardData(userId);
  } catch (error) {
    console.error("[DASHBOARD_LOAD_ERROR]", error);
    loadFailed = true;
  }

  if (loadFailed || !data) {
    return (
      <Alert variant="danger" className="space-y-3">
        <div className="flex items-start gap-3">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" />
          <div className="min-w-0 flex-1 space-y-1">
            <AlertTitle>Không thể tải kế hoạch học hôm nay</AlertTitle>
            <AlertDescription>
              Hệ thống không kết nối được cơ sở dữ liệu MySQL hoặc gặp lỗi khi
              tính lịch học động. Vui lòng thử tải lại trang.
            </AlertDescription>
          </div>
        </div>
        <div>
          <Link
            href="/dashboard"
            className="inline-flex h-9 items-center gap-2 rounded-md border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-surface-muted)]"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Thử lại
          </Link>
        </div>
      </Alert>
    );
  }

  if (!data.hasSubjects || !data.schedule) {
    return (
      <EmptyState
        title="Chưa có môn học nào"
        description="Hãy thêm môn học đầu tiên kèm ngày thi để hệ thống tính toán đếm ngược, phân bổ phiên Pomodoro và tự động nâng ngưỡng ghi nhớ FSRS."
        icon={<BookOpen className="h-6 w-6" />}
        actionLabel="Thêm môn học đầu tiên"
        actionHref="/subjects"
      />
    );
  }

  const { schedule, totalCompletedMins } = data;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--text-secondary)]">
        <Badge variant="outline" className="gap-1.5 font-mono tabular-nums">
          <CalendarClock className="h-3.5 w-3.5" />
          Ngày học: {schedule.planDate}
        </Badge>
        <Badge variant="secondary" className="font-mono tabular-nums">
          Quỹ học: {schedule.dailyBudgetMins} phút/ngày
        </Badge>
        <Badge
          variant={schedule.overloadRatio > 1.0 ? "danger" : "success"}
          className="font-mono tabular-nums"
        >
          Áp lực: {schedule.overloadRatio.toFixed(2)}x
        </Badge>
      </div>

      <BacklogRecoveryBanner
        overloadRatio={schedule.overloadRatio}
        recoveryMode={schedule.recoveryMode}
        recoveryOptions={schedule.recoveryOptions}
        dailyBudgetMins={schedule.dailyBudgetMins}
      />

      <section aria-label="Đếm ngược kỳ thi theo môn học">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {schedule.allocations.map((alloc) => (
            <CountdownCard key={alloc.subject_id} subject={alloc} />
          ))}
        </div>
      </section>

      <section aria-label="Danh sách phiên Pomodoro hôm nay">
        <PomodoroActionList
          allocations={schedule.allocations}
          dailyBudgetMins={schedule.dailyBudgetMins}
          totalCompletedMins={totalCompletedMins}
        />
      </section>
    </div>
  );
}

export default async function DashboardPage() {
  let userId = "";
  let userName = "";

  try {
    const session = await requireSession();
    userId = session.user.id;
    userName = session.user.name;
  } catch (error) {
    if (error instanceof AppError && error.code === "UNAUTHORIZED") {
      redirect("/login");
    }
    throw error;
  }

  return (
    <div className="mx-auto w-full max-w-7xl space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0 space-y-1">
          <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight text-[var(--text-primary)]">
            <LayoutDashboard className="h-6 w-6 shrink-0 text-[var(--brand-primary)]" />
            <span>Dashboard Ôn thi &amp; Lịch Pomodoro</span>
          </h1>
          <p className="text-sm text-[var(--text-secondary)]">
            Xin chào {userName}. Theo dõi đếm ngược ngày thi, cân bằng tải và
            lịch FSRS hàng ngày.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/subjects"
            className="inline-flex h-9 items-center justify-center rounded-md border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 text-sm font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-surface-muted)]"
          >
            Quản lý môn học
          </Link>
          <Link
            href="/settings"
            className="inline-flex h-9 items-center justify-center rounded-md bg-[var(--brand-primary)] px-3 text-sm font-medium text-white transition-colors hover:bg-[var(--brand-primary-hover)]"
          >
            Điều chỉnh quỹ phút
          </Link>
        </div>
      </header>

      <Suspense fallback={<DashboardSkeleton />}>
        <DashboardContent userId={userId} />
      </Suspense>
    </div>
  );
}
