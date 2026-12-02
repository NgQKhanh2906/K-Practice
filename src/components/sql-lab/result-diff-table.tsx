"use client";

import * as React from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Table2,
  Terminal,
  XCircle,
} from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";

export interface SqlRunResultData {
  columns: string[];
  rows: unknown[][];
  row_count: number;
  execution_time_ms: number;
  truncated?: boolean;
  affected_rows?: number;
  message?: string;
}

export interface SqlDiffRowItem {
  row_index: number;
  status: "match" | "mismatch" | "missing" | "extra";
  actual: unknown[] | null;
  expected: unknown[] | null;
}

export interface SqlDiffData {
  columns_match?: boolean;
  expected_columns: string[];
  actual_columns: string[];
  row_diffs: SqlDiffRowItem[];
  summary?: string;
  ddl_checks?: Array<{
    check: string;
    passed: boolean;
    detail?: string;
  }>;
}

export type SqlVerdict =
  | "Accepted"
  | "Wrong Answer"
  | "Syntax Error"
  | "Time Limit Exceeded";

export interface SqlJudgeResultData {
  verdict: SqlVerdict;
  grading_mode: "dql" | "dml" | "ddl";
  execution_time_ms: number;
  feynman_locked: boolean;
  diff: SqlDiffData | null;
  error_message?: string | null;
  fsrs_update?: {
    rating_applied: number;
    next_due: string;
  } | null;
}

export interface ResultDiffTableProps {
  mode: "idle" | "run" | "judge" | "error";
  runResult?: SqlRunResultData | null;
  judgeResult?: SqlJudgeResultData | null;
  errorMessage?: string | null;
}

function formatCellValue(val: unknown): string {
  if (val === null || val === undefined) {
    return "NULL";
  }
  if (typeof val === "object") {
    try {
      return JSON.stringify(val);
    } catch {
      return String(val);
    }
  }
  return String(val);
}

function areCellsEqual(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (a === null || b === null || a === undefined || b === undefined) {
    return a === b;
  }
  const strA = formatCellValue(a).trim();
  const strB = formatCellValue(b).trim();
  if (strA === strB) return true;

  const numA = Number(strA);
  const numB = Number(strB);
  if (
    strA !== "" &&
    strB !== "" &&
    !Number.isNaN(numA) &&
    !Number.isNaN(numB) &&
    Math.abs(numA - numB) < 1e-6
  ) {
    return true;
  }

  return false;
}

function CellDisplay({ value }: { value: unknown }) {
  if (value === null || value === undefined) {
    return (
      <span className="font-mono italic text-[var(--text-muted)]">NULL</span>
    );
  }
  return <span className="font-mono">{formatCellValue(value)}</span>;
}

export function ResultDiffTable({
  mode,
  runResult,
  judgeResult,
  errorMessage,
}: ResultDiffTableProps) {
  if (mode === "idle") {
    return (
      <Card>
        <CardContent className="flex items-center gap-3 p-4 text-sm text-[var(--text-secondary)]">
          <Terminal className="h-4 w-4 shrink-0 text-[var(--text-muted)]" />
          <span>
            Bấm <strong>Chạy thử (Run)</strong> để xem bảng dữ liệu thực tế hoặc{" "}
            <strong>Nộp bài (Submit Judge)</strong> để chấm điểm tự động trên
            Sandbox MySQL 8.0.
          </span>
        </CardContent>
      </Card>
    );
  }

  if (mode === "error") {
    return (
      <Alert variant="danger">
        <div className="flex items-start gap-2.5">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <div className="min-w-0">
            <AlertTitle>Không thể thực thi truy vấn SQL</AlertTitle>
            <AlertDescription className="font-mono text-xs break-words">
              {errorMessage || "Đã xảy ra lỗi khi kết nối Sandbox SQL Judge."}
            </AlertDescription>
          </div>
        </div>
      </Alert>
    );
  }

  if (mode === "run" && runResult) {
    return (
      <Card className="overflow-hidden">
        <CardHeader className="border-b border-[var(--border-default)] bg-[var(--bg-surface-muted)]/60 px-4 py-2.5">
          <CardTitle className="flex flex-wrap items-center justify-between gap-2 text-sm">
            <span className="flex items-center gap-2">
              <Table2 className="h-4 w-4 text-[var(--brand-primary)]" />
              Kết quả chạy thử (Run Query)
            </span>
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="secondary" className="font-mono">
                {runResult.row_count} dòng
              </Badge>
              <Badge variant="outline" className="font-mono">
                <Clock className="mr-1 h-3 w-3" />
                {runResult.execution_time_ms} ms
              </Badge>
              {runResult.truncated && (
                <Badge variant="warning">Giới hạn tối đa 500 dòng</Badge>
              )}
            </div>
          </CardTitle>
        </CardHeader>

        <CardContent className="p-0">
          {runResult.columns.length === 0 ? (
            <div className="p-4 text-sm text-[var(--text-secondary)]">
              {runResult.message ||
                `Thực thi thành công (${runResult.affected_rows ?? 0} dòng bị ảnh hưởng).`}
            </div>
          ) : (
            <div className="w-full overflow-x-auto">
              <table className="min-w-full border-collapse text-left text-xs">
                <thead className="bg-[var(--bg-surface-muted)] text-[var(--text-secondary)]">
                  <tr>
                    <th className="w-10 border-b border-r border-[var(--border-default)] px-3 py-2 font-mono font-semibold">
                      #
                    </th>
                    {runResult.columns.map((col, idx) => (
                      <th
                        key={`${col}-${idx}`}
                        className="whitespace-nowrap border-b border-[var(--border-default)] px-3 py-2 font-mono font-semibold"
                      >
                        {col}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {runResult.rows.length === 0 ? (
                    <tr>
                      <td
                        colSpan={runResult.columns.length + 1}
                        className="px-3 py-6 text-center text-sm text-[var(--text-secondary)]"
                      >
                        Truy vấn trả về 0 dòng dữ liệu.
                      </td>
                    </tr>
                  ) : (
                    runResult.rows.map((row, rowIdx) => (
                      <tr
                        key={rowIdx}
                        className="border-b border-[var(--border-default)] last:border-b-0 odd:bg-[var(--bg-surface)] even:bg-[var(--bg-surface-muted)]/35"
                      >
                        <td className="border-r border-[var(--border-default)] px-3 py-2 font-mono text-[var(--text-muted)]">
                          {rowIdx + 1}
                        </td>
                        {runResult.columns.map((_, colIdx) => (
                          <td
                            key={colIdx}
                            className="whitespace-nowrap px-3 py-2 text-[var(--text-primary)]"
                          >
                            <CellDisplay value={row[colIdx]} />
                          </td>
                        ))}
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    );
  }

  if (mode === "judge" && judgeResult) {
    const isAccepted = judgeResult.verdict === "Accepted";
    const isWrong = judgeResult.verdict === "Wrong Answer";

    const alertVariant = isAccepted
      ? "success"
      : isWrong
        ? "danger"
        : "warning";

    const diff = judgeResult.diff;
    const displayColumns =
      diff && diff.expected_columns.length >= diff.actual_columns.length
        ? diff.expected_columns
        : (diff?.actual_columns ?? []);

    return (
      <div className="space-y-3">
        <Alert variant={alertVariant}>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-start gap-2.5">
              {isAccepted ? (
                <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" />
              ) : isWrong ? (
                <XCircle className="mt-0.5 h-5 w-5 shrink-0" />
              ) : (
                <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" />
              )}
              <div className="space-y-1">
                <AlertTitle className="text-base font-semibold">
                  Kết quả chấm: {judgeResult.verdict}
                </AlertTitle>
                <AlertDescription>
                  {isAccepted &&
                    "Câu lệnh của bạn khớp hoàn toàn với kết quả chuẩn trên MySQL 8.0."}
                  {isWrong &&
                    (diff?.summary ||
                      "Kết quả chưa khớp với đáp án chuẩn. Kiểm tra chi tiết sai lệch ở bảng bên dưới.")}
                  {!isAccepted &&
                    !isWrong &&
                    (judgeResult.error_message ||
                      "Câu lệnh gặp lỗi cú pháp hoặc vượt quá giới hạn thời gian 3.000 ms.")}
                </AlertDescription>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="outline" className="font-mono uppercase">
                {judgeResult.grading_mode}
              </Badge>
              <Badge variant="outline" className="font-mono">
                <Clock className="mr-1 h-3 w-3" />
                {judgeResult.execution_time_ms} ms
              </Badge>
              {judgeResult.fsrs_update && (
                <Badge variant={isAccepted ? "success" : "warning"}>
                  FSRS Rating: {judgeResult.fsrs_update.rating_applied}
                </Badge>
              )}
            </div>
          </div>
        </Alert>

        {diff && diff.ddl_checks && diff.ddl_checks.length > 0 && (
          <Card className="overflow-hidden">
            <CardHeader className="border-b border-[var(--border-default)] bg-[var(--bg-surface-muted)]/60 px-4 py-2.5">
              <CardTitle className="text-sm">
                Kiểm tra cấu trúc & ràng buộc DDL
              </CardTitle>
            </CardHeader>
            <CardContent className="p-0">
              <div className="w-full overflow-x-auto">
                <table className="min-w-full border-collapse text-left text-xs">
                  <thead className="bg-[var(--bg-surface-muted)] text-[var(--text-secondary)]">
                    <tr>
                      <th className="border-b border-[var(--border-default)] px-3 py-2 font-semibold">
                        Hạng mục kiểm tra
                      </th>
                      <th className="border-b border-[var(--border-default)] px-3 py-2 font-semibold">
                        Trạng thái
                      </th>
                      <th className="border-b border-[var(--border-default)] px-3 py-2 font-semibold">
                        Chi tiết
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {diff.ddl_checks.map((item, idx) => (
                      <tr
                        key={idx}
                        className={cn(
                          "border-b border-[var(--border-default)] last:border-b-0",
                          item.passed
                            ? "bg-[var(--status-success-bg)]/30"
                            : "bg-[var(--status-danger-bg)]/60"
                        )}
                      >
                        <td className="whitespace-nowrap px-3 py-2 font-mono text-[var(--text-primary)]">
                          {item.check}
                        </td>
                        <td className="whitespace-nowrap px-3 py-2">
                          <Badge variant={item.passed ? "success" : "danger"}>
                            {item.passed ? "Đạt" : "Không đạt"}
                          </Badge>
                        </td>
                        <td className="px-3 py-2 text-[var(--text-secondary)]">
                          {item.detail ?? "-"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>
        )}

        {diff && diff.row_diffs.length > 0 && (
          <Card className="overflow-hidden">
            <CardHeader className="border-b border-[var(--border-default)] bg-[var(--bg-surface-muted)]/60 px-4 py-2.5">
              <CardTitle className="flex flex-wrap items-center justify-between gap-2 text-sm">
                <span>Bảng đối chiếu Expected vs Actual (Diff)</span>
                {diff.columns_match === false && (
                  <Badge variant="danger">Lệch tên hoặc số lượng cột</Badge>
                )}
              </CardTitle>
              {diff.columns_match === false && (
                <div className="mt-2 grid gap-2 text-xs font-mono sm:grid-cols-2">
                  <div className="rounded-[14px] bg-[var(--status-danger-bg)] px-3 py-1.5 text-[var(--status-danger)]">
                    Thực tế: [{diff.actual_columns.join(", ") || "trống"}]
                  </div>
                  <div className="rounded-[14px] bg-[var(--status-success-bg)] px-3 py-1.5 text-[var(--status-success)]">
                    Kỳ vọng: [{diff.expected_columns.join(", ") || "trống"}]
                  </div>
                </div>
              )}
            </CardHeader>

            <CardContent className="p-0">
              <div className="w-full overflow-x-auto">
                <table className="min-w-full border-collapse text-left text-xs">
                  <thead className="bg-[var(--bg-surface-muted)] text-[var(--text-secondary)]">
                    <tr>
                      <th className="border-b border-r border-[var(--border-default)] px-3 py-2 font-mono font-semibold">
                        Dòng
                      </th>
                      <th className="border-b border-r border-[var(--border-default)] px-3 py-2 font-semibold">
                        Trạng thái
                      </th>
                      {displayColumns.map((col, idx) => (
                        <th
                          key={`${col}-${idx}`}
                          className="whitespace-nowrap border-b border-[var(--border-default)] px-3 py-2 font-mono font-semibold"
                        >
                          {col}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {diff.row_diffs.map((rowDiff) => {
                      const isRowMatch = rowDiff.status === "match";
                      const statusLabel =
                        rowDiff.status === "match"
                          ? "Khớp"
                          : rowDiff.status === "missing"
                            ? "Thiếu dòng"
                            : rowDiff.status === "extra"
                              ? "Thừa dòng"
                              : "Lệch giá trị";

                      return (
                        <tr
                          key={rowDiff.row_index}
                          className={cn(
                            "border-b border-[var(--border-default)] last:border-b-0",
                            isRowMatch
                              ? "bg-[var(--status-success-bg)]/25"
                              : "bg-[var(--status-danger-bg)]/25"
                          )}
                        >
                          <td className="border-r border-[var(--border-default)] px-3 py-2 font-mono text-[var(--text-muted)]">
                            {rowDiff.row_index + 1}
                          </td>
                          <td className="whitespace-nowrap border-r border-[var(--border-default)] px-3 py-2">
                            <Badge variant={isRowMatch ? "success" : "danger"}>
                              {statusLabel}
                            </Badge>
                          </td>
                          {displayColumns.map((_, colIdx) => {
                            const actualVal = rowDiff.actual?.[colIdx];
                            const expectedVal = rowDiff.expected?.[colIdx];
                            const hasActual = rowDiff.actual !== null;
                            const hasExpected = rowDiff.expected !== null;
                            const cellMatches =
                              hasActual &&
                              hasExpected &&
                              areCellsEqual(actualVal, expectedVal);

                            return (
                              <td
                                key={colIdx}
                                className={cn(
                                  "whitespace-nowrap px-3 py-2 align-top",
                                  cellMatches
                                    ? "bg-[var(--status-success-bg)]/45 text-[var(--status-success)]"
                                    : "bg-[var(--status-danger-bg)]/70 text-[var(--status-danger)]"
                                )}
                              >
                                {cellMatches ? (
                                  <CellDisplay value={actualVal} />
                                ) : (
                                  <div className="space-y-0.5 text-[11px]">
                                    <div>
                                      <span className="font-semibold">
                                        Thực tế:{" "}
                                      </span>
                                      {hasActual ? (
                                        <CellDisplay value={actualVal} />
                                      ) : (
                                        <span className="italic">(không có)</span>
                                      )}
                                    </div>
                                    <div className="text-[var(--status-success)]">
                                      <span className="font-semibold">
                                        Kỳ vọng:{" "}
                                      </span>
                                      {hasExpected ? (
                                        <CellDisplay value={expectedVal} />
                                      ) : (
                                        <span className="italic">(không có)</span>
                                      )}
                                    </div>
                                  </div>
                                )}
                              </td>
                            );
                          })}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>
        )}
      </div>
    );
  }

  return null;
}
