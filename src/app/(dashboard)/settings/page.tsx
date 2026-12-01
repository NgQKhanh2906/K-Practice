"use client";

import * as React from "react";
import {
  AlertTriangle,
  Check,
  Clock,
  Copy,
  Key,
  RefreshCw,
  Save,
  ShieldCheck,
  Terminal,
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
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";

interface SettingsData {
  daily_budget_mins: number;
  gemini_keys_masked: {
    primary: string | null;
    sql: string | null;
    backup: string | null;
  };
  has_mcp_token: boolean;
  plain_mcp_token?: string;
}

export default function SettingsPage() {
  const [data, setData] = React.useState<SettingsData | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);
  const [successMsg, setSuccessMsg] = React.useState<string | null>(null);

  const [dailyBudget, setDailyBudget] = React.useState("240");
  const [primaryKey, setPrimaryKey] = React.useState("");
  const [sqlKey, setSqlKey] = React.useState("");
  const [backupKey, setBackupKey] = React.useState("");

  const [saving, setSaving] = React.useState(false);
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

  const loadSettings = React.useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const loaded = await fetchSettingsRequest();
      setData(loaded);
      setDailyBudget(String(loaded.daily_budget_mins));
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : "Lỗi kết nối máy chủ khi tải cấu hình."
      );
    } finally {
      setLoading(false);
    }
  }, [fetchSettingsRequest]);

  React.useEffect(() => {
    let active = true;
    fetchSettingsRequest()
      .then((loaded) => {
        if (!active) return;
        setData(loaded);
        setDailyBudget(String(loaded.daily_budget_mins));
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
  }, [fetchSettingsRequest]);

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    const budgetNum = Number(dailyBudget);
    if (!Number.isInteger(budgetNum) || budgetNum < 30 || budgetNum > 960) {
      setErrorMsg(
        "Quỹ thời gian học mỗi ngày phải là số nguyên từ 30 đến 960 phút."
      );
      return;
    }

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
        setErrorMsg(payload.error?.message || "Không thể lưu cấu hình.");
        return;
      }

      setData(payload.data);
      setPrimaryKey("");
      setSqlKey("");
      setBackupKey("");
      setSuccessMsg(
        "Đã lưu cấu hình thành công. Khóa API đã được mã hóa AES-256-GCM trong cơ sở dữ liệu."
      );
    } catch {
      setErrorMsg("Lỗi kết nối máy chủ khi lưu cấu hình.");
    } finally {
      setSaving(false);
    }
  };

  const handleClearKey = async (slot: "primary" | "sql" | "backup") => {
    setErrorMsg(null);
    setSuccessMsg(null);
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
        setErrorMsg(payload.error?.message || "Không thể xóa khóa API.");
        return;
      }

      setData(payload.data);
      setSuccessMsg("Đã xóa khóa API khỏi tài khoản.");
    } catch {
      setErrorMsg("Lỗi kết nối máy chủ khi xóa khóa API.");
    } finally {
      setSaving(false);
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
        setErrorMsg(
          payload.error?.message || "Không thể tạo mới MCP Token."
        );
        return;
      }

      setData(payload.data);
      setPlainMcpToken(payload.data.plain_mcp_token ?? null);
      setCopiedToken(false);
      setSuccessMsg("Đã tạo MCP Token mới và lưu mã băm SHA-256 an toàn.");
    } catch {
      setErrorMsg("Lỗi kết nối máy chủ khi tạo MCP Token.");
    } finally {
      setRegeneratingMcp(false);
    }
  };

  const handleCopyToken = async () => {
    if (!plainMcpToken) return;
    try {
      await navigator.clipboard.writeText(plainMcpToken);
      setCopiedToken(true);
      window.setTimeout(() => setCopiedToken(false), 2000);
    } catch {
      // Bỏ qua nếu trình duyệt chặn clipboard API
    }
  };

  const keySlots = [
    {
      slot: "primary" as const,
      id: "key-primary",
      label: "Khóa 1: Chính (OCR / RAG / Trích xuất đề)",
      masked: data?.gemini_keys_masked.primary ?? null,
      value: primaryKey,
      onChange: setPrimaryKey,
    },
    {
      slot: "sql" as const,
      id: "key-sql",
      label: "Khóa 2: SQL Lab & Gia sư Socratic",
      masked: data?.gemini_keys_masked.sql ?? null,
      value: sqlKey,
      onChange: setSqlKey,
    },
    {
      slot: "backup" as const,
      id: "key-backup",
      label: "Khóa 3: Dự phòng khi gặp HTTP 429",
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
                onClick={() => void loadSettings()}
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Thử lại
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
                  thống sẽ chia đều vào các phiên Pomodoro 25 phút.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <div className="max-w-xs space-y-2 rounded-[18px] bg-[var(--bg-surface-muted)] p-4">
                  <Label htmlFor="daily-budget">
                    Quỹ thời gian / ngày (phút)
                  </Label>
                  <Input
                    id="daily-budget"
                    type="number"
                    min={30}
                    max={960}
                    required
                    value={dailyBudget}
                    onChange={(e) => setDailyBudget(e.target.value)}
                  />
                </div>
              </CardContent>
            </Card>

            <Card className="rounded-[24px]">
              <CardHeader>
                <CardTitle className="flex items-center gap-2.5">
                  <span className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-[var(--bg-surface-muted)] text-[var(--brand-primary)]">
                    <Key className="h-4 w-4" />
                  </span>
                  <span>Đa khóa Gemini API Free (BYOK Rotation)</span>
                </CardTitle>
                <CardDescription>
                  Khóa được mã hóa AES-256-GCM trước khi lưu MySQL và không bao
                  giờ hiển thị lại bản rõ. Để trống nếu không muốn thay đổi khóa
                  hiện có.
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
                              disabled={saving}
                              onClick={() => void handleClearKey(item.slot)}
                            >
                              Xóa khóa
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
                  <Button type="submit" disabled={saving}>
                    <Save className="h-4 w-4" />
                    {saving ? "Đang lưu cấu hình..." : "Lưu cấu hình"}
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
                      <p className="text-xs">
                        Hệ thống chỉ lưu mã băm SHA-256 và không thể hiển thị
                        lại token này sau khi bạn rời trang.
                      </p>
                      <div className="flex items-center gap-2">
                        <code className="flex-1 overflow-x-auto rounded-full bg-[var(--bg-surface)] px-3 py-1.5 font-mono text-xs text-[var(--text-primary)]">
                          {plainMcpToken}
                        </code>
                        <Button
                          type="button"
                          variant="outline"
                          size="icon"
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
                  onClick={() => void handleRegenerateMcpToken()}
                  disabled={regeneratingMcp}
                >
                  <RefreshCw className="h-4 w-4" />
                  {regeneratingMcp
                    ? "Đang tạo token..."
                    : data?.has_mcp_token
                      ? "Tạo mới MCP Token"
                      : "Khởi tạo MCP Token"}
                </Button>
              </CardContent>
            </Card>
          </div>
        </div>
      )}
    </div>
  );
}
