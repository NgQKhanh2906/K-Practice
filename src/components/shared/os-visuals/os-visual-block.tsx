"use client";

import * as React from "react";
import { ArrowDown, ArrowRight, Cpu, HardDrive, Layers, MemoryStick } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  parseOsVisualSpec,
  type AddressTranslationVisualSpec,
  type FileAllocationVisualSpec,
  type GanttVisualSpec,
  type MemoryLayoutVisualSpec,
  type PageReplacementVisualSpec,
} from "./types";

const PROCESS_PALETTE = [
  { fill: "#D7ECFA", stroke: "#1C7BB7", text: "#0F2938" },
  { fill: "#E7F5DF", stroke: "#3F9142", text: "#166534" },
  { fill: "#FEF6D8", stroke: "#B87D04", text: "#9A5B06" },
  { fill: "#F3E8FF", stroke: "#7C3AED", text: "#5B21B6" },
  { fill: "#FFE4E6", stroke: "#C94A38", text: "#9F1239" },
  { fill: "#E4F1FA", stroke: "#1B6B74", text: "#14535B" },
];

const TONE_MAP = {
  primary: { fill: "#DDF0F2", stroke: "#1B6B74", text: "#0F2938" },
  sky: { fill: "#D7ECFA", stroke: "#257EC2", text: "#0F2938" },
  meadow: { fill: "#E7F5DF", stroke: "#3F9142", text: "#166534" },
  sun: { fill: "#FEF6D8", stroke: "#B87D04", text: "#9A5B06" },
  coral: { fill: "#FEE2E2", stroke: "#C94A38", text: "#991B1B" },
  muted: { fill: "#F1F5F9", stroke: "#94A3B8", text: "#475569" },
};

function GanttChartView({ spec }: { spec: GanttVisualSpec }) {
  const minStart = Math.min(...spec.segments.map((s) => s.start));
  const maxEnd = Math.max(...spec.segments.map((s) => s.end), minStart + 1);
  const totalSpan = Math.max(1, maxEnd - minStart);

  const labelColorMap = new Map<string, (typeof PROCESS_PALETTE)[number]>();
  let paletteIdx = 0;
  for (const seg of spec.segments) {
    const key = seg.label.trim().toLowerCase();
    if (key === "idle" || key === "rỗi" || key === "io") {
      labelColorMap.set(key, TONE_MAP.muted);
      continue;
    }
    if (!labelColorMap.has(key)) {
      labelColorMap.set(
        key,
        seg.tone ? TONE_MAP[seg.tone] : PROCESS_PALETTE[paletteIdx % PROCESS_PALETTE.length]
      );
      paletteIdx += 1;
    }
  }

  const ticks = Array.from(
    new Set([minStart, ...spec.segments.flatMap((s) => [s.start, s.end])])
  ).sort((a, b) => a - b);

  const svgWidth = Math.max(560, spec.segments.length * 72);
  const padX = 20;
  const barWidth = svgWidth - padX * 2;
  const barY = 16;
  const barHeight = 44;

  return (
    <div className="my-3 overflow-hidden rounded-[18px] border border-[var(--border-default)] bg-[var(--bg-surface)] shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-default)] bg-[var(--bg-surface-muted)]/70 px-4 py-2.5">
        <div className="flex items-center gap-2 text-xs font-semibold text-[var(--text-primary)]">
          <Cpu className="h-4 w-4 text-[var(--brand-primary)]" />
          <span>{spec.title}</span>
        </div>
        {spec.subtitle && (
          <span className="font-mono text-[11px] text-[var(--text-secondary)]">
            {spec.subtitle}
          </span>
        )}
      </div>

      <div className="overflow-x-auto px-4 py-3">
        <svg
          viewBox={`0 0 ${svgWidth} 92`}
          className="h-auto min-w-[460px] w-full"
          role="img"
          aria-label={spec.title}
        >
          {spec.segments.map((seg, idx) => {
            const x = padX + ((seg.start - minStart) / totalSpan) * barWidth;
            const w = Math.max(24, ((seg.end - seg.start) / totalSpan) * barWidth);
            const colors =
              (seg.tone ? TONE_MAP[seg.tone] : undefined) ??
              labelColorMap.get(seg.label.trim().toLowerCase()) ??
              PROCESS_PALETTE[0];

            return (
              <g key={`${seg.label}-${idx}`}>
                <rect
                  x={x}
                  y={barY}
                  width={w}
                  height={barHeight}
                  rx={6}
                  fill={colors.fill}
                  stroke={colors.stroke}
                  strokeWidth={1.5}
                />
                <text
                  x={x + w / 2}
                  y={barY + barHeight / 2 + 4}
                  textAnchor="middle"
                  fill={colors.text}
                  fontSize="12"
                  fontWeight="700"
                  fontFamily="var(--font-mono), monospace"
                >
                  {seg.label}
                </text>
              </g>
            );
          })}

          {ticks.map((tick) => {
            const x = padX + ((tick - minStart) / totalSpan) * barWidth;
            return (
              <g key={`tick-${tick}`}>
                <line
                  x1={x}
                  y1={barY + barHeight}
                  x2={x}
                  y2={barY + barHeight + 6}
                  stroke="#395B6E"
                  strokeWidth={1.25}
                />
                <text
                  x={x}
                  y={barY + barHeight + 20}
                  textAnchor="middle"
                  fill="#395B6E"
                  fontSize="11"
                  fontWeight="600"
                  fontFamily="var(--font-mono), monospace"
                >
                  {tick}
                </text>
              </g>
            );
          })}
        </svg>
      </div>

      {spec.summary && spec.summary.length > 0 && (
        <div className="overflow-x-auto border-t border-[var(--border-default)] px-4 py-2.5">
          <table className="w-full border-collapse text-xs">
            <thead>
              <tr className="border-b border-[var(--border-default)] text-left text-[var(--text-secondary)]">
                <th className="py-1.5 pr-3 font-semibold">Tiến trình</th>
                {spec.summary.some((r) => r.arrival !== undefined) && (
                  <th className="py-1.5 pr-3 font-semibold">Đến (AT)</th>
                )}
                <th className="py-1.5 pr-3 font-semibold">CPU Burst</th>
                <th className="py-1.5 pr-3 font-semibold">Thời gian chờ (WT)</th>
                {spec.summary.some((r) => r.turnaround !== undefined) && (
                  <th className="py-1.5 font-semibold">Hoàn thành (TAT)</th>
                )}
              </tr>
            </thead>
            <tbody className="font-mono tabular-nums">
              {spec.summary.map((row) => (
                <tr
                  key={row.process}
                  className="border-b border-[var(--border-default)]/50 last:border-b-0"
                >
                  <td className="py-1.5 pr-3 font-semibold text-[var(--text-primary)]">
                    {row.process}
                  </td>
                  {spec.summary?.some((r) => r.arrival !== undefined) && (
                    <td className="py-1.5 pr-3">{row.arrival ?? "-"}</td>
                  )}
                  <td className="py-1.5 pr-3">{row.burst}</td>
                  <td className="py-1.5 pr-3 font-semibold text-[var(--brand-primary)]">
                    {row.waiting}
                  </td>
                  {spec.summary?.some((r) => r.turnaround !== undefined) && (
                    <td className="py-1.5">{row.turnaround ?? "-"}</td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {spec.formula && (
        <div className="border-t border-[var(--border-default)] bg-[var(--bg-surface-sun)]/65 px-4 py-2 font-mono text-xs font-medium text-[var(--text-primary)]">
          {spec.formula}
        </div>
      )}
    </div>
  );
}

function PageReplacementView({ spec }: { spec: PageReplacementVisualSpec }) {
  const totalRefs = spec.steps.length;
  const hitCount = Math.max(0, totalRefs - spec.totalFaults);

  return (
    <div className="my-3 overflow-hidden rounded-[18px] border border-[var(--border-default)] bg-[var(--bg-surface)] shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-default)] bg-[var(--bg-surface-muted)]/70 px-4 py-2.5">
        <div className="flex items-center gap-2 text-xs font-semibold text-[var(--text-primary)]">
          <Layers className="h-4 w-4 text-[var(--brand-primary)]" />
          <span>{spec.title}</span>
        </div>
        <div className="flex flex-wrap items-center gap-2 font-mono text-[11px]">
          <span className="rounded-full bg-[var(--bg-surface)] px-2.5 py-0.5 text-[var(--text-secondary)] border border-[var(--border-default)]">
            {spec.algorithm} | {spec.framesCount} khung
          </span>
          <span className="rounded-full bg-[var(--status-danger-bg)] px-2.5 py-0.5 font-semibold text-[var(--status-danger)]">
            Lỗi trang: {spec.totalFaults}/{totalRefs}
          </span>
          <span className="rounded-full bg-[var(--status-success-bg)] px-2.5 py-0.5 font-semibold text-[var(--status-success)]">
            Hit: {hitCount}
          </span>
        </div>
      </div>

      <div className="overflow-x-auto p-3">
        <table className="w-full border-collapse text-center font-mono text-xs tabular-nums">
          <thead>
            <tr>
              <th className="sticky left-0 z-10 border border-[var(--border-default)] bg-[var(--bg-surface-muted)] px-2.5 py-1.5 text-left font-sans text-[11px] font-semibold text-[var(--text-secondary)]">
                Chuỗi trang
              </th>
              {spec.steps.map((step, idx) => (
                <th
                  key={`ref-${idx}`}
                  className="min-w-[38px] border border-[var(--border-default)] bg-[var(--bg-surface-muted)] px-2 py-1.5 font-bold text-[var(--text-primary)]"
                >
                  {step.ref}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {Array.from({ length: spec.framesCount }).map((_, frameIdx) => (
              <tr key={`frame-row-${frameIdx}`}>
                <td className="sticky left-0 z-10 border border-[var(--border-default)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-left font-sans text-[11px] font-medium text-[var(--text-secondary)]">
                  Khung {frameIdx + 1}
                </td>
                {spec.steps.map((step, stepIdx) => {
                  const val = step.frames[frameIdx] ?? null;
                  const prevVal =
                    stepIdx > 0 ? spec.steps[stepIdx - 1]?.frames[frameIdx] ?? null : null;
                  const changedHere = step.fault && val !== null && val !== prevVal;

                  return (
                    <td
                      key={`cell-${frameIdx}-${stepIdx}`}
                      className={cn(
                        "border border-[var(--border-default)] px-2 py-1.5 transition-colors",
                        changedHere
                          ? "bg-[var(--bg-surface-sun)] font-bold text-[var(--text-primary)]"
                          : val === step.ref && !step.fault
                            ? "bg-[var(--status-success-bg)]/55 font-semibold text-[var(--status-success)]"
                            : "bg-[var(--bg-surface)] text-[var(--text-primary)]"
                      )}
                    >
                      {val ?? "-"}
                    </td>
                  );
                })}
              </tr>
            ))}
            <tr>
              <td className="sticky left-0 z-10 border border-[var(--border-default)] bg-[var(--bg-surface-muted)]/50 px-2.5 py-1.5 text-left font-sans text-[11px] font-semibold text-[var(--text-secondary)]">
                Trạng thái
              </td>
              {spec.steps.map((step, idx) => (
                <td
                  key={`status-${idx}`}
                  className={cn(
                    "border border-[var(--border-default)] px-1.5 py-1.5 text-[11px] font-bold",
                    step.fault
                      ? "bg-[var(--status-danger-bg)] text-[var(--status-danger)]"
                      : "bg-[var(--status-success-bg)] text-[var(--status-success)]"
                  )}
                  title={
                    step.replaced
                      ? `Lỗi trang, thay thế trang ${step.replaced}`
                      : step.fault
                        ? "Lỗi trang (Page Fault)"
                        : "Trúng trang (Page Hit)"
                  }
                >
                  {step.fault ? "F" : "Hit"}
                </td>
              ))}
            </tr>
          </tbody>
        </table>
      </div>

      {spec.note && (
        <div className="border-t border-[var(--border-default)] bg-[var(--bg-surface-muted)]/40 px-4 py-2 text-xs text-[var(--text-secondary)]">
          {spec.note}
        </div>
      )}
    </div>
  );
}

function AddressTranslationView({ spec }: { spec: AddressTranslationVisualSpec }) {
  return (
    <div className="my-3 overflow-hidden rounded-[18px] border border-[var(--border-default)] bg-[var(--bg-surface)] shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-default)] bg-[var(--bg-surface-muted)]/70 px-4 py-2.5">
        <div className="flex items-center gap-2 text-xs font-semibold text-[var(--text-primary)]">
          <MemoryStick className="h-4 w-4 text-[var(--brand-primary)]" />
          <span>{spec.title}</span>
        </div>
        <span className="rounded-full border border-[var(--border-default)] bg-[var(--bg-surface)] px-2.5 py-0.5 font-mono text-[11px] text-[var(--text-secondary)]">
          {spec.mode}
        </span>
      </div>

      <div className="space-y-4 p-4">
        {/* Logical -> Steps -> Physical pipeline */}
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          {/* Logical Address */}
          <div className="min-w-0 rounded-[14px] border border-[var(--brand-sky)]/40 bg-[#D7ECFA]/45 p-3">
            <div className="mb-1.5 text-[11px] font-bold uppercase tracking-wide text-[var(--brand-sky)]">
              Địa chỉ logic (CPU)
            </div>
            <div className="flex flex-wrap gap-1.5">
              {spec.logicalFields.map((field, idx) => (
                <div
                  key={`${field.name}-${idx}`}
                  className="rounded-lg border border-[var(--brand-sky)]/30 bg-[var(--bg-surface)] px-2.5 py-1.5 text-center"
                >
                  <div className="font-mono text-xs font-bold text-[var(--text-primary)]">
                    {field.name}
                  </div>
                  {field.detail && (
                    <div className="text-[10px] text-[var(--text-secondary)]">
                      {field.detail}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>

          <div className="flex justify-center text-[var(--brand-primary)]">
            <ArrowRight className="hidden h-5 w-5 md:block" />
            <ArrowDown className="h-5 w-5 md:hidden" />
          </div>

          {/* Translation Steps */}
          <div className="flex-1 space-y-2">
            {spec.steps.map((step, idx) => (
              <div
                key={`${step.title}-${idx}`}
                className={cn(
                  "rounded-[12px] border px-3 py-2",
                  step.highlight
                    ? "border-[var(--brand-sun)]/45 bg-[var(--bg-surface-sun)]/75"
                    : "border-[var(--border-default)] bg-[var(--bg-surface-muted)]/45"
                )}
              >
                <div className="text-xs font-semibold text-[var(--text-primary)]">
                  {idx + 1}. {step.title}
                </div>
                {step.subtitle && (
                  <div className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
                    {step.subtitle}
                  </div>
                )}
              </div>
            ))}
          </div>

          <div className="flex justify-center text-[var(--brand-meadow)]">
            <ArrowRight className="hidden h-5 w-5 md:block" />
            <ArrowDown className="h-5 w-5 md:hidden" />
          </div>

          {/* Physical Address */}
          <div className="min-w-0 rounded-[14px] border border-[var(--brand-meadow)]/45 bg-[var(--bg-surface-meadow)]/70 p-3">
            <div className="mb-1.5 text-[11px] font-bold uppercase tracking-wide text-[var(--status-success)]">
              Địa chỉ vật lý (RAM)
            </div>
            <div className="flex flex-wrap gap-1.5">
              {spec.physicalFields.map((field, idx) => (
                <div
                  key={`${field.name}-${idx}`}
                  className="rounded-lg border border-[var(--brand-meadow)]/35 bg-[var(--bg-surface)] px-2.5 py-1.5 text-center"
                >
                  <div className="font-mono text-xs font-bold text-[var(--text-primary)]">
                    {field.name}
                  </div>
                  {field.detail && (
                    <div className="text-[10px] text-[var(--text-secondary)]">
                      {field.detail}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Lookup table if provided */}
        {spec.lookupTable && (
          <div className="overflow-x-auto rounded-[14px] border border-[var(--border-default)]">
            <div className="border-b border-[var(--border-default)] bg-[var(--bg-surface-muted)]/60 px-3 py-1.5 text-[11px] font-semibold text-[var(--text-secondary)]">
              {spec.lookupTable.title}
            </div>
            <table className="w-full border-collapse text-xs">
              <thead>
                <tr className="border-b border-[var(--border-default)] bg-[var(--bg-surface-muted)]/30 text-left">
                  {spec.lookupTable.columns.map((col) => (
                    <th key={col} className="px-3 py-1.5 font-semibold text-[var(--text-secondary)]">
                      {col}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="font-mono tabular-nums">
                {spec.lookupTable.rows.map((row, rIdx) => (
                  <tr
                    key={`row-${rIdx}`}
                    className="border-b border-[var(--border-default)]/50 last:border-b-0"
                  >
                    {row.map((cell, cIdx) => (
                      <td key={`cell-${rIdx}-${cIdx}`} className="px-3 py-1.5 text-[var(--text-primary)]">
                        {cell}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {spec.trapCondition && (
          <div className="rounded-[12px] border border-[var(--status-danger)]/30 bg-[var(--status-danger-bg)]/70 px-3 py-2 text-xs font-medium text-[var(--status-danger)]">
            Kiểm tra ngoại lệ / bẫy (Trap): {spec.trapCondition}
          </div>
        )}
      </div>
    </div>
  );
}

const MEMORY_KIND_STYLE: Record<
  NonNullable<MemoryLayoutVisualSpec["blocks"]>[number]["kind"],
  string
> = {
  os: "border-[var(--brand-primary)]/50 bg-[#DDF0F2] text-[var(--text-primary)]",
  process: "border-[var(--brand-sky)]/50 bg-[#D7ECFA] text-[var(--text-primary)]",
  free: "border-dashed border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--text-secondary)]",
  internal_frag: "border-[var(--brand-sun)]/60 bg-[var(--bg-surface-sun)] text-[var(--status-warning)]",
  external_frag: "border-[var(--status-danger)]/45 bg-[var(--status-danger-bg)] text-[var(--status-danger)]",
};

function MemoryLayoutView({ spec }: { spec: MemoryLayoutVisualSpec }) {
  const totalWeight =
    spec.blocks?.reduce((acc, b) => acc + Math.max(1, b.size), 0) ?? 1;

  return (
    <div className="my-3 overflow-hidden rounded-[18px] border border-[var(--border-default)] bg-[var(--bg-surface)] shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-default)] bg-[var(--bg-surface-muted)]/70 px-4 py-2.5">
        <div className="flex items-center gap-2 text-xs font-semibold text-[var(--text-primary)]">
          <MemoryStick className="h-4 w-4 text-[var(--brand-primary)]" />
          <span>{spec.title}</span>
        </div>
        {spec.totalSizeLabel && (
          <span className="font-mono text-[11px] font-semibold text-[var(--text-secondary)]">
            {spec.totalSizeLabel}
          </span>
        )}
      </div>

      <div className="space-y-3 p-4">
        {spec.layout === "partitions" && spec.blocks && (
          <>
            <div className="overflow-x-auto pb-1">
              <div className="flex min-w-[460px] gap-1.5">
                {spec.blocks.map((block, idx) => {
                  const pct = Math.max(10, (block.size / totalWeight) * 100);
                  return (
                    <div
                      key={`${block.label}-${idx}`}
                      style={{ width: `${pct}%` }}
                      className={cn(
                        "flex min-h-[66px] flex-col items-center justify-center rounded-[12px] border px-2 py-2 text-center",
                        MEMORY_KIND_STYLE[block.kind]
                      )}
                    >
                      <span className="text-xs font-bold leading-tight">
                        {block.label}
                      </span>
                      <span className="mt-0.5 font-mono text-[11px] opacity-85">
                        {block.sizeLabel ?? `${block.size}`}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="flex flex-wrap gap-3 text-[11px] text-[var(--text-secondary)]">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm border border-[var(--brand-sky)] bg-[#D7ECFA]" />
                Tiến trình đang nạp
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm border border-[var(--brand-sun)] bg-[var(--bg-surface-sun)]" />
                Phân mảnh trong
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm border border-[var(--status-danger)] bg-[var(--status-danger-bg)]" />
                Phân mảnh ngoài
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm border border-dashed border-[var(--border-strong)] bg-[var(--bg-surface)]" />
                Khối trống
              </span>
            </div>
          </>
        )}

        {spec.layout === "buddy" && spec.buddyLevels && (
          <div className="space-y-2 overflow-x-auto pb-1">
            {spec.buddyLevels.map((level, lIdx) => (
              <div
                key={`buddy-lvl-${lIdx}`}
                className="flex min-w-[460px] items-stretch gap-2"
              >
                <span className="flex w-16 shrink-0 items-center font-mono text-[11px] font-semibold text-[var(--text-muted)]">
                  Tầng {lIdx}
                </span>
                <div className="grid flex-1 gap-1.5" style={{ gridTemplateColumns: `repeat(${level.length}, minmax(0, 1fr))` }}>
                  {level.map((node, nIdx) => (
                    <div
                      key={`buddy-${lIdx}-${nIdx}`}
                      className={cn(
                        "rounded-[10px] border px-2 py-2 text-center text-xs",
                        node.status === "allocated"
                          ? "border-[var(--brand-primary)]/50 bg-[#D7ECFA] font-semibold text-[var(--text-primary)]"
                          : node.status === "split"
                            ? "border-[var(--border-default)] bg-[var(--bg-surface-muted)]/60 text-[var(--text-secondary)]"
                            : "border-dashed border-[var(--brand-meadow)]/60 bg-[var(--bg-surface-meadow)]/60 text-[var(--status-success)]"
                      )}
                    >
                      <div className="font-mono font-bold">{node.sizeLabel}</div>
                      <div className="text-[11px]">
                        {node.process ? `${node.label} (${node.process})` : node.label}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}

        {spec.note && (
          <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
            {spec.note}
          </p>
        )}
      </div>
    </div>
  );
}

const FILE_BLOCK_STYLE: Record<
  FileAllocationVisualSpec["blocks"][number]["state"],
  string
> = {
  free: "border-dashed border-[var(--border-strong)] bg-[var(--bg-surface)] text-[var(--text-muted)]",
  file_a: "border-[var(--brand-sky)]/55 bg-[#D7ECFA] text-[var(--text-primary)]",
  file_b: "border-[var(--brand-meadow)]/55 bg-[#E7F5DF] text-[#166534]",
  file_c: "border-[var(--brand-sun)]/55 bg-[#FEF6D8] text-[#9A5B06]",
  index: "border-[var(--brand-primary)] bg-[#DDF0F2] text-[var(--brand-primary-hover)]",
};

function FileAllocationView({ spec }: { spec: FileAllocationVisualSpec }) {
  return (
    <div className="my-3 overflow-hidden rounded-[18px] border border-[var(--border-default)] bg-[var(--bg-surface)] shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-default)] bg-[var(--bg-surface-muted)]/70 px-4 py-2.5">
        <div className="flex items-center gap-2 text-xs font-semibold text-[var(--text-primary)]">
          <HardDrive className="h-4 w-4 text-[var(--brand-primary)]" />
          <span>{spec.title}</span>
        </div>
        <span className="rounded-full border border-[var(--border-default)] bg-[var(--bg-surface)] px-2.5 py-0.5 font-mono text-[11px] uppercase text-[var(--text-secondary)]">
          {spec.method}
        </span>
      </div>

      <div className="space-y-3 p-4">
        {spec.directoryEntries && spec.directoryEntries.length > 0 && (
          <div className="overflow-x-auto rounded-[12px] border border-[var(--border-default)]">
            <table className="w-full border-collapse text-xs">
              <thead>
                <tr className="border-b border-[var(--border-default)] bg-[var(--bg-surface-muted)]/50 text-left">
                  <th className="px-3 py-1.5 font-semibold text-[var(--text-secondary)]">
                    Khoản mục thư mục (File)
                  </th>
                  <th className="px-3 py-1.5 font-semibold text-[var(--text-secondary)]">
                    Thông tin cấp phát
                  </th>
                </tr>
              </thead>
              <tbody className="font-mono tabular-nums">
                {spec.directoryEntries.map((entry) => (
                  <tr
                    key={entry.name}
                    className="border-b border-[var(--border-default)]/50 last:border-b-0"
                  >
                    <td className="px-3 py-1.5 font-semibold text-[var(--text-primary)]">
                      {entry.name}
                    </td>
                    <td className="px-3 py-1.5 text-[var(--text-secondary)]">
                      {entry.detail}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <div className="grid grid-cols-4 gap-2 sm:grid-cols-6 md:grid-cols-8">
          {spec.blocks.map((block) => (
            <div
              key={block.id}
              className={cn(
                "flex flex-col justify-between rounded-[12px] border p-2 font-mono text-xs",
                FILE_BLOCK_STYLE[block.state]
              )}
            >
              <div className="flex items-center justify-between text-[10px] opacity-75">
                <span>#{block.id}</span>
                {block.next !== undefined && (
                  <span className="font-bold">
                    {block.next === null ? "EOF" : `->${block.next}`}
                  </span>
                )}
              </div>
              <div className="mt-1 truncate text-center font-bold">
                {block.label ?? (block.state === "free" ? "Trống" : `B${block.id}`)}
              </div>
              {block.pointers && block.pointers.length > 0 && (
                <div className="mt-1 truncate text-center text-[10px]">
                  [{block.pointers.join(",")}]
                </div>
              )}
            </div>
          ))}
        </div>

        {spec.note && (
          <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
            {spec.note}
          </p>
        )}
      </div>
    </div>
  );
}

export function OsVisualBlock({ raw }: { raw: string }) {
  const parsed = React.useMemo(() => parseOsVisualSpec(raw), [raw]);

  if (!parsed.ok) {
    return (
      <pre className="my-3 overflow-x-auto rounded-[16px] border border-[var(--border-default)] bg-[var(--bg-surface-muted)] p-3 font-mono text-xs text-[var(--text-primary)]">
        {raw}
      </pre>
    );
  }

  const spec = parsed.data;
  switch (spec.type) {
    case "gantt":
      return <GanttChartView spec={spec} />;
    case "page_replacement":
      return <PageReplacementView spec={spec} />;
    case "address_translation":
      return <AddressTranslationView spec={spec} />;
    case "memory_layout":
      return <MemoryLayoutView spec={spec} />;
    case "file_allocation":
      return <FileAllocationView spec={spec} />;
    default:
      return null;
  }
}
