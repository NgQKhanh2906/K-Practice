"use client";

import * as React from "react";
import {
  AlertTriangle,
  Brain,
  Check,
  Clock,
  Copy,
  Key,
  RefreshCw,
  Save,
  ShieldCheck,
  Terminal,
  Trophy,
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
import { Input } from "@/components/ui/input";
import { InfoTooltip } from "@/components/ui/info-tooltip";
import { Label } from "@/components/ui/label";
import { NumericInput } from "@/components/ui/numeric-input";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/components/ui/toast";
import { parseNumericDraft } from "@/lib/numeric-input";

interface SettingsData {
  daily_budget_mins: number;
  feynman_gate_enabled: boolean;
  class_code: string | null;
  leaderboard_opt_in: boolean;
  gemini_keys_masked: {
    primary: string | null;
    sql: string | null;
    backup: string | null;
  };
  has_mcp_token: boolean;
  plain_mcp_token?: string;
}

export default function SettingsPage() {
  const { toast } = useToast();
  const [data, setData] = React.useState<SettingsData | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);
  const [successMsg, setSuccessMsg] = React.useState<string | null>(null);

  const [dailyBudget, setDailyBudget] = React.useState("240");
  const [budgetError, setBudgetError] = React.useState<string | null>(null);
  const [feynmanGateEnabled, setFeynmanGateEnabled] = React.useState(false);
  const [togglingFeynman, setTogglingFeynman] = React.useState(false);
  const [classCode, setClassCode] = React.useState("");
  const [leaderboardOptIn, setLeaderboardOptIn] = React.useState(false);
  const [primaryKey, setPrimaryKey] = React.useState("");
  const [sqlKey, setSqlKey] = React.useState("");
  const [backupKey, setBackupKey] = React.useState("");

  const [saving, setSaving] = React.useState(false);
  const [clearingSlot, setClearingSlot] = React.useState<
    "primary" | "sql" | "backup" | null
  >(null);
  const [saveFeedback, setSaveFeedback] = React.useState<
    "idle" | "success" | "error"
  >("idle");
  const [regeneratingMcp, setRegeneratingMcp] = React.useState(false);
  const [plainMcpToken, setPlainMcpToken] = React.useState<string | null>(null);
  const [copiedToken, setCopiedToken] = React.useState(false);

  const fetchSettingsRequest = React.useCallback(async () => {
    const res = await fetch("/api/settings/keys", { cache: "no-store" });
    const payload = (await res.json()) as {
      data?: SettingsData;
      error?: { message?: string };
    };
    if (!res.ok || !payload.data) {
      throw new Error(payload.error?.message || "Không thể tải cấu hình.");
    }
    return payload.data;
  }, []);

  const hydrateFromSettings = React.useCallback((loaded: SettingsData) => {
    setData(loaded);
    setDailyBudget(String(loaded.daily_budget_mins));
    setFeynmanGateEnabled(Boolean(loaded.feynman_gate_enabled));
    setClassCode(loaded.class_code ?? "");
    setLeaderboardOptIn(Boolean(loaded.leaderboard_opt_in));
  }, []);

  const loadSettings = React.useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const loaded = await fetchSettingsRequest();
      hydrateFromSettings(loaded);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : "Lỗi kết nối máy chủ khi tải cấu hình."
      );
    } finally {
      setLoading(false);
    }
  }, [fetchSettingsRequest, hydrateFromSettings]);

  React.useEffect(() => {
    let active = true;
    fetchSettingsRequest()
      .then((loaded) => {
        if (!active) return;
        hydrateFromSettings(loaded);
        setErrorMsg(null);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setErrorMsg(
          err instanceof Error
            ? err.message
            : "Lỗi kết nối máy chủ khi tải cấu hình."
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [fetchSettingsRequest, hydrateFromSettings]);

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);
    setBudgetError(null);
    setSaveFeedback("idle");

    const parsedBudget = parseNumericDraft(dailyBudget, {
      min: 30,
      max: 960,
      integer: true,
      label: "Quỹ thời gian học mỗi ngày",
    });
    if (!parsedBudget.valid || parsedBudget.value === null) {
      const msg =
        parsedBudget.error ??
        "Quỹ thời gian học mỗi ngày phải là số nguyên từ 30 đến 960 phút.";
      setBudgetError(msg);
      setErrorMsg(msg);
      setSaveFeedback("error");
      toast.error("Cấu hình chưa hợp lệ", msg);
      return;
    }
    const budgetNum = parsedBudget.value;

    const geminiKeysPayload: Record<string, string> = {};
    if (primaryKey.trim()) geminiKeysPayload.primary = primaryKey.trim();
    if (sqlKey.trim()) geminiKeysPayload.sql = sqlKey.trim();
    if (backupKey.trim()) geminiKeysPayload.backup = backupKey.trim();

    setSaving(true);
    try {
      const res = await fetch("/api/settings/keys", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          daily_budget_mins: budgetNum,
          feynman_gate_enabled: feynmanGateEnabled,
          class_code: classCode.trim() ? classCode.trim().toUpperCase() : null,
          leaderboard_opt_in: leaderboardOptIn,
          ...(Object.keys(geminiKeysPayload).length > 0
            ? { gemini_keys: geminiKeysPayload }
            : {}),
        }),
      });

      const payload = (await res.json()) as {
        data?: SettingsData;
        error?: { message?: string };
      };

      if (!res.ok || !payload.data) {
        const msg = payload.error?.message || "Không thể lưu cấu hình.";
        setErrorMsg(msg);
        setSaveFeedback("error");
        toast.error("Không thể lưu cấu hình", msg);
        return;
      }

      setData(payload.data);
      setPrimaryKey("");
      setSqlKey("");
      setBackupKey("");
      setSaveFeedback("success");
      window.setTimeout(() => setSaveFeedback("idle"), 2400);
      const okMsg =
        "Đã lưu cấu hình thành công. Khóa API của bạn đã được mã hóa an toàn.";
      setSuccessMsg(okMsg);
      toast.success("Đã lưu cấu hình");
    } catch {
      const msg = "Lỗi kết nối máy chủ khi lưu cấu hình.";
      setErrorMsg(msg);
      setSaveFeedback("error");
      toast.error("Mất kết nối máy chủ", msg);
    } finally {
      setSaving(false);
    }
  };

  const handleClearKey = async (slot: "primary" | "sql" | "backup") => {
    setErrorMsg(null);
    setSuccessMsg(null);
    setClearingSlot(slot);
    setSaving(true);
    try {
      const res = await fetch("/api/settings/keys", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          gemini_keys: { [slot]: null },
        }),
      });

      const payload = (await res.json()) as {
        data?: SettingsData;
        error?: { message?: string };
      };

      if (!res.ok || !payload.data) {
        const msg = payload.error?.message || "Không thể xóa khóa API.";
        setErrorMsg(msg);
        toast.error("Không thể xóa khóa", msg);
        return;
      }

      setData(payload.data);
      setSuccessMsg("Đã xóa khóa API khỏi tài khoản.");
      toast.success("Đã xóa khóa API");
    } catch {
      const msg = "Lỗi kết nối máy chủ khi xóa khóa API.";
      setErrorMsg(msg);
      toast.error("Mất kết nối máy chủ", msg);
    } finally {
      setClearingSlot(null);
      setSaving(false);
    }
  };

  const handleToggleFeynmanGate = async () => {
    if (togglingFeynman || saving) return;
    const nextValue = !feynmanGateEnabled;
    setErrorMsg(null);
    setSuccessMsg(null);
    setTogglingFeynman(true);
    try {
      const res = await fetch("/api/settings/keys", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ feynman_gate_enabled: nextValue }),
      });

      const payload = (await res.json()) as {
        data?: SettingsData;
        error?: { message?: string };
      };

      if (!res.ok || !payload.data) {
        const msg =
          payload.error?.message || "Không thể cập nhật chế độ Cổng Feynman.";
        setErrorMsg(msg);
        toast.error("Không thể cập nhật chế độ", msg);
        return;
      }

      setData(payload.data);
      const updatedFlag = Boolean(payload.data.feynman_gate_enabled);
      setFeynmanGateEnabled(updatedFlag);
      const okMsg = updatedFlag
        ? "Đã bật Cổng Feynman: câu hay sai sẽ yêu cầu giải thích 2 câu trước khi mở đáp án."
        : "Đã tắt Cổng Feynman: đáp án đúng và lời giải sẽ luôn hiển thị ngay.";
      setSuccessMsg(okMsg);
      toast.success(
        updatedFlag
          ? "Đã bật Cổng Feynman"
          : "Đã tắt Cổng Feynman — đáp án sẽ luôn hiển thị"
      );
    } catch {
      const msg = "Lỗi kết nối máy chủ khi cập nhật chế độ Cổng Feynman.";
      setErrorMsg(msg);
      toast.error("Mất kết nối máy chủ", msg);
    } finally {
      setTogglingFeynman(false);
    }
  };

  const handleRegenerateMcpToken = async () => {
    setErrorMsg(null);
    setSuccessMsg(null);
    setRegeneratingMcp(true);
    try {
      const res = await fetch("/api/settings/keys", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ regenerate_mcp_token: true }),
      });

      const payload = (await res.json()) as {
        data?: SettingsData;
        error?: { message?: string };
      };

      if (!res.ok || !payload.data) {
        const msg =
          payload.error?.message || "Không thể tạo mới MCP Token.";
        setErrorMsg(msg);
        toast.error("Không thể tạo MCP Token", msg);
        return;
      }

      setData(payload.data);
      setPlainMcpToken(payload.data.plain_mcp_token ?? null);
      setCopiedToken(false);
      setSuccessMsg("Đã tạo MCP Token mới và lưu an toàn.");
      toast.success("Đã tạo MCP Token mới");
    } catch {
      const msg = "Lỗi kết nối máy chủ khi tạo MCP Token.";
      setErrorMsg(msg);
      toast.error("Mất kết nối máy chủ", msg);
    } finally {
      setRegeneratingMcp(false);
    }
  };

  const handleCopyToken = async () => {
    if (!plainMcpToken) return;
    try {
      await navigator.clipboard.writeText(plainMcpToken);
      setCopiedToken(true);
      toast.success("Đã sao chép MCP Token");
      window.setTimeout(() => setCopiedToken(false), 2000);
    } catch {
      toast.error("Trình duyệt chặn sao chép tự động");
    }
  };

  const keySlots = [
    {
      slot: "primary" as const,
      id: "key-primary",
      label: "Khóa 1: Chính (Đọc tài liệu & Tạo câu hỏi)",
      masked: data?.gemini_keys_masked.primary ?? null,
      value: primaryKey,
      onChange: setPrimaryKey,
    },
    {
      slot: "sql" as const,
      id: "key-sql",
      label: "Khóa 2: Phòng Lab SQL & Gợi ý từng bước",
      masked: data?.gemini_keys_masked.sql ?? null,
      value: sqlKey,
      onChange: setSqlKey,
    },
    {
      slot: "backup" as const,
      id: "key-backup",
      label: "Khóa 3: Dự phòng khi hết lượt",
      masked: data?.gemini_keys_masked.backup ?? null,
      value: backupKey,
      onChange: setBackupKey,
    },
  ];

  const configuredKeyCount = [
    data?.gemini_keys_masked.primary,
    data?.gemini_keys_masked.sql,
    data?.gemini_keys_masked.backup,
  ].filter(Boolean).length;

  return (
    <div className="space-y-5 md:space-y-6">
      {/* Header Bento Card */}
      <section className="rounded-[24px] border border-[var(--border-default)] bg-[var(--bg-surface)] p-5 shadow-[var(--shadow-bento-card)] md:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <h1 className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">
              Cài đặt Hệ thống &amp; Khóa API (BYOK)
            </h1>
            <p className="text-sm text-[var(--text-secondary)]">
              Quản lý quỹ thời gian học mỗi ngày, tối đa 3 khóa Gemini API Free
              xoay vòng và Bearer Token cho Google Antigravity MCP.
            </p>
          </div>

          {data && (
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="secondary" className="font-mono tabular-nums">
                {data.daily_budget_mins} phút/ngày
              </Badge>
              <Badge
                variant={configuredKeyCount > 0 ? "success" : "warning"}
                className="font-mono tabular-nums"
              >
                {configuredKeyCount}/3 khóa BYOK
              </Badge>
            </div>
          )}
        </div>
      </section>

      {errorMsg && (
        <Alert variant="danger">
          <AlertTitle className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4" />
            Không thể hoàn tất thao tác
          </AlertTitle>
          <AlertDescription className="mt-2 flex flex-wrap items-center justify-between gap-3">
            <span>{errorMsg}</span>
            {!data && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                loading={loading}
                loadingText="Đang tải..."
                onClick={() => void loadSettings()}
              >
                <RefreshCw className="h-3.5 w-3.5" />
                <span>Thử lại</span>
              </Button>
            )}
          </AlertDescription>
        </Alert>
      )}

      {successMsg && (
        <Alert variant="success">
          <AlertDescription className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 shrink-0" />
            <span>{successMsg}</span>
          </AlertDescription>
        </Alert>
      )}

      {loading ? (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
          <div className="space-y-5 lg:col-span-2">
            <Card className="rounded-[24px]">
              <CardHeader>
                <Skeleton className="h-5 w-1/3" />
                <Skeleton className="h-4 w-2/3" />
              </CardHeader>
              <CardContent className="space-y-3">
                <Skeleton className="h-10 w-64 rounded-full" />
              </CardContent>
            </Card>
            <Card className="rounded-[24px]">
              <CardHeader>
                <Skeleton className="h-5 w-1/2" />
              </CardHeader>
              <CardContent className="space-y-3">
                <Skeleton className="h-20 w-full" />
                <Skeleton className="h-20 w-full" />
              </CardContent>
            </Card>
          </div>
          <Card className="rounded-[24px]">
            <CardHeader>
              <Skeleton className="h-5 w-1/2" />
            </CardHeader>
            <CardContent>
              <Skeleton className="h-24 w-full" />
            </CardContent>
          </Card>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
          <form
            onSubmit={handleSaveSettings}
            className="space-y-5 lg:col-span-2"
          >
            <Card className="rounded-[24px]">
              <CardHeader>
                <CardTitle className="flex items-center gap-2.5">
                  <span className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-[var(--bg-surface-muted)] text-[var(--brand-primary)]">
                    <Clock className="h-4 w-4" />
                  </span>
                  <span>Quỹ thời gian học mục tiêu</span>
                </CardTitle>
                <CardDescription>
                  Tổng số phút mỗi ngày dành cho ôn thi (từ 30 đến 960 phút). Hệ
                  thống sẽ tự động phân bổ thời lượng này cho từng môn theo độ
                  ưu tiên và ngày thi.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <div className="max-w-xs space-y-2 rounded-[18px] bg-[var(--bg-surface-muted)] p-4">
                  <Label htmlFor="daily-budget">
                    Quỹ thời gian / ngày (phút)
                  </Label>
                  <NumericInput
                    id="daily-budget"
                    min={30}
                    max={960}
                    invalid={Boolean(budgetError)}
                    placeholder="30 - 960"
                    value={dailyBudget}
                    onValueChange={(nextRaw) => {
                      setBudgetError(null);
                      setSaveFeedback("idle");
                      setDailyBudget(nextRaw);
                    }}
                  />
                  {budgetError && (
                    <p className="text-xs font-medium text-[var(--status-danger)]">
                      {budgetError}
                    </p>
                  )}
                </div>
              </CardContent>
            </Card>

            <Card className="rounded-[24px]">
              <CardHeader>
                <CardTitle className="flex items-center gap-2.5">
                  <span className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-[var(--bg-surface-muted)] text-[var(--brand-primary)]">
                    <Trophy className="h-4 w-4" />
                  </span>
                  <span>Bảng xếp hạng tuần &amp; Mã lớp</span>
                </CardTitle>
                <CardDescription>
                  Tùy chọn tham gia Bảng xếp hạng học tập hàng tuần (mặc định
                  ẩn danh/tắt) và gắn mã lớp sinh viên.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="max-w-xs space-y-1.5">
                  <Label htmlFor="class-code">Mã lớp / Khóa (tùy chọn)</Label>
                  <Input
                    id="class-code"
                    value={classCode}
                    maxLength={24}
                    placeholder="VD: D24CQCN01 hoặc D25CN"
                    onChange={(e) => setClassCode(e.target.value)}
                  />
                </div>
                <label className="flex cursor-pointer items-center justify-between gap-3 rounded-[18px] bg-[var(--bg-surface-muted)] px-4 py-3 text-sm">
                  <div className="min-w-0">
                    <p className="font-medium text-[var(--text-primary)]">
                      Hiển thị thành tích trên Bảng xếp hạng tuần
                    </p>
                    <p className="text-xs text-[var(--text-secondary)]">
                      Chỉ hiển thị tên tài khoản, mã lớp và tổng điểm ôn luyện
                      của bạn.
                    </p>
                  </div>
                  <input
                    type="checkbox"
                    checked={leaderboardOptIn}
                    onChange={(e) => setLeaderboardOptIn(e.target.checked)}
                    className="h-4 w-4 accent-[var(--brand-primary)]"
                  />
                </label>
              </CardContent>
            </Card>

            <Card className="rounded-[24px]">
              <CardHeader>
                <CardTitle className="flex items-center gap-2.5">
                  <span className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-[var(--bg-surface-muted)] text-[var(--brand-primary)]">
                    <Brain className="h-4 w-4" />
                  </span>
                  <span>Chế độ ôn câu hay sai (Cổng Feynman)</span>
                  <InfoTooltip
                    title="Tùy chọn khóa đáp án cho câu hay sai"
                    content="Mặc định hệ thống tắt Cổng Feynman để bạn luôn xem được đáp án đúng ngay lập tức (chỉ gắn nhãn nhắc nhẹ Câu hay sai). Khi bật, câu sai lặp lại từ 2 lần trở lên sẽ yêu cầu viết giải thích 2 câu (tối thiểu 40 ký tự) trước khi mở đáp án."
                  />
                </CardTitle>
                <CardDescription>
                  Mặc định tắt để bạn xem đáp án đúng và giải thích ngay sau mỗi
                  lượt làm bài trên Trắc nghiệm, Tự luận và SQL Lab.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <div className="flex flex-wrap items-center justify-between gap-4 rounded-[18px] bg-[var(--bg-surface-muted)] p-4">
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold text-[var(--text-primary)]">
                        Khóa đáp án bằng Cổng Feynman
                      </span>
                      <Badge
                        variant={feynmanGateEnabled ? "warning" : "success"}
                      >
                        {feynmanGateEnabled
                          ? "Đang bật — Khóa đáp án câu hay sai"
                          : "Đang tắt — Luôn hiện đáp án"}
                      </Badge>
                    </div>
                    <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
                      {feynmanGateEnabled
                        ? "Các câu hay sai (lapses >= 2 hoặc sai 2 lần liên tiếp) sẽ tạm ẩn đáp án chuẩn cho đến khi bạn tự giải thích ngắn 2 câu."
                        : "Hệ thống vẫn theo dõi tiến độ FSRS và gắn nhãn nhắc nhẹ Câu hay sai, nhưng không chặn hiển thị đáp án đúng."}
                    </p>
                  </div>

                  <button
                    type="button"
                    role="switch"
                    aria-checked={feynmanGateEnabled}
                    aria-label="Bật hoặc tắt khóa đáp án bằng Cổng Feynman"
                    disabled={togglingFeynman || saving}
                    onClick={() => void handleToggleFeynmanGate()}
                    className={`relative inline-flex h-7 w-12 shrink-0 cursor-pointer items-center rounded-full border transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)] disabled:cursor-not-allowed disabled:opacity-60 ${
                      feynmanGateEnabled
                        ? "border-[var(--brand-primary)] bg-[var(--brand-primary)]"
                        : "border-[var(--border-default)] bg-[var(--bg-surface)]"
                    }`}
                  >
                    <span
                      className={`inline-block h-5 w-5 transform rounded-full bg-white shadow-sm transition-transform duration-150 ${
                        feynmanGateEnabled
                          ? "translate-x-6"
                          : "translate-x-1 bg-[var(--text-muted)]"
                      }`}
                    />
                  </button>
                </div>
              </CardContent>
            </Card>

            <Card className="rounded-[24px]">
              <CardHeader>
                <CardTitle className="flex items-center gap-2.5">
                  <span className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-[var(--bg-surface-muted)] text-[var(--brand-primary)]">
                    <Key className="h-4 w-4" />
                  </span>
                  <span>Khóa Gemini cá nhân</span>
                  <InfoTooltip
                    title="Bảo mật & Xoay vòng khóa BYOK"
                    content="Khóa được mã hóa AES-256-GCM trước khi lưu MySQL và không bao giờ trả bản rõ về client. Hệ thống tự động xoay vòng sang khóa dự phòng nếu một khóa gặp giới hạn HTTP 429."
                  />
                </CardTitle>
                <CardDescription>
                  Dùng khóa API riêng của bạn và tự động xoay vòng khi cần. Để
                  trống nếu muốn giữ nguyên khóa hiện có.
                </CardDescription>
              </CardHeader>

              <CardContent className="space-y-4">
                {keySlots.map((item) => (
                  <div
                    key={item.slot}
                    className="space-y-2.5 rounded-[18px] bg-[var(--bg-surface-muted)] p-4"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <Label htmlFor={item.id}>{item.label}</Label>
                      <div className="flex items-center gap-2">
                        {item.masked ? (
                          <>
                            <Badge variant="success" className="font-mono">
                              {item.masked}
                            </Badge>
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              loading={clearingSlot === item.slot}
                              loadingText="Đang xóa..."
                              disabled={saving}
                              onClick={() => void handleClearKey(item.slot)}
                            >
                              <span>Xóa khóa</span>
                            </Button>
                          </>
                        ) : (
                          <Badge variant="secondary">Chưa cấu hình</Badge>
                        )}
                      </div>
                    </div>
                    <Input
                      id={item.id}
                      type="password"
                      autoComplete="off"
                      placeholder={
                        item.masked
                          ? `Đã lưu (${item.masked}) - nhập khóa mới để thay thế`
                          : "AIzaSy..."
                      }
                      value={item.value}
                      onChange={(e) => item.onChange(e.target.value)}
                    />
                  </div>
                ))}

                <div className="pt-2">
                  <Button
                    type="submit"
                    loading={saving && clearingSlot === null}
                    loadingText="Đang lưu cấu hình..."
                    feedbackState={saveFeedback}
                    feedbackText={
                      saveFeedback === "success"
                        ? "Đã lưu cấu hình"
                        : "Kiểm tra lại dữ liệu"
                    }
                    disabled={saving}
                  >
                    <Save className="h-4 w-4" />
                    <span>Lưu cấu hình</span>
                  </Button>
                </div>
              </CardContent>
            </Card>
          </form>

          {/* MCP Token Card */}
          <div className="space-y-5">
            <Card className="rounded-[24px]">
              <CardHeader>
                <CardTitle className="flex items-center gap-2.5">
                  <span className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-[var(--bg-surface-muted)] text-[var(--brand-secondary)]">
                    <Terminal className="h-4 w-4" />
                  </span>
                  <span>Cổng MCP Antigravity</span>
                </CardTitle>
                <CardDescription>
                  Tạo Bearer Token cá nhân để kết nối Google Antigravity vào
                  endpoint{" "}
                  <code className="rounded-full bg-[var(--bg-surface-muted)] px-2 py-0.5 text-xs">
                    /api/mcp
                  </code>
                  .
                </CardDescription>
              </CardHeader>

              <CardContent className="space-y-4">
                <div className="flex items-center justify-between rounded-[18px] bg-[var(--bg-surface-muted)] px-4 py-3 text-sm">
                  <span className="text-[var(--text-secondary)]">
                    Trạng thái:
                  </span>
                  {data?.has_mcp_token ? (
                    <Badge variant="success">Đã cấp token</Badge>
                  ) : (
                    <Badge variant="secondary">Chưa tạo</Badge>
                  )}
                </div>

                {plainMcpToken && (
                  <Alert variant="warning">
                    <AlertTitle>Sao chép MCP Token ngay bây giờ</AlertTitle>
                    <AlertDescription className="mt-2 space-y-2">
                      <div className="flex items-center gap-1.5 text-xs">
                        <p>
                          Token chỉ hiển thị một lần duy nhất ngay lúc tạo. Hãy
                          lưu lại trước khi rời trang.
                        </p>
                        <InfoTooltip
                          content="Máy chủ chỉ lưu mã băm một chiều SHA-256 nên không thể đọc hoặc khôi phục lại token gốc."
                        />
                      </div>
                      <div className="flex items-center gap-2">
                        <code className="flex-1 overflow-x-auto rounded-[16px] bg-[var(--bg-surface)] px-3.5 py-2 font-mono text-xs text-[var(--text-primary)]">
                          {plainMcpToken}
                        </code>
                        <Button
                          type="button"
                          variant="outline"
                          size="icon"
                          feedbackState={copiedToken ? "success" : "idle"}
                          onClick={() => void handleCopyToken()}
                          aria-label="Sao chép MCP Token"
                        >
                          {copiedToken ? (
                            <Check className="h-4 w-4 text-[var(--status-success)]" />
                          ) : (
                            <Copy className="h-4 w-4" />
                          )}
                        </Button>
                      </div>
                    </AlertDescription>
                  </Alert>
                )}

                <Button
                  type="button"
                  variant="outline"
                  className="w-full"
                  loading={regeneratingMcp}
                  loadingText="Đang tạo token..."
                  onClick={() => void handleRegenerateMcpToken()}
                >
                  <RefreshCw className="h-4 w-4" />
                  <span>
                    {data?.has_mcp_token
                      ? "Tạo mới MCP Token"
                      : "Khởi tạo MCP Token"}
                  </span>
                </Button>
              </CardContent>
            </Card>
          </div>
        </div>
      )}
    </div>
  );
}
