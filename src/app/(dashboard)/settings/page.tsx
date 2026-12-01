"use client";

import * as React from "react";
import {
  AlertTriangle,
  Check,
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
      setErrorMsg("Quỹ thời gian học mỗi ngày phải là số nguyên từ 30 đến 960 phút.");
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
        setErrorMsg(payload.error?.message || "Không thể tạo mới MCP Token.");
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

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">
          Cài đặt Hệ thống &amp; Khóa API (BYOK)
        </h1>
        <p className="mt-1 text-sm text-[var(--text-secondary)]">
          Quản lý quỹ thời gian học mỗi ngày, tối đa 3 khóa Gemini API Free xoay vòng và Bearer Token cho Google Antigravity MCP.
        </p>
      </div>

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
        <div className="space-y-4">
          <Card>
            <CardHeader>
              <Skeleton className="h-5 w-1/3" />
              <Skeleton className="h-4 w-2/3" />
            </CardHeader>
            <CardContent className="space-y-3">
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <Skeleton className="h-5 w-1/3" />
            </CardHeader>
            <CardContent>
              <Skeleton className="h-16 w-full" />
            </CardContent>
          </Card>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          <form onSubmit={handleSaveSettings} className="space-y-6 lg:col-span-2">
            <Card>
              <CardHeader>
                <CardTitle>Quỹ thời gian học mục tiêu</CardTitle>
                <CardDescription>
                  Tổng số phút mỗi ngày dành cho ôn thi (từ 30 đến 960 phút). Hệ thống sẽ chia đều vào các phiên Pomodoro 25 phút.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <div className="max-w-xs space-y-1.5">
                  <Label htmlFor="daily-budget">Quỹ thời gian / ngày (phút)</Label>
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

            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Key className="h-4 w-4 text-[var(--brand-primary)]" />
                  Đa khóa Gemini API Free (BYOK Rotation)
                </CardTitle>
                <CardDescription>
                  Khóa được mã hóa AES-256-GCM trước khi lưu MySQL và không bao giờ hiển thị lại bản rõ. Để trống nếu không muốn thay đổi khóa hiện có.
                </CardDescription>
              </CardHeader>

              <CardContent className="space-y-5">
                {/* Key 1: Primary */}
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <Label htmlFor="key-primary">
                      Khóa 1 — Chính (OCR / RAG / Trích xuất đề)
                    </Label>
                    <div className="flex items-center gap-2">
                      {data?.gemini_keys_masked.primary ? (
                        <>
                          <Badge variant="success" className="font-mono">
                            {data.gemini_keys_masked.primary}
                          </Badge>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            disabled={saving}
                            onClick={() => void handleClearKey("primary")}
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
                    id="key-primary"
                    type="password"
                    autoComplete="off"
                    placeholder={
                      data?.gemini_keys_masked.primary
                        ? `Đã lưu (${data.gemini_keys_masked.primary}) — nhập khóa mới để thay thế`
                        : "AIzaSy..."
                    }
                    value={primaryKey}
                    onChange={(e) => setPrimaryKey(e.target.value)}
                  />
                </div>

                {/* Key 2: SQL */}
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <Label htmlFor="key-sql">
                      Khóa 2 — SQL Lab &amp; Gia sư Socratic
                    </Label>
                    <div className="flex items-center gap-2">
                      {data?.gemini_keys_masked.sql ? (
                        <>
                          <Badge variant="success" className="font-mono">
                            {data.gemini_keys_masked.sql}
                          </Badge>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            disabled={saving}
                            onClick={() => void handleClearKey("sql")}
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
                    id="key-sql"
                    type="password"
                    autoComplete="off"
                    placeholder={
                      data?.gemini_keys_masked.sql
                        ? `Đã lưu (${data.gemini_keys_masked.sql}) — nhập khóa mới để thay thế`
                        : "AIzaSy..."
                    }
                    value={sqlKey}
                    onChange={(e) => setSqlKey(e.target.value)}
                  />
                </div>

                {/* Key 3: Backup */}
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <Label htmlFor="key-backup">
                      Khóa 3 — Dự phòng khi gặp HTTP 429
                    </Label>
                    <div className="flex items-center gap-2">
                      {data?.gemini_keys_masked.backup ? (
                        <>
                          <Badge variant="success" className="font-mono">
                            {data.gemini_keys_masked.backup}
                          </Badge>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            disabled={saving}
                            onClick={() => void handleClearKey("backup")}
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
                    id="key-backup"
                    type="password"
                    autoComplete="off"
                    placeholder={
                      data?.gemini_keys_masked.backup
                        ? `Đã lưu (${data.gemini_keys_masked.backup}) — nhập khóa mới để thay thế`
                        : "AIzaSy..."
                    }
                    value={backupKey}
                    onChange={(e) => setBackupKey(e.target.value)}
                  />
                </div>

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
          <div className="space-y-6">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Terminal className="h-4 w-4 text-[var(--brand-secondary)]" />
                  Cổng MCP Antigravity
                </CardTitle>
                <CardDescription>
                  Tạo Bearer Token cá nhân để kết nối Google Antigravity vào endpoint{" "}
                  <code className="rounded bg-[var(--bg-surface-muted)] px-1 py-0.5 text-xs">
                    /api/mcp
                  </code>
                  .
                </CardDescription>
              </CardHeader>

              <CardContent className="space-y-4">
                <div className="flex items-center justify-between rounded-md bg-[var(--bg-surface-muted)] px-3 py-2 text-sm">
                  <span className="text-[var(--text-secondary)]">Trạng thái:</span>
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
                        Hệ thống chỉ lưu mã băm SHA-256 và không thể hiển thị lại token này sau khi bạn rời trang.
                      </p>
                      <div className="flex items-center gap-2">
                        <code className="flex-1 overflow-x-auto rounded bg-[var(--bg-surface)] px-2.5 py-1.5 font-mono text-xs text-[var(--text-primary)]">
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
