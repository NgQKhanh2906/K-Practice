"use client";

import * as React from "react";
import {
  AlertTriangle,
  Check,
  Eye,
  FileText,
  Keyboard,
  Save,
  Trash2,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import {
  KatexRenderer,
  validateLatexSyntax,
} from "@/components/shared/katex-renderer";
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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";

export interface VerifyStudyItem {
  id: string;
  subject_id: string;
  subject_name: string;
  document_id: string | null;
  document_title: string | null;
  document_source_type: string | null;
  source_image_preview_url: string | null;
  document_raw_markdown: string | null;
  item_type: "mcq" | "essay" | "sql";
  topic_tag: string;
  taxonomy_tag: string | null;
  difficulty_level: number;
  confidence_score: number;
  content_json: Record<string, unknown>;
  source_chunk_ids: Array<{ chunk_id: string; page_number: number }> | null;
  is_verified: boolean;
}

interface SourceChunkItem {
  id: string;
  page_number: number;
  heading_path: string | null;
  content: string;
}

interface SplitVerifyPanelProps {
  item: VerifyStudyItem;
  onApproved: (itemId: string) => void;
  onUpdated: (item: VerifyStudyItem) => void;
  onDeleted: (itemId: string) => void;
}

function extractPageExcerpt(
  rawMarkdown: string | null,
  targetPage: number | null
): string {
  if (!rawMarkdown || !rawMarkdown.trim()) {
    return "";
  }
  if (!targetPage) {
    return rawMarkdown.slice(0, 2000);
  }

  const markerRegex = /<!--\s*PAGE:(\d+)\s*-->/g;
  const matches = Array.from(rawMarkdown.matchAll(markerRegex));
  if (matches.length === 0) {
    return rawMarkdown.slice(0, 2000);
  }

  for (let i = 0; i < matches.length; i += 1) {
    const pageNum = Number(matches[i][1]);
    if (pageNum === targetPage) {
      const start = (matches[i].index ?? 0) + matches[i][0].length;
      const end =
        i + 1 < matches.length
          ? (matches[i + 1].index ?? rawMarkdown.length)
          : rawMarkdown.length;
      return rawMarkdown.slice(start, end).trim();
    }
  }

  return rawMarkdown.slice(0, 2000);
}

export function SplitVerifyPanel({
  item,
  onApproved,
  onUpdated,
  onDeleted,
}: SplitVerifyPanelProps) {
  const { toast } = useToast();
  const isMcq = item.item_type === "mcq";
  const initialContent = item.content_json;

  const [topicTag, setTopicTag] = React.useState(item.topic_tag);
  const [difficultyLevel, setDifficultyLevel] = React.useState(
    String(item.difficulty_level || 2)
  );
  const [questionText, setQuestionText] = React.useState(
    String(
      (isMcq
        ? initialContent.question_markdown
        : initialContent.prompt_markdown) ?? ""
    )
  );
  const [options, setOptions] = React.useState<string[]>(() => {
    const rawOpts = Array.isArray(initialContent.options)
      ? initialContent.options.map((o) => String(o ?? ""))
      : ["", "", "", ""];
    while (rawOpts.length < 4) rawOpts.push("");
    return rawOpts.slice(0, 4);
  });
  const [correctAnswer, setCorrectAnswer] = React.useState<number>(
    typeof initialContent.correct_answer === "number"
      ? initialContent.correct_answer
      : 0
  );
  const [explanationText, setExplanationText] = React.useState(
    String(
      (isMcq
        ? initialContent.explanation
        : initialContent.model_answer_markdown) ?? ""
    )
  );

  const deferredQuestionText = React.useDeferredValue(questionText);
  const deferredOptions = React.useDeferredValue(options);
  const deferredExplanationText = React.useDeferredValue(explanationText);

  const [zoomedImage, setZoomedImage] = React.useState(false);
  const [chunks, setChunks] = React.useState<SourceChunkItem[]>([]);
  const [loadingChunks, setLoadingChunks] = React.useState(
    Boolean(item.document_id)
  );
  const [saving, setSaving] = React.useState(false);
  const [deleting, setDeleting] = React.useState(false);
  const [actionError, setActionError] = React.useState<string | null>(null);

  const sourcePage = React.useMemo(() => {
    if (typeof initialContent.source_page === "number") {
      return initialContent.source_page;
    }
    if (item.source_chunk_ids && item.source_chunk_ids.length > 0) {
      return item.source_chunk_ids[0].page_number;
    }
    return null;
  }, [initialContent.source_page, item.source_chunk_ids]);

  React.useEffect(() => {
    if (!item.document_id) {
      return;
    }

    let ignore = false;
    const chunkIdParam = item.source_chunk_ids?.[0]?.chunk_id;
    const query = chunkIdParam
      ? `?chunk_id=${encodeURIComponent(chunkIdParam)}`
      : "";

    fetch(`/api/documents/${item.document_id}/chunks${query}`, {
      cache: "no-store",
    })
      .then((res) => res.json())
      .then((payload: { data?: SourceChunkItem[] }) => {
        if (!ignore && Array.isArray(payload.data)) {
          setChunks(payload.data);
        }
      })
      .catch(() => {
        if (!ignore) setChunks([]);
      })
      .finally(() => {
        if (!ignore) setLoadingChunks(false);
      });

    return () => {
      ignore = true;
    };
  }, [item.document_id, item.source_chunk_ids]);

  const latexErrors = React.useMemo(() => {
    const errors: string[] = [];
    const qCheck = validateLatexSyntax(deferredQuestionText);
    if (!qCheck.valid) errors.push(`Đề bài: ${qCheck.errors[0]}`);

    if (isMcq) {
      deferredOptions.forEach((opt, idx) => {
        const optCheck = validateLatexSyntax(opt);
        if (!optCheck.valid) {
          errors.push(
            `Phương án ${String.fromCharCode(65 + idx)}: ${optCheck.errors[0]}`
          );
        }
      });
    }

    const expCheck = validateLatexSyntax(deferredExplanationText);
    if (!expCheck.valid) errors.push(`Lời giải: ${expCheck.errors[0]}`);

    return errors;
  }, [deferredExplanationText, isMcq, deferredOptions, deferredQuestionText]);

  const buildNextContentJson = React.useCallback((): Record<
    string,
    unknown
  > => {
    if (isMcq) {
      return {
        ...item.content_json,
        question_markdown: questionText,
        options,
        correct_answer: correctAnswer,
        explanation: explanationText,
        ...(sourcePage ? { source_page: sourcePage } : {}),
      };
    }

    return {
      ...item.content_json,
      prompt_markdown: questionText,
      model_answer_markdown: explanationText,
    };
  }, [
    correctAnswer,
    explanationText,
    isMcq,
    item.content_json,
    options,
    questionText,
    sourcePage,
  ]);

  const handleSave = React.useCallback(
    async (approve: boolean) => {
      if (saving || deleting) return;
      setActionError(null);
      if (!questionText.trim()) {
        setActionError("Nội dung câu hỏi không được để trống.");
        return;
      }
      if (isMcq && options.some((opt) => !opt.trim())) {
        setActionError(
          "Vui lòng nhập đủ 4 phương án A, B, C, D trước khi duyệt."
        );
        return;
      }
      if (approve && latexErrors.length > 0) {
        setActionError(
          `Không thể duyệt khi còn lỗi cú pháp LaTeX: ${latexErrors[0]}`
        );
        return;
      }

      setSaving(true);
      try {
        const nextContent = buildNextContentJson();
        const res = await fetch(`/api/study-items/${item.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            is_verified: approve ? true : item.is_verified,
            topic_tag: topicTag.trim() || "Chung",
            difficulty_level: Number(difficultyLevel) || 2,
            content_json: nextContent,
          }),
        });

        const payload = (await res.json()) as {
          data?: {
            topic_tag: string;
            difficulty_level: number;
            content_json: Record<string, unknown>;
            is_verified: boolean;
          };
          error?: { message?: string };
        };

        if (!res.ok || !payload.data) {
          throw new Error(payload.error?.message || "Không thể lưu câu hỏi.");
        }

        if (approve) {
          toast.success("Đã duyệt nhập kho câu hỏi");
          onApproved(item.id);
        } else {
          toast.success("Đã lưu bản nháp chỉnh sửa");
          onUpdated({
            ...item,
            topic_tag: payload.data.topic_tag,
            difficulty_level: payload.data.difficulty_level,
            content_json: payload.data.content_json,
            is_verified: payload.data.is_verified,
          });
        }
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : "Lỗi khi cập nhật mục học tập.";
        setActionError(msg);
        toast.error("Cập nhật chưa thành công", msg);
      } finally {
        setSaving(false);
      }
    },
    [
      buildNextContentJson,
      deleting,
      difficultyLevel,
      isMcq,
      item,
      latexErrors,
      onApproved,
      onUpdated,
      options,
      questionText,
      saving,
      toast,
      topicTag,
    ]
  );

  // Keyboard shortcut: Ctrl+Enter or Cmd+Enter approves and advances to next item
  React.useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
        event.preventDefault();
        void handleSave(true);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [handleSave]);

  const handleDelete = async () => {
    setActionError(null);
    setDeleting(true);
    try {
      const res = await fetch(`/api/study-items/${item.id}`, {
        method: "DELETE",
      });
      if (!res.ok) {
        const payload = (await res.json()) as { error?: { message?: string } };
        throw new Error(payload.error?.message || "Không thể xóa mục này.");
      }
      toast.success("Đã xóa câu hỏi khỏi hàng đợi");
      onDeleted(item.id);
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "Lỗi xóa mục học tập.";
      setActionError(msg);
      toast.error("Không thể xóa", msg);
    } finally {
      setDeleting(false);
    }
  };

  const fallbackExcerpt = React.useMemo(
    () => extractPageExcerpt(item.document_raw_markdown, sourcePage),
    [item.document_raw_markdown, sourcePage]
  );

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
      {/* Left Pane: Source Preview */}
      <Card className="flex min-w-0 flex-col rounded-[22px]">
        <CardHeader className="border-b border-[var(--border-default)] bg-[var(--bg-surface-muted)]/45 pb-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0">
              <CardTitle className="flex items-center gap-2">
                <Eye className="h-4 w-4 shrink-0 text-[var(--brand-primary)]" />
                <span>Tài liệu nguồn đối chiếu</span>
              </CardTitle>
              <CardDescription className="mt-1 truncate">
                {item.document_title || "Nguồn tài liệu"}
                {sourcePage ? ` (Trang ${sourcePage})` : ""}
              </CardDescription>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Badge
                variant="outline"
                title={item.subject_name}
                className="max-w-[200px] truncate"
              >
                {item.subject_name}
              </Badge>
              <Badge
                variant={item.confidence_score < 0.85 ? "warning" : "success"}
                className="font-mono tabular-nums"
              >
                Tin cậy {Math.round(item.confidence_score * 100)}%
              </Badge>
            </div>
          </div>
        </CardHeader>

        <CardContent className="flex-1 space-y-4 pt-5">
          {item.source_image_preview_url ? (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-[var(--text-secondary)]">
                  Ảnh chụp gốc
                </span>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setZoomedImage((z) => !z)}
                >
                  {zoomedImage ? (
                    <>
                      <ZoomOut className="h-3.5 w-3.5" />
                      <span>Thu gọn</span>
                    </>
                  ) : (
                    <>
                      <ZoomIn className="h-3.5 w-3.5" />
                      <span>Phóng to</span>
                    </>
                  )}
                </Button>
              </div>
              <div className="max-h-[540px] overflow-auto rounded-[18px] border border-[var(--border-default)] bg-[var(--bg-surface-muted)] p-2.5">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={item.source_image_preview_url}
                  alt={item.document_title || "Ảnh trang gốc"}
                  className={
                    zoomedImage
                      ? "w-[150%] max-w-none rounded-[12px]"
                      : "mx-auto max-h-[480px] w-auto max-w-full rounded-[12px] object-contain"
                  }
                />
              </div>
            </div>
          ) : loadingChunks ? (
            <div className="space-y-2">
              <Skeleton className="h-4 w-40" />
              <Skeleton className="h-32 w-full" />
            </div>
          ) : chunks.length > 0 ? (
            <div className="space-y-3">
              {chunks.map((chunk) => (
                <div
                  key={chunk.id}
                  className="rounded-[18px] border border-[var(--border-default)] bg-[var(--bg-surface-muted)]/55 p-4"
                >
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--text-secondary)]">
                    <span className="inline-flex items-center gap-1.5 font-medium">
                      <FileText className="h-3.5 w-3.5 text-[var(--brand-primary)]" />
                      {chunk.heading_path || "Đoạn nguồn"}
                    </span>
                    <Badge variant="secondary" className="font-mono tabular-nums">
                      Trang {chunk.page_number}
                    </Badge>
                  </div>
                  <div className="min-w-0 overflow-x-auto text-sm leading-relaxed text-[var(--text-primary)]">
                    <KatexRenderer content={chunk.content} />
                  </div>
                </div>
              ))}
            </div>
          ) : fallbackExcerpt ? (
            <div className="rounded-[18px] border border-[var(--border-default)] bg-[var(--bg-surface-muted)]/55 p-4">
              <div className="mb-2 text-xs font-medium text-[var(--text-secondary)]">
                Nội dung trang nguồn đã tiền xử lý
              </div>
              <div className="max-h-[480px] min-w-0 overflow-auto">
                <KatexRenderer content={fallbackExcerpt} />
              </div>
            </div>
          ) : (
            <div className="rounded-[18px] border border-dashed border-[var(--border-default)] bg-[var(--bg-surface-muted)]/35 p-6 text-center text-sm text-[var(--text-secondary)]">
              Mục này chưa có đoạn trích văn bản hoặc ảnh gốc đính kèm. Bạn có thể kiểm tra trực tiếp nội dung câu hỏi và công thức LaTeX ở khung bên phải.
            </div>
          )}
        </CardContent>
      </Card>

      {/* Right Pane: Edit Form + Real-time KaTeX Preview */}
      <Card className="flex min-w-0 flex-col rounded-[22px]">
        <CardHeader className="border-b border-[var(--border-default)] bg-[var(--bg-surface-muted)]/45 pb-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle>Chỉnh sửa & Xem trước KaTeX</CardTitle>
              <CardDescription className="mt-1">
                Kiểm tra công thức LaTeX và đáp án đúng trước khi duyệt vào kho học tập.
              </CardDescription>
            </div>
            <Badge
              variant={latexErrors.length === 0 ? "success" : "danger"}
              className="shrink-0"
            >
              {latexErrors.length === 0
                ? "LaTeX hợp lệ"
                : `${latexErrors.length} lỗi LaTeX`}
            </Badge>
          </div>
        </CardHeader>

        <CardContent className="space-y-4 pt-5">
          {latexErrors.length > 0 && (
            <Alert variant="danger">
              <AlertDescription className="flex items-start gap-2">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                <div className="space-y-1 text-xs">
                  {latexErrors.map((err, idx) => (
                    <p key={idx}>{err}</p>
                  ))}
                </div>
              </AlertDescription>
            </Alert>
          )}

          {actionError && (
            <Alert variant="danger">
              <AlertDescription>{actionError}</AlertDescription>
            </Alert>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="verify-topic-tag">Chủ đề / Chương</Label>
              <Input
                id="verify-topic-tag"
                value={topicTag}
                onChange={(e) => setTopicTag(e.target.value)}
                placeholder="Ví dụ: Chuẩn hóa & Phụ thuộc hàm"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="verify-difficulty">Mức độ khó</Label>
              <Select
                id="verify-difficulty"
                value={difficultyLevel}
                onChange={(e) => setDifficultyLevel(e.target.value)}
              >
                <option value="1">1 - Cơ bản</option>
                <option value="2">2 - Trung bình</option>
                <option value="3">3 - Nâng cao</option>
              </Select>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="verify-question-md">
              {isMcq
                ? "Nội dung câu hỏi (Markdown + LaTeX)"
                : "Đề bài tự luận"}
            </Label>
            <Textarea
              id="verify-question-md"
              rows={4}
              value={questionText}
              onChange={(e) => setQuestionText(e.target.value)}
              className="font-mono text-xs"
            />
          </div>

          {isMcq && (
            <div className="space-y-2.5">
              <Label>4 Phương án & Đáp án đúng</Label>
              {options.map((opt, idx) => {
                const letter = String.fromCharCode(65 + idx);
                const isSelected = correctAnswer === idx;
                return (
                  <div key={idx} className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setCorrectAnswer(idx)}
                      aria-label={`Chọn đáp án ${letter}`}
                      className={cn(
                        "flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-xs font-semibold transition-[background-color,border-color,color] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-focus)]",
                        isSelected
                          ? "bg-[var(--status-success)] text-white shadow-sm"
                          : "border border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-surface-muted)]"
                      )}
                    >
                      {letter}
                    </button>
                    <Input
                      value={opt}
                      onChange={(e) => {
                        const next = [...options];
                        next[idx] = e.target.value;
                        setOptions(next);
                      }}
                      placeholder={`Nội dung phương án ${letter}`}
                      className="font-mono text-xs"
                    />
                  </div>
                );
              })}
            </div>
          )}

          <div className="space-y-1.5">
            <Label htmlFor="verify-explanation-md">
              {isMcq ? "Lời giải chi tiết" : "Đáp án mẫu"}
            </Label>
            <Textarea
              id="verify-explanation-md"
              rows={3}
              value={explanationText}
              onChange={(e) => setExplanationText(e.target.value)}
              className="font-mono text-xs"
            />
          </div>

          {/* Live KaTeX Preview Box */}
          <div className="space-y-3 rounded-[18px] border border-[var(--border-default)] bg-[var(--bg-surface-muted)]/55 p-4">
            <p className="text-xs font-semibold uppercase tracking-wide text-[var(--text-secondary)]">
              Xem trước hiển thị KaTeX thời gian thực
            </p>
            <div className="min-w-0 overflow-x-auto rounded-[14px] border border-[var(--border-default)] bg-[var(--bg-surface)] p-3.5">
              <KatexRenderer
                preValidate
                content={deferredQuestionText || "_Chưa có nội dung câu hỏi_"}
              />
            </div>

            {isMcq && (
              <div className="space-y-1.5">
                {deferredOptions.map((opt, idx) => {
                  const letter = String.fromCharCode(65 + idx);
                  const isCorrect = correctAnswer === idx;
                  return (
                    <div
                      key={idx}
                      className={cn(
                        "flex items-start gap-2.5 rounded-[14px] border px-3.5 py-2.5 text-sm",
                        isCorrect
                          ? "border-[var(--status-success)]/50 bg-[var(--status-success-bg)]/45"
                          : "border-[var(--border-default)] bg-[var(--bg-surface)]"
                      )}
                    >
                      <span className="mt-0.5 font-mono text-xs font-semibold">
                        {letter}.
                      </span>
                      <div className="min-w-0 flex-1 overflow-x-auto">
                        <KatexRenderer preValidate inline content={opt || "..."} />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {deferredExplanationText.trim() && (
              <div className="min-w-0 overflow-x-auto rounded-[14px] border border-[var(--border-default)] bg-[var(--bg-surface)] p-3.5">
                <p className="mb-1 text-xs font-medium text-[var(--text-secondary)]">
                  {isMcq ? "Giải thích:" : "Đáp án mẫu:"}
                </p>
                <KatexRenderer preValidate content={deferredExplanationText} />
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-default)] pt-3">
            <Button
              type="button"
              variant="destructive"
              size="sm"
              loading={deleting}
              loadingText="Đang xóa..."
              onClick={() => void handleDelete()}
              disabled={saving || deleting}
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>Xóa câu này</span>
            </Button>

            <div className="flex flex-wrap items-center gap-2">
              <span className="hidden items-center gap-1 rounded-full bg-[var(--bg-surface-muted)] px-2.5 py-1 text-[11px] text-[var(--text-secondary)] sm:inline-flex">
                <Keyboard className="h-3 w-3" />
                <span className="font-mono">Ctrl/Cmd + Enter</span> để duyệt
              </span>
              <Button
                type="button"
                variant="outline"
                loading={saving}
                loadingText="Đang lưu..."
                onClick={() => void handleSave(false)}
                disabled={saving || deleting}
              >
                <Save className="h-4 w-4" />
                <span>Lưu nháp</span>
              </Button>
              <Button
                type="button"
                loading={saving}
                loadingText="Đang duyệt..."
                onClick={() => void handleSave(true)}
                disabled={saving || deleting}
              >
                <Check className="h-4 w-4" />
                <span>Duyệt nhập kho</span>
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
