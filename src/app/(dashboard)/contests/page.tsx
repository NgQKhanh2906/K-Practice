"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  Clock,
  KeyRound,
  Plus,
  RefreshCw,
  Trophy,
  Users,
} from "lucide-react";
import { EmptyState } from "@/components/shared/empty-state";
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
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NumericInput } from "@/components/ui/numeric-input";
import { Select } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/components/ui/toast";

interface ContestListItem {
  id: string;
  share_code: string;
  title: string;
  subject_id: string;
  subject_name: string;
  subject_code: string | null;
  creator_name: string;
  is_mine: boolean;
  question_count: number;
  duration_mins: number;
  is_public: boolean;
  participants: number;
  created_at: string;
}

interface SubjectOption {
  id: string;
  name: string;
  code: string | null;
}

export default function ContestsPage() {
  const router = useRouter();
  const { toast } = useToast();

  const [contests, setContests] = React.useState<ContestListItem[]>([]);
  const [subjects, setSubjects] = React.useState<SubjectOption[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);

  const [joinCode, setJoinCode] = React.useState("");
  const [createOpen, setCreateOpen] = React.useState(false);
  const [title, setTitle] = React.useState("");
  const [subjectId, setSubjectId] = React.useState("");
  const [questionCount, setQuestionCount] = React.useState("40");
  const [durationMins, setDurationMins] = React.useState("45");
  const [isPublic, setIsPublic] = React.useState(true);
  const [creating, setCreating] = React.useState(false);
  const [createError, setCreateError] = React.useState<string | null>(null);

  const fetchContestsPayload = React.useCallback(async () => {
    const [cRes, sRes] = await Promise.all([
      fetch("/api/contests", { cache: "no-store" }),
      fetch("/api/subjects", { cache: "no-store" }),
    ]);
    const cJson = (await cRes.json()) as {
      data?: ContestListItem[];
      error?: { message?: string };
    };
    const sJson = (await sRes.json()) as { data?: SubjectOption[] };

    if (!cRes.ok || !cJson.data) {
      throw new Error(
        cJson.error?.message ?? "Không thể tải danh sách phòng thi thử."
      );
    }
    return {
      contests: cJson.data,
      subjects: sRes.ok && sJson.data ? sJson.data : null,
    };
  }, []);

  const loadData = React.useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const payload = await fetchContestsPayload();
      setContests(payload.contests);
      if (payload.subjects) {
        setSubjects(payload.subjects);
        if (!subjectId && payload.subjects[0]) {
          setSubjectId(payload.subjects[0].id);
        }
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : "Lỗi kết nối máy chủ khi tải phòng thi thử."
      );
    } finally {
      setLoading(false);
    }
  }, [fetchContestsPayload, subjectId]);

  React.useEffect(() => {
    let active = true;
    fetchContestsPayload()
      .then((payload) => {
        if (!active) return;
        setContests(payload.contests);
        if (payload.subjects) {
          setSubjects(payload.subjects);
          setSubjectId((prev) => prev || payload.subjects?.[0]?.id || "");
        }
        setErrorMsg(null);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setErrorMsg(
          err instanceof Error
            ? err.message
            : "Lỗi kết nối máy chủ khi tải phòng thi thử."
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [fetchContestsPayload]);

  const handleJoinByCode = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = joinCode.trim().toUpperCase();
    if (!cleaned) return;
    router.push(`/contests/${encodeURIComponent(cleaned)}`);
  };

  const handleCreateContest = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreateError(null);
    if (!subjectId || title.trim().length < 3) {
      setCreateError("Vui lòng chọn môn học và nhập tên phòng thi (>= 3 ký tự).");
      return;
    }

    setCreating(true);
    try {
      const res = await fetch("/api/contests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          subject_id: subjectId,
          title: title.trim(),
          question_count: Number(questionCount) || 40,
          duration_mins: Number(durationMins) || 45,
          shuffle_options: true,
          is_public: isPublic,
        }),
      });
      const json = (await res.json()) as {
        data?: { share_code: string; title: string };
        error?: { message?: string };
      };
      if (!res.ok || !json.data) {
        setCreateError(json.error?.message ?? "Không thể tạo phòng thi thử.");
        return;
      }
      toast.success(
        `Đã tạo phòng thi "${json.data.title}"`,
        `Mã phòng chia sẻ: ${json.data.share_code}`
      );
      setCreateOpen(false);
      setTitle("");
      router.push(`/contests/${json.data.share_code}`);
    } catch {
      setCreateError("Mất kết nối máy chủ khi tạo phòng thi thử.");
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight text-[var(--text-primary)]">
            <Users className="h-6 w-6 text-[var(--brand-primary)]" />
            <span>Phòng Thi thử Nhóm</span>
          </h1>
          <p className="text-sm text-[var(--text-secondary)]">
            Tạo chung một bộ đề thi chuẩn cho nhóm bạn hoặc cả lớp, thi cùng bộ
            câu hỏi và xem bảng xếp hạng ngay sau khi nộp bài.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/leaderboard"
            className="inline-flex h-9 items-center gap-1.5 rounded-full border border-[var(--border-default)] bg-[var(--bg-surface)] px-4 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-surface-muted)]"
          >
            <Trophy className="h-3.5 w-3.5 text-[var(--brand-sun)]" />
            <span>Bảng xếp hạng tuần</span>
          </Link>
          <Button type="button" onClick={() => setCreateOpen(true)}>
            <Plus className="h-4 w-4" />
            <span>Tạo phòng thi thử</span>
          </Button>
        </div>
      </div>

      {/* Join by share code bar */}
      <Card className="rounded-[24px]">
        <CardContent className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2.5 text-sm font-medium text-[var(--text-primary)]">
            <KeyRound className="h-4 w-4 text-[var(--brand-primary)]" />
            <span>Vào nhanh phòng thi bằng mã chia sẻ (VD: KP8A4F2C)</span>
          </div>
          <form onSubmit={handleJoinByCode} className="flex items-center gap-2">
            <Input
              value={joinCode}
              onChange={(e) => setJoinCode(e.target.value)}
              placeholder="Nhập mã phòng..."
              aria-label="Mã phòng thi"
              className="w-44 font-mono uppercase"
            />
            <Button type="submit" size="sm">
              Vào phòng
            </Button>
          </form>
        </CardContent>
      </Card>

      {errorMsg && (
        <Alert variant="danger">
          <AlertDescription className="flex items-center justify-between gap-3">
            <span>{errorMsg}</span>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => void loadData()}
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Thử lại
            </Button>
          </AlertDescription>
        </Alert>
      )}

      {loading ? (
        <div className="grid gap-4 md:grid-cols-2">
          {[1, 2, 3, 4].map((i) => (
            <Skeleton key={i} className="h-36 w-full rounded-[22px]" />
          ))}
        </div>
      ) : contests.length === 0 ? (
        <EmptyState
          icon={<Users className="h-6 w-6" />}
          title="Chưa có phòng thi thử nhóm nào"
          description="Tạo phòng thi thử đầu tiên để lấy mã chia sẻ cho nhóm ôn thi của bạn."
          actionLabel="Tạo phòng thi thử ngay"
          onAction={() => setCreateOpen(true)}
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {contests.map((c) => (
            <Card key={c.id} className="flex flex-col justify-between rounded-[22px]">
              <CardHeader className="pb-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge variant="outline" className="font-mono text-xs">
                      {c.share_code}
                    </Badge>
                    {c.subject_code && (
                      <Badge variant="secondary" className="font-mono text-xs">
                        {c.subject_code}
                      </Badge>
                    )}
                    {!c.is_public && (
                      <Badge variant="warning" className="text-[10px]">
                        Riêng tư theo mã
                      </Badge>
                    )}
                  </div>
                  <Badge variant="info" className="font-mono text-xs">
                    {c.participants} thí sinh
                  </Badge>
                </div>
                <CardTitle className="text-base">{c.title}</CardTitle>
                <CardDescription>
                  {c.subject_name} · Tạo bởi {c.creator_name}
                </CardDescription>
              </CardHeader>

              <CardContent className="flex flex-wrap items-center justify-between gap-3 pt-2">
                <div className="flex items-center gap-3 text-xs text-[var(--text-secondary)]">
                  <span className="font-mono font-medium text-[var(--text-primary)]">
                    {c.question_count} câu
                  </span>
                  <span className="inline-flex items-center gap-1 font-mono">
                    <Clock className="h-3.5 w-3.5" />
                    {c.duration_mins} phút
                  </span>
                </div>
                <Link
                  href={`/contests/${c.share_code}`}
                  className="inline-flex h-8 items-center gap-1.5 rounded-full bg-[var(--brand-primary)] px-4 text-xs font-semibold text-white hover:bg-[var(--brand-primary-hover)]"
                >
                  <span>Vào phòng thi</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {/* Create Contest Dialog */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Tạo phòng thi thử nhóm mới</DialogTitle>
            <DialogDescription>
              Hệ thống sẽ bốc cố định 1 bộ đề trắc nghiệm chuẩn để toàn bộ người
              tham gia làm cùng đề và so sánh kết quả công bằng.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleCreateContest} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="contest-title">Tên phòng thi</Label>
              <Input
                id="contest-title"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="VD: Thi thử Mạng máy tính cuối kỳ - Nhóm D24"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="contest-subject">Môn học</Label>
              <Select
                id="contest-subject"
                value={subjectId}
                onChange={(e) => setSubjectId(e.target.value)}
              >
                {subjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.code ? `[${s.code}] ${s.name}` : s.name}
                  </option>
                ))}
              </Select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="contest-count">Số câu hỏi (5-100)</Label>
                <NumericInput
                  id="contest-count"
                  min={5}
                  max={100}
                  clampOnBlur
                  value={questionCount}
                  onValueChange={setQuestionCount}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="contest-duration">Thời gian (phút)</Label>
                <NumericInput
                  id="contest-duration"
                  min={5}
                  max={180}
                  clampOnBlur
                  value={durationMins}
                  onValueChange={setDurationMins}
                />
              </div>
            </div>

            <label className="flex cursor-pointer items-center justify-between gap-3 rounded-[16px] bg-[var(--bg-surface-muted)] px-3.5 py-2.5 text-xs">
              <span className="font-medium text-[var(--text-primary)]">
                Hiển thị công khai trong danh sách phòng thi thử
              </span>
              <input
                type="checkbox"
                checked={isPublic}
                onChange={(e) => setIsPublic(e.target.checked)}
                className="h-4 w-4 accent-[var(--brand-primary)]"
              />
            </label>

            {createError && (
              <Alert variant="danger">
                <AlertDescription>{createError}</AlertDescription>
              </Alert>
            )}

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setCreateOpen(false)}
                disabled={creating}
              >
                Hủy
              </Button>
              <Button
                type="submit"
                loading={creating}
                loadingText="Đang tạo phòng..."
              >
                Tạo phòng &amp; Lấy mã
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
