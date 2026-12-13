"use client";

import * as React from "react";
import Link from "next/link";
import {
  Award,
  Database,
  FileQuestion,
  RefreshCw,
  Settings,
  Trophy,
  Users,
} from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";

type BoardType = "quiz" | "sql";
type PeriodType = "this_week" | "last_week" | "all";

interface QuizLeaderboardEntry {
  rank: number;
  user_id: string;
  is_me: boolean;
  name: string;
  class_code: string | null;
  avg_score: number;
  attempt_count: number;
  total_correct: number;
  points: number;
}

interface SqlLeaderboardEntry {
  rank: number;
  user_id: string;
  is_me: boolean;
  name: string;
  class_code: string | null;
  ac_problems: number;
  ac_submissions: number;
  points: number;
}

interface LeaderboardPayload {
  board: BoardType;
  period: PeriodType;
  period_label: string;
  current_user_opt_in: boolean;
  current_user_class_code: string | null;
  my_rank: number | null;
  entries: Array<QuizLeaderboardEntry | SqlLeaderboardEntry>;
}

export default function LeaderboardPage() {
  const { toast } = useToast();
  const [board, setBoard] = React.useState<BoardType>("quiz");
  const [period, setPeriod] = React.useState<PeriodType>("this_week");
  const [data, setData] = React.useState<LeaderboardPayload | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [optingIn, setOptingIn] = React.useState(false);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);

  const fetchLeaderboardRequest = React.useCallback(
    async (signal?: AbortSignal) => {
      const res = await fetch(
        `/api/leaderboard?board=${board}&period=${period}`,
        { cache: "no-store", signal }
      );
      const json = (await res.json()) as {
        data?: LeaderboardPayload;
        error?: { message?: string };
      };
      if (!res.ok || !json.data) {
        throw new Error(json.error?.message ?? "Không thể tải bảng xếp hạng.");
      }
      return json.data;
    },
    [board, period]
  );

  const loadLeaderboard = React.useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const payload = await fetchLeaderboardRequest();
      setData(payload);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : "Lỗi kết nối máy chủ khi tải bảng xếp hạng."
      );
    } finally {
      setLoading(false);
    }
  }, [fetchLeaderboardRequest]);

  React.useEffect(() => {
    const controller = new AbortController();
    fetchLeaderboardRequest(controller.signal)
      .then((payload) => {
        if (controller.signal.aborted) return;
        setData(payload);
        setErrorMsg(null);
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return;
        if (err instanceof DOMException && err.name === "AbortError") return;
        setErrorMsg(
          err instanceof Error
            ? err.message
            : "Lỗi kết nối máy chủ khi tải bảng xếp hạng."
        );
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      });
    return () => {
      controller.abort();
    };
  }, [fetchLeaderboardRequest]);

  const handleSelectBoard = (nextBoard: BoardType) => {
    if (nextBoard === board) return;
    setLoading(true);
    setErrorMsg(null);
    setBoard(nextBoard);
  };

  const handleSelectPeriod = (nextPeriod: PeriodType) => {
    if (nextPeriod === period) return;
    setLoading(true);
    setErrorMsg(null);
    setPeriod(nextPeriod);
  };

  const handleQuickOptIn = async () => {
    setOptingIn(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/settings/keys", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ leaderboard_opt_in: true }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        error?: { message?: string };
      };
      if (!res.ok) {
        const msg =
          json.error?.message ??
          "Không thể bật chế độ tham gia bảng xếp hạng.";
        setErrorMsg(msg);
        toast.error("Không thể tham gia", msg);
        return;
      }
      toast.success(
        "Đã tham gia Bảng xếp hạng tuần",
        "Bạn có thể cập nhật thêm mã lớp trong phần Cài đặt."
      );
      await loadLeaderboard();
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : "Lỗi kết nối máy chủ khi bật tham gia bảng xếp hạng.";
      setErrorMsg(msg);
      toast.error("Mất kết nối máy chủ", msg);
    } finally {
      setOptingIn(false);
    }
  };

  const activeBoard: BoardType = data?.board ?? board;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight text-[var(--text-primary)]">
            <Trophy className="h-6 w-6 text-[var(--brand-sun)]" />
            <span>Bảng xếp hạng Ôn luyện</span>
          </h1>
          <p className="text-sm text-[var(--text-secondary)]">
            Thi đua lành mạnh theo tuần (chốt 23:59 Chủ nhật) cho các tài khoản
            chủ động bật chế độ tham gia.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/contests"
            className="inline-flex h-9 items-center gap-1.5 rounded-full border border-[var(--border-default)] bg-[var(--bg-surface)] px-4 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-surface-muted)]"
          >
            <Users className="h-3.5 w-3.5 text-[var(--brand-primary)]" />
            <span>Phòng thi thử nhóm</span>
          </Link>
          <Button
            type="button"
            variant="outline"
            size="sm"
            loading={loading}
            loadingText="Đang tải..."
            onClick={() => void loadLeaderboard()}
          >
            <RefreshCw className="h-3.5 w-3.5" />
            <span>Làm mới</span>
          </Button>
        </div>
      </div>

      {/* Opt-in banner */}
      {data && !data.current_user_opt_in && (
        <Alert variant="info">
          <AlertTitle className="flex items-center gap-2">
            <Award className="h-4 w-4" />
            <span>Bạn đang ở chế độ riêng tư (ẩn khỏi Bảng xếp hạng)</span>
          </AlertTitle>
          <AlertDescription className="mt-2 flex flex-wrap items-center justify-between gap-3">
            <span>
              Bật tham gia để ghi nhận thứ hạng học tập tuần cùng mã lớp của
              bạn.
            </span>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                size="sm"
                loading={optingIn}
                loadingText="Đang bật..."
                onClick={() => void handleQuickOptIn()}
              >
                Tham gia ngay
              </Button>
              <Link
                href="/settings"
                className="inline-flex h-8 items-center gap-1 rounded-full border border-[var(--border-default)] bg-white px-3 text-xs font-medium text-[var(--text-primary)]"
              >
                <Settings className="h-3.5 w-3.5" />
                <span>Cài mã lớp</span>
              </Link>
            </div>
          </AlertDescription>
        </Alert>
      )}

      {/* Board & Period Filters */}
      <Card className="rounded-[24px]">
        <CardHeader className="flex flex-col justify-between gap-3 border-b border-[var(--border-default)] sm:flex-row sm:items-center">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => handleSelectBoard("quiz")}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-semibold transition-[background-color,color] duration-150",
                board === "quiz"
                  ? "bg-[var(--brand-primary)] text-white"
                  : "bg-[var(--bg-surface-muted)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              )}
            >
              <FileQuestion className="h-3.5 w-3.5" />
              <span>Trắc nghiệm &amp; CBT</span>
            </button>
            <button
              type="button"
              onClick={() => handleSelectBoard("sql")}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-semibold transition-[background-color,color] duration-150",
                board === "sql"
                  ? "bg-[var(--brand-primary)] text-white"
                  : "bg-[var(--bg-surface-muted)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              )}
            >
              <Database className="h-3.5 w-3.5" />
              <span>SQL Lab</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: "this_week", label: "Tuần này" },
                { id: "last_week", label: "Tuần trước" },
                { id: "all", label: "Tổng" },
              ] as const
            ).map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => handleSelectPeriod(p.id)}
                className={cn(
                  "rounded-full border px-3 py-1 text-xs font-medium transition-[background-color,color] duration-150",
                  period === p.id
                    ? "border-[var(--brand-sky)] bg-[var(--brand-sky)] text-white"
                    : "border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-secondary)]"
                )}
              >
                {p.label}
              </button>
            ))}
          </div>
        </CardHeader>

        <CardContent className="p-0">
          {loading ? (
            <div className="space-y-3 p-5">
              {[1, 2, 3, 4].map((i) => (
                <Skeleton key={i} className="h-12 w-full rounded-[16px]" />
              ))}
            </div>
          ) : errorMsg ? (
            <p className="p-6 text-center text-sm text-[var(--status-danger)]">
              {errorMsg}
            </p>
          ) : !data || data.entries.length === 0 ? (
            <div className="p-8 text-center text-sm text-[var(--text-secondary)]">
              Chưa có dữ liệu xếp hạng trong chu kỳ {data?.period_label ?? "này"}.
              Hãy làm bài luyện tập để ghi tên lên bảng!
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[540px] border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-[var(--border-default)] bg-[var(--bg-surface-muted)]/60 text-xs text-[var(--text-secondary)]">
                    <th className="px-4 py-3 font-semibold">Hạng</th>
                    <th className="px-4 py-3 font-semibold">Sinh viên</th>
                    {activeBoard === "quiz" ? (
                      <>
                        <th className="px-4 py-3 text-right font-semibold">
                          Điểm TB
                        </th>
                        <th className="px-4 py-3 text-right font-semibold">
                          Số đề
                        </th>
                        <th className="px-4 py-3 text-right font-semibold">
                          Câu đúng
                        </th>
                      </>
                    ) : (
                      <>
                        <th className="px-4 py-3 text-right font-semibold">
                          Bài SQL AC
                        </th>
                        <th className="px-4 py-3 text-right font-semibold">
                          Lượt đạt
                        </th>
                      </>
                    )}
                    <th className="px-4 py-3 text-right font-semibold">
                      Điểm tuần
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-default)]">
                  {data.entries.map((entry) => (
                    <tr
                      key={entry.user_id}
                      className={cn(
                        entry.is_me
                          ? "bg-[var(--brand-primary)]/8 font-semibold"
                          : "hover:bg-[var(--bg-surface-muted)]/40"
                      )}
                    >
                      <td className="px-4 py-3 font-mono font-bold tabular-nums">
                        #{entry.rank}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-[var(--text-primary)]">
                            {entry.name}
                          </span>
                          {entry.class_code && (
                            <Badge
                              variant="outline"
                              className="font-mono text-[10px]"
                            >
                              {entry.class_code}
                            </Badge>
                          )}
                          {entry.is_me && (
                            <Badge variant="info" className="text-[10px]">
                              Bạn
                            </Badge>
                          )}
                        </div>
                      </td>
                      {activeBoard === "quiz" ? (
                        <>
                          <td className="px-4 py-3 text-right font-mono tabular-nums">
                            {typeof (entry as QuizLeaderboardEntry).avg_score ===
                            "number"
                              ? (entry as QuizLeaderboardEntry).avg_score.toFixed(
                                  2
                                )
                              : "--"}
                          </td>
                          <td className="px-4 py-3 text-right font-mono tabular-nums">
                            {typeof (entry as QuizLeaderboardEntry)
                              .attempt_count === "number"
                              ? (entry as QuizLeaderboardEntry).attempt_count
                              : 0}
                          </td>
                          <td className="px-4 py-3 text-right font-mono tabular-nums">
                            {typeof (entry as QuizLeaderboardEntry)
                              .total_correct === "number"
                              ? (entry as QuizLeaderboardEntry).total_correct
                              : 0}
                          </td>
                        </>
                      ) : (
                        <>
                          <td className="px-4 py-3 text-right font-mono tabular-nums">
                            {typeof (entry as SqlLeaderboardEntry)
                              .ac_problems === "number"
                              ? (entry as SqlLeaderboardEntry).ac_problems
                              : 0}
                          </td>
                          <td className="px-4 py-3 text-right font-mono tabular-nums">
                            {typeof (entry as SqlLeaderboardEntry)
                              .ac_submissions === "number"
                              ? (entry as SqlLeaderboardEntry).ac_submissions
                              : 0}
                          </td>
                        </>
                      )}
                      <td className="px-4 py-3 text-right font-mono font-bold text-[var(--brand-primary)] tabular-nums">
                        {entry.points}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      {data && data.current_user_opt_in && (
        <Card className="rounded-[22px]">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm">Thứ hạng hiện tại của bạn</CardTitle>
            <CardDescription>{data.period_label}</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap items-center justify-between gap-2 text-sm">
            <span>
              {data.my_rank
                ? `Bạn đang xếp hạng #${data.my_rank} trên bảng ${activeBoard === "quiz" ? "Trắc nghiệm & CBT" : "SQL Lab"}.`
                : "Bạn chưa có bài hoàn thành trong chu kỳ này."}
            </span>
            <Link
              href="/settings"
              className="text-xs font-semibold text-[var(--brand-primary)] hover:underline"
            >
              Chỉnh mã lớp / chế độ hiển thị
            </Link>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
