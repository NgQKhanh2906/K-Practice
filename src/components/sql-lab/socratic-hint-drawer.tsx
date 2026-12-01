"use client";

import * as React from "react";
import {
  AlertTriangle,
  Brain,
  Check,
  Copy,
  Eye,
  Lightbulb,
  Loader2,
  Lock,
  Unlock,
} from "lucide-react";
import { KatexRenderer } from "@/components/shared/katex-renderer";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";

interface HintItem {
  hint_level: 1 | 2 | 3;
  hint_markdown: string;
}

export interface SocraticHintDrawerProps {
  studyItemId: string;
  currentSql: string;
  isAccepted: boolean;
  initialIsLeech: boolean;
  feynmanLockedFromJudge: boolean;
  referenceSql: string;
  explanation: string;
}

const HINT_LEVEL_META: Array<{
  level: 1 | 2 | 3;
  title: string;
  subtitle: string;
}> = [
  {
    level: 1,
    title: "Nấc 1: Bảng & Khóa nối",
    subtitle: "Xác định thực thể liên quan và quan hệ PK/FK",
  },
  {
    level: 2,
    title: "Nấc 2: Kỹ thuật & Biên",
    subtitle: "LEFT JOIN, NULL, HAVING vs WHERE, trùng dòng",
  },
  {
    level: 3,
    title: "Nấc 3: Dàn ý mã giả SQL",
    subtitle: "Khung cấu trúc mệnh đề (mở khóa xem lời giải)",
  },
];

export function SocraticHintDrawer({
  studyItemId,
  currentSql,
  isAccepted,
  initialIsLeech,
  feynmanLockedFromJudge,
  referenceSql,
  explanation,
}: SocraticHintDrawerProps) {
  const [hintsByLevel, setHintsByLevel] = React.useState<
    Partial<Record<1 | 2 | 3, HintItem>>
  >({});
  const [highestLevel, setHighestLevel] = React.useState<0 | 1 | 2 | 3>(0);
  const [loadingLevel, setLoadingLevel] = React.useState<1 | 2 | 3 | null>(null);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);

  const [showSolution, setShowSolution] = React.useState(false);
  const [feynmanUnlocked, setFeynmanUnlocked] = React.useState(false);
  const [serverFeynmanLocked, setServerFeynmanLocked] = React.useState(false);
  const [unlockedReferenceSql, setUnlockedReferenceSql] =
    React.useState<string>("");
  const [unlockedExplanation, setUnlockedExplanation] =
    React.useState<string>("");

  const [feynmanText, setFeynmanText] = React.useState("");
  const [feynmanSubmitting, setFeynmanSubmitting] = React.useState(false);
  const [feynmanFeedback, setFeynmanFeedback] = React.useState<string | null>(
    null
  );
  const [feynmanError, setFeynmanError] = React.useState<string | null>(null);
  const [copiedSolution, setCopiedSolution] = React.useState(false);

  const effectiveReferenceSql = unlockedReferenceSql || referenceSql;
  const effectiveExplanation = unlockedExplanation || explanation;

  const isSolutionUnlocked = highestLevel >= 3 || isAccepted;
  const isFeynmanGateActive =
    !feynmanUnlocked &&
    !isAccepted &&
    (initialIsLeech || feynmanLockedFromJudge || serverFeynmanLocked);

  const requestHint = async (level: 1 | 2 | 3) => {
    if (hintsByLevel[level] || loadingLevel !== null) return;
    setErrorMsg(null);
    setLoadingLevel(level);

    try {
      const res = await fetch("/api/sql-lab/hint", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          study_item_id: studyItemId,
          current_sql: currentSql,
          hint_level: level,
        }),
      });

      const json = (await res.json()) as {
        data?: {
          hint_level: 1 | 2 | 3;
          hint_markdown: string;
          solution_unlocked: boolean;
          feynman_locked?: boolean;
          reference_sql?: string | null;
          explanation?: string | null;
        };
        error?: { message?: string };
      };

      if (!res.ok || !json.data) {
        setErrorMsg(
          json.error?.message ?? "Không thể tải gợi ý Socratic lúc này."
        );
        return;
      }

      setHintsByLevel((prev) => ({
        ...prev,
        [level]: {
          hint_level: json.data!.hint_level,
          hint_markdown: json.data!.hint_markdown,
        },
      }));
      setHighestLevel((prev) =>
        level > prev ? level : prev
      );

      if (json.data.feynman_locked) {
        setServerFeynmanLocked(true);
      }
      if (json.data.reference_sql) {
        setUnlockedReferenceSql(json.data.reference_sql);
      }
      if (json.data.explanation) {
        setUnlockedExplanation(json.data.explanation);
      }
    } catch {
      setErrorMsg("Lỗi kết nối máy chủ khi gọi Gia sư Socratic.");
    } finally {
      setLoadingLevel(null);
    }
  };

  const handleSubmitFeynman = async () => {
    const trimmed = feynmanText.trim();
    if (trimmed.length < 40) {
      setFeynmanError(
        "Vui lòng nhập giải thích tối thiểu 40 ký tự (ít nhất 2 câu nêu rõ nguyên nhân sai và cách sửa)."
      );
      return;
    }

    setFeynmanError(null);
    setFeynmanSubmitting(true);

    try {
      const res = await fetch("/api/essay/feynman", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          study_item_id: studyItemId,
          explanation: trimmed,
        }),
      });

      if (res.status === 404) {
        setFeynmanFeedback(
          "Giải thích của bạn đã được ghi nhận. Cổng Feynman (/api/essay/feynman) tạm thời mở khóa lời giải cục bộ."
        );
        setFeynmanUnlocked(true);
        setShowSolution(true);
        return;
      }

      const json = (await res.json()) as {
        data?: {
          unlocked: boolean;
          ai_feedback?: string;
          unlocked_answer?: {
            reference_sql?: string | null;
            model_answer_markdown?: string | null;
          };
        };
        error?: { message?: string };
      };

      if (!res.ok || !json.data) {
        setFeynmanError(
          json.error?.message ?? "Không thể xác nhận Cổng Feynman lúc này."
        );
        return;
      }

      if (json.data.unlocked) {
        setFeynmanUnlocked(true);
        setFeynmanFeedback(
          json.data.ai_feedback ??
            "Bạn đã giải thích đúng bản chất. Lời giải chuẩn đã được mở khóa."
        );
        if (json.data.unlocked_answer?.reference_sql) {
          setUnlockedReferenceSql(json.data.unlocked_answer.reference_sql);
        }
        setShowSolution(true);
      } else {
        setFeynmanError(
          json.data.ai_feedback ??
            "Giải thích chưa làm rõ lỗi sai. Hãy bổ sung thêm chi tiết."
        );
      }
    } catch {
      setFeynmanError("Lỗi kết nối khi gửi giải thích Feynman.");
    } finally {
      setFeynmanSubmitting(false);
    }
  };

  const handleCopyReference = async () => {
    if (!effectiveReferenceSql) return;
    try {
      await navigator.clipboard.writeText(effectiveReferenceSql);
      setCopiedSolution(true);
      window.setTimeout(() => setCopiedSolution(false), 1800);
    } catch {
      // Ignore clipboard error
    }
  };

  return (
    <Card className="overflow-hidden">
      <CardHeader className="border-b border-[var(--border-default)] bg-[var(--bg-surface-muted)]/60 px-4 py-3">
        <CardTitle className="flex items-center justify-between gap-2 text-sm font-semibold">
          <span className="flex items-center gap-2">
            <Lightbulb className="h-4 w-4 text-[var(--status-warning)]" />
            Gia sư Socratic 3 nấc
          </span>
          <Badge variant="info" className="font-mono text-[11px]">
            {highestLevel}/3 nấc
          </Badge>
        </CardTitle>
      </CardHeader>

      <CardContent className="space-y-4 p-4">
        <div className="space-y-2.5">
          {HINT_LEVEL_META.map((meta) => {
            const hint = hintsByLevel[meta.level];
            const isUnlockedStep = meta.level <= highestLevel + 1;
            const isLoading = loadingLevel === meta.level;

            return (
              <div
                key={meta.level}
                className={cn(
                  "rounded-[18px] border p-3.5 transition-[background-color,border-color] duration-150",
                  hint
                    ? "border-[var(--status-info)]/40 bg-[var(--status-info-bg)]/35"
                    : "border-[var(--border-default)] bg-[var(--bg-surface-muted)]/35"
                )}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-[var(--text-primary)]">
                      {meta.title}
                    </p>
                    <p className="text-[11px] text-[var(--text-secondary)]">
                      {meta.subtitle}
                    </p>
                  </div>

                  {!hint && (
                    <Button
                      type="button"
                      size="sm"
                      variant={isUnlockedStep ? "outline" : "secondary"}
                      disabled={!isUnlockedStep || loadingLevel !== null}
                      onClick={() => void requestHint(meta.level)}
                      className="h-7 shrink-0 px-2.5 text-xs"
                    >
                      {isLoading ? (
                        <>
                          <Loader2 className="h-3 w-3 animate-spin" />
                          Đang gợi ý...
                        </>
                      ) : !isUnlockedStep ? (
                        <>
                          <Lock className="h-3 w-3" />
                          Mở sau nấc {meta.level - 1}
                        </>
                      ) : (
                        `Xin gợi ý nấc ${meta.level}`
                      )}
                    </Button>
                  )}
                </div>

                {hint && (
                  <div className="mt-2.5 border-t border-[var(--border-default)]/70 pt-2.5">
                    <KatexRenderer
                      content={hint.hint_markdown}
                      className="text-xs leading-relaxed"
                    />
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {errorMsg && (
          <Alert variant="danger">
            <div className="flex items-start gap-2">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <AlertDescription className="text-xs">{errorMsg}</AlertDescription>
            </div>
          </Alert>
        )}

        {/* Reference Solution Gate */}
        <div className="border-t border-[var(--border-default)] pt-3">
          <Button
            type="button"
            variant={isSolutionUnlocked ? "default" : "outline"}
            disabled={!isSolutionUnlocked}
            onClick={() => setShowSolution((prev) => !prev)}
            className="w-full justify-center"
          >
            {isSolutionUnlocked ? (
              <>
                {showSolution ? (
                  <Unlock className="h-4 w-4" />
                ) : (
                  <Eye className="h-4 w-4" />
                )}
                {showSolution ? "Ẩn lời giải chuẩn" : "Xem lời giải chuẩn"}
              </>
            ) : (
              <>
                <Lock className="h-4 w-4" />
                Xem lời giải chuẩn (Đang khóa)
              </>
            )}
          </Button>

          {!isSolutionUnlocked && (
            <p className="mt-1.5 text-center text-[11px] text-[var(--text-muted)]">
              Cần hoàn thành gợi ý đến Nấc 3 hoặc nộp bài đạt Accepted để mở khóa.
            </p>
          )}

          {isSolutionUnlocked && showSolution && (
            <div className="mt-3 space-y-3">
              {isFeynmanGateActive ? (
                <div className="space-y-3 rounded-[18px] border border-[var(--status-warning)]/50 bg-[var(--status-warning-bg)]/40 p-3.5">
                  <div className="flex items-start gap-2">
                    <Brain className="mt-0.5 h-4 w-4 shrink-0 text-[var(--status-warning)]" />
                    <div className="space-y-1">
                      <p className="text-xs font-semibold text-[var(--text-primary)]">
                        Cổng Tự giải thích kiểu Feynman (Thẻ hay quên)
                      </p>
                      <p className="text-[11px] leading-relaxed text-[var(--text-secondary)]">
                        Bài tập này có nhiều lần sai lặp lại. Hãy viết tối thiểu
                        2 câu (ít nhất 40 ký tự) giải thích:{" "}
                        <em>
                          &ldquo;Vì sao truy vấn trước đó sai và hướng xử lý
                          đúng ở đây là gì?&rdquo;
                        </em>
                      </p>
                    </div>
                  </div>

                  <Textarea
                    value={feynmanText}
                    onChange={(e) => setFeynmanText(e.target.value)}
                    placeholder="Ví dụ: Lần trước mình dùng INNER JOIN nên làm rơi các khách hàng chưa có đơn hoàn tất. Cần dùng LEFT JOIN và COALESCE(SUM(...), 0) để giữ đủ tất cả khách hàng..."
                    rows={3}
                    className="text-xs"
                  />

                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[11px] text-[var(--text-muted)]">
                      {feynmanText.trim().length}/40 ký tự
                    </span>
                    <Button
                      type="button"
                      size="sm"
                      disabled={feynmanSubmitting}
                      onClick={() => void handleSubmitFeynman()}
                    >
                      {feynmanSubmitting ? (
                        <>
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          Đang kiểm tra...
                        </>
                      ) : (
                        <>
                          <Unlock className="h-3.5 w-3.5" />
                          Mở khóa lời giải
                        </>
                      )}
                    </Button>
                  </div>

                  {feynmanError && (
                    <p className="text-xs text-[var(--status-danger)]">
                      {feynmanError}
                    </p>
                  )}
                </div>
              ) : (
                <div className="space-y-2.5 rounded-[18px] border border-[var(--status-success)]/40 bg-[var(--bg-surface)] p-3.5">
                  {feynmanFeedback && (
                    <Alert variant="info">
                      <AlertTitle className="text-xs">
                        Nhận xét Cổng Feynman
                      </AlertTitle>
                      <AlertDescription className="text-xs">
                        {feynmanFeedback}
                      </AlertDescription>
                    </Alert>
                  )}

                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[var(--status-success)]">
                      SQL Tham chiếu (MySQL 8.0)
                    </span>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => void handleCopyReference()}
                      className="h-7 px-2 text-xs"
                    >
                      {copiedSolution ? (
                        <>
                          <Check className="h-3.5 w-3.5 text-[var(--status-success)]" />
                          Đã chép
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5" />
                          Sao chép
                        </>
                      )}
                    </Button>
                  </div>

                  <pre className="overflow-x-auto rounded-[14px] border border-[var(--border-default)] bg-[var(--bg-editor)] p-3 font-mono text-xs text-[var(--text-primary)]">
                    {effectiveReferenceSql ||
                      "Chưa có dữ liệu reference_sql cho bài tập này."}
                  </pre>

                  {effectiveExplanation && (
                    <div className="border-t border-[var(--border-default)] pt-2">
                      <p className="mb-1 text-[11px] font-semibold text-[var(--text-secondary)]">
                        Giải thích kỹ thuật:
                      </p>
                      <KatexRenderer
                        content={effectiveExplanation}
                        className="text-xs"
                      />
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
