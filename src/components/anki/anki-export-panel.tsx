"use client";

import * as React from "react";
import Image from "next/image";
import Link from "next/link";
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Layers,
  RefreshCw,
} from "lucide-react";
import {
  type AnkiFormattedCard,
  buildAnkiApkgBlob,
} from "@/lib/anki/apkg-builder";
import { SQL_TAXONOMY_LIST } from "@/lib/sql-judge/taxonomy";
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
import { Progress } from "@/components/ui/progress";
import { Select } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";

interface SubjectOption {
  id: string;
  name: string;
  code: string | null;
}

type ItemTypeOption = "mcq" | "essay" | "sql";

const ITEM_TYPE_LABELS: ReadonlyArray<{
  value: ItemTypeOption;
  label: string;
}> = [
  { value: "mcq", label: "Trắc nghiệm (MCQ)" },
  { value: "essay", label: "Tự luận RAG" },
  { value: "sql", label: "SQL Lab" },
];

export function AnkiExportPanel() {
  const [subjects, setSubjects] = React.useState<SubjectOption[]>([]);
  const [loadingSubjects, setLoadingSubjects] = React.useState(true);
  const [subjectsError, setSubjectsError] = React.useState<string | null>(null);

  const [subjectId, setSubjectId] = React.useState<string>("");
  const [selectedTypes, setSelectedTypes] = React.useState<ItemTypeOption[]>([
    "mcq",
    "essay",
    "sql",
  ]);
  const [taxonomyTag, setTaxonomyTag] = React.useState<string>("");
  const [onlyWeak, setOnlyWeak] = React.useState<boolean>(false);

  const [exporting, setExporting] = React.useState(false);
  const [progressPct, setProgressPct] = React.useState(0);
  const [statusMessage, setStatusMessage] = React.useState<string | null>(null);
  const [errorMessage, setErrorMessage] = React.useState<string | null>(null);
  const [successInfo, setSuccessInfo] = React.useState<{
    totalCards: number;
    deckName: string;
    fileName: string;
  } | null>(null);

  const fetchSubjectsList = React.useCallback(async () => {
    const res = await fetch("/api/subjects", { method: "GET" });
    const json = (await res.json()) as {
      data?: SubjectOption[];
      error?: { message?: string };
    };
    if (!res.ok) {
      throw new Error(
        json.error?.message ?? "Không thể tải danh sách môn học."
      );
    }
    return Array.isArray(json.data) ? json.data : [];
  }, []);

  const loadSubjects = React.useCallback(async () => {
    setLoadingSubjects(true);
    setSubjectsError(null);
    try {
      const list = await fetchSubjectsList();
      setSubjects(list);
    } catch (err) {
      setSubjectsError(
        err instanceof Error
          ? err.message
          : "Không thể tải danh sách môn học."
      );
    } finally {
      setLoadingSubjects(false);
    }
  }, [fetchSubjectsList]);

  React.useEffect(() => {
    let active = true;
    fetchSubjectsList()
      .then((list) => {
        if (!active) return;
        setSubjects(list);
        setSubjectsError(null);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setSubjectsError(
          err instanceof Error
            ? err.message
            : "Không thể tải danh sách môn học."
        );
      })
      .finally(() => {
        if (active) {
          setLoadingSubjects(false);
        }
      });
    return () => {
      active = false;
    };
  }, [fetchSubjectsList]);

  const toggleItemType = (type: ItemTypeOption) => {
    setSelectedTypes((prev) => {
      if (prev.includes(type)) {
        if (prev.length === 1) return prev;
        return prev.filter((item) => item !== type);
      }
      return [...prev, type];
    });
  };

  const handleExport = async () => {
    setExporting(true);
    setProgressPct(10);
    setStatusMessage("Đang trích xuất thẻ từ cơ sở dữ liệu...");
    setErrorMessage(null);
    setSuccessInfo(null);

    try {
      const payload: {
        subject_id?: string;
        item_types: ItemTypeOption[];
        taxonomy_tag?: string;
        only_weak: boolean;
      } = {
        item_types: selectedTypes,
        only_weak: onlyWeak,
      };
      if (subjectId) {
        payload.subject_id = subjectId;
      }
      if (taxonomyTag && selectedTypes.includes("sql")) {
        payload.taxonomy_tag = taxonomyTag;
      }

      const res = await fetch("/api/anki/export", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const json = (await res.json()) as {
        data?: {
          deck_name: string;
          total_cards: number;
          cards: AnkiFormattedCard[];
        };
        error?: { message?: string };
      };

      if (!res.ok || !json.data) {
        throw new Error(
          json.error?.message ?? "Không thể lấy dữ liệu xuất thẻ Anki."
        );
      }

      if (json.data.total_cards === 0 || json.data.cards.length === 0) {
        setProgressPct(0);
        setStatusMessage(null);
        setErrorMessage(
          "Không có thẻ đã duyệt nào khớp với bộ lọc hiện tại."
        );
        return;
      }

      setProgressPct(35);
      setStatusMessage(
        `Đang đóng gói ${json.data.total_cards} thẻ bằng SQLite WASM trên trình duyệt...`
      );

      const blob = await buildAnkiApkgBlob(
        json.data.deck_name,
        json.data.cards,
        (processed, total) => {
          const pct = 35 + Math.round((processed / Math.max(1, total)) * 55);
          setProgressPct(pct);
        }
      );

      setProgressPct(95);
      const dateStr = new Date().toISOString().slice(0, 10);
      const slug = subjectId
        ? subjectId.replace(/[^a-zA-Z0-9_-]/g, "")
        : "all";
      const fileName = `kpractice-anki-${slug}-${dateStr}.apkg`;

      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = fileName;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);

      setProgressPct(100);
      setStatusMessage(null);
      setSuccessInfo({
        totalCards: json.data.total_cards,
        deckName: json.data.deck_name,
        fileName,
      });
    } catch (err) {
      setProgressPct(0);
      setStatusMessage(null);
      setErrorMessage(
        err instanceof Error
          ? err.message
          : "Đã xảy ra lỗi khi tạo tệp .apkg."
      );
    } finally {
      setExporting(false);
    }
  };

  if (loadingSubjects) {
    return (
      <Card>
        <CardHeader>
          <Skeleton className="h-6 w-56" />
          <Skeleton className="h-4 w-80" />
        </CardHeader>
        <CardContent className="space-y-4">
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-10 w-44" />
        </CardContent>
      </Card>
    );
  }

  if (subjectsError) {
    return (
      <Alert variant="danger">
        <AlertTriangle className="mb-2 h-4 w-4" />
        <AlertTitle>Không tải được danh sách môn học</AlertTitle>
        <AlertDescription className="space-y-3">
          <p>{subjectsError}</p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void loadSubjects()}
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Thử lại
          </Button>
        </AlertDescription>
      </Alert>
    );
  }

  if (subjects.length === 0) {
    return (
      <Card>
        <CardContent className="flex flex-col items-center justify-center py-10 text-center">
          <Image
            src="/images/empty-subjects.svg"
            alt="Chưa có môn học"
            width={160}
            height={120}
            unoptimized
            className="mb-4 h-[120px] w-[160px]"
          />
          <h3 className="text-base font-semibold text-[var(--text-primary)]">
            Chưa có môn học nào để xuất Anki
          </h3>
          <p className="mt-1.5 max-w-md text-sm text-[var(--text-secondary)]">
            Hãy tạo môn học và duyệt câu hỏi vào ngân hàng trước khi đóng gói
            thành tệp .apkg ôn tập ngoại tuyến.
          </p>
          <Link
            href="/subjects"
            className="mt-5 inline-flex h-10 items-center justify-center rounded-md bg-[var(--brand-primary)] px-4 text-sm font-medium text-white transition-colors hover:bg-[var(--brand-primary-hover)]"
          >
            Tạo môn học ngay
          </Link>
        </CardContent>
      </Card>
    );
  }

  const sqlSelected = selectedTypes.includes("sql");

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Layers className="h-5 w-5 text-[var(--brand-primary)]" />
          Xuất gói thẻ Anki (.apkg) trên trình duyệt
        </CardTitle>
        <CardDescription>
          Đóng gói câu hỏi trắc nghiệm, tự luận Checklist và bài tập SQL thành
          tệp .apkg tương thích Anki Desktop &amp; AnkiDroid (giữ công thức
          MathJax).
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        <div className="grid gap-4 md:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="anki-subject-select">Môn học</Label>
            <Select
              id="anki-subject-select"
              value={subjectId}
              onChange={(e) => setSubjectId(e.target.value)}
              disabled={exporting}
            >
              <option value="">Tất cả môn học</option>
              {subjects.map((subj) => (
                <option key={subj.id} value={subj.id}>
                  {subj.code ? `[${subj.code}] ${subj.name}` : subj.name}
                </option>
              ))}
            </Select>
          </div>

          <div className="space-y-2">
            <Label htmlFor="anki-taxonomy-select">
              Nhóm SQL Taxonomy (tùy chọn)
            </Label>
            <Select
              id="anki-taxonomy-select"
              value={taxonomyTag}
              onChange={(e) => setTaxonomyTag(e.target.value)}
              disabled={exporting || !sqlSelected}
            >
              <option value="">Tất cả nhóm SQL</option>
              {SQL_TAXONOMY_LIST.map((tax) => (
                <option key={tax.id} value={tax.id}>
                  {tax.code} - {tax.name}
                </option>
              ))}
            </Select>
          </div>
        </div>

        <div className="space-y-2">
          <Label>Loại thẻ muốn xuất</Label>
          <div className="flex flex-wrap gap-2">
            {ITEM_TYPE_LABELS.map((option) => {
              const active = selectedTypes.includes(option.value);
              return (
                <button
                  key={option.value}
                  type="button"
                  onClick={() => toggleItemType(option.value)}
                  disabled={exporting}
                  aria-pressed={active}
                  className={`inline-flex items-center gap-2 rounded-md border px-3 py-1.5 text-sm font-medium transition-colors ${
                    active
                      ? "border-[var(--brand-primary)] bg-[var(--brand-primary)] text-white"
                      : "border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-surface-muted)]"
                  }`}
                >
                  {option.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex items-center gap-2.5 rounded-md border border-[var(--border-default)] bg-[var(--bg-surface-muted)] px-3 py-2.5">
          <input
            id="anki-only-weak"
            type="checkbox"
            checked={onlyWeak}
            onChange={(e) => setOnlyWeak(e.target.checked)}
            disabled={exporting}
            className="h-4 w-4 rounded border-[var(--border-default)] accent-[var(--brand-primary)]"
          />
          <Label
            htmlFor="anki-only-weak"
            className="cursor-pointer text-sm font-normal text-[var(--text-primary)]"
          >
            Chỉ xuất thẻ yếu (thẻ có số lần quên lapses &gt;= 1)
          </Label>
        </div>

        {exporting && (
          <div className="space-y-2 rounded-md border border-[var(--border-default)] bg-[var(--bg-surface-muted)] p-3">
            <div className="flex items-center justify-between text-xs text-[var(--text-secondary)]">
              <span>{statusMessage ?? "Đang xử lý..."}</span>
              <span className="font-mono">{progressPct}%</span>
            </div>
            <Progress value={progressPct} max={100} />
          </div>
        )}

        {errorMessage && (
          <Alert variant="danger">
            <AlertTriangle className="mb-1 h-4 w-4" />
            <AlertTitle>Xuất thẻ chưa thành công</AlertTitle>
            <AlertDescription>{errorMessage}</AlertDescription>
          </Alert>
        )}

        {successInfo && (
          <Alert variant="success">
            <CheckCircle2 className="mb-1 h-4 w-4" />
            <AlertTitle>Đóng gói .apkg thành công</AlertTitle>
            <AlertDescription className="flex flex-wrap items-center gap-2">
              <span>
                Đã tạo tệp <strong className="font-mono">{successInfo.fileName}</strong> gồm{" "}
                <strong>{successInfo.totalCards}</strong> thẻ cho bộ bài{" "}
                <strong>{successInfo.deckName}</strong>.
              </span>
              <Badge variant="success">MathJax Ready</Badge>
            </AlertDescription>
          </Alert>
        )}

        <div className="flex flex-wrap items-center gap-3">
          <Button
            type="button"
            onClick={() => void handleExport()}
            disabled={exporting}
          >
            <Download className="h-4 w-4" />
            {exporting ? "Đang đóng gói .apkg..." : "Tải về tệp .apkg"}
          </Button>
          <span className="text-xs text-[var(--text-secondary)]">
            Công thức LaTeX được chuyển tự động sang \(...\) và \[...\].
          </span>
        </div>
      </CardContent>
    </Card>
  );
}
