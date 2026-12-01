"use client";

import * as React from "react";
import {
  AlertTriangle,
  CheckCircle2,
  FileUp,
  FolderOpen,
  UploadCloud,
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
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { cn } from "@/lib/utils";

export interface IngestSubjectOption {
  id: string;
  name: string;
  code: string | null;
  color: string;
}

export interface CreatedDocumentSummary {
  id: string;
  subject_id: string;
  title: string;
  source_type: string;
  parse_status:
    | "pending"
    | "processing"
    | "paused_rate_limit"
    | "completed"
    | "failed";
  total_pages: number;
  processed_pages: number;
  pre_parsed_mode?: string;
}

interface IngestionDropzoneProps {
  subjects: IngestSubjectOption[];
  selectedSubjectId: string;
  onSelectSubject: (subjectId: string) => void;
  onDocumentCreated: (doc: CreatedDocumentSummary) => void;
}

const MAX_DOC_BYTES = 25 * 1024 * 1024;
const MAX_IMAGE_HTML_BYTES = 5 * 1024 * 1024;

function detectFileType(
  file: File
): "pdf" | "docx" | "image" | "html_dblab" | null {
  const name = file.name.toLowerCase();
  const type = file.type.toLowerCase();

  if (type === "application/pdf" || name.endsWith(".pdf")) return "pdf";
  if (type.includes("wordprocessingml") || name.endsWith(".docx")) return "docx";
  if (type.startsWith("image/") || /\.(png|jpe?g|webp)$/i.test(name)) {
    return "image";
  }
  if (type.includes("html") || /\.(html?|htm)$/i.test(name)) {
    return "html_dblab";
  }
  return null;
}

export function IngestionDropzone({
  subjects,
  selectedSubjectId,
  onSelectSubject,
  onDocumentCreated,
}: IngestionDropzoneProps) {
  const fileInputRef = React.useRef<HTMLInputElement | null>(null);
  const [dragActive, setDragActive] = React.useState(false);
  const [uploading, setUploading] = React.useState(false);
  const [uploadStatusText, setUploadStatusText] = React.useState<string | null>(
    null
  );
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);
  const [pickerNotice, setPickerNotice] = React.useState<string | null>(null);

  const googleApiKey = process.env.NEXT_PUBLIC_GOOGLE_API_KEY?.trim() ?? "";
  const googleAppId = process.env.NEXT_PUBLIC_GOOGLE_APP_ID?.trim() ?? "";

  const uploadSingleFile = async (file: File) => {
    const detected = detectFileType(file);
    if (!detected) {
      throw new Error(
        `Tệp "${file.name}" không đúng định dạng hỗ trợ (PDF, DOCX, PNG/JPG/WebP, HTML).`
      );
    }

    const maxBytes =
      detected === "image" || detected === "html_dblab"
        ? MAX_IMAGE_HTML_BYTES
        : MAX_DOC_BYTES;
    if (file.size > maxBytes) {
      const maxMb = Math.round(maxBytes / (1024 * 1024));
      throw new Error(
        `Tệp "${file.name}" vượt quá giới hạn ${maxMb} MB cho định dạng ${detected.toUpperCase()}.`
      );
    }

    const formData = new FormData();
    formData.set("subject_id", selectedSubjectId);
    formData.set("title", file.name);
    formData.set("source_type", detected);
    formData.set("file", file);

    const res = await fetch("/api/documents", {
      method: "POST",
      body: formData,
    });

    const payload = (await res.json()) as {
      data?: {
        id: string;
        parse_status: CreatedDocumentSummary["parse_status"];
        total_pages: number;
        processed_pages: number;
        pre_parsed_mode?: string;
      };
      error?: { code?: string; message?: string };
    };

    if (!res.ok || !payload.data) {
      throw new Error(
        payload.error?.message || `Không thể tải lên tệp "${file.name}".`
      );
    }

    onDocumentCreated({
      id: payload.data.id,
      subject_id: selectedSubjectId,
      title: file.name,
      source_type: detected,
      parse_status: payload.data.parse_status,
      total_pages: payload.data.total_pages,
      processed_pages: payload.data.processed_pages,
      pre_parsed_mode: payload.data.pre_parsed_mode,
    });
  };

  const handleFilesSelected = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    if (!selectedSubjectId) {
      setErrorMsg("Vui lòng chọn môn học đích trước khi tải tệp lên.");
      return;
    }

    setErrorMsg(null);
    setPickerNotice(null);
    setUploading(true);

    const files = Array.from(fileList);
    let successCount = 0;
    const errors: string[] = [];

    for (let i = 0; i < files.length; i += 1) {
      const file = files[i];
      setUploadStatusText(
        `Đang tiền xử lý (${i + 1}/${files.length}): ${file.name}...`
      );
      try {
        await uploadSingleFile(file);
        successCount += 1;
      } catch (err) {
        errors.push(
          err instanceof Error ? err.message : `Lỗi tải lên ${file.name}.`
        );
      }
    }

    setUploading(false);
    setUploadStatusText(
      successCount > 0
        ? `Đã nạp ${successCount}/${files.length} tài liệu vào hàng đợi xử lý.`
        : null
    );
    if (errors.length > 0) {
      setErrorMsg(errors.join(" "));
    }
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  };

  const handleGoogleDrivePicker = () => {
    setErrorMsg(null);
    setPickerNotice(null);

    if (!selectedSubjectId) {
      setErrorMsg("Vui lòng chọn môn học đích trước khi chọn từ Google Drive.");
      return;
    }

    if (!googleApiKey) {
      setPickerNotice(
        "Chưa cấu hình NEXT_PUBLIC_GOOGLE_API_KEY trong biến môi trường. Vui lòng thiết lập Google API Key và đăng nhập bằng Google (phạm vi drive.file) hoặc kéo-thả tệp trực tiếp từ máy."
      );
      return;
    }

    const win = window as unknown as {
      gapi?: {
        load: (api: string, cb: () => void) => void;
      };
      google?: {
        picker?: {
          PickerBuilder: new () => {
            addView: (view: unknown) => unknown;
            setDeveloperKey: (key: string) => unknown;
            setAppId: (appId: string) => unknown;
            setCallback: (
              cb: (data: {
                action: string;
                docs?: Array<{ id: string; name: string }>;
              }) => void
            ) => unknown;
            build: () => { setVisible: (visible: boolean) => void };
          };
          ViewId: { DOCS: unknown };
          Action: { PICKED: string };
        };
      };
    };

    const launchPicker = () => {
      if (!win.gapi) {
        setPickerNotice(
          "Không thể tải Google Picker API. Hãy thử tải lại trang hoặc kéo-thả tệp trực tiếp."
        );
        return;
      }

      win.gapi.load("picker", () => {
        const pickerNs = win.google?.picker;
        if (!pickerNs) {
          setPickerNotice(
            "Google Picker chưa sẵn sàng. Bạn có thể tải tệp trực tiếp từ máy."
          );
          return;
        }

        const builder = new pickerNs.PickerBuilder();
        builder.addView(pickerNs.ViewId.DOCS);
        builder.setDeveloperKey(googleApiKey);
        if (googleAppId) {
          builder.setAppId(googleAppId);
        }
        builder.setCallback(async (data) => {
          if (data.action !== pickerNs.Action.PICKED || !data.docs?.length) {
            return;
          }
          const picked = data.docs[0];
          setUploading(true);
          setUploadStatusText(`Đang tải "${picked.name}" từ Google Drive...`);
          try {
            const res = await fetch("/api/documents", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                subject_id: selectedSubjectId,
                title: picked.name,
                source_type: "gdrive",
                external_id: picked.id,
              }),
            });
            const payload = (await res.json()) as {
              data?: {
                id: string;
                parse_status: CreatedDocumentSummary["parse_status"];
                total_pages: number;
                processed_pages: number;
                pre_parsed_mode?: string;
              };
              error?: { message?: string };
            };
            if (!res.ok || !payload.data) {
              throw new Error(
                payload.error?.message ||
                  "Không thể nhập tệp từ Google Drive."
              );
            }
            onDocumentCreated({
              id: payload.data.id,
              subject_id: selectedSubjectId,
              title: picked.name,
              source_type: "gdrive",
              parse_status: payload.data.parse_status,
              total_pages: payload.data.total_pages,
              processed_pages: payload.data.processed_pages,
              pre_parsed_mode: payload.data.pre_parsed_mode,
            });
            setUploadStatusText(`Đã nạp "${picked.name}" từ Google Drive.`);
          } catch (err) {
            setErrorMsg(
              err instanceof Error
                ? err.message
                : "Lỗi nhập tệp từ Google Drive."
            );
          } finally {
            setUploading(false);
          }
        });

        const picker = builder.build();
        picker.setVisible(true);
      });
    };

    if (win.gapi) {
      launchPicker();
      return;
    }

    const existingScript = document.querySelector<HTMLScriptElement>(
      'script[src="https://apis.google.com/js/api.js"]'
    );
    if (existingScript) {
      existingScript.addEventListener("load", launchPicker, { once: true });
      return;
    }

    const script = document.createElement("script");
    script.src = "https://apis.google.com/js/api.js";
    script.async = true;
    script.onload = launchPicker;
    script.onerror = () => {
      setPickerNotice(
        "Không tải được Google API script. Vui lòng kiểm tra kết nối mạng hoặc tải tệp trực tiếp."
      );
    };
    document.body.appendChild(script);
  };

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <CardTitle className="flex items-center gap-2">
              <UploadCloud className="h-5 w-5 text-[var(--brand-primary)]" />
              <span>Nạp tài liệu đa nguồn</span>
            </CardTitle>
            <CardDescription className="mt-1">
              Tiền xử lý không tốn token AI cho DOCX (OMML sang LaTeX) và PDF có lớp chữ trước khi chia lô 12 trang.
            </CardDescription>
          </div>
          <div className="flex flex-wrap gap-1.5">
            <Badge variant="secondary">PDF &le; 25 MB</Badge>
            <Badge variant="secondary">DOCX &le; 25 MB</Badge>
            <Badge variant="secondary">Ảnh / HTML &le; 5 MB</Badge>
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-[1fr_auto] md:items-end">
          <div className="space-y-1.5">
            <Label htmlFor="ingest-subject-select">Môn học đích</Label>
            <Select
              id="ingest-subject-select"
              value={selectedSubjectId}
              onChange={(e) => onSelectSubject(e.target.value)}
              disabled={uploading || subjects.length === 0}
            >
              {subjects.length === 0 ? (
                <option value="">Chưa có môn học nào</option>
              ) : (
                subjects.map((subj) => (
                  <option key={subj.id} value={subj.id}>
                    {subj.code ? `[${subj.code}] ` : ""}
                    {subj.name}
                  </option>
                ))
              )}
            </Select>
          </div>

          <Button
            type="button"
            variant="outline"
            onClick={handleGoogleDrivePicker}
            disabled={uploading || subjects.length === 0}
            className="w-full md:w-auto"
          >
            <FolderOpen className="h-4 w-4" />
            <span>Chọn từ Google Drive</span>
          </Button>
        </div>

        <div
          role="button"
          tabIndex={0}
          onClick={() => !uploading && fileInputRef.current?.click()}
          onKeyDown={(e) => {
            if ((e.key === "Enter" || e.key === " ") && !uploading) {
              e.preventDefault();
              fileInputRef.current?.click();
            }
          }}
          onDragOver={(e) => {
            e.preventDefault();
            if (!uploading) setDragActive(true);
          }}
          onDragLeave={() => setDragActive(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragActive(false);
            if (!uploading) {
              void handleFilesSelected(e.dataTransfer.files);
            }
          }}
          className={cn(
            "flex cursor-pointer flex-col items-center justify-center rounded-lg border-2 border-dashed px-4 py-8 text-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)]",
            dragActive
              ? "border-[var(--brand-primary)] bg-[var(--status-info-bg)]/40"
              : "border-[var(--border-default)] bg-[var(--bg-surface-muted)]/40 hover:border-[var(--brand-primary)]/60",
            uploading && "cursor-not-allowed opacity-70"
          )}
        >
          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept=".pdf,.docx,.png,.jpg,.jpeg,.webp,.html,.htm"
            className="hidden"
            onChange={(e) => void handleFilesSelected(e.target.files)}
          />
          <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-[var(--bg-surface)] text-[var(--brand-primary)] shadow-sm">
            <FileUp className="h-6 w-6" />
          </div>
          <p className="text-sm font-medium text-[var(--text-primary)]">
            {uploading
              ? "Đang tải lên và tiền xử lý tài liệu..."
              : "Kéo-thả tệp vào đây hoặc bấm để chọn nhiều tệp"}
          </p>
          <p className="mt-1 text-xs text-[var(--text-secondary)]">
            Hỗ trợ .pdf, .docx, .png, .jpg, .webp và .html (DBLab PTIT)
          </p>
        </div>

        {uploadStatusText && (
          <Alert variant="info">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <AlertDescription className="flex items-center gap-2">
              <span>{uploadStatusText}</span>
            </AlertDescription>
          </Alert>
        )}

        {pickerNotice && (
          <Alert variant="warning">
            <AlertTitle className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4" />
              <span>Thông báo Google Drive Picker</span>
            </AlertTitle>
            <AlertDescription>{pickerNotice}</AlertDescription>
          </Alert>
        )}

        {errorMsg && (
          <Alert variant="danger">
            <AlertTitle className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4" />
              <span>Không thể nạp tài liệu</span>
            </AlertTitle>
            <AlertDescription>{errorMsg}</AlertDescription>
          </Alert>
        )}
      </CardContent>
    </Card>
  );
}
