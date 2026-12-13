"use client";

import * as React from "react";
import {
  AlertTriangle,
  BookOpen,
  Calculator,
  CheckCircle2,
  Download,
  FileCheck2,
  Filter,
  Layers,
  ListTree,
  Printer,
  Search,
  ShieldAlert,
  XCircle,
} from "lucide-react";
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
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type {
  StudyGuideAuditReport,
  StudyGuideBlock,
  StudyGuideSection,
  StudyGuideV1,
} from "@/lib/study-guides/types";
import { cn } from "@/lib/utils";
import { StudyBlockRenderer } from "./study-block-renderer";

interface StudyGuideReaderProps {
  guide: StudyGuideV1;
  auditReport: StudyGuideAuditReport;
}

export function StudyGuideReader({
  guide,
  auditReport,
}: StudyGuideReaderProps) {
  const [selectedQuestionId, setSelectedQuestionId] =
    React.useState<string>("all");
  const [keywordQuery, setKeywordQuery] = React.useState("");
  const [activeView, setActiveView] = React.useState<
    "guide" | "flashcards" | "traps" | "formulas" | "coverage"
  >("guide");
  const [auditModalOpen, setAuditModalOpen] = React.useState(false);
  const [flippedCardIndex, setFlippedCardIndex] = React.useState<number | null>(
    null
  );

  const selectedCoverage = React.useMemo(
    () =>
      guide.coverageMatrix.find((c) => c.questionId === selectedQuestionId) ??
      null,
    [guide.coverageMatrix, selectedQuestionId]
  );

  const matchingKeywordSectionIds = React.useMemo(() => {
    const q = keywordQuery.trim().toLowerCase();
    if (!q) return null;
    const ids = new Set<string>();
    for (const kw of guide.keywordIndex) {
      if (
        kw.keyword.toLowerCase().includes(q) ||
        kw.textbookPages?.toLowerCase().includes(q) ||
        kw.pdfPages?.toLowerCase().includes(q)
      ) {
        kw.sectionIds.forEach((id) => ids.add(id));
      }
    }
    for (const sec of guide.sections) {
      if (sec.title.toLowerCase().includes(q)) {
        ids.add(sec.id);
      }
    }
    return ids;
  }, [guide.keywordIndex, guide.sections, keywordQuery]);

  const visibleSections = React.useMemo(() => {
    return guide.sections.filter((sec) => {
      if (selectedCoverage) {
        const hitByMatrix = selectedCoverage.answerSectionIds.includes(sec.id);
        const hitByTag = sec.questionIds.includes(selectedCoverage.questionId);
        if (!hitByMatrix && !hitByTag) return false;
      }
      if (matchingKeywordSectionIds) {
        if (!matchingKeywordSectionIds.has(sec.id)) return false;
      }
      return true;
    });
  }, [guide.sections, matchingKeywordSectionIds, selectedCoverage]);

  const allTrapBlocks = React.useMemo(() => {
    const traps: Array<{
      sectionTitle: string;
      block: Extract<StudyGuideBlock, { type: "exam_trap" }>;
    }> = [];
    for (const sec of guide.sections) {
      for (const blk of sec.blocks) {
        if (blk.type === "exam_trap") {
          traps.push({
            sectionTitle: `${sec.number ? `${sec.number} ` : ""}${sec.title}`,
            block: blk,
          });
        }
      }
    }
    return traps;
  }, [guide.sections]);

  const allFormulaBlocks = React.useMemo(() => {
    const formulas: Array<{
      sectionTitle: string;
      block: Extract<StudyGuideBlock, { type: "math_block" | "chem_block" }>;
    }> = [];
    for (const sec of guide.sections) {
      for (const blk of sec.blocks) {
        if (blk.type === "math_block" || blk.type === "chem_block") {
          formulas.push({
            sectionTitle: `${sec.number ? `${sec.number} ` : ""}${sec.title}`,
            block: blk,
          });
        }
      }
    }
    return formulas;
  }, [guide.sections]);

  const handleDownloadJson = () => {
    const blob = new Blob([JSON.stringify(guide, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${guide.metadata.slug}.v1.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handlePrintA4 = () => {
    window.print();
  };

  const jumpToSection = (sectionId: string) => {
    setActiveView("guide");
    setTimeout(() => {
      const el = document.getElementById(`sg-sec-${sectionId}`);
      el?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 60);
  };

  return (
    <div className="space-y-4">
      {/* Header & Controls */}
      <Card className="border-slate-200 bg-white print:hidden">
        <CardHeader className="pb-3">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="outline" className="font-mono text-xs">
                  {guide.metadata.profile}
                </Badge>
                <Badge variant="secondary" className="text-xs">
                  {guide.metadata.pdfPreset}
                </Badge>
                <button
                  type="button"
                  onClick={() => setAuditModalOpen(true)}
                  className={cn(
                    "inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold transition",
                    auditReport.overallStatus === "PASS"
                      ? "bg-emerald-100 text-emerald-900 hover:bg-emerald-200"
                      : "bg-rose-100 text-rose-900 hover:bg-rose-200"
                  )}
                >
                  {auditReport.overallStatus === "PASS" ? (
                    <CheckCircle2 className="h-3.5 w-3.5" />
                  ) : (
                    <XCircle className="h-3.5 w-3.5" />
                  )}
                  Audit 4 cổng: {auditReport.overallStatus}
                </button>
              </div>
              <CardTitle className="text-xl text-slate-900">
                {guide.metadata.subjectName}
              </CardTitle>
              {guide.metadata.subtitle && (
                <CardDescription>{guide.metadata.subtitle}</CardDescription>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="gap-1.5"
                onClick={handleDownloadJson}
              >
                <Download className="h-4 w-4" />
                Tải .v1.json
              </Button>
              <Button
                type="button"
                size="sm"
                className="gap-1.5 bg-emerald-700 text-white hover:bg-emerald-800"
                onClick={handlePrintA4}
              >
                <Printer className="h-4 w-4" />
                In / Xuất PDF A4
              </Button>
            </div>
          </div>

          {/* Search & Question Filter Bar */}
          <div className="mt-3 grid gap-2.5 sm:grid-cols-2">
            <div className="relative">
              <Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-slate-400" />
              <Input
                value={keywordQuery}
                onChange={(e) => setKeywordQuery(e.target.value)}
                placeholder="Tìm từ khóa, trang giáo trình (tr.135) hoặc PDF..."
                className="pl-9"
              />
            </div>
            <div className="flex items-center gap-2">
              <Filter className="h-4 w-4 shrink-0 text-slate-500" />
              <select
                aria-label="Lọc theo mã câu hỏi ngân hàng"
                value={selectedQuestionId}
                onChange={(e) => setSelectedQuestionId(e.target.value)}
                className="h-9 w-full rounded-md border border-slate-200 bg-white px-3 text-sm text-slate-800 focus:border-emerald-600 focus:outline-none"
              >
                <option value="all">
                  Tất cả câu hỏi ngân hàng ({guide.coverageMatrix.length} câu —{" "}
                  {guide.metadata.stats.coveragePercent}%)
                </option>
                {guide.coverageMatrix.map((c) => (
                  <option key={c.questionId} value={c.questionId}>
                    Câu {c.questionId}: {c.questionSummary.slice(0, 64)}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </CardHeader>
      </Card>

      {/* Multi-view Tabs */}
      <Tabs
        value={activeView}
        onValueChange={(v) => setActiveView(v as typeof activeView)}
        className="space-y-4"
      >
        <TabsList className="flex h-auto flex-wrap justify-start gap-1 bg-slate-100 p-1 print:hidden">
          <TabsTrigger value="guide" className="gap-1.5 text-xs sm:text-sm">
            <ListTree className="h-3.5 w-3.5" />
            Đề cương tuyến tính ({visibleSections.length})
          </TabsTrigger>
          <TabsTrigger value="flashcards" className="gap-1.5 text-xs sm:text-sm">
            <Layers className="h-3.5 w-3.5" />
            Flashcard & Glossary ({guide.glossary.length})
          </TabsTrigger>
          <TabsTrigger value="traps" className="gap-1.5 text-xs sm:text-sm">
            <ShieldAlert className="h-3.5 w-3.5" />
            Bẫy thi & Sai lệch ({allTrapBlocks.length + guide.discrepancyLog.length})
          </TabsTrigger>
          <TabsTrigger value="formulas" className="gap-1.5 text-xs sm:text-sm">
            <Calculator className="h-3.5 w-3.5" />
            Bảng Công thức ({allFormulaBlocks.length})
          </TabsTrigger>
          <TabsTrigger value="coverage" className="gap-1.5 text-xs sm:text-sm">
            <FileCheck2 className="h-3.5 w-3.5" />
            Ma trận 100% ({guide.coverageMatrix.length})
          </TabsTrigger>
        </TabsList>

        {/* TAB 1: Linear Guide + Interactive TOC */}
        <TabsContent value="guide" className="mt-0">
          <div className="grid gap-4 lg:grid-cols-[260px_1fr]">
            {/* Interactive TOC */}
            <aside className="hidden lg:block print:hidden">
              <Card className="sticky top-4 border-slate-200 bg-white">
                <CardHeader className="pb-2">
                  <CardTitle className="flex items-center gap-2 text-sm">
                    <BookOpen className="h-4 w-4 text-emerald-700" />
                    Mục lục tuyến tính
                  </CardTitle>
                </CardHeader>
                <CardContent className="max-h-[70vh] space-y-1 overflow-y-auto pr-2">
                  {guide.sections.map((sec) => (
                    <button
                      key={sec.id}
                      type="button"
                      onClick={() => jumpToSection(sec.id)}
                      className={cn(
                        "block w-full rounded-lg px-2.5 py-1.5 text-left text-xs transition hover:bg-emerald-50 hover:text-emerald-900",
                        sec.level === 1 && "font-bold text-slate-900",
                        sec.level === 2 && "pl-5 font-medium text-slate-700",
                        sec.level === 3 && "pl-8 text-slate-600"
                      )}
                    >
                      {sec.number ? `${sec.number} ` : ""}
                      {sec.title}
                    </button>
                  ))}
                </CardContent>
              </Card>
            </aside>

            {/* Linear Content Area (Print A4 compatible) */}
            <div className="space-y-4 print:font-serif">
              {visibleSections.length === 0 ? (
                <Card className="border-slate-200 bg-white p-8 text-center">
                  <p className="text-sm text-slate-600">
                    Không tìm thấy mục nào khớp bộ lọc hiện tại.
                  </p>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="mt-3"
                    onClick={() => {
                      setSelectedQuestionId("all");
                      setKeywordQuery("");
                    }}
                  >
                    Xóa bộ lọc
                  </Button>
                </Card>
              ) : (
                visibleSections.map((sec: StudyGuideSection) => (
                  <Card
                    key={sec.id}
                    id={`sg-sec-${sec.id}`}
                    className={cn(
                      "border-slate-200 bg-white print:border-none print:shadow-none",
                      sec.level === 1 && "border-l-4 border-l-emerald-700"
                    )}
                  >
                    <CardHeader className="pb-3">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <div className="flex flex-wrap items-center gap-1.5">
                            {sec.pedagogicalTag && (
                              <Badge
                                variant="secondary"
                                className="text-[11px] font-medium"
                              >
                                {sec.pedagogicalTag}
                              </Badge>
                            )}
                            {sec.isBackgroundOnly && (
                              <Badge
                                variant="outline"
                                className="text-[11px] text-slate-600"
                              >
                                Kiến thức nền
                              </Badge>
                            )}
                            {sec.sourcePages?.textbook && (
                              <Badge
                                variant="outline"
                                className="font-mono text-[11px]"
                              >
                                {sec.sourcePages.textbook}
                                {sec.sourcePages.pdf
                                  ? ` | ${sec.sourcePages.pdf}`
                                  : ""}
                              </Badge>
                            )}
                          </div>
                          <h3
                            className={cn(
                              "mt-1.5 font-bold text-slate-900",
                              sec.level === 1 && "text-lg",
                              sec.level === 2 && "text-base",
                              sec.level === 3 && "text-sm"
                            )}
                          >
                            {sec.number ? `${sec.number} ` : ""}
                            {sec.title}
                          </h3>
                          {sec.bankCoverageNote && (
                            <p className="mt-0.5 text-xs text-slate-500">
                              {sec.bankCoverageNote}
                            </p>
                          )}
                        </div>
                        {sec.questionIds.length > 0 && (
                          <div className="flex flex-wrap gap-1 print:hidden">
                            {sec.questionIds.map((qid) => (
                              <button
                                key={qid}
                                type="button"
                                onClick={() => setSelectedQuestionId(qid)}
                                className="rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-900 hover:bg-emerald-100"
                              >
                                Câu {qid}
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    </CardHeader>
                    <CardContent className="space-y-4">
                      {sec.blocks.map((blk, bIdx) => (
                        <StudyBlockRenderer key={bIdx} block={blk} />
                      ))}
                    </CardContent>
                  </Card>
                ))
              )}
            </div>
          </div>
        </TabsContent>

        {/* TAB 2: Flashcards / Glossary */}
        <TabsContent value="flashcards" className="mt-0">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {guide.glossary.map((entry, idx) => {
              const isFlipped = flippedCardIndex === idx;
              return (
                <Card
                  key={idx}
                  onClick={() =>
                    setFlippedCardIndex(isFlipped ? null : idx)
                  }
                  className="cursor-pointer border-slate-200 bg-white transition hover:border-emerald-400"
                >
                  <CardHeader className="pb-2">
                    <div className="flex items-center justify-between gap-2">
                      <Badge variant="outline" className="text-[11px] uppercase">
                        {entry.category}
                      </Badge>
                      {entry.sourceRef && (
                        <span className="font-mono text-[11px] text-slate-500">
                          {entry.sourceRef}
                        </span>
                      )}
                    </div>
                    <CardTitle className="text-base text-slate-900">
                      {entry.key}
                    </CardTitle>
                    {entry.englishKey && (
                      <CardDescription className="text-xs">
                        {entry.englishKey}
                      </CardDescription>
                    )}
                  </CardHeader>
                  <CardContent>
                    {isFlipped ? (
                      <div className="space-y-2 text-sm text-slate-800">
                        <p>{entry.summary}</p>
                        {entry.highlightKeywords &&
                          entry.highlightKeywords.length > 0 && (
                            <div className="flex flex-wrap gap-1 pt-1">
                              {entry.highlightKeywords.map((kw, kIdx) => (
                                <Badge
                                  key={kIdx}
                                  variant="secondary"
                                  className="text-[11px]"
                                >
                                  {kw}
                                </Badge>
                              ))}
                            </div>
                          )}
                      </div>
                    ) : (
                      <p className="text-xs italic text-slate-500">
                        Nhấn vào thẻ để lật xem định nghĩa & từ khóa chấm điểm...
                      </p>
                    )}
                  </CardContent>
                </Card>
              );
            })}
          </div>
        </TabsContent>

        {/* TAB 3: Exam Traps & Discrepancy Log */}
        <TabsContent value="traps" className="mt-0 space-y-4">
          {guide.discrepancyLog.length > 0 && (
            <Card className="border-amber-200 bg-amber-50/40">
              <CardHeader className="pb-2">
                <CardTitle className="flex items-center gap-2 text-base text-amber-950">
                  <AlertTriangle className="h-4 w-4 text-amber-700" />
                  Nhật ký Sai lệch Nguồn (Discrepancy Log)
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                {guide.discrepancyLog.map((d) => (
                  <div
                    key={d.id}
                    className="rounded-lg border border-amber-200 bg-white p-3 text-sm"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="font-bold text-slate-900">
                        [{d.id}] {d.topic}
                      </p>
                      <div className="flex gap-1">
                        {d.affectedQuestionIds.map((q) => (
                          <Badge key={q} variant="secondary" className="text-xs">
                            Câu {q}
                          </Badge>
                        ))}
                      </div>
                    </div>
                    <div className="mt-2 grid gap-2 sm:grid-cols-2">
                      <p className="rounded bg-slate-50 p-2 text-xs text-slate-700">
                        <span className="font-semibold text-slate-900">
                          Giáo trình:{" "}
                        </span>
                        {d.textbookClaim}
                      </p>
                      <p className="rounded bg-slate-50 p-2 text-xs text-slate-700">
                        <span className="font-semibold text-slate-900">
                          Ngân hàng / Chuẩn:{" "}
                        </span>
                        {d.bankClaim}
                      </p>
                    </div>
                    <p className="mt-2 text-xs text-emerald-900">
                      <span className="font-semibold">Cách xử lý khi thi: </span>
                      {d.resolutionNote}
                    </p>
                  </div>
                ))}
              </CardContent>
            </Card>
          )}

          <div className="space-y-3">
            {allTrapBlocks.map((item, idx) => (
              <div key={idx} className="space-y-1">
                <p className="text-xs font-medium text-slate-500">
                  Mục: {item.sectionTitle}
                </p>
                <StudyBlockRenderer block={item.block} />
              </div>
            ))}
          </div>
        </TabsContent>

        {/* TAB 4: Formula Sheet */}
        <TabsContent value="formulas" className="mt-0 space-y-3">
          {allFormulaBlocks.length === 0 ? (
            <Card className="border-slate-200 bg-white p-6 text-center text-sm text-slate-600">
              Đề cương này chưa có block công thức Toán/Hóa độc lập.
            </Card>
          ) : (
            allFormulaBlocks.map((item, idx) => (
              <div key={idx} className="space-y-1">
                <p className="text-xs font-medium text-slate-500">
                  Mục: {item.sectionTitle}
                </p>
                <StudyBlockRenderer block={item.block} />
              </div>
            ))
          )}
        </TabsContent>

        {/* TAB 5: Coverage Matrix 100% */}
        <TabsContent value="coverage" className="mt-0">
          <Card className="border-slate-200 bg-white">
            <CardHeader className="pb-2">
              <CardTitle className="text-base">
                Ma trận Bao phủ Ngân hàng Câu hỏi (100% Coverage Matrix)
              </CardTitle>
              <CardDescription>
                Nhấn vào nút Chuyển tới mục để nhảy thẳng đến phần trả lời trực tiếp.
              </CardDescription>
            </CardHeader>
            <CardContent className="overflow-x-auto">
              <table className="w-full min-w-[540px] border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-600">
                    <th className="px-3 py-2">Mã câu</th>
                    <th className="px-3 py-2">Loại</th>
                    <th className="px-3 py-2">Tóm tắt yêu cầu</th>
                    <th className="px-3 py-2">Trạng thái</th>
                    <th className="px-3 py-2">Mục trả lời</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {guide.coverageMatrix.map((c) => (
                    <tr key={c.questionId}>
                      <td className="px-3 py-2.5 font-mono font-semibold text-slate-900">
                        {c.questionId}
                      </td>
                      <td className="px-3 py-2.5">
                        <Badge variant="outline" className="text-xs">
                          {c.questionType}
                        </Badge>
                      </td>
                      <td className="px-3 py-2.5 text-slate-800">
                        {c.questionSummary}
                      </td>
                      <td className="px-3 py-2.5">
                        <Badge
                          className={cn(
                            "text-xs",
                            c.status === "covered" &&
                              "bg-emerald-100 text-emerald-900 hover:bg-emerald-100",
                            c.status === "covered_with_discrepancy" &&
                              "bg-amber-100 text-amber-900 hover:bg-amber-100",
                            c.status === "missing" &&
                              "bg-rose-100 text-rose-900 hover:bg-rose-100"
                          )}
                        >
                          {c.status}
                        </Badge>
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="flex flex-wrap gap-1">
                          {c.answerSectionIds.map((sid) => (
                            <Button
                              key={sid}
                              type="button"
                              variant="outline"
                              size="sm"
                              className="h-7 px-2 text-xs"
                              onClick={() => jumpToSection(sid)}
                            >
                              {sid}
                            </Button>
                          ))}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      {/* Audit 4 Gates Modal */}
      <Dialog open={auditModalOpen} onOpenChange={setAuditModalOpen}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              {auditReport.overallStatus === "PASS" ? (
                <CheckCircle2 className="h-5 w-5 text-emerald-700" />
              ) : (
                <XCircle className="h-5 w-5 text-rose-700" />
              )}
              Báo cáo Kiểm định 4 Cổng (exam-guide-auditor)
            </DialogTitle>
            <DialogDescription>
              Mọi đề cương chuẩn hóa đều phải vượt qua cả 4 cổng kiểm định nhị phân PASS/FAIL.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            {auditReport.gates.map((gate) => (
              <div
                key={gate.gate}
                className={cn(
                  "rounded-lg border p-3 text-sm",
                  gate.status === "PASS"
                    ? "border-emerald-200 bg-emerald-50/50"
                    : "border-rose-200 bg-rose-50/50"
                )}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-slate-900">
                    {gate.name}
                  </span>
                  <Badge
                    className={cn(
                      "text-xs",
                      gate.status === "PASS"
                        ? "bg-emerald-700 text-white"
                        : "bg-rose-700 text-white"
                    )}
                  >
                    {gate.status}
                  </Badge>
                </div>
                <ul className="mt-1.5 list-disc space-y-1 pl-4 text-xs text-slate-700">
                  {gate.details.map((d, i) => (
                    <li key={i}>{d}</li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
