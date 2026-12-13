"use client";

import * as React from "react";
import dynamic from "next/dynamic";
import "katex/contrib/mhchem";
import {
  AlertTriangle,
  BookOpen,
  Calculator,
  Check,
  Clock,
  Code2,
  Copy,
  FlaskConical,
  GitCompare,
  Maximize2,
  PenTool,
  ShieldAlert,
  Sparkles,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import type { StudyGuideBlock } from "@/lib/study-guides/types";
import { cn } from "@/lib/utils";

const KatexRenderer = dynamic(
  () =>
    import("@/components/shared/katex-renderer").then((m) => m.KatexRenderer),
  {
    ssr: false,
    loading: () => <Skeleton className="h-6 w-full rounded-md" />,
  }
);

function sanitizeSvgMarkup(rawSvg: string): string {
  return rawSvg
    .replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, "")
    .replace(/\son[a-z]+\s*=\s*["'][^"']*["']/gi, "");
}

function InlineRichText({
  text,
  className,
}: {
  text: string;
  className?: string;
}) {
  return (
    <div className={cn("min-w-0 overflow-x-auto", className)}>
      <KatexRenderer content={text} />
    </div>
  );
}

export function StudyBlockRenderer({ block }: { block: StudyGuideBlock }) {
  const [copied, setCopied] = React.useState(false);
  const [lightboxOpen, setLightboxOpen] = React.useState(false);

  switch (block.type) {
    case "paragraph":
      return (
        <div className="text-[14.5px] leading-relaxed text-slate-800">
          <InlineRichText text={block.text} />
        </div>
      );

    case "bullet_list":
      return (
        <div className="space-y-2">
          {block.title && (
            <p className="text-sm font-semibold text-slate-900">{block.title}</p>
          )}
          <ul className="space-y-2 pl-1">
            {block.items.map((item, idx) => (
              <li key={idx} className="flex items-start gap-2.5 text-[14.5px]">
                <span
                  aria-hidden="true"
                  className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-700"
                />
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="text-slate-800">
                    {item.label ? (
                      <>
                        <span className="font-semibold text-slate-900">
                          {item.label}:{" "}
                        </span>
                        <InlineRichText text={item.text} className="inline" />
                      </>
                    ) : (
                      <InlineRichText text={item.text} />
                    )}
                  </div>
                  {item.subItems && item.subItems.length > 0 && (
                    <ul className="space-y-1 pl-4">
                      {item.subItems.map((sub, sIdx) => (
                        <li
                          key={sIdx}
                          className="flex items-start gap-2 text-sm text-slate-700"
                        >
                          <span aria-hidden="true" className="text-slate-400">
                            -
                          </span>
                          <InlineRichText text={sub} className="flex-1" />
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </div>
      );

    case "ordered_list":
      return (
        <div className="space-y-2">
          {block.title && (
            <p className="text-sm font-semibold text-slate-900">{block.title}</p>
          )}
          <ol
            start={block.start ?? 1}
            className="list-decimal space-y-2 pl-5 text-[14.5px] text-slate-800"
          >
            {block.items.map((item, idx) => (
              <li key={idx} className="space-y-1 pl-1">
                <div>
                  {item.label && (
                    <span className="font-semibold text-slate-900">
                      {item.label}:{" "}
                    </span>
                  )}
                  <InlineRichText text={item.text} className="inline" />
                </div>
                {item.subItems && item.subItems.length > 0 && (
                  <ul className="space-y-1 pl-3">
                    {item.subItems.map((sub, sIdx) => (
                      <li
                        key={sIdx}
                        className="flex items-start gap-2 text-sm text-slate-700"
                      >
                        <span aria-hidden="true" className="text-slate-400">
                          -
                        </span>
                        <InlineRichText text={sub} className="flex-1" />
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            ))}
          </ol>
        </div>
      );

    case "definition_card":
      return (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-4">
          <div className="flex flex-wrap items-center gap-2">
            <BookOpen className="h-4 w-4 text-emerald-700" />
            <h4 className="text-sm font-bold text-emerald-950">{block.term}</h4>
            {block.englishTerm && (
              <Badge
                variant="outline"
                className="border-emerald-300 bg-white text-xs text-emerald-800"
              >
                {block.englishTerm}
              </Badge>
            )}
          </div>
          <div className="mt-2 text-[14.5px] leading-relaxed text-slate-800">
            <InlineRichText text={block.definition} />
          </div>
          {block.note && (
            <div className="mt-2.5 border-t border-emerald-200/70 pt-2 text-xs text-emerald-900">
              <InlineRichText text={block.note} />
            </div>
          )}
          {block.examples && block.examples.length > 0 && (
            <ul className="mt-2 space-y-1 border-t border-emerald-200/70 pt-2 text-xs text-slate-700">
              {block.examples.map((ex, i) => (
                <li key={i} className="flex items-start gap-1.5">
                  <span className="font-semibold text-emerald-800">VD:</span>
                  <InlineRichText text={ex} className="flex-1" />
                </li>
              ))}
            </ul>
          )}
        </div>
      );

    case "comparison_table":
    case "data_table": {
      const isComparison = block.type === "comparison_table";
      const isCompact = block.type === "data_table" && block.compact;
      return (
        <div className="space-y-1.5">
          {block.caption && (
            <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
              {isComparison && <GitCompare className="h-3.5 w-3.5 text-emerald-700" />}
              <span>{block.caption}</span>
            </div>
          )}
          <div className="w-full overflow-x-auto rounded-xl border border-slate-200 bg-white">
            <table className="w-full min-w-[460px] border-collapse text-left">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50">
                  {block.headers.map((h, idx) => (
                    <th
                      key={idx}
                      className={cn(
                        "font-semibold text-slate-900",
                        isCompact ? "px-2.5 py-1.5 text-xs" : "px-3.5 py-2.5 text-sm"
                      )}
                    >
                      <InlineRichText text={h} />
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {block.rows.map((row, rIdx) => (
                  <tr key={rIdx} className="hover:bg-slate-50/70">
                    {row.map((cell, cIdx) => (
                      <td
                        key={cIdx}
                        className={cn(
                          "align-top text-slate-800",
                          isCompact
                            ? "px-2.5 py-1.5 text-xs"
                            : "px-3.5 py-2.5 text-sm"
                        )}
                      >
                        <InlineRichText text={cell} />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      );
    }

    case "math_block":
      return (
        <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-4">
          <div className="mb-2 flex items-center gap-2 text-xs font-semibold text-slate-700">
            <Calculator className="h-3.5 w-3.5 text-emerald-700" />
            <span>{block.label || "Công thức Toán học"}</span>
          </div>
          <div className="overflow-x-auto rounded-lg bg-white px-3 py-2 text-center shadow-xs">
            <KatexRenderer content={`$$\n${block.latex}\n$$`} />
          </div>
          {block.variables && block.variables.length > 0 && (
            <div className="mt-3 grid gap-1.5 sm:grid-cols-2">
              {block.variables.map((v, idx) => (
                <div
                  key={idx}
                  className="flex items-center gap-2 rounded-lg bg-white px-2.5 py-1.5 text-xs text-slate-700"
                >
                  <span className="font-mono font-semibold text-slate-900">
                    <KatexRenderer content={`$${v.symbol}$`} />
                  </span>
                  <span>: {v.meaning}</span>
                  {v.unit && (
                    <Badge variant="secondary" className="ml-auto text-[11px]">
                      {v.unit}
                    </Badge>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      );

    case "chem_block":
      return (
        <div className="rounded-xl border border-sky-200 bg-sky-50/50 p-4">
          <div className="mb-2 flex items-center gap-2 text-xs font-semibold text-sky-900">
            <FlaskConical className="h-3.5 w-3.5 text-sky-700" />
            <span>{block.label || "Phương trình Hóa học"}</span>
          </div>
          <div className="overflow-x-auto rounded-lg bg-white px-3 py-2 text-center shadow-xs">
            <KatexRenderer content={`$$\n\\ce{${block.mhchem}}\n$$`} />
          </div>
          {(block.conditions || block.notes) && (
            <div className="mt-2.5 space-y-1 text-xs text-slate-700">
              {block.conditions && (
                <p>
                  <span className="font-semibold text-slate-900">Điều kiện: </span>
                  {block.conditions}
                </p>
              )}
              {block.notes && (
                <div>
                  <span className="font-semibold text-slate-900">Ghi chú: </span>
                  <InlineRichText text={block.notes} className="inline" />
                </div>
              )}
            </div>
          )}
        </div>
      );

    case "code_block":
      return (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-slate-950 text-slate-100">
          <div className="flex items-center justify-between border-b border-slate-800 bg-slate-900 px-3.5 py-2">
            <div className="flex items-center gap-2 text-xs font-medium text-slate-300">
              <Code2 className="h-3.5 w-3.5 text-emerald-400" />
              <span>{block.title || block.language}</span>
              <Badge
                variant="outline"
                className="border-slate-700 bg-slate-800 text-[10px] uppercase text-slate-300"
              >
                {block.language}
              </Badge>
            </div>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-7 gap-1 px-2 text-xs text-slate-300 hover:bg-slate-800 hover:text-white"
              onClick={() => {
                navigator.clipboard?.writeText(block.code);
                setCopied(true);
                setTimeout(() => setCopied(false), 1500);
              }}
            >
              {copied ? (
                <>
                  <Check className="h-3.5 w-3.5 text-emerald-400" />
                  <span>Đã chép</span>
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" />
                  <span>Chép</span>
                </>
              )}
            </Button>
          </div>
          <pre className="overflow-x-auto p-3.5 font-mono text-[13px] leading-relaxed">
            <code>{block.code}</code>
          </pre>
        </div>
      );

    case "svg_diagram": {
      const safeSvg = sanitizeSvgMarkup(block.svg);
      return (
        <>
          <figure className="rounded-xl border border-slate-200 bg-white p-3.5">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <figcaption className="text-xs font-semibold text-slate-800">
                {block.caption}
              </figcaption>
              <div className="flex items-center gap-1.5">
                {block.drawInExam && (
                  <Badge className="gap-1 bg-amber-100 text-[11px] text-amber-900 hover:bg-amber-100">
                    <PenTool className="h-3 w-3" />
                    Vẽ khi đi thi
                  </Badge>
                )}
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-7 gap-1 px-2 text-xs"
                  onClick={() => setLightboxOpen(true)}
                >
                  <Maximize2 className="h-3 w-3" />
                  Phóng to
                </Button>
              </div>
            </div>
            <div
              className="w-full overflow-x-auto rounded-lg border border-slate-100 bg-white p-2 [&>svg]:mx-auto [&>svg]:h-auto [&>svg]:max-w-full"
              dangerouslySetInnerHTML={{ __html: safeSvg }}
            />
          </figure>
          <Dialog open={lightboxOpen} onOpenChange={setLightboxOpen}>
            <DialogContent className="max-w-4xl">
              <DialogHeader>
                <DialogTitle>{block.caption}</DialogTitle>
              </DialogHeader>
              <div
                className="w-full overflow-x-auto rounded-lg border border-slate-200 bg-white p-4 [&>svg]:mx-auto [&>svg]:h-auto [&>svg]:w-full"
                dangerouslySetInnerHTML={{ __html: safeSvg }}
              />
              <p className="text-xs text-slate-600">{block.fallbackDescription}</p>
            </DialogContent>
          </Dialog>
        </>
      );
    }

    case "image_ref":
      return (
        <>
          <figure className="rounded-xl border border-slate-200 bg-white p-3.5">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <figcaption className="text-xs font-semibold text-slate-800">
                {block.caption}
              </figcaption>
              <div className="flex items-center gap-1.5">
                <Badge variant="outline" className="text-[11px]">
                  {block.sourceRef}
                </Badge>
                {block.drawInExam && (
                  <Badge className="gap-1 bg-amber-100 text-[11px] text-amber-900 hover:bg-amber-100">
                    <PenTool className="h-3 w-3" />
                    Vẽ khi đi thi
                  </Badge>
                )}
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-7 gap-1 px-2 text-xs"
                  onClick={() => setLightboxOpen(true)}
                >
                  <Maximize2 className="h-3 w-3" />
                  Xem lớn
                </Button>
              </div>
            </div>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={block.src}
              alt={block.caption}
              className="mx-auto max-h-96 rounded-lg border border-slate-100 object-contain"
            />
          </figure>
          <Dialog open={lightboxOpen} onOpenChange={setLightboxOpen}>
            <DialogContent className="max-w-4xl">
              <DialogHeader>
                <DialogTitle>{block.caption}</DialogTitle>
              </DialogHeader>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={block.src}
                alt={block.caption}
                className="mx-auto max-h-[75vh] rounded-lg object-contain"
              />
            </DialogContent>
          </Dialog>
        </>
      );

    case "worked_example":
      return (
        <div className="rounded-xl border border-indigo-200 bg-indigo-50/40 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-indigo-700" />
              <h4 className="text-sm font-bold text-indigo-950">
                {block.title}
              </h4>
            </div>
            {block.questionRef && (
              <Badge className="bg-indigo-100 text-xs text-indigo-900 hover:bg-indigo-100">
                {block.questionRef}
              </Badge>
            )}
          </div>
          <div className="mt-2.5 rounded-lg border border-indigo-100 bg-white p-3 text-sm text-slate-800">
            <span className="font-semibold text-slate-900">Đề bài: </span>
            <InlineRichText text={block.problem} className="mt-1" />
          </div>
          <ol className="mt-3 list-decimal space-y-1.5 pl-5 text-sm text-slate-800">
            {block.steps.map((step, idx) => (
              <li key={idx} className="pl-1">
                <InlineRichText text={step} />
              </li>
            ))}
          </ol>
          {block.tables &&
            block.tables.map((t, tIdx) => (
              <div key={tIdx} className="mt-3">
                <StudyBlockRenderer
                  block={{
                    type: "data_table",
                    caption: t.caption,
                    headers: t.headers,
                    rows: t.rows,
                  }}
                />
              </div>
            ))}
          <div className="mt-3 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm font-medium text-emerald-950">
            <span className="font-bold">Đáp án chốt: </span>
            <InlineRichText text={block.finalAnswer} className="inline" />
          </div>
        </div>
      );

    case "exam_trap": {
      const isDiscrepancy = block.severity === "discrepancy";
      const isTypo = block.severity === "typo_in_textbook";
      return (
        <div
          className={cn(
            "rounded-xl border p-4",
            isDiscrepancy
              ? "border-amber-300 bg-amber-50/70"
              : isTypo
              ? "border-orange-300 bg-orange-50/70"
              : "border-rose-300 bg-rose-50/70"
          )}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              {isDiscrepancy || isTypo ? (
                <AlertTriangle className="h-4 w-4 text-amber-700" />
              ) : (
                <ShieldAlert className="h-4 w-4 text-rose-700" />
              )}
              <h4 className="text-sm font-bold text-slate-900">{block.title}</h4>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <Badge
                variant="outline"
                className={cn(
                  "text-[11px]",
                  isDiscrepancy
                    ? "border-amber-400 bg-white text-amber-900"
                    : isTypo
                    ? "border-orange-400 bg-white text-orange-900"
                    : "border-rose-400 bg-white text-rose-900"
                )}
              >
                {isDiscrepancy
                  ? "Sai lệch nguồn"
                  : isTypo
                  ? "Lỗi in giáo trình"
                  : "Bẫy đề thi"}
              </Badge>
              {block.relatedQuestionIds?.map((qid) => (
                <Badge key={qid} variant="secondary" className="text-[11px]">
                  Câu {qid}
                </Badge>
              ))}
            </div>
          </div>
          <div className="mt-2 text-sm leading-relaxed text-slate-800">
            <InlineRichText text={block.content} />
          </div>
        </div>
      );
    }

    case "timeline_item":
      return (
        <div className="relative rounded-xl border border-slate-200 bg-white p-4 pl-5">
          <div className="absolute top-4 bottom-4 left-2 w-1 rounded-full bg-emerald-600" />
          <div className="flex flex-wrap items-center gap-2">
            <Badge className="gap-1 bg-emerald-100 text-xs font-semibold text-emerald-900 hover:bg-emerald-100">
              <Clock className="h-3 w-3" />
              {block.dateLabel}
            </Badge>
            <h4 className="text-sm font-bold text-slate-900">
              {block.headline}
            </h4>
          </div>
          {block.summary && (
            <div className="mt-2 text-sm text-slate-700">
              <InlineRichText text={block.summary} />
            </div>
          )}
          {block.subPoints && block.subPoints.length > 0 && (
            <ul className="mt-2 space-y-1 pl-2">
              {block.subPoints.map((sp, idx) => (
                <li key={idx} className="flex items-start gap-2 text-sm text-slate-800">
                  <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-slate-400" />
                  <div className="flex-1">
                    {sp.label && (
                      <span className="font-semibold text-slate-900">
                        {sp.label}:{" "}
                      </span>
                    )}
                    <InlineRichText text={sp.text} className="inline" />
                  </div>
                </li>
              ))}
            </ul>
          )}
          {block.traps && block.traps.length > 0 && (
            <div className="mt-2.5 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-900">
              <span className="font-bold">Lưu ý bẫy: </span>
              {block.traps.join(" | ")}
            </div>
          )}
        </div>
      );
  }
}
