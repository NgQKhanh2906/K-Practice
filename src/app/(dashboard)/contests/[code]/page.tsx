"use client";

import * as React from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import {
  ArrowLeft,
  Check,
  Clock,
  Copy,
  Play,
  RefreshCw,
  Trophy,
} from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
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

interface ContestRankingRow {
  rank: number;
  user_id: string;
  is_me: boolean;
  name: string;
  class_code: string | null;
  score: number;
  correct_count: number;
  total_count: number;
  time_spent_sec: number;
  submitted_at: string | null;
  attempt_id: string | null;
}

interface ContestDetail {
  id: string;
  share_code: string;
  title: string;
  subject_id: string;
  subject_name: string;
  subject_code: string | null;
  creator_name: string;
  question_count: number;
  duration_mins: number;
  shuffle_options: boolean;
  created_at: string;
  my_entry: ContestRankingRow | null;
  rankings: ContestRankingRow[];
}

function formatDuration(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

export default function ContestDetailPage() {
  const params = useParams<{ code: string }>();
  const router = useRouter();
  const { toast } = useToast();
  const code = params.code ?? "";

  const [detail, setDetail] = React.useState<ContestDetail | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [joining, setJoining] = React.useState(false);
  const [copied, setCopied] = React.useState(false);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);

  const fetchDetailRequest = React.useCallback(async () => {
    const res = await fetch(`/api/contests/${encodeURIComponent(code)}`, {
      cache: "no-store",
    });
    const json = (await res.json()) as {
      data?: ContestDetail;
      error?: { message?: string };
    };
    if (!res.ok || !json.data) {
      throw new Error(
        json.error?.message ?? "Không tìm thấy phòng thi thử này."
      );
    }
    return json.data;
  }, [code]);

  const loadDetail = React.useCallback(async () => {
    if (!code) return;
    setLoading(true);
    setErrorMsg(null);
    try {
      const data = await fetchDetailRequest();
      setDetail(data);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Lỗi kết nối máy chủ.");
    } finally {
      setLoading(false);
    }
  }, [code, fetchDetailRequest]);

  React.useEffect(() => {
    if (!code) return;
    let active = true;
    fetchDetailRequest()
      .then((data) => {
        if (!active) return;
        setDetail(data);
        setErrorMsg(null);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setErrorMsg(
          err instanceof Error ? err.message : "Lỗi kết nối máy chủ."
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [code, fetchDetailRequest]);

  const handleStartOrResume = async () => {
    if (!detail) return;
    if (detail.my_entry?.attempt_id) {
      router.push(`/cbt/session/${detail.my_entry.attempt_id}`);
      return;
    }
    setJoining(true);
    try {
      const res = await fetch(
        `/api/contests/${encodeURIComponent(detail.share_code)}`,
        { method: "POST" }
      );
      const json = (await res.json()) as {
        data?: { attempt_id: string };
        error?: { message?: string };
      };
      if (!res.ok || !json.data?.attempt_id) {
        toast.error(
          "Không thể vào thi",
          json.error?.message ?? "Vui lòng thử lại."
        );
        return;
      }
      router.push(`/cbt/session/${json.data.attempt_id}`);
    } catch {
      toast.error("Mất kết nối máy chủ");
    } finally {
      setJoining(false);
    }
  };

  const handleCopyShareLink = async () => {
    if (!detail || typeof window === "undefined") return;
    const shareUrl = `${window.location.origin}/contests/${detail.share_code}`;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      toast.success("Đã sao chép đường dẫn phòng thi");
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.info(`Mã phòng: ${detail.share_code}`);
    }
  };

  if (loading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-36 w-full rounded-[24px]" />
        <Skeleton className="h-64 w-full rounded-[24px]" />
      </div>
    );
  }

  if (errorMsg || !detail) {
    return (
      <div className="space-y-4">
        <Link
          href="/contests"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Quay lại danh sách phòng thi
        </Link>
        <Alert variant="danger">
          <AlertDescription>{errorMsg ?? "Không tìm thấy phòng thi."}</AlertDescription>
        </Alert>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <Link
        href="/contests"
        className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-default)] bg-[var(--bg-surface)] px-3.5 py-1.5 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        <span>Danh sách phòng thi thử</span>
      </Link>

      <Card className="rounded-[26px]">
        <CardHeader className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="outline" className="font-mono text-xs">
                Mã phòng: {detail.share_code}
              </Badge>
              {detail.subject_code && (
                <Badge variant="secondary" className="font-mono text-xs">
                  {detail.subject_code}
                </Badge>
              )}
              <Badge variant="info" className="font-mono text-xs">
                {detail.question_count} câu · {detail.duration_mins} phút
              </Badge>
            </div>
            <CardTitle className="text-2xl">{detail.title}</CardTitle>
            <CardDescription>
              Môn: {detail.subject_name} · Người tạo: {detail.creator_name}
            </CardDescription>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => void handleCopyShareLink()}
            >
              {copied ? (
                <>
                  <Check className="h-4 w-4 text-[var(--status-success)]" />
                  <span>Đã sao chép link</span>
                </>
              ) : (
                <>
                  <Copy className="h-4 w-4" />
                  <span>Chia sẻ link</span>
                </>
              )}
            </Button>
            <Button
              type="button"
              loading={joining}
              loadingText="Đang mở đề..."
              onClick={() => void handleStartOrResume()}
            >
              <Play className="h-4 w-4" />
              <span>
                {detail.my_entry?.submitted_at
                  ? "Xem lại bài làm"
                  : detail.my_entry
                    ? "Tiếp tục làm bài"
                    : "Bắt đầu làm bài"}
              </span>
            </Button>
          </div>
        </CardHeader>
      </Card>

      {/* Contest Ranking */}
      <Card className="rounded-[24px]">
        <CardHeader className="flex flex-row items-center justify-between gap-2 border-b border-[var(--border-default)]">
          <div>
            <CardTitle className="flex items-center gap-2 text-base">
              <Trophy className="h-4 w-4 text-[var(--brand-sun)]" />
              <span>Bảng xếp hạng phòng thi ({detail.rankings.length})</span>
            </CardTitle>
            <CardDescription>
              Xếp theo điểm số giảm dần, đồng điểm xét thời gian nộp bài nhanh
              hơn.
            </CardDescription>
          </div>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => void loadDetail()}
          >
            <RefreshCw className="h-3.5 w-3.5" />
            <span>Cập nhật</span>
          </Button>
        </CardHeader>

        <CardContent className="p-0">
          {detail.rankings.length === 0 ? (
            <p className="p-6 text-center text-sm text-[var(--text-secondary)]">
              Chưa có thí sinh nào tham gia phòng thi này. Hãy bấm Bắt đầu làm
              bài để mở màn!
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[520px] border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-[var(--border-default)] bg-[var(--bg-surface-muted)]/60 text-xs text-[var(--text-secondary)]">
                    <th className="px-4 py-3 font-semibold">Hạng</th>
                    <th className="px-4 py-3 font-semibold">Thí sinh</th>
                    <th className="px-4 py-3 text-right font-semibold">Điểm</th>
                    <th className="px-4 py-3 text-right font-semibold">Đúng</th>
                    <th className="px-4 py-3 text-right font-semibold">
                      Thời gian
                    </th>
                    <th className="px-4 py-3 text-right font-semibold">
                      Trạng thái
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-default)]">
                  {detail.rankings.map((r) => (
                    <tr
                      key={r.user_id}
                      className={cn(
                        r.is_me
                          ? "bg-[var(--brand-primary)]/8 font-semibold"
                          : "hover:bg-[var(--bg-surface-muted)]/35"
                      )}
                    >
                      <td className="px-4 py-3 font-mono font-bold tabular-nums">
                        #{r.rank}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap items-center gap-2">
                          <span>{r.name}</span>
                          {r.class_code && (
                            <Badge
                              variant="outline"
                              className="font-mono text-[10px]"
                            >
                              {r.class_code}
                            </Badge>
                          )}
                          {r.is_me && (
                            <Badge variant="info" className="text-[10px]">
                              Bạn
                            </Badge>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-bold text-[var(--brand-primary)] tabular-nums">
                        {r.submitted_at ? r.score.toFixed(2) : "--"}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums">
                        {r.submitted_at
                          ? `${r.correct_count}/${r.total_count}`
                          : "--"}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums">
                        <span className="inline-flex items-center gap-1">
                          <Clock className="h-3 w-3 text-[var(--text-muted)]" />
                          {r.submitted_at ? formatDuration(r.time_spent_sec) : "--"}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <Badge
                          variant={r.submitted_at ? "success" : "warning"}
                          className="text-[11px]"
                        >
                          {r.submitted_at ? "Đã nộp" : "Đang làm"}
                        </Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
