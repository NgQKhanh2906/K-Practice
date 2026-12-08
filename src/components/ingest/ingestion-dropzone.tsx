"use client";

import * as React from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Cloud,
  FileText,
  FileType2,
  FileUp,
  FolderOpen,
  Image as ImageIcon,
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
import { InfoTooltip } from "@/components/ui/info-tooltip";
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

type SourceTabKey = "pdf" | "docx" | "text" | "image" | "gdrive";

const SOURCE_TABS: Array<{
  key: SourceTabKey;
  label: string;
  accept: string;
  limitLabel: string;
  title: string;
  description: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  {
    key: "pdf",
    label: "PDF",
    accept: ".pdf",
    limitLabel: "Tối đa 25 MB",
    title: "Kéo-thả tệp PDF vào đây hoặc bấm để chọn",
    description:
      "Hệ thống đọc văn bản trực tiếp hoặc nhận diện trang scan tự động để tách câu hỏi.",
    icon: FileText,
  },
  {
    key: "docx",
    label: "Word .docx",
    accept: ".docx",
    limitLabel: "Tối đa 25 MB",
    title: "Kéo-thả tài liệu Word .docx vào đây hoặc bấm để chọn",
    description:
      "Giữ nguyên công thức toán học trong tài liệu Word khi tách thành câu hỏi.",
    icon: FileType2,
  },
  {
    key: "text",
    label: "Văn bản .txt/.md",
    accept: ".txt,.md,.markdown",
    limitLabel: "Tối đa 5 MB",
    title: "Kéo-thả tệp văn bản (.txt, .md) vào đây hoặc bấm để chọn",
    description:
      "Nạp nhanh đề cương, ghi chú hoặc bộ câu hỏi văn bản thuần để AI tách và lập chỉ mục.",
    icon: FileText,
  },
  {
    key: "image",
    label: "Ảnh chụp",
    accept: ".png,.jpg,.jpeg,.webp",
    limitLabel: "Tối đa 5 MB",
    title: "Kéo-thả ảnh chụp đề thi (PNG, JPG, WebP) hoặc bấm để chọn",
    description:
      "Lưu ảnh gốc để đối chiếu trực tiếp cạnh câu hỏi trong bước Hậu kiểm.",
    icon: ImageIcon,
  },
  {
    key: "gdrive",
    label: "Google Drive",
    accept: ".pdf,.docx,.png,.jpg,.jpeg,.webp",
    limitLabel: "Phạm vi drive.file",
    title: "Chọn tài liệu trực tiếp từ Google Drive",
    description:
      "Kết nối qua Google Picker với quyền chỉ đọc tệp được chọn để nạp trực tiếp vào hàng đợi.",
    icon: Cloud,
  },
];

const MAX_DOC_BYTES = 25 * 1024 * 1024;
const MAX_IMAGE_HTML_BYTES = 5 * 1024 * 1024;

function detectFileType(
  file: File
): "pdf" | "docx" | "text" | "image" | "html_dblab" | null {
  const name = file.name.toLowerCase();
  const type = file.type.toLowerCase();

  if (type === "application/pdf" || name.endsWith(".pdf")) return "pdf";
  if (type.includes("wordprocessingml") || name.endsWith(".docx")) return "docx";
  if (
    type === "text/plain" ||
    type === "text/markdown" ||
    /\.(txt|md|markdown)$/i.test(name)
  ) {
    return "text";
  }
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
  const [activeTab, setActiveTab] = React.useState<SourceTabKey>("pdf");
  const [dragActive, setDragActive] = React.useState(false);
  const [uploading, setUploading] = React.useState(false);
  const [uploadStatusText, setUploadStatusText] = React.useState<string | null>(
    null
  );
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);
  const [pickerNotice, setPickerNotice] = React.useState<string | null>(null);

  const googleApiKey = process.env.NEXT_PUBLIC_GOOGLE_API_KEY?.trim() ?? "";
  const googleAppId = process.env.NEXT_PUBLIC_GOOGLE_APP_ID?.trim() ?? "";

  const currentTabMeta =
    SOURCE_TABS.find((t) => t.key === activeTab) ?? SOURCE_TABS[0];

  const uploadSingleFile = async (file: File) => {
    const detected = detectFileType(file);
    if (!detected) {
      throw new Error(
        `Tệp "${file.name}" không đúng định dạng hỗ trợ (PDF, DOCX, TXT/MD, PNG/JPG/WebP, HTML).`
      );
    }

    const maxBytes =
      detected === "image" || detected === "html_dblab" || detected === "text"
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

  const handleGoogleDrivePicker = async () => {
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

    let oauthToken = "";
    try {
      const tokenRes = await fetch("/api/auth/google-token", {
        method: "GET",
        cache: "no-store",
      });
      const tokenPayload = (await tokenRes.json()) as {
        data?: { access_token?: string; has_drive_scope?: boolean };
        error?: { message?: string };
      };

      if (!tokenRes.ok || !tokenPayload.data?.access_token) {
        setPickerNotice(
          tokenPayload.error?.message ||
            "Không thể lấy Google Drive Access Token. Vui lòng đăng nhập lại bằng Google (phạm vi drive.file) hoặc kéo-thả tệp trực tiếp."
        );
        return;
      }

      if (tokenPayload.data.has_drive_scope === false) {
        setPickerNotice(
          "Phiên Google hiện tại chưa cấp quyền drive.file. Vui lòng đăng xuất và đăng nhập lại bằng Google để cấp quyền chọn tệp Drive."
        );
        return;
      }

      oauthToken = tokenPayload.data.access_token;
    } catch {
      setPickerNotice(
        "Không thể kiểm tra phiên Google Drive. Vui lòng thử lại hoặc kéo-thả tệp trực tiếp từ máy."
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
            setOAuthToken: (token: string) => unknown;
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
        builder.setOAuthToken(oauthToken);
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
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <CardTitle className="flex items-center gap-2 text-lg">
                <UploadCloud className="h-5 w-5 text-[var(--brand-primary)]" />
                <span>Nạp tài liệu đa nguồn</span>
              </CardTitle>
              <InfoTooltip
                title="Cơ chế tiền xử lý tiết kiệm"
                content="Tệp Word (chuyển OMML sang LaTeX) và PDF văn bản được trích xuất cục bộ không tốn token AI trước khi chia lô 12 trang để tạo câu hỏi và kho ngữ liệu."
              />
            </div>
            <CardDescription className="mt-1">
              Chọn môn học (hệ thống hoặc cá nhân) và nguồn tệp bạn muốn tách câu
              hỏi.
            </CardDescription>
          </div>
          <div className="flex flex-wrap gap-1.5">
            <Badge variant="secondary">PDF / DOCX &le; 25 MB</Badge>
            <Badge variant="secondary">Ảnh &le; 5 MB</Badge>
          </div>
        </div>
      </CardHeader>

      <CardContent className="space-y-5">
        {/* Subject Selector + Pill Source Tabs */}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,320px)_1fr] lg:items-end">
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

          <div className="space-y-1.5">
            <Label>Chọn nguồn tài liệu</Label>
            <div
              role="tablist"
              aria-label="Nguồn tài liệu nạp"
              className="flex flex-wrap items-center gap-1.5 rounded-full border border-[var(--border-default)] bg-[var(--bg-surface-muted)] p-1.5"
            >
              {SOURCE_TABS.map((tab) => {
                const Icon = tab.icon;
                const isActive = activeTab === tab.key;
                return (
                  <button
                    key={tab.key}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    disabled={uploading}
                    onClick={() => {
                      setActiveTab(tab.key);
                      setErrorMsg(null);
                      setPickerNotice(null);
                    }}
                    className={cn(
                      "inline-flex flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-full px-3.5 py-2 text-xs font-medium transition-[background-color,color,box-shadow] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)] sm:flex-initial",
                      isActive
                        ? "bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm"
                        : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                    )}
                  >
                    <Icon
                      className={cn(
                        "h-3.5 w-3.5",
                        isActive
                          ? "text-[var(--brand-primary)]"
                          : "text-[var(--text-muted)]"
                      )}
                    />
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Soft Organic Bento Dropzone */}
        {activeTab === "gdrive" ? (
          <div className="flex flex-col items-center justify-center rounded-[24px] border border-dashed border-[var(--border-default)] bg-[var(--bg-surface-muted)]/55 px-6 py-10 text-center">
            <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-full bg-[var(--bg-surface)] text-[var(--brand-primary)] shadow-[var(--shadow-bento-card)]">
              <FolderOpen className="h-6 w-6" />
            </div>
            <p className="text-base font-semibold text-[var(--text-primary)]">
              {currentTabMeta.title}
            </p>
            <p className="mt-1.5 max-w-md text-xs leading-relaxed text-[var(--text-secondary)]">
              {currentTabMeta.description}
            </p>
            <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
              <Button
                type="button"
                onClick={() => void handleGoogleDrivePicker()}
                disabled={uploading || subjects.length === 0}
              >
                <FolderOpen className="h-4 w-4" />
                <span>Mở Google Drive Picker</span>
              </Button>
              <Badge variant="outline">{currentTabMeta.limitLabel}</Badge>
            </div>
          </div>
        ) : (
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
              "flex cursor-pointer flex-col items-center justify-center rounded-[24px] border-2 border-dashed px-6 py-10 text-center transition-[background-color,border-color,box-shadow] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)]",
              dragActive
                ? "border-[var(--brand-primary)] bg-[var(--status-info-bg)]/45 shadow-[var(--shadow-bento-card)]"
                : "border-[var(--border-default)] bg-[var(--bg-surface-muted)]/50 hover:border-[var(--brand-primary)]/60 hover:bg-[var(--bg-surface-muted)]/75",
              uploading && "cursor-not-allowed opacity-70"
            )}
          >
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept={currentTabMeta.accept}
              className="hidden"
              onChange={(e) => void handleFilesSelected(e.target.files)}
            />
            <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-full bg-[var(--bg-surface)] text-[var(--brand-primary)] shadow-[var(--shadow-bento-card)]">
              <FileUp className="h-6 w-6" />
            </div>
            <p className="text-base font-semibold text-[var(--text-primary)]">
              {uploading
                ? "Đang tải lên và tiền xử lý tài liệu..."
                : currentTabMeta.title}
            </p>
            <p className="mt-1.5 max-w-lg text-xs leading-relaxed text-[var(--text-secondary)]">
              {currentTabMeta.description}
            </p>
            <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
              <Badge variant="outline">{currentTabMeta.limitLabel}</Badge>
              <Badge variant="secondary">Chọn nhiều tệp cùng lúc</Badge>
            </div>
          </div>
        )}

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
