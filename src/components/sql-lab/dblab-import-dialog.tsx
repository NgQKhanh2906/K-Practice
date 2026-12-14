"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  CheckCircle2,
  Database,
  FileCode2,
  Sparkles,
  UploadCloud,
} from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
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
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/components/ui/toast";
import type { SqlTaxonomyTag } from "@/lib/db/schema";
import { SQL_TAXONOMY_LIST } from "@/lib/shared/sql-taxonomy";
import { cn } from "@/lib/utils";

export interface DblabSubjectOption {
  id: string;
  name: string;
  code: string | null;
}

interface PreviewResult {
  code: string;
  title: string;
  prompt_markdown: string;
  sample_tables: Array<{ tableName: string; headers: string[] }>;
}

export interface DblabImportDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  subjects: DblabSubjectOption[];
  onImported: () => Promise<void> | void;
}

export function DblabImportDialog({
  open,
  onOpenChange,
  subjects,
  onImported,
}: DblabImportDialogProps) {
  const router = useRouter();
  const { toast } = useToast();

  const defaultSubjectId = React.useMemo(() => {
    const dbSubj = subjects.find((s) =>
      `${s.name} ${s.code ?? ""}`.toLowerCase().includes("cơ sở dữ liệu")
    );
    return dbSubj?.id ?? subjects[0]?.id ?? "";
  }, [subjects]);

  const [selectedSubjectId, setSelectedSubjectId] = React.useState("");
  const effectiveSubjectId = selectedSubjectId || defaultSubjectId;
  const [mode, setMode] = React.useState<"ai" | "manual">("ai");
  const [filename, setFilename] = React.useState("");
  const [htmlContent, setHtmlContent] = React.useState("");
  const [preview, setPreview] = React.useState<PreviewResult | null>(null);
  const [previewLoading, setPreviewLoading] = React.useState(false);

  // Manual fields
  const [difficultyLevel, setDifficultyLevel] = React.useState<number>(2);
  const [gradingMode, setGradingMode] = React.useState<"dql" | "dml" | "ddl">(
    "dql"
  );
  const [taxonomyTag, setTaxonomyTag] =
    React.useState<SqlTaxonomyTag>("09_retrieval");
  const [setupDdl, setSetupDdl] = React.useState("");
  const [seedDml, setSeedDml] = React.useState("");
  const [referenceSql, setReferenceSql] = React.useState("");
  const [verifyInSandbox, setVerifyInSandbox] = React.useState(true);

  const [submitting, setSubmitting] = React.useState(false);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);

  const handleDialogOpenChange = (nextOpen: boolean) => {
    if (!nextOpen) {
      setErrorMsg(null);
    }
    onOpenChange(nextOpen);
  };

  const runPreview = async (rawHtml: string, name: string) => {
    if (!rawHtml.trim()) return;
    setPreviewLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/sql-lab/import-html", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          html_content: rawHtml,
          filename: name || undefined,
          preview_only: true,
        }),
      });
      const json = (await res.json()) as {
        data?: PreviewResult;
        error?: { message?: string };
      };
      if (!res.ok || !json.data) {
        setPreview(null);
        setErrorMsg(
          json.error?.message ?? "Không thể phân tích tệp HTML đề bài."
        );
        return;
      }
      setPreview(json.data);
    } catch {
      setErrorMsg("Lỗi kết nối khi xem trước tệp HTML.");
    } finally {
      setPreviewLoading(false);
    }
  };

  const handleFileChange = async (
    event: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = event.target.files?.[0];
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      setErrorMsg("Tệp HTML vượt quá giới hạn 2 MB.");
      return;
    }
    const text = await file.text();
    setFilename(file.name);
    setHtmlContent(text);
    await runPreview(text, file.name);
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!effectiveSubjectId) {
      setErrorMsg("Vui lòng chọn môn học để gắn bài tập SQL.");
      return;
    }
    if (!htmlContent.trim()) {
      setErrorMsg("Vui lòng chọn tệp .html hoặc dán mã nguồn HTML đề bài.");
      return;
    }
    if (mode === "manual" && !referenceSql.trim()) {
      setErrorMsg("Chế độ thủ công yêu cầu nhập câu lệnh SQL đáp án mẫu.");
      return;
    }

    setSubmitting(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/sql-lab/import-html", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          subject_id: effectiveSubjectId,
          filename: filename || undefined,
          html_content: htmlContent,
          mode,
          difficulty_level: difficultyLevel,
          verify_in_sandbox: verifyInSandbox,
          manual_grading_mode: gradingMode,
          manual_taxonomy_tag: taxonomyTag,
          manual_setup_ddl: setupDdl,
          manual_seed_dml: seedDml,
          manual_reference_sql: referenceSql,
        }),
      });
      const json = (await res.json()) as {
        data?: {
          study_item_id: string;
          title: string;
          sandbox_verified: boolean;
          sandbox_note: string | null;
        };
        error?: { message?: string };
      };

      if (!res.ok || !json.data) {
        setErrorMsg(
          json.error?.message ?? "Không thể nhập đề SQL lúc này. Vui lòng thử lại."
        );
        return;
      }

      toast.success(
        `Đã nhập bài tập "${json.data.title}"`,
        json.data.sandbox_verified
          ? "Đã tự kiểm chứng thành công trên SQL Sandbox MySQL 8.0."
          : json.data.sandbox_note ?? "Đã lưu vào phòng SQL Lab."
      );
      await onImported();
      onOpenChange(false);
      router.push(`/sql-lab/${json.data.study_item_id}`);
    } catch {
      setErrorMsg("Mất kết nối máy chủ khi nhập đề SQL.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={handleDialogOpenChange}>
      <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Database className="h-5 w-5 text-[var(--brand-primary)]" />
            <span>Import đề bài SQL (.html DBLab PTIT)</span>
          </DialogTitle>
          <DialogDescription>
            Tải lên tệp .html xuất từ DBLab (tối đa 2 MB) hoặc dán mã HTML để
            tạo bài thực hành trên MySQL 8.0 Sandbox cô lập.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="dblab-subject">Môn học lưu trữ</Label>
              <Select
                id="dblab-subject"
                value={effectiveSubjectId}
                onChange={(e) => setSelectedSubjectId(e.target.value)}
              >
                {subjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.code ? `[${s.code}] ${s.name}` : s.name}
                  </option>
                ))}
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="dblab-difficulty">Độ khó</Label>
              <Select
                id="dblab-difficulty"
                value={String(difficultyLevel)}
                onChange={(e) => setDifficultyLevel(Number(e.target.value))}
              >
                <option value="1">1 - Rất dễ</option>
                <option value="2">2 - Dễ</option>
                <option value="3">3 - Trung bình</option>
                <option value="4">4 - Khó</option>
                <option value="5">5 - Rất khó</option>
              </Select>
            </div>
          </div>

          {/* Mode Toggle */}
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <button
              type="button"
              onClick={() => setMode("ai")}
              className={cn(
                "flex items-start gap-2.5 rounded-[18px] border p-3 text-left transition-[background-color,border-color] duration-150",
                mode === "ai"
                  ? "border-[var(--brand-primary)] bg-[var(--brand-primary)]/10"
                  : "border-[var(--border-default)] bg-[var(--bg-surface)] hover:bg-[var(--bg-surface-muted)]/60"
              )}
            >
              <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-[var(--brand-primary)]" />
              <div className="min-w-0">
                <p className="text-xs font-semibold text-[var(--text-primary)]">
                  Tự sinh Sandbox bằng AI (Gemini)
                </p>
                <p className="text-[11px] text-[var(--text-secondary)]">
                  Tự động tạo CREATE TABLE, dữ liệu mẫu, đáp án, Faded &amp;
                  Parsons từ đề HTML.
                </p>
              </div>
            </button>

            <button
              type="button"
              onClick={() => setMode("manual")}
              className={cn(
                "flex items-start gap-2.5 rounded-[18px] border p-3 text-left transition-[background-color,border-color] duration-150",
                mode === "manual"
                  ? "border-[var(--brand-primary)] bg-[var(--brand-primary)]/10"
                  : "border-[var(--border-default)] bg-[var(--bg-surface)] hover:bg-[var(--bg-surface-muted)]/60"
              )}
            >
              <FileCode2 className="mt-0.5 h-4 w-4 shrink-0 text-[var(--brand-sky)]" />
              <div className="min-w-0">
                <p className="text-xs font-semibold text-[var(--text-primary)]">
                  Tự nhập SQL chuẩn (Không cần AI Key)
                </p>
                <p className="text-[11px] text-[var(--text-secondary)]">
                  Tách đề bài từ HTML và tự điền DDL, dữ liệu mẫu &amp; câu lệnh
                  đáp án.
                </p>
              </div>
            </button>
          </div>

          {/* File Upload + Paste */}
          <div className="space-y-2 rounded-[20px] border border-dashed border-[var(--border-strong)] bg-[var(--bg-surface-muted)]/45 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Label
                htmlFor="dblab-file-input"
                className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-[var(--brand-primary)]"
              >
                <UploadCloud className="h-4 w-4" />
                <span>
                  {filename ? `Đã chọn: ${filename}` : "Chọn tệp .html / .htm từ máy"}
                </span>
              </Label>
              <Input
                id="dblab-file-input"
                type="file"
                accept=".html,.htm,text/html"
                onChange={(e) => void handleFileChange(e)}
                className="max-w-[260px] text-xs"
              />
            </div>

            <Textarea
              value={htmlContent}
              onChange={(e) => setHtmlContent(e.target.value)}
              rows={3}
              placeholder="Hoặc dán trực tiếp nội dung HTML của trang bài tập DBLab vào đây..."
              className="font-mono text-xs"
            />
            {htmlContent.trim() && (
              <div className="flex justify-end">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  loading={previewLoading}
                  loadingText="Đang đọc HTML..."
                  onClick={() => void runPreview(htmlContent, filename)}
                >
                  Xem trước đề đã tách
                </Button>
              </div>
            )}
          </div>

          {/* Parsed Preview */}
          {preview && (
            <div className="space-y-2 rounded-[18px] border border-[var(--status-success)]/40 bg-[var(--status-success-bg)]/45 p-3.5 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <CheckCircle2 className="h-4 w-4 text-[var(--status-success)]" />
                <span className="font-semibold text-[var(--text-primary)]">
                  {preview.title}
                </span>
                <Badge variant="outline" className="font-mono text-[10px]">
                  {preview.code}
                </Badge>
              </div>
              {preview.sample_tables.length > 0 && (
                <p className="text-[var(--text-secondary)]">
                  Bảng mẫu phát hiện:{" "}
                  <span className="font-mono font-medium text-[var(--text-primary)]">
                    {preview.sample_tables.map((t) => t.tableName).join(", ")}
                  </span>
                </p>
              )}
            </div>
          )}

          {/* Manual Mode SQL Fields */}
          {mode === "manual" && (
            <div className="space-y-3 rounded-[20px] border border-[var(--border-default)] bg-[var(--bg-surface)] p-4">
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="manual-grading-mode">Chế độ chấm</Label>
                  <Select
                    id="manual-grading-mode"
                    value={gradingMode}
                    onChange={(e) =>
                      setGradingMode(e.target.value as "dql" | "dml" | "ddl")
                    }
                  >
                    <option value="dql">DQL (SELECT)</option>
                    <option value="dml">DML (INSERT / UPDATE / DELETE)</option>
                    <option value="ddl">DDL (CREATE / ALTER TABLE)</option>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="manual-taxonomy">Nhóm kỹ năng Taxonomy</Label>
                  <Select
                    id="manual-taxonomy"
                    value={taxonomyTag}
                    onChange={(e) =>
                      setTaxonomyTag(e.target.value as SqlTaxonomyTag)
                    }
                  >
                    {SQL_TAXONOMY_LIST.map((tax) => (
                      <option key={tax.id} value={tax.id}>
                        {tax.code}. {tax.name}
                      </option>
                    ))}
                  </Select>
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="manual-ddl">
                  Lệnh tạo bảng (setup_ddl_sql — để trống nếu là bài DDL)
                </Label>
                <Textarea
                  id="manual-ddl"
                  value={setupDdl}
                  onChange={(e) => setSetupDdl(e.target.value)}
                  rows={3}
                  className="font-mono text-xs"
                  placeholder="CREATE TABLE sinhvien (id INT PRIMARY KEY, ten VARCHAR(100));"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="manual-seed">Dữ liệu mẫu (seed_dml_sql)</Label>
                <Textarea
                  id="manual-seed"
                  value={seedDml}
                  onChange={(e) => setSeedDml(e.target.value)}
                  rows={2}
                  className="font-mono text-xs"
                  placeholder="INSERT INTO sinhvien VALUES (1, 'An'), (2, 'Binh');"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="manual-ref">
                  Câu lệnh đáp án chuẩn (reference_sql) *
                </Label>
                <Textarea
                  id="manual-ref"
                  value={referenceSql}
                  onChange={(e) => setReferenceSql(e.target.value)}
                  rows={3}
                  className="font-mono text-xs"
                  placeholder="SELECT id, ten FROM sinhvien ORDER BY id ASC;"
                />
              </div>
            </div>
          )}

          <label className="flex cursor-pointer items-center justify-between gap-3 rounded-[16px] border border-[var(--border-default)] bg-[var(--bg-surface-muted)]/45 px-3.5 py-2.5 text-xs">
            <span className="font-medium text-[var(--text-primary)]">
              Tự động chạy thử đáp án chuẩn trên MySQL 8.0 Sandbox (sbx_%) để
              xác minh trước khi lưu
            </span>
            <input
              type="checkbox"
              checked={verifyInSandbox}
              onChange={(e) => setVerifyInSandbox(e.target.checked)}
              className="h-4 w-4 accent-[var(--brand-primary)]"
            />
          </label>

          {errorMsg && (
            <Alert variant="danger">
              <AlertDescription>{errorMsg}</AlertDescription>
            </Alert>
          )}

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={submitting}
            >
              Hủy
            </Button>
            <Button
              type="submit"
              loading={submitting}
              loadingText={
                mode === "ai"
                  ? "Đang sinh & xác minh Sandbox..."
                  : "Đang lưu bài SQL..."
              }
            >
              <UploadCloud className="h-4 w-4" />
              <span>Nhập vào SQL Lab</span>
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
