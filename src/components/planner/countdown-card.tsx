"use client";

import Link from "next/link";
import { ArrowUpRight, CalendarClock, Flame, Sparkles } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { cn } from "@/lib/utils";

export interface CountdownCardSubject {
  subject_id: string;
  subject_name: string;
  code?: string | null;
  color: string;
  exam_date?: string | null;
  days_left: number;
  effective_days: number;
  target_retention: number;
  allocated_mins: number;
  completed_mins: number;
  mastery_score: number;
  due_cards_count?: number;
  pending_units?: number;
  is_core_80_20?: boolean;
}

export interface CountdownCardProps {
  subject: CountdownCardSubject;
  indexLabel?: string;
  isActive?: boolean;
  onSelect?: () => void;
  className?: string;
}

export function CountdownCard({
  subject,
  indexLabel,
  isActive = true,
  onSelect,
  className,
}: CountdownCardProps) {
  const masteryPct = Math.round(
    Math.min(100, Math.max(0, subject.mastery_score * 100))
  );
  const retentionPct = Math.round(subject.target_retention * 100);
  const isUrgent = subject.days_left <= 14;
  const allocatedSafe = Math.max(0, subject.allocated_mins);
  const completedSafe = Math.max(0, subject.completed_mins);
  const accentColor = subject.color || "#2563EB";
  const quizHref = `/quiz?subject_id=${encodeURIComponent(subject.subject_id)}`;

  return (
    <div
      className={cn(
        "relative overflow-hidden rounded-[24px] border bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-[var(--shadow-bento-card)] transition-[border-color,box-shadow,background-color] duration-200",
        isActive
          ? "border-[var(--border-focus)]/40 shadow-[var(--shadow-bento-float)]"
          : "border-[var(--border-default)] hover:border-[var(--border-focus)]/30",
        className
      )}
    >
      <div
        className="flex w-full items-center justify-between gap-2.5 px-4 py-3.5 md:px-5"
        onClick={onSelect}
        role={onSelect ? "button" : undefined}
        tabIndex={onSelect ? 0 : undefined}
        onKeyDown={
          onSelect
            ? (e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  onSelect();
                }
              }
            : undefined
        }
        aria-expanded={onSelect ? isActive : undefined}
      >
        <div className="flex min-w-0 flex-1 items-center gap-2.5">
          {indexLabel && (
            <span
              className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full font-mono text-xs font-bold text-white tabular-nums"
              style={{ backgroundColor: accentColor }}
            >
              {indexLabel}
            </span>
          )}
          {!indexLabel && (
            <span
              className="h-3 w-3 shrink-0 rounded-full"
              style={{ backgroundColor: accentColor }}
            />
          )}

          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <h3 className="truncate text-sm font-semibold text-[var(--text-primary)]">
                {subject.subject_name}
              </h3>
              {subject.code && (
                <span className="rounded-full bg-[var(--bg-surface-muted)] px-2 py-0.5 font-mono text-[11px] font-medium text-[var(--text-secondary)]">
                  {subject.code}
                </span>
              )}
            </div>
            {!isActive && (
              <p className="mt-0.5 font-mono text-xs text-[var(--text-secondary)] tabular-nums">
                Còn {subject.days_left} ngày • Thành thạo {masteryPct}%
              </p>
            )}
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <Badge
            variant={isUrgent ? "warning" : "secondary"}
            className="font-mono tabular-nums"
          >
            R {retentionPct}%
          </Badge>

          <Link
            href={quizHref}
            prefetch={false}
            onClick={(e) => e.stopPropagation()}
            aria-label={`Ôn tập ${subject.subject_name}`}
            title={`Ôn tập ${subject.subject_name}`}
            className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-[var(--bg-surface-muted)] text-[var(--text-primary)] transition-[background-color,color,transform] duration-150 hover:bg-[var(--brand-primary)] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)]"
          >
            <ArrowUpRight className="h-4 w-4" />
          </Link>
        </div>
      </div>

      {isActive && (
        <div className="space-y-3.5 px-4 pb-4 md:px-5 md:pb-5">
          {subject.is_core_80_20 && (
            <Badge variant="warning" className="gap-1">
              <Sparkles className="h-3 w-3" />
              Chế độ cốt lõi 80/20
            </Badge>
          )}

          <div className="flex items-center justify-between gap-3 rounded-[18px] bg-[var(--bg-surface-muted)] px-3.5 py-3">
            <div className="flex items-center gap-2.5">
              <span
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--bg-surface)] text-[var(--brand-primary)]"
                aria-hidden="true"
              >
                <CalendarClock className="h-4 w-4" />
              </span>
              <div>
                <p className="text-[11px] font-medium text-[var(--text-secondary)]">
                  Đếm ngược kỳ thi
                </p>
                <p className="font-mono text-2xl font-bold leading-tight text-[var(--text-primary)] tabular-nums">
                  {subject.days_left} ngày
                </p>
              </div>
            </div>

            <div className="text-right text-xs text-[var(--text-secondary)]">
              <p className="font-mono font-medium tabular-nums">
                Hiệu dụng: {subject.effective_days}d
              </p>
              {subject.exam_date && (
                <p className="mt-0.5 font-mono text-[11px] text-[var(--text-muted)] tabular-nums">
                  {subject.exam_date}
                </p>
              )}
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="text-[var(--text-secondary)]">Độ thành thạo</span>
              <span className="font-mono font-semibold text-[var(--text-primary)] tabular-nums">
                {masteryPct}%
              </span>
            </div>
            <Progress value={masteryPct} max={100} />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 rounded-[16px] bg-[var(--bg-surface-muted)]/70 px-3 py-2 text-xs">
            <span className="inline-flex items-center gap-1.5 font-mono text-[var(--text-secondary)] tabular-nums">
              <Flame className="h-3.5 w-3.5 text-[var(--brand-accent)]" />
              {completedSafe}/{allocatedSafe} phút hôm nay
            </span>
            <Link
              href={quizHref}
              prefetch={false}
              className="font-medium text-[var(--brand-primary)] hover:underline"
            >
              {subject.due_cards_count ?? 0} thẻ đến hạn
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
