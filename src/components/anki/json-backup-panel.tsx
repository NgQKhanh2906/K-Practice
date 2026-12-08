"use client";

import * as React from "react";
import {
  AlertTriangle,
  CheckCircle2,
  FileArchive,
  FileUp,
  HardDriveDownload,
} from "lucide-react";
import {
  type BackupPayload,
  backupPayloadSchema,
} from "@/lib/anki/backup-schema";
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
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { InfoTooltip } from "@/components/ui/info-tooltip";
import { useToast } from "@/components/ui/toast";

interface RestoreCounts {
  restored_subjects: number;
  restored_documents: number;
  restored_items: number;
  restored_cards: number;
  restored_logs: number;
  restored_attempts: number;
}

export function JsonBackupPanel() {
  const { toast } = useToast();
  const [downloading, setDownloading] = React.useState(false);
  const [backupError, setBackupError] = React.useState<string | null>(null);
  const [backupSuccess, setBackupSuccess] = React.useState<string | null>(null);

  const [selectedFileName, setSelectedFileName] = React.useState<string | null>(
    null
  );
  const [parsedPayload, setParsedPayload] = React.useState<BackupPayload | null>(
    null
  );
  const [parseError, setParseError] = React.useState<string | null>(null);
  const [confirmOpen, setConfirmOpen] = React.useState(false);
  const [restoring, setRestoring] = React.useState(false);
  const [restoreError, setRestoreError] = React.useState<string | null>(null);
  const [restoreResult, setRestoreResult] =
    React.useState<RestoreCounts | null>(null);

  const fileInputRef = React.useRef<HTMLInputElement | null>(null);

  const handleDownloadBackup = async () => {
    setDownloading(true);
    setBackupError(null);
    setBackupSuccess(null);

    try {
      const res = await fetch("/api/anki/backup", { method: "GET" });
      if (!res.ok) {
        const errJson = (await res.json().catch(() => null)) as {
          error?: { message?: string };
        } | null;
        throw new Error(
          errJson?.error?.message ?? "Không thể tải bản sao lưu dữ liệu."
        );
      }

      const disposition = res.headers.get("Content-Disposition") ?? "";
      const matched = /filename="([^"]+)"/.exec(disposition);
      const fileName =
        matched?.[1] ??
        `kpractice-backup-${new Date().toISOString().slice(0, 10)}.json`;

      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = fileName;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);

      const okMsg = `Đã tải xuống bản sao lưu ${fileName}.`;
      setBackupSuccess(okMsg);
      toast.success("Đã tải xuống bản sao lưu .json");
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : "Không thể tải xuống bản sao lưu.";
      setBackupError(msg);
      toast.error("Sao lưu thất bại", msg);
    } finally {
      setDownloading(false);
    }
  };

  const handleFileChange = async (
    event: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = event.target.files?.[0];
    setParseError(null);
    setRestoreError(null);
    setRestoreResult(null);
    setParsedPayload(null);

    if (!file) {
      setSelectedFileName(null);
      return;
    }

    setSelectedFileName(file.name);
    try {
      const rawText = await file.text();
      const rawJson: unknown = JSON.parse(rawText);
      const validated = backupPayloadSchema.safeParse(rawJson);
      if (!validated.success) {
        setParseError(
          "Tệp JSON không khớp cấu trúc sao lưu hợp lệ của K-Practice."
        );
        return;
      }
      setParsedPayload(validated.data);
    } catch {
      setParseError("Không thể đọc tệp JSON. Vui lòng kiểm tra lại tệp.");
    }
  };

  const handleConfirmRestore = async () => {
    if (!parsedPayload) return;
    setRestoring(true);
    setRestoreError(null);
    setRestoreResult(null);

    try {
      const res = await fetch("/api/anki/restore", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(parsedPayload),
      });
      const json = (await res.json()) as {
        data?: RestoreCounts;
        error?: { message?: string };
      };
      if (!res.ok || !json.data) {
        throw new Error(
          json.error?.message ?? "Không thể khôi phục dữ liệu từ tệp."
        );
      }
      setRestoreResult(json.data);
      setConfirmOpen(false);
      setParsedPayload(null);
      setSelectedFileName(null);
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
      toast.success("Đã khôi phục dữ liệu thành công");
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : "Đã xảy ra lỗi khi khôi phục dữ liệu.";
      setRestoreError(msg);
      toast.error("Khôi phục thất bại", msg);
    } finally {
      setRestoring(false);
    }
  };

  return (
    <div className="grid gap-5 md:grid-cols-2">
      {/* Backup Card */}
      <Card className="rounded-[24px]">
        <CardHeader>
          <CardTitle className="flex items-center gap-2.5">
            <span className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-[var(--bg-surface-muted)] text-[var(--brand-secondary)]">
              <HardDriveDownload className="h-4 w-4" />
            </span>
            <span>Sao lưu toàn bộ dữ liệu (.json)</span>
          </CardTitle>
          <CardDescription className="flex flex-wrap items-center gap-1.5">
            <span>
              Tải xuống bản sao lưu ngoại tuyến gồm môn học, tài liệu, câu hỏi,
              lịch ôn tập và nhật ký thi.
            </span>
            <InfoTooltip
              content="Bản sao lưu .json bỏ qua vector nhúng nặng (tái tạo lại được khi cần) nhưng giữ nguyên nội dung Markdown và toàn bộ trạng thái lịch ôn FSRS."
            />
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="rounded-[18px] bg-[var(--bg-surface-muted)] p-3.5 text-xs leading-relaxed text-[var(--text-secondary)]">
            Khuyến nghị sao lưu định kỳ mỗi tuần hoặc trước kỳ thi để phòng
            ngừa gián đoạn cơ sở dữ liệu đám mây miễn phí.
          </div>

          {backupError && (
            <Alert variant="danger">
              <AlertTriangle className="mb-1 h-4 w-4" />
              <AlertTitle>Lỗi tải bản sao lưu</AlertTitle>
              <AlertDescription>{backupError}</AlertDescription>
            </Alert>
          )}

          {backupSuccess && (
            <Alert variant="success">
              <CheckCircle2 className="mb-1 h-4 w-4" />
              <AlertTitle>Sao lưu hoàn tất</AlertTitle>
              <AlertDescription>{backupSuccess}</AlertDescription>
            </Alert>
          )}

          <Button
            type="button"
            variant="secondary"
            loading={downloading}
            loadingText="Đang tạo bản sao lưu..."
            onClick={() => void handleDownloadBackup()}
          >
            <HardDriveDownload className="h-4 w-4" />
            <span>Tải tệp sao lưu .json</span>
          </Button>
        </CardContent>
      </Card>

      {/* Restore Card */}
      <Card className="rounded-[24px]">
        <CardHeader>
          <CardTitle className="flex items-center gap-2.5">
            <span className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-[var(--bg-surface-muted)] text-[var(--brand-primary)]">
              <FileArchive className="h-4 w-4" />
            </span>
            <span>Khôi phục từ tệp sao lưu (.json)</span>
          </CardTitle>
          <CardDescription>
            Nạp lại toàn bộ dữ liệu vào tài khoản hiện tại một cách an toàn và
            giữ nguyên lịch ôn tập.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2 rounded-[18px] bg-[var(--bg-surface-muted)] p-3.5">
            <label
              htmlFor="anki-restore-file"
              className="block text-xs font-medium text-[var(--text-secondary)]"
            >
              Chọn tệp sao lưu (.json)
            </label>
            <input
              id="anki-restore-file"
              ref={fileInputRef}
              type="file"
              accept=".json,application/json"
              aria-label="Chọn tệp sao lưu JSON"
              onChange={(e) => void handleFileChange(e)}
              className="block w-full cursor-pointer rounded-full bg-[var(--bg-surface)] px-3 py-2 text-sm text-[var(--text-primary)] file:mr-3 file:rounded-full file:border-0 file:bg-[var(--bg-surface-muted)] file:px-3.5 file:py-1 file:text-xs file:font-medium file:text-[var(--text-primary)] hover:file:bg-[var(--border-default)]"
            />
            {selectedFileName && (
              <p className="px-1 text-xs text-[var(--text-secondary)]">
                Đã chọn: <span className="font-mono">{selectedFileName}</span>
              </p>
            )}
          </div>

          {parseError && (
            <Alert variant="danger">
              <AlertTriangle className="mb-1 h-4 w-4" />
              <AlertTitle>Tệp không hợp lệ</AlertTitle>
              <AlertDescription>{parseError}</AlertDescription>
            </Alert>
          )}

          {parsedPayload && (
            <div className="space-y-3 rounded-[18px] bg-[var(--bg-surface-muted)] p-3.5">
              <div className="flex flex-wrap gap-1.5">
                <Badge variant="outline">
                  {parsedPayload.subjects.length} môn học
                </Badge>
                <Badge variant="outline">
                  {parsedPayload.documents.length} tài liệu
                </Badge>
                <Badge variant="outline">
                  {parsedPayload.study_items.length} câu hỏi
                </Badge>
                <Badge variant="outline">
                  {parsedPayload.fsrs_cards.length} thẻ ôn
                </Badge>
                <Badge variant="outline">
                  {parsedPayload.review_logs.length} nhật ký
                </Badge>
                <Badge variant="outline">
                  {parsedPayload.exam_attempts.length} lượt thi
                </Badge>
              </div>
              <Button
                type="button"
                onClick={() => setConfirmOpen(true)}
                disabled={restoring}
              >
                <FileUp className="h-4 w-4" />
                Khôi phục dữ liệu
              </Button>
            </div>
          )}

          {restoreError && (
            <Alert variant="danger">
              <AlertTriangle className="mb-1 h-4 w-4" />
              <AlertTitle>Khôi phục thất bại</AlertTitle>
              <AlertDescription>{restoreError}</AlertDescription>
            </Alert>
          )}

          {restoreResult && (
            <Alert variant="success">
              <CheckCircle2 className="mb-1 h-4 w-4" />
              <AlertTitle>Khôi phục dữ liệu thành công</AlertTitle>
              <AlertDescription>
                Đã nạp {restoreResult.restored_subjects} môn học,{" "}
                {restoreResult.restored_documents} tài liệu,{" "}
                {restoreResult.restored_items} câu hỏi,{" "}
                {restoreResult.restored_cards} thẻ ôn,{" "}
                {restoreResult.restored_logs} nhật ký ôn tập và{" "}
                {restoreResult.restored_attempts} bài thi.
              </AlertDescription>
            </Alert>
          )}
        </CardContent>
      </Card>

      <Dialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Xác nhận khôi phục dữ liệu</DialogTitle>
            <DialogDescription>
              Dữ liệu từ tệp sao lưu sẽ được nhập vào tài khoản hiện tại trong
              một transaction MySQL. Các bản ghi trùng mã thuộc tài khoản này
              sẽ được cập nhật đồng bộ.
            </DialogDescription>
          </DialogHeader>
          {parsedPayload && (
            <div className="mt-3 rounded-[18px] bg-[var(--bg-surface-muted)] p-3.5 text-sm text-[var(--text-secondary)]">
              Sẵn sàng khôi phục{" "}
              <strong className="text-[var(--text-primary)]">
                {parsedPayload.subjects.length}
              </strong>{" "}
              môn học và{" "}
              <strong className="text-[var(--text-primary)]">
                {parsedPayload.study_items.length}
              </strong>{" "}
              câu hỏi/bài tập.
            </div>
          )}
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setConfirmOpen(false)}
              disabled={restoring}
            >
              Hủy
            </Button>
            <Button
              type="button"
              loading={restoring}
              loadingText="Đang khôi phục..."
              onClick={() => void handleConfirmRestore()}
            >
              <span>Xác nhận khôi phục</span>
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
