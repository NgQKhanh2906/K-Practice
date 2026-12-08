"use client";

import * as React from "react";
import Image from "next/image";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowUpRight,
  BarChart3,
  BookOpen,
  CalendarClock,
  CheckCircle2,
  Clock,
  Database,
  FileText,
  Flame,
  Layers,
  ShieldAlert,
  Shuffle,
} from "lucide-react";
import {
  BacklogRecoveryBanner,
  type RecoveryModeValue,
  type RecoveryOptionItem,
} from "@/components/planner/backlog-recovery-banner";
import { CountdownCard } from "@/components/planner/countdown-card";
import {
  PomodoroActionList,
  type PomodoroBlockItem,
} from "@/components/planner/pomodoro-action-list";
import { Badge } from "@/components/ui/badge";
import { InfoTooltip } from "@/components/ui/info-tooltip";
import { cn } from "@/lib/utils";

export interface DashboardAllocationProp {
  subject_id: string;
  subject_name: string;
  color: string;
  code: string | null;
  exam_date: string | null;
  days_left: number;
  effective_days: number;
  target_retention: number;
  allocated_mins: number;
  completed_mins: number;
  mastery_score: number;
  due_cards_count: number;
  pending_units: number;
  is_core_80_20?: boolean;
  pomodoro_blocks: PomodoroBlockItem[];
}

export interface DashboardScheduleProp {
  planDate: string;
  dailyBudgetMins: number;
  overloadRatio: number;
  recoveryMode: RecoveryModeValue;
  recoveryOptions: RecoveryOptionItem[];
  allocations: DashboardAllocationProp[];
}

export interface DashboardDailyActivityPoint {
  date: string;
  label: string;
  count: number;
}

export interface DashboardWeakTopicProp {
  subject_id: string;
  subject_name: string;
  subject_color: string;
  topic_tag: string;
  total_cards: number;
  weak_cards_count: number;
  leech_count: number;
  due_count: number;
  total_lapses: number;
}

export interface DashboardAnalyticsProp {
  study_streak_days: number;
  reviews_today: number;
  reviews_last_7_days: DashboardDailyActivityPoint[];
  fsrs_distribution: {
    new: number;
    learning: number;
    review: number;
    relearning: number;
  };
  due_now_count: number;
  leech_count: number;
  pending_verify_count: number;
  weak_topics: DashboardWeakTopicProp[];
  totals: {
    subjects: number;
    study_items: number;
    verified_items: number;
    mcq_items: number;
    essay_items: number;
    sql_items: number;
    fsrs_cards: number;
    total_reviews: number;
    completed_exams: number;
  };
}

export interface DashboardTaxonomyStatProp {
  id: string;
  code: string;
  name: string;
  slug: string;
  count: number;
}

export interface BentoDashboardClientProps {
  userName: string;
  schedule: DashboardScheduleProp;
  totalCompletedMins: number;
  analytics: DashboardAnalyticsProp;
  sqlTaxonomies: DashboardTaxonomyStatProp[];
}

const WEEKDAY_NAMES_VI = [
  "Chủ Nhật",
  "Thứ Hai",
  "Thứ Ba",
  "Thứ Tư",
  "Thứ Năm",
  "Thứ Sáu",
  "Thứ Bảy",
] as const;

function formatVietnamPlanDateLabel(planDate: string): string {
  const parts = planDate.split("-").map(Number);
  if (parts.length !== 3 || parts.some((n) => Number.isNaN(n))) {
    return planDate;
  }
  const [year, month, day] = parts;
  const utcDate = new Date(Date.UTC(year, month - 1, day));
  const weekday = WEEKDAY_NAMES_VI[utcDate.getUTCDay()] ?? "";
  return `${weekday}, ${String(day).padStart(2, "0")}/${String(month).padStart(2, "0")}/${year}`;
}

export function BentoDashboardClient({
  userName,
  schedule,
  totalCompletedMins,
  analytics,
  sqlTaxonomies,
}: BentoDashboardClientProps) {
  const [liveCompletedState, setLiveCompletedState] = React.useState<{
    serverTotal: number;
    value: number;
  }>({
    serverTotal: totalCompletedMins,
    value: totalCompletedMins,
  });

  const liveCompletedMins =
    liveCompletedState.serverTotal === totalCompletedMins
      ? liveCompletedState.value
      : totalCompletedMins;

  const handleCompletedMinsChange = React.useCallback(
    (nextMins: number) => {
      setLiveCompletedState((prev) => {
        if (prev.serverTotal === totalCompletedMins && prev.value === nextMins) {
          return prev;
        }
        return { serverTotal: totalCompletedMins, value: nextMins };
      });
    },
    [totalCompletedMins]
  );

  const sortedAllocations = React.useMemo(() => {
    return [...schedule.allocations].sort((a, b) => {
      if (a.days_left !== b.days_left) {
        return a.days_left - b.days_left;
      }
      return b.allocated_mins - a.allocated_mins;
    });
  }, [schedule.allocations]);

  const [focusedSubjectId, setFocusedSubjectId] = React.useState<string>(() => {
    return sortedAllocations[0]?.subject_id ?? "";
  });

  const activeSubjectId = sortedAllocations.some(
    (item) => item.subject_id === focusedSubjectId
  )
    ? focusedSubjectId
    : (sortedAllocations[0]?.subject_id ?? "");

  const budgetSafe = Math.max(1, schedule.dailyBudgetMins);
  const progressPct = Math.min(
    100,
    Math.round((liveCompletedMins / budgetSafe) * 100)
  );
  const isOverloaded = schedule.overloadRatio > 1.0;

  const maxDailyReviews = Math.max(
    1,
    ...analytics.reviews_last_7_days.map((day) => day.count)
  );

  const fsrsStates = [
    {
      key: "new",
      label: "Mới",
      value: analytics.fsrs_distribution.new,
      tone: "bg-[var(--status-info-bg)] text-[var(--status-info)]",
    },
    {
      key: "learning",
      label: "Đang học",
      value: analytics.fsrs_distribution.learning,
      tone: "bg-[var(--status-warning-bg)] text-[var(--status-warning)]",
    },
    {
      key: "review",
      label: "Ôn tập",
      value: analytics.fsrs_distribution.review,
      tone: "bg-[var(--status-success-bg)] text-[var(--status-success)]",
    },
    {
      key: "relearning",
      label: "Học lại",
      value: analytics.fsrs_distribution.relearning,
      tone: "bg-[var(--status-danger-bg)] text-[var(--status-danger)]",
    },
  ] as const;

  const quickLaunchLinks = [
    {
      href: "/quiz",
      label: "Ôn trắc nghiệm",
      icon: Layers,
    },
    {
      href: "/cbt",
      label: "Phòng thi Trộn chương",
      icon: Shuffle,
    },
    {
      href: "/sql-lab",
      label: "SQL Lab",
      icon: Database,
    },
    {
      href: "/essay",
      label: "Luyện Tự luận",
      icon: FileText,
    },
  ] as const;

  const scrollToRecoveryBanner = () => {
    const el = document.getElementById("backlog-recovery-banner");
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  };

  return (
    <div className="grid grid-cols-1 gap-4 md:gap-5 xl:grid-cols-12">
      {/* Left 8 Columns */}
      <div className="flex min-w-0 flex-col gap-4 md:gap-5 xl:col-span-8">
        {/* a) Susun-Susun Valley Focus Hero Bento Card */}
        <section
          aria-label="Tổng quan phiên học hôm nay"
          className="relative overflow-hidden rounded-[28px] bg-gradient-to-br from-[var(--bg-editorial)] to-[var(--bg-editorial-deep)] p-5 text-[#F4FAFB] shadow-[var(--shadow-bento-float)] md:p-6"
        >
          <Image
            src="/images/nature/dashboard-hill-banner.png"
            alt=""
            aria-hidden="true"
            fill
            sizes="(max-width: 1280px) 100vw, 860px"
            className="pointer-events-none object-cover object-right opacity-85"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#13424E]/95 via-[#185260]/80 to-[#13424E]/35"
          />

          <div className="relative z-10 flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full bg-white/15 px-3.5 py-1 font-mono text-xs font-medium text-[#E4F7FA] tabular-nums">
                <CalendarClock className="h-3.5 w-3.5 shrink-0 text-[#88D46B]" />
                {formatVietnamPlanDateLabel(schedule.planDate)}
              </span>

              <span className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full bg-[#FEF6D8]/25 px-3.5 py-1 font-mono text-xs font-semibold text-[#FDE68A] tabular-nums">
                <Flame className="h-3.5 w-3.5 shrink-0 text-[#F4CF47]" />
                {analytics.study_streak_days} ngày liên tiếp
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full bg-white/15 px-3.5 py-1 font-mono text-xs font-medium text-white tabular-nums">
                {liveCompletedMins}/{schedule.dailyBudgetMins} phút ({progressPct}
                %)
              </span>

              <span
                className={cn(
                  "inline-flex items-center gap-1 whitespace-nowrap rounded-full px-3.5 py-1 font-mono text-xs font-semibold tabular-nums",
                  isOverloaded
                    ? "bg-[#FEE2E2] text-[#991B1B]"
                    : "bg-[#E7F5DF] text-[#166534]"
                )}
              >
                Áp lực {schedule.overloadRatio.toFixed(2)}x
              </span>
              <InfoTooltip
                title="Chỉ số áp lực ôn tập"
                content="Tỷ lệ giữa tổng thời lượng cần ôn hôm nay và quỹ thời gian bạn cài đặt. Trên 1.00x nghĩa là đang tồn đọng bài; các phiên học được chia theo thuật toán Largest Remainder."
                iconClassName="border-white/25 bg-white/15 text-white hover:bg-white/25 hover:text-white"
              />
            </div>
          </div>

          <div className="relative z-10 mt-5 flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
            <div className="min-w-0 space-y-1.5">
              <h1 className="text-2xl font-bold tracking-tight text-white md:text-[26px]">
                Xin chào {userName}, giữ nhịp ôn tập hôm nay
              </h1>
              <p className="max-w-2xl text-sm leading-relaxed text-[#D8EFF3]">
                Hiện có{" "}
                <span className="font-mono font-semibold text-white tabular-nums">
                  {analytics.due_now_count}
                </span>{" "}
                câu đến hạn ôn tập và{" "}
                <span className="font-mono font-semibold text-white tabular-nums">
                  {analytics.reviews_today}
                </span>{" "}
                lượt ôn đã hoàn thành trong ngày.
              </p>
            </div>

            {isOverloaded && (
              <button
                type="button"
                onClick={scrollToRecoveryBanner}
                className="inline-flex shrink-0 items-center gap-2 self-start rounded-full bg-[#FEF3C7] px-4 py-2 text-xs font-semibold text-[#92400E] shadow-sm transition-[background-color,transform] duration-150 hover:bg-[#FDE68A] active:scale-[0.98] md:self-auto"
              >
                <AlertTriangle className="h-3.5 w-3.5" />
                <span>Xử lý quá tải ({schedule.overloadRatio.toFixed(2)}x)</span>
              </button>
            )}
          </div>

          {/* Progress Bar inside Hero */}
          <div className="relative z-10 mt-4 space-y-1.5">
            <div className="h-2.5 w-full overflow-hidden rounded-full bg-white/20">
              <div
                className="h-full rounded-full bg-gradient-to-r from-[#88D46B] to-[#63D2C6] transition-[width] duration-300"
                style={{ width: `${progressPct}%` }}
              />
            </div>
          </div>

          {/* 4 Quick-Launch Pill Links */}
          <div className="relative z-10 mt-5 flex flex-wrap items-center gap-2">
            {quickLaunchLinks.map((item) => {
              const Icon = item.icon;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  prefetch={false}
                  className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/15 px-4 py-2 text-xs font-semibold text-white transition-[background-color,border-color,transform] duration-150 hover:border-white/35 hover:bg-white/25 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#88D46B]"
                >
                  <Icon className="h-3.5 w-3.5 text-[#A8DF76]" />
                  <span>{item.label}</span>
                  <ArrowUpRight className="h-3.5 w-3.5 opacity-80" />
                </Link>
              );
            })}
          </div>
        </section>

        {/* Backlog Recovery Banner if overloadRatio > 1 or recovery active */}
        <BacklogRecoveryBanner
          overloadRatio={schedule.overloadRatio}
          recoveryMode={schedule.recoveryMode}
          recoveryOptions={schedule.recoveryOptions}
          dailyBudgetMins={schedule.dailyBudgetMins}
        />

        {/* b) Interactive Pomodoro Focus Studio Card */}
        <PomodoroActionList
          allocations={schedule.allocations}
          dailyBudgetMins={schedule.dailyBudgetMins}
          totalCompletedMins={totalCompletedMins}
          onCompletedMinsChange={handleCompletedMinsChange}
        />

        {/* c) 7-Day Activity & FSRS Readiness Card */}
        <section
          aria-label="Hoạt động 7 ngày và trạng thái FSRS"
          className="rounded-[24px] border border-[var(--border-default)] bg-[var(--bg-surface)] p-5 shadow-[var(--shadow-bento-card)] md:p-6"
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <span className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-[var(--bg-surface-muted)] text-[var(--brand-primary)]">
                  <BarChart3 className="h-4 w-4" />
                </span>
                <div className="flex items-center gap-1.5">
                  <h2 className="text-lg font-semibold tracking-tight text-[var(--text-primary)]">
                    Nhịp ôn tập 7 ngày &amp; Tiến độ ghi nhớ
                  </h2>
                  <InfoTooltip
                    title="Mô hình trí nhớ ngắt quãng FSRS"
                    content="Phân loại trạng thái ghi nhớ theo thuật toán FSRS: Mới (chưa ôn), Đang học (còn mới), Ôn tập (đã vào nhịp dài ngày), Học lại (vừa trả lời nhầm)."
                  />
                </div>
              </div>
              <p className="text-xs text-[var(--text-secondary)]">
                Tổng hợp số lượt ôn thẻ trong 7 ngày gần nhất theo múi giờ Việt
                Nam và phân bố trạng thái trí nhớ.
              </p>
            </div>

            <Link
              href="/quiz"
              className="inline-flex items-center gap-2 rounded-full bg-[var(--brand-primary)] px-4 py-2 text-xs font-semibold text-white shadow-[var(--shadow-brand-pill)] transition-[background-color,transform] duration-150 hover:bg-[var(--brand-primary-hover)] active:scale-[0.98]"
            >
              <Clock className="h-3.5 w-3.5" />
              <span className="font-mono tabular-nums">
                {analytics.due_now_count} thẻ đến hạn ngay
              </span>
              <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          {/* 7-Day Pure CSS/SVG Bar Chart */}
          <div className="mt-5 rounded-[20px] bg-[var(--bg-surface-muted)] p-4">
            <div className="grid grid-cols-7 items-end gap-2 sm:gap-3">
              {analytics.reviews_last_7_days.map((day, idx) => {
                const isToday =
                  idx === analytics.reviews_last_7_days.length - 1;
                const heightPct =
                  day.count > 0
                    ? Math.max(14, Math.round((day.count / maxDailyReviews) * 100))
                    : 6;
                return (
                  <div
                    key={day.date}
                    className="flex min-w-0 flex-col items-center gap-1.5"
                  >
                    <span className="font-mono text-[11px] font-semibold text-[var(--text-secondary)] tabular-nums">
                      {day.count}
                    </span>
                    <div className="flex h-24 w-full max-w-[36px] items-end justify-center rounded-full bg-[var(--bg-surface)]/80 p-1">
                      <div
                        className={cn(
                          "w-full rounded-full transition-[height,background-color] duration-300",
                          day.count === 0
                            ? "bg-[var(--border-default)]"
                            : isToday
                              ? "bg-[var(--brand-primary)]"
                              : "bg-[var(--brand-primary)]/45"
                        )}
                        style={{ height: `${heightPct}%` }}
                        title={`${day.label}: ${day.count} lượt ôn`}
                      />
                    </div>
                    <span
                      className={cn(
                        "font-mono text-[11px] tabular-nums",
                        isToday
                          ? "font-semibold text-[var(--brand-primary)]"
                          : "text-[var(--text-muted)]"
                      )}
                    >
                      {day.label}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* 4 FSRS State Pills */}
          <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            {fsrsStates.map((st) => (
              <div
                key={st.key}
                className={cn(
                  "flex items-center justify-between gap-2 rounded-full px-3.5 py-2",
                  st.tone
                )}
              >
                <span className="text-xs font-medium">{st.label}</span>
                <span className="font-mono text-sm font-bold tabular-nums">
                  {st.value}
                </span>
              </div>
            ))}
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--text-secondary)]">
            <span className="inline-flex items-center gap-1.5">
              <CheckCircle2 className="h-3.5 w-3.5 text-[var(--status-success)]" />
              Tổng ngân hàng đã duyệt:{" "}
              <strong className="font-mono text-[var(--text-primary)] tabular-nums">
                {analytics.totals.verified_items}
              </strong>{" "}
              mục học
            </span>
            <span className="font-mono tabular-nums">
              {analytics.totals.total_reviews} lượt ôn tích lũy •{" "}
              {analytics.totals.completed_exams} đề thi đã nộp
            </span>
          </div>
        </section>
      </div>

      {/* Right 4 Columns */}
      <aside className="flex min-w-0 flex-col gap-4 md:gap-5 xl:col-span-4">
        {/* a) Stacked Overlapping Exam Deck (01, 02, 03, ...) */}
        <section
          aria-label="Bộ thẻ đếm ngược kỳ thi"
          className="rounded-[24px] border border-[var(--border-default)] bg-[var(--bg-surface)] p-5 shadow-[var(--shadow-bento-card)]"
        >
          <div className="mb-4 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-[var(--bg-surface-muted)] text-[var(--brand-primary)]">
                <BookOpen className="h-4 w-4" />
              </span>
              <div>
                <h2 className="text-base font-semibold tracking-tight text-[var(--text-primary)]">
                  Bộ đếm ngược kỳ thi
                </h2>
                <p className="text-[11px] text-[var(--text-secondary)]">
                  Chạm từng thẻ để xem nhanh chi tiết và mục tiêu ghi nhớ
                </p>
              </div>
            </div>

            <Link
              href="/subjects"
              className="rounded-full bg-[var(--bg-surface-muted)] px-3 py-1 text-xs font-medium text-[var(--text-primary)] transition-[background-color] duration-150 hover:bg-[var(--border-default)]"
            >
              {sortedAllocations.length} môn
            </Link>
          </div>

          <div className="flex flex-col">
            {sortedAllocations.map((alloc, idx) => {
              const isSelected = alloc.subject_id === activeSubjectId;
              const indexLabel = String(idx + 1).padStart(2, "0");

              return (
                <div
                  key={alloc.subject_id}
                  className={cn(
                    "relative transition-[margin,transform] duration-200",
                    idx > 0 ? (isSelected ? "mt-2" : "-mt-2.5 pt-1") : ""
                  )}
                  style={{ zIndex: isSelected ? 20 : idx + 1 }}
                >
                  <CountdownCard
                    subject={alloc}
                    indexLabel={indexLabel}
                    isActive={isSelected}
                    onSelect={() => setFocusedSubjectId(alloc.subject_id)}
                  />
                </div>
              );
            })}
          </div>
        </section>

        {/* b) Weak Topics & SQL Taxonomy Pill Matrix */}
        <section
          aria-label="Chủ đề yếu và ma trận SQL Taxonomy"
          className="rounded-[24px] border border-[var(--border-default)] bg-[var(--bg-surface)] p-5 shadow-[var(--shadow-bento-card)]"
        >
          <div className="space-y-1">
            <h2 className="text-base font-semibold tracking-tight text-[var(--text-primary)]">
              Điểm yếu &amp; Nhóm SQL trọng tâm
            </h2>
            <p className="text-xs text-[var(--text-secondary)]">
              Chạm 1 lần để nhảy thẳng vào chủ đề cần củng cố hoặc bài tập SQL.
            </p>
          </div>

          <div className="mt-4 space-y-4">
            {/* Weak topics */}
            <div className="space-y-2">
              <p className="text-[11px] font-semibold tracking-wide text-[var(--text-muted)] uppercase">
                Chủ đề hay quên
              </p>
              {analytics.weak_topics.length === 0 ? (
                <div className="flex items-center gap-3 rounded-[18px] bg-[var(--bg-surface-meadow)]/75 p-3">
                  <div className="relative h-14 w-16 shrink-0 overflow-hidden rounded-[14px] border border-[var(--border-default)] bg-[var(--bg-surface)]">
                    <Image
                      src="/images/nature/empty-verify-sprout.png"
                      alt="Chồi non khỏe mạnh trong khu vườn học tập"
                      fill
                      sizes="64px"
                      className="object-cover"
                    />
                  </div>
                  <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
                    Chưa phát sinh thẻ quên nhiều. Hãy tiếp tục duy trì nhịp ôn
                    tập đều đặn mỗi ngày.
                  </p>
                </div>
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  {analytics.weak_topics.slice(0, 6).map((topic) => (
                    <Link
                      key={`${topic.subject_id}-${topic.topic_tag}`}
                      href={`/quiz?subject_id=${encodeURIComponent(topic.subject_id)}`}
                      prefetch={false}
                      className="inline-flex max-w-full items-center gap-1.5 rounded-full bg-[var(--bg-surface-muted)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] transition-[background-color,transform] duration-150 hover:bg-[var(--border-default)] active:scale-[0.98]"
                    >
                      <span
                        className="h-2 w-2 shrink-0 rounded-full"
                        style={{ backgroundColor: topic.subject_color }}
                      />
                      <span className="truncate max-w-[140px]">
                        {topic.topic_tag}
                      </span>
                      <span className="rounded-full bg-[var(--status-danger-bg)] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[var(--status-danger)] tabular-nums">
                        {topic.total_lapses > 0
                          ? `${topic.total_lapses}x`
                          : `${topic.weak_cards_count}`}
                      </span>
                    </Link>
                  ))}
                </div>
              )}
            </div>

            {/* Top SQL Taxonomies */}
            <div className="space-y-2 border-t border-[var(--border-default)] pt-3.5">
              <div className="flex items-center justify-between gap-2">
                <p className="text-[11px] font-semibold tracking-wide text-[var(--text-muted)] uppercase">
                  10 Nhóm SQL Lab
                </p>
                <Link
                  href="/sql-lab"
                  prefetch={false}
                  className="text-xs font-medium text-[var(--brand-primary)] hover:underline"
                >
                  Mở phòng lab
                </Link>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {sqlTaxonomies.slice(0, 6).map((tax) => (
                  <Link
                    key={tax.id}
                    href={`/sql-lab?taxonomy=${encodeURIComponent(tax.id)}`}
                    prefetch={false}
                    className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium transition-[opacity,transform] duration-150 hover:opacity-85 active:scale-[0.98]"
                    style={{
                      color: `var(--tax-${tax.slug}-text)`,
                      backgroundColor: `var(--tax-${tax.slug}-bg)`,
                    }}
                  >
                    <span className="font-mono font-semibold">{tax.code}</span>
                    <span className="truncate max-w-[140px]">{tax.name}</span>
                    {tax.count > 0 && (
                      <span className="font-mono text-[10px] opacity-80 tabular-nums">
                        ({tax.count})
                      </span>
                    )}
                  </Link>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* c) Fanned Quick-Cards Widget */}
        <section
          aria-label="Lối tắt nhanh hậu kiểm, tự luận và luyện đề"
          className="rounded-[24px] border border-[var(--border-default)] bg-[var(--bg-surface)] p-5 shadow-[var(--shadow-bento-card)]"
        >
          <div className="mb-3.5 flex items-center justify-between">
            <h2 className="text-base font-semibold tracking-tight text-[var(--text-primary)]">
              Lối tắt tác vụ
            </h2>
            <Badge variant="secondary">3 bước quan trọng</Badge>
          </div>

          <div className="space-y-2.5 sm:px-1">
            {/* Fanned Card 1: Verify */}
            <Link
              href="/verify"
              prefetch={false}
              className="group flex items-center justify-between gap-3 rounded-[20px] bg-[var(--bg-surface-muted)] p-3.5 shadow-sm transition-[background-color,transform,box-shadow] duration-150 hover:-translate-y-0.5 hover:shadow-[var(--shadow-bento-card)] sm:-rotate-[1deg]"
            >
              <div className="flex min-w-0 items-center gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[var(--bg-surface)] text-[var(--brand-primary)]">
                  <ShieldAlert className="h-4 w-4" />
                </span>
                <div className="min-w-0">
                  <p className="text-xs font-medium text-[var(--text-secondary)]">
                    Hậu kiểm câu hỏi AI
                  </p>
                  <p className="font-mono text-base font-bold text-[var(--text-primary)] tabular-nums">
                    {analytics.pending_verify_count} câu chờ duyệt
                  </p>
                </div>
              </div>
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--bg-surface)] text-[var(--text-primary)] transition-[background-color,color] duration-150 group-hover:bg-[var(--brand-primary)] group-hover:text-white">
                <ArrowUpRight className="h-4 w-4" />
              </span>
            </Link>

            {/* Fanned Card 2: Essay / Leech */}
            <Link
              href="/essay"
              prefetch={false}
              className="group flex items-center justify-between gap-3 rounded-[20px] bg-[var(--status-warning-bg)]/75 p-3.5 shadow-sm transition-[background-color,transform,box-shadow] duration-150 hover:-translate-y-0.5 hover:shadow-[var(--shadow-bento-card)] sm:rotate-[1deg]"
            >
              <div className="flex min-w-0 items-center gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[var(--bg-surface)] text-[var(--status-warning)]">
                  <Flame className="h-4 w-4" />
                </span>
                <div className="min-w-0">
                  <p className="text-xs font-medium text-[var(--text-secondary)]">
                    Câu hay sai &amp; Tự luận tài liệu
                  </p>
                  <p className="font-mono text-base font-bold text-[var(--text-primary)] tabular-nums">
                    {analytics.leech_count} câu cần ôn kỹ
                  </p>
                </div>
              </div>
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--bg-surface)] text-[var(--text-primary)] transition-[background-color,color] duration-150 group-hover:bg-[var(--brand-primary)] group-hover:text-white">
                <ArrowUpRight className="h-4 w-4" />
              </span>
            </Link>

            {/* Fanned Card 3: Quiz & CBT Bank */}
            <Link
              href="/quiz"
              prefetch={false}
              className="group flex items-center justify-between gap-3 rounded-[20px] bg-[var(--status-info-bg)]/75 p-3.5 shadow-sm transition-[background-color,transform,box-shadow] duration-150 hover:-translate-y-0.5 hover:shadow-[var(--shadow-bento-card)] sm:-rotate-[0.6deg]"
            >
              <div className="flex min-w-0 items-center gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[var(--bg-surface)] text-[var(--status-info)]">
                  <Layers className="h-4 w-4" />
                </span>
                <div className="min-w-0">
                  <p className="text-xs font-medium text-[var(--text-secondary)]">
                    Ngân hàng Trắc nghiệm &amp; CBT
                  </p>
                  <p className="font-mono text-base font-bold text-[var(--text-primary)] tabular-nums">
                    {analytics.totals.verified_items} câu sẵn sàng
                  </p>
                </div>
              </div>
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--bg-surface)] text-[var(--text-primary)] transition-[background-color,color] duration-150 group-hover:bg-[var(--brand-primary)] group-hover:text-white">
                <ArrowUpRight className="h-4 w-4" />
              </span>
            </Link>
          </div>
        </section>

        {/* d) Nature Meadow Study Companion Card */}
        <section
          aria-label="Không gian đồng hành thiên nhiên"
          className="relative overflow-hidden rounded-[24px] border border-[var(--border-default)] bg-[var(--bg-surface)] shadow-[var(--shadow-bento-card)]"
        >
          <div className="relative aspect-[16/9] w-full overflow-hidden bg-[var(--bg-surface-meadow)]">
            <Image
              src="/images/nature/empty-subjects-meadow.png"
              alt="Đồng cỏ xanh buổi sáng của K-Practice"
              fill
              sizes="(max-width: 1280px) 100vw, 400px"
              className="object-cover"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#FFFFFF] via-transparent to-transparent"
            />
          </div>
          <div className="space-y-2.5 px-5 pt-2 pb-5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                Nhịp học xanh cùng Kho tài liệu chung
              </h2>
              <Badge variant="success">Sẵn sàng</Badge>
            </div>
            <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
              Khám phá giáo trình chuẩn hóa, đề trắc nghiệm KaTeX và bài tập
              SQL Sandbox DBLab PTIT đã biên soạn sẵn.
            </p>
            <Link
              href="/materials"
              prefetch={false}
              className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[var(--bg-surface-muted)] px-4 text-xs font-semibold text-[var(--brand-primary)] transition-[background-color,color,transform] duration-150 hover:bg-[var(--brand-primary)] hover:text-white active:scale-[0.98]"
            >
              <span>Mở Kho tài liệu chung</span>
              <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </section>
      </aside>
    </div>
  );
}
