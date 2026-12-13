"use client";

import * as React from "react";
import {
  AlertTriangle,
  CheckCircle2,
  FileJson,
  FileUp,
  Layers,
  Loader2,
  Play,
  Sparkles,
  Upload,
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import type {
  BankManifestItem,
  DiscrepancyLogEntry,
  PdfPreset,
  SourceInventoryItem,
  StudyGuideAuditReport,
  StudyGuideV1,
  SubjectProfile,
} from "@/lib/study-guides/types";
import { validateStudyGuideV1 } from "@/lib/study-guides/validator";
import { cn } from "@/lib/utils";

export interface AvailableSubjectDocs {
  id: string;
  name: string;
  code: string | null;
  documents: Array<{
    id: string;
    title: string;
    chunks_count: number;
  }>;
}

export interface StudyGuideRecordDTO {
  id: string;
  subject_id: string | null;
  slug: string;
  subject_name: string;
  profile: SubjectProfile;
  pdf_preset: PdfPreset;
  is_system: boolean;
  coverage_percent: number;
  audit_status: "PASS" | "FAIL";
  guide: StudyGuideV1;
  bank_manifest: BankManifestItem[];
  source_inventory: SourceInventoryItem[];
  audit_report: StudyGuideAuditReport;
  updated_at: string;
}

interface WizardProps {
  availableSubjects: AvailableSubjectDocs[];
  onCreated: (guide: StudyGuideRecordDTO) => void;
  onCancel: () => void;
}

export function StudyGuideOrchestratorWizard({
  availableSubjects,
  onCreated,
  onCancel,
}: WizardProps) {
  const [mode, setMode] = React.useState<"ai" | "import">("ai");
  const [step, setStep] = React.useState<1 | 2 | 3>(1);

  // Stage 1 state
  const [selectedSubjectId, setSelectedSubjectId] = React.useState<string>("");
  const [subjectName, setSubjectName] = React.useState("");
  const [subjectCode, setSubjectCode] = React.useState("");
  const [profile, setProfile] = React.useState<SubjectProfile>("A_STEM_ESSAY");
  const [pdfPreset, setPdfPreset] = React.useState<PdfPreset>(
    "a4-source-of-truth"
  );
  const [selectedDocIds, setSelectedDocIds] = React.useState<string[]>([]);
  const [sourceText, setSourceText] = React.useState("");
  const [questionBankText, setQuestionBankText] = React.useState("");

  // Stage 2 state
  const [sourceInventory, setSourceInventory] = React.useState<
    SourceInventoryItem[]
  >([]);
  const [bankManifest, setBankManifest] = React.useState<BankManifestItem[]>(
    []
  );
  const [discrepancyLog, setDiscrepancyLog] = React.useState<
    DiscrepancyLogEntry[]
  >([]);

  // Import JSON state
  const [importJsonText, setImportJsonText] = React.useState("");
  const [importValidation, setImportValidation] = React.useState<{
    valid: boolean;
    errors: string[];
    warnings: string[];
  } | null>(null);

  const [busy, setBusy] = React.useState(false);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);

  const handleSubjectSelect = (sid: string) => {
    setSelectedSubjectId(sid);
    setSelectedDocIds([]);
    const found = availableSubjects.find((s) => s.id === sid);
    if (found) {
      setSubjectName(found.name);
      setSubjectCode(found.code ?? "");
    }
  };

  const selectedSubjectDocs = React.useMemo(() => {
    const found = availableSubjects.find((s) => s.id === selectedSubjectId);
    return found?.documents ?? [];
  }, [availableSubjects, selectedSubjectId]);

  const toggleDocId = (docId: string) => {
    setSelectedDocIds((prev) =>
      prev.includes(docId)
        ? prev.filter((id) => id !== docId)
        : [...prev, docId]
    );
  };

  const handleRunStage2 = async () => {
    setErrorMsg(null);
    if (!subjectName.trim()) {
      setErrorMsg("Vui lòng nhập tên môn học.");
      return;
    }
    if (selectedDocIds.length === 0 && !sourceText.trim()) {
      setErrorMsg(
        "Vui lòng chọn ít nhất 1 tài liệu từ kho hoặc dán nội dung giáo trình."
      );
      return;
    }

    setBusy(true);
    try {
      const res = await fetch("/api/study-guides/orchestrate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          stage: "source_map",
          subject_id: selectedSubjectId || null,
          subject_name: subjectName.trim(),
          subject_code: subjectCode.trim() || undefined,
          profile,
          pdf_preset: pdfPreset,
          document_ids: selectedDocIds,
          source_text: sourceText,
          question_bank_text: questionBankText,
        }),
      });

      const payload = (await res.json()) as {
        data?: {
          source_inventory: SourceInventoryItem[];
          bank_manifest: BankManifestItem[];
          discrepancy_log: DiscrepancyLogEntry[];
        };
        error?: { message?: string };
      };

      if (!res.ok || !payload.data) {
        throw new Error(
          payload.error?.message || "Không thể phân tách nguồn (Stage 2)."
        );
      }

      setSourceInventory(payload.data.source_inventory);
      setBankManifest(payload.data.bank_manifest);
      setDiscrepancyLog(payload.data.discrepancy_log);
      setStep(2);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Lỗi gọi AI Stage 2.");
    } finally {
      setBusy(false);
    }
  };

  const handleRunStage3And4 = async () => {
    setErrorMsg(null);
    setBusy(true);
    try {
      const res = await fetch("/api/study-guides/orchestrate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          stage: "author",
          subject_id: selectedSubjectId || null,
          subject_name: subjectName.trim(),
          subject_code: subjectCode.trim() || undefined,
          profile,
          pdf_preset: pdfPreset,
          document_ids: selectedDocIds,
          source_text: sourceText,
          question_bank_text: questionBankText,
          bank_manifest: bankManifest,
          discrepancy_log: discrepancyLog,
          save_to_db: true,
        }),
      });

      const payload = (await res.json()) as {
        data?: {
          id: string | null;
          guide: StudyGuideV1;
          bank_manifest: BankManifestItem[];
          source_inventory: SourceInventoryItem[];
          audit_report: StudyGuideAuditReport;
        };
        error?: { message?: string };
      };

      if (!res.ok || !payload.data || !payload.data.id) {
        throw new Error(
          payload.error?.message || "Không thể biên soạn đề cương (Stage 3-4)."
        );
      }

      const d = payload.data;
      onCreated({
        id: d.id!,
        subject_id: selectedSubjectId || null,
        slug: d.guide.metadata.slug,
        subject_name: d.guide.metadata.subjectName,
        profile: d.guide.metadata.profile,
        pdf_preset: d.guide.metadata.pdfPreset,
        is_system: false,
        coverage_percent: d.guide.metadata.stats.coveragePercent,
        audit_status: d.audit_report.overallStatus,
        guide: d.guide,
        bank_manifest: d.bank_manifest,
        source_inventory: d.source_inventory,
        audit_report: d.audit_report,
        updated_at: new Date().toISOString(),
      });
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Lỗi biên soạn đề cương AI."
      );
    } finally {
      setBusy(false);
    }
  };

  const handleFileUploadJson = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    setImportJsonText(text);
    try {
      const parsed = JSON.parse(text) as StudyGuideV1;
      const res = validateStudyGuideV1(parsed);
      setImportValidation({
        valid: res.valid,
        errors: res.errors,
        warnings: res.warnings,
      });
    } catch (err) {
      setImportValidation({
        valid: false,
        errors: [
          `JSON không hợp lệ: ${err instanceof Error ? err.message : "Parse error"}`,
        ],
        warnings: [],
      });
    }
  };

  const handleValidateAndImportJson = async () => {
    setErrorMsg(null);
    let parsedGuide: StudyGuideV1;
    try {
      parsedGuide = JSON.parse(importJsonText) as StudyGuideV1;
    } catch (err) {
      setErrorMsg(
        `JSON không hợp lệ: ${err instanceof Error ? err.message : "Syntax error"}`
      );
      return;
    }

    const resVal = validateStudyGuideV1(parsedGuide);
    setImportValidation({
      valid: resVal.valid,
      errors: resVal.errors,
      warnings: resVal.warnings,
    });
    if (!resVal.valid) {
      setErrorMsg(
        `Đề cương có ${resVal.errors.length} lỗi schema/notation. Vui lòng sửa trước khi lưu.`
      );
      return;
    }

    setBusy(true);
    try {
      const res = await fetch("/api/study-guides", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          subject_id: selectedSubjectId || null,
          guide: parsedGuide,
        }),
      });
      const payload = (await res.json()) as {
        data?: StudyGuideRecordDTO;
        error?: { message?: string };
      };
      if (!res.ok || !payload.data) {
        throw new Error(payload.error?.message || "Không thể lưu đề cương.");
      }
      onCreated(payload.data);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Lỗi lưu đề cương.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card className="border-slate-200 bg-white">
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <CardTitle className="flex items-center gap-2 text-lg">
              <Sparkles className="h-5 w-5 text-emerald-700" />
              Trình Điều phối Đề cương Chuẩn hóa (exam-guide-orchestrator)
            </CardTitle>
            <CardDescription>
              Quy trình 4 giai đoạn: Profile -&gt; Source Mapper -&gt; Visual
              Typesetter -&gt; 4-Gate Auditor.
            </CardDescription>
          </div>
          <Button type="button" variant="ghost" size="sm" onClick={onCancel}>
            Đóng trình tạo
          </Button>
        </div>
      </CardHeader>

      <CardContent className="space-y-4">
        {errorMsg && (
          <Alert variant="danger">
            <AlertTriangle className="h-4 w-4" />
            <AlertTitle>Có lỗi xảy ra</AlertTitle>
            <AlertDescription>{errorMsg}</AlertDescription>
          </Alert>
        )}

        <Tabs
          value={mode}
          onValueChange={(v) => setMode(v as "ai" | "import")}
          className="space-y-4"
        >
          <TabsList className="grid w-full max-w-md grid-cols-2">
            <TabsTrigger value="ai" className="gap-1.5">
              <Layers className="h-4 w-4" />
              Biên soạn AI 4 bước
            </TabsTrigger>
            <TabsTrigger value="import" className="gap-1.5">
              <FileJson className="h-4 w-4" />
              Nạp file .v1.json có sẵn
            </TabsTrigger>
          </TabsList>

          {/* MODE A: 4-Stage AI Pipeline */}
          <TabsContent value="ai" className="space-y-4">
            {/* Progress Stepper */}
            <div className="grid grid-cols-3 gap-2 rounded-xl border border-slate-200 bg-slate-50 p-2 text-xs">
              {[
                { n: 1, label: "1. Profile & Nguồn" },
                { n: 2, label: "2. Source Mapper (100%)" },
                { n: 3, label: "3-4. Author & Audit" },
              ].map((s) => (
                <div
                  key={s.n}
                  className={cn(
                    "rounded-lg px-3 py-2 text-center font-semibold transition",
                    step === s.n
                      ? "bg-emerald-700 text-white"
                      : step > s.n
                      ? "bg-emerald-100 text-emerald-900"
                      : "text-slate-500"
                  )}
                >
                  {s.label}
                </div>
              ))}
            </div>

            {step === 1 && (
              <div className="space-y-4">
                <div className="grid gap-3 sm:grid-cols-3">
                  <div className="space-y-1.5">
                    <Label>Liên kết môn học (tùy chọn)</Label>
                    <select
                      aria-label="Chọn môn học"
                      value={selectedSubjectId}
                      onChange={(e) => handleSubjectSelect(e.target.value)}
                      className="h-9 w-full rounded-md border border-slate-200 bg-white px-3 text-sm"
                    >
                      <option value="">-- Nhập tự do --</option>
                      {availableSubjects.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.code ? `${s.code} - ` : ""}
                          {s.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="space-y-1.5">
                    <Label>Tên môn học *</Label>
                    <Input
                      value={subjectName}
                      onChange={(e) => setSubjectName(e.target.value)}
                      placeholder="VD: Hệ điều hành"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label>Mã học phần</Label>
                    <Input
                      value={subjectCode}
                      onChange={(e) => setSubjectCode(e.target.value)}
                      placeholder="VD: INT1319"
                    />
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label>Subject Profile</Label>
                    <select
                      aria-label="Subject Profile"
                      value={profile}
                      onChange={(e) =>
                        setProfile(e.target.value as SubjectProfile)
                      }
                      className="h-9 w-full rounded-md border border-slate-200 bg-white px-3 text-sm"
                    >
                      <option value="A_STEM_ESSAY">
                        A_STEM_ESSAY (CNTT / Kỹ thuật / Tự luận + Code + Sơ đồ)
                      </option>
                      <option value="B_THEORY_MCQ">
                        B_THEORY_MCQ (Lý luận / Lịch sử / Luật / Mốc + Trắc nghiệm)
                      </option>
                      <option value="C_STEM_MIXED">
                        C_STEM_MIXED (Toán / Lý / Hóa / Công thức + Bài tập)
                      </option>
                    </select>
                  </div>
                  <div className="space-y-1.5">
                    <Label>PDF Preset</Label>
                    <select
                      aria-label="PDF Preset"
                      value={pdfPreset}
                      onChange={(e) =>
                        setPdfPreset(e.target.value as PdfPreset)
                      }
                      className="h-9 w-full rounded-md border border-slate-200 bg-white px-3 text-sm"
                    >
                      <option value="a4-source-of-truth">
                        a4-source-of-truth (Đề cương đầy đủ chuẩn A4)
                      </option>
                      <option value="compact-cheatsheet">
                        compact-cheatsheet (Tóm tắt cô đọng tra nhanh)
                      </option>
                    </select>
                  </div>
                </div>

                {selectedSubjectDocs.length > 0 && (
                  <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3">
                    <Label className="text-xs font-semibold text-slate-700">
                      Chọn tài liệu đã nạp trong môn học ({selectedDocIds.length}{" "}
                      đã chọn):
                    </Label>
                    <div className="grid gap-2 sm:grid-cols-2">
                      {selectedSubjectDocs.map((d) => {
                        const checked = selectedDocIds.includes(d.id);
                        return (
                          <button
                            key={d.id}
                            type="button"
                            onClick={() => toggleDocId(d.id)}
                            className={cn(
                              "flex items-center justify-between rounded-lg border px-3 py-2 text-left text-xs transition",
                              checked
                                ? "border-emerald-600 bg-emerald-50 text-emerald-950"
                                : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                            )}
                          >
                            <span className="truncate font-medium">
                              {d.title}
                            </span>
                            <Badge variant="secondary" className="ml-2 shrink-0">
                              {d.chunks_count} đoạn
                            </Badge>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                <div className="grid gap-3 lg:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label>Nội dung giáo trình / Slide bổ sung</Label>
                    <Textarea
                      rows={6}
                      value={sourceText}
                      onChange={(e) => setSourceText(e.target.value)}
                      placeholder="Dán nội dung chương, slide bài giảng hoặc ghi chú lớp học..."
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label>Ngân hàng câu hỏi ôn tập (để ánh xạ 100%)</Label>
                    <Textarea
                      rows={6}
                      value={questionBankText}
                      onChange={(e) => setQuestionBankText(e.target.value)}
                      placeholder="Dán danh sách câu hỏi thi (VD: Câu 1.1..., Câu 1.4...) để lập Coverage Matrix..."
                    />
                  </div>
                </div>

                <div className="flex justify-end">
                  <Button
                    type="button"
                    disabled={busy}
                    onClick={handleRunStage2}
                    className="gap-2 bg-emerald-700 text-white hover:bg-emerald-800"
                  >
                    {busy ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Play className="h-4 w-4" />
                    )}
                    Chạy Stage 2: Source Mapper
                  </Button>
                </div>
              </div>
            )}

            {step === 2 && (
              <div className="space-y-4">
                <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-3 text-sm">
                  <p className="font-semibold text-emerald-950">
                    Stage 2 hoàn tất: Đã phân tách {bankManifest.length} câu hỏi
                    &amp; {discrepancyLog.length} điểm sai lệch nguồn.
                  </p>
                  <p className="text-xs text-emerald-800">
                    Nguồn ({sourceInventory.length}):{" "}
                    {sourceInventory.map((s) => s.title).join(", ")}
                  </p>
                </div>

                <div className="max-h-64 space-y-2 overflow-y-auto rounded-xl border border-slate-200 p-3">
                  {bankManifest.map((item, idx) => (
                    <div
                      key={`${item.questionId}-${idx}`}
                      className="rounded-lg border border-slate-100 bg-slate-50 p-2.5 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono font-bold text-slate-900">
                          Câu {item.questionId}
                          {item.subPart ? ` (${item.subPart})` : ""}
                        </span>
                        <Badge variant="outline">{item.questionType}</Badge>
                      </div>
                      <p className="mt-1 text-slate-700">
                        {item.questionSummary}
                      </p>
                    </div>
                  ))}
                </div>

                <div className="flex items-center justify-between">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setStep(1)}
                    disabled={busy}
                  >
                    Quay lại Stage 1
                  </Button>
                  <Button
                    type="button"
                    disabled={busy}
                    onClick={handleRunStage3And4}
                    className="gap-2 bg-emerald-700 text-white hover:bg-emerald-800"
                  >
                    {busy ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Sparkles className="h-4 w-4" />
                    )}
                    Chạy Stage 3 &amp; 4: Biên soạn JSON + Audit 4 cổng
                  </Button>
                </div>
              </div>
            )}
          </TabsContent>

          {/* MODE B: Direct JSON Import */}
          <TabsContent value="import" className="space-y-4">
            <div className="flex flex-wrap items-center gap-3">
              <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-slate-300 bg-slate-50 px-3.5 py-2 text-sm font-medium text-slate-800 hover:bg-slate-100">
                <FileUp className="h-4 w-4 text-emerald-700" />
                <span>Chọn file *.v1.json</span>
                <input
                  type="file"
                  accept=".json,application/json"
                  onChange={handleFileUploadJson}
                  className="hidden"
                />
              </label>
              <span className="text-xs text-slate-500">
                Hoặc dán trực tiếp nội dung JSON chuẩn `study-guide.v1.json` bên
                dưới.
              </span>
            </div>

            <Textarea
              rows={10}
              value={importJsonText}
              onChange={(e) => setImportJsonText(e.target.value)}
              placeholder='{ "schemaVersion": "1.0.0", "metadata": { ... }, "sections": [ ... ] }'
              className="font-mono text-xs"
            />

            {importValidation && (
              <Alert
                variant={importValidation.valid ? "default" : "danger"}
              >
                {importValidation.valid ? (
                  <CheckCircle2 className="h-4 w-4 text-emerald-700" />
                ) : (
                  <AlertTriangle className="h-4 w-4" />
                )}
                <AlertTitle>
                  {importValidation.valid
                    ? "Hợp lệ chuẩn study-guide.v1.json (0 lỗi)"
                    : `Phát hiện ${importValidation.errors.length} lỗi`}
                </AlertTitle>
                {!importValidation.valid && (
                  <AlertDescription>
                    <ul className="mt-1 list-disc pl-4 text-xs">
                      {importValidation.errors.slice(0, 6).map((e, idx) => (
                        <li key={idx}>{e}</li>
                      ))}
                    </ul>
                  </AlertDescription>
                )}
              </Alert>
            )}

            <div className="flex justify-end">
              <Button
                type="button"
                disabled={busy || !importJsonText.trim()}
                onClick={handleValidateAndImportJson}
                className="gap-2 bg-emerald-700 text-white hover:bg-emerald-800"
              >
                {busy ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Upload className="h-4 w-4" />
                )}
                Kiểm định &amp; Lưu vào K-Practice
              </Button>
            </div>
          </TabsContent>
        </Tabs>
      </CardContent>
    </Card>
  );
}
