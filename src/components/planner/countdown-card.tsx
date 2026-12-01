"use client";

import Link from "next/link";
import { CalendarClock, Flame, Sparkles } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";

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
}

export function CountdownCard({ subject }: CountdownCardProps) {
  const masteryPct = Math.round(
    Math.min(100, Math.max(0, subject.mastery_score * 100))
  );
  const retentionPct = Math.round(subject.target_retention * 100);
  const isUrgent = subject.days_left <= 14;
  const allocatedSafe = Math.max(0, subject.allocated_mins);
  const completedSafe = Math.max(0, subject.completed_mins);

  return (
    <Card className="overflow-hidden">
      <div
        className="h-1.5 w-full"
        style={{ backgroundColor: subject.color || "#2563EB" }}
      />
      <CardHeader className="pb-3">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              {subject.code && (
                <span className="rounded bg-[var(--bg-surface-muted)] px-1.5 py-0.5 font-mono text-xs font-medium text-[var(--text-secondary)]">
                  {subject.code}
                </span>
              )}
              {subject.is_core_80_20 && (
                <Badge variant="warning" className="gap-1">
                  <Sparkles className="h-3 w-3" />
                  Cốt lõi 80/20
                </Badge>
              )}
            </div>
            <CardTitle className="truncate text-base">
              {subject.subject_name}
            </CardTitle>
          </div>

          <Badge variant={isUrgent ? "info" : "secondary"} className="shrink-0">
            FSRS {retentionPct}%
          </Badge>
        </div>
      </CardHeader>

      <CardContent className="space-y-4">
        <div className="flex items-baseline justify-between gap-3 rounded-md bg-[var(--bg-surface-muted)] px-3 py-2.5">
          <div className="flex items-center gap-2">
            <CalendarClock className="h-5 w-5 shrink-0 text-[var(--brand-primary)]" />
            <div>
              <p className="text-xs text-[var(--text-secondary)]">
                Đếm ngược kỳ thi
              </p>
              <p className="font-mono text-2xl font-bold leading-tight text-[var(--text-primary)] tabular-nums sm:text-3xl">
                {subject.days_left} ngày
              </p>
            </div>
          </div>

          <div className="text-right text-xs text-[var(--text-secondary)]">
            <p className="font-mono tabular-nums">
              Hiệu dụng: {subject.effective_days}d
            </p>
            {subject.exam_date && (
              <p className="mt-0.5 font-mono text-[var(--text-muted)] tabular-nums">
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

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-default)] pt-3 text-xs text-[var(--text-secondary)]">
          <span className="inline-flex items-center gap-1.5 font-mono tabular-nums">
            <Flame className="h-3.5 w-3.5 text-[var(--brand-secondary)]" />
            {completedSafe}/{allocatedSafe} phút hôm nay
          </span>
          <Link
            href="/quiz"
            className="font-medium text-[var(--brand-primary)] hover:underline"
          >
            {subject.due_cards_count ?? 0} thẻ đến hạn
          </Link>
        </div>
      </CardContent>
    </Card>
  );
}
