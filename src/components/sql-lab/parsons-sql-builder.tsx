"use client";

import * as React from "react";
import {
  ArrowDown,
  ArrowUp,
  GripVertical,
  Plus,
  RotateCcw,
  X,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { ParsonsBlock } from "@/lib/db/schema";
import { cn } from "@/lib/utils";

function deterministicShuffleBlocks(
  blocks: ParsonsBlock[],
  seedKey: string
): ParsonsBlock[] {
  const copy = [...blocks];
  let hash = 2166136261;
  for (let i = 0; i < seedKey.length; i += 1) {
    hash ^= seedKey.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }

  for (let i = copy.length - 1; i > 0; i -= 1) {
    hash ^= hash << 13;
    hash ^= hash >>> 17;
    hash ^= hash << 5;
    const j = Math.abs(hash) % (i + 1);
    const tmp = copy[i];
    copy[i] = copy[j];
    copy[j] = tmp;
  }

  return copy;
}

type FadedTemplateToken =
  | { type: "text"; raw: string; blankIndex: -1 }
  | { type: "blank"; raw: string; blankIndex: number };

function tokenizeFadedTemplate(template: string): FadedTemplateToken[] {
  const parts = (template || "").split(/(___+)/g);
  const tokens: FadedTemplateToken[] = [];
  let cursor = 0;

  for (const part of parts) {
    if (/^___+$/.test(part)) {
      tokens.push({ type: "blank", raw: part, blankIndex: cursor });
      cursor += 1;
    } else {
      tokens.push({ type: "text", raw: part, blankIndex: -1 });
    }
  }

  return tokens;
}

export interface ParsonsSqlBuilderProps {
  mode: "parsons" | "faded";
  studyItemId: string;
  blocks: ParsonsBlock[];
  fadedTemplate: string;
  onSqlChange: (assembledSql: string) => void;
}

export function ParsonsSqlBuilder({
  mode,
  studyItemId,
  blocks,
  fadedTemplate,
  onSqlChange,
}: ParsonsSqlBuilderProps) {
  // ---- Mode 1: SQL Parsons State ----
  const parsonsStorageKey = `kpractice_parsons_draft_${studyItemId}`;
  const shuffledBlocks = React.useMemo(
    () => deterministicShuffleBlocks(blocks, studyItemId),
    [blocks, studyItemId]
  );

  const [selectedIds, setSelectedIds] = React.useState<string[]>([]);
  const [hydratedParsonsKey, setHydratedParsonsKey] = React.useState<
    string | null
  >(null);
  const parsonsHydrated = hydratedParsonsKey === parsonsStorageKey;
  const [dragPayload, setDragPayload] = React.useState<{
    id: string;
    source: "pool" | "selected";
  } | null>(null);

  // ---- Mode 2: Faded SQL State ----
  const fadedStorageKey = `kpractice_faded_draft_${studyItemId}`;
  const templateTokens = React.useMemo(
    () => tokenizeFadedTemplate(fadedTemplate),
    [fadedTemplate]
  );
  const blankCount = React.useMemo(
    () => templateTokens.filter((token) => token.type === "blank").length,
    [templateTokens]
  );
  const [fadedInputs, setFadedInputs] = React.useState<string[]>([]);
  const [hydratedFadedKey, setHydratedFadedKey] = React.useState<string | null>(
    null
  );
  const fadedHydrated = hydratedFadedKey === fadedStorageKey;

  // Hydrate Parsons selection from localStorage
  React.useEffect(() => {
    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled) return;
      try {
        const raw = window.localStorage.getItem(parsonsStorageKey);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) {
            const validIdSet = new Set(blocks.map((b) => b.id));
            setSelectedIds(
              parsed.filter(
                (id): id is string =>
                  typeof id === "string" && validIdSet.has(id)
              )
            );
            setHydratedParsonsKey(parsonsStorageKey);
            return;
          }
        }
      } catch {
        // Ignore
      }
      setSelectedIds([]);
      setHydratedParsonsKey(parsonsStorageKey);
    });
    return () => {
      cancelled = true;
    };
  }, [blocks, parsonsStorageKey]);

  // Hydrate Faded blanks from localStorage
  React.useEffect(() => {
    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled) return;
      const emptyArr = Array.from({ length: blankCount }, () => "");
      try {
        const raw = window.localStorage.getItem(fadedStorageKey);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) {
            setFadedInputs(
              emptyArr.map((_, idx) =>
                typeof parsed[idx] === "string" ? parsed[idx] : ""
              )
            );
            setHydratedFadedKey(fadedStorageKey);
            return;
          }
        }
      } catch {
        // Ignore
      }
      setFadedInputs(emptyArr);
      setHydratedFadedKey(fadedStorageKey);
    });
    return () => {
      cancelled = true;
    };
  }, [blankCount, fadedStorageKey]);

  const blockMap = React.useMemo(
    () => new Map(blocks.map((b) => [b.id, b] as const)),
    [blocks]
  );

  const selectedBlocks = React.useMemo(
    () =>
      selectedIds
        .map((id) => blockMap.get(id))
        .filter((b): b is ParsonsBlock => Boolean(b)),
    [blockMap, selectedIds]
  );

  const poolBlocks = React.useMemo(() => {
    const selectedSet = new Set(selectedIds);
    return shuffledBlocks.filter((b) => !selectedSet.has(b.id));
  }, [selectedIds, shuffledBlocks]);

  const assembledParsonsSql = React.useMemo(
    () => selectedBlocks.map((b) => b.code).join("\n"),
    [selectedBlocks]
  );

  const assembledFadedSql = React.useMemo(
    () =>
      templateTokens
        .map((token) => {
          if (token.type === "blank") {
            const val = (fadedInputs[token.blankIndex] ?? "").trim();
            return val || token.raw;
          }
          return token.raw;
        })
        .join(""),
    [fadedInputs, templateTokens]
  );

  // Persist & emit assembled SQL
  React.useEffect(() => {
    if (!parsonsHydrated) return;
    try {
      window.localStorage.setItem(
        parsonsStorageKey,
        JSON.stringify(selectedIds)
      );
    } catch {
      // Ignore
    }
    if (mode === "parsons") {
      onSqlChange(assembledParsonsSql);
    }
  }, [
    assembledParsonsSql,
    mode,
    onSqlChange,
    parsonsHydrated,
    parsonsStorageKey,
    selectedIds,
  ]);

  React.useEffect(() => {
    if (!fadedHydrated) return;
    try {
      window.localStorage.setItem(fadedStorageKey, JSON.stringify(fadedInputs));
    } catch {
      // Ignore
    }
    if (mode === "faded") {
      onSqlChange(assembledFadedSql);
    }
  }, [
    assembledFadedSql,
    fadedHydrated,
    fadedInputs,
    fadedStorageKey,
    mode,
    onSqlChange,
  ]);

  const addBlock = (id: string, insertAt?: number) => {
    setSelectedIds((prev) => {
      if (prev.includes(id)) return prev;
      if (insertAt === undefined || insertAt < 0 || insertAt > prev.length) {
        return [...prev, id];
      }
      const next = [...prev];
      next.splice(insertAt, 0, id);
      return next;
    });
  };

  const removeBlock = (id: string) => {
    setSelectedIds((prev) => prev.filter((item) => item !== id));
  };

  const moveBlock = (index: number, delta: -1 | 1) => {
    setSelectedIds((prev) => {
      const targetIdx = index + delta;
      if (targetIdx < 0 || targetIdx >= prev.length) return prev;
      const next = [...prev];
      const [item] = next.splice(index, 1);
      next.splice(targetIdx, 0, item);
      return next;
    });
  };

  const handleDropIntoSelected = (targetIndex?: number) => {
    if (!dragPayload) return;

    if (dragPayload.source === "pool") {
      addBlock(dragPayload.id, targetIndex);
    } else {
      setSelectedIds((prev) => {
        const fromIdx = prev.indexOf(dragPayload.id);
        if (fromIdx === -1) return prev;
        const next = [...prev];
        const [moved] = next.splice(fromIdx, 1);
        const destIdx =
          targetIndex === undefined
            ? next.length
            : targetIndex > fromIdx
              ? targetIndex - 1
              : targetIndex;
        next.splice(Math.max(0, Math.min(next.length, destIdx)), 0, moved);
        return next;
      });
    }
    setDragPayload(null);
  };

  const handleDropIntoPool = () => {
    if (!dragPayload) return;
    if (dragPayload.source === "selected") {
      removeBlock(dragPayload.id);
    }
    setDragPayload(null);
  };

  if (mode === "faded") {
    return (
      <div className="space-y-4">
        <Card>
          <CardHeader className="border-b border-[var(--border-default)] bg-[var(--bg-surface-muted)]/60 px-4 py-3">
            <CardTitle className="flex flex-wrap items-center justify-between gap-2 text-sm">
              <span>Mức 2: Điền khuyết câu lệnh (Faded SQL)</span>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() =>
                  setFadedInputs(Array.from({ length: blankCount }, () => ""))
                }
                className="h-7 px-2.5 text-xs text-[var(--text-secondary)]"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Xóa ô trống
              </Button>
            </CardTitle>
          </CardHeader>

          <CardContent className="space-y-4 p-4">
            {blankCount === 0 ? (
              <p className="text-sm text-[var(--text-secondary)]">
                Bài tập này chưa có mẫu Faded SQL. Bạn có thể chuyển sang tab{" "}
                <strong>SQL Parsons</strong> hoặc <strong>Free Coding</strong>.
              </p>
            ) : (
              <div className="overflow-x-auto rounded-[18px] border border-[var(--border-default)] bg-[var(--bg-editor)] p-4 font-mono text-sm leading-loose text-[var(--text-primary)]">
                <div className="flex flex-wrap items-center gap-x-1.5 gap-y-2">
                  {templateTokens.map((token, idx) => {
                    if (token.type === "blank") {
                      const currentBlankIdx = token.blankIndex;
                      const val = fadedInputs[currentBlankIdx] ?? "";
                      return (
                        <input
                          key={`blank-${currentBlankIdx}`}
                          type="text"
                          value={val}
                          aria-label={`Ô trống SQL số ${currentBlankIdx + 1}`}
                          placeholder={`ô ${currentBlankIdx + 1}`}
                          onChange={(e) => {
                            const nextVal = e.target.value;
                            setFadedInputs((prev) => {
                              const copy = [...prev];
                              copy[currentBlankIdx] = nextVal;
                              return copy;
                            });
                          }}
                          style={{
                            width: `${Math.max(110, Math.min(260, val.length * 9 + 40))}px`,
                          }}
                          className="inline-block h-8 rounded-full border border-[var(--border-focus)]/60 bg-[var(--bg-surface)] px-3 font-mono text-xs text-[var(--text-primary)] focus:border-[var(--border-focus)] focus:outline-none focus:ring-2 focus:ring-[var(--border-focus)]/20"
                        />
                      );
                    }
                    return (
                      <span
                        key={`txt-${idx}`}
                        className="whitespace-pre-wrap break-words"
                      >
                        {token.raw}
                      </span>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="space-y-1.5">
              <p className="text-xs font-medium text-[var(--text-secondary)]">
                Xem trước câu lệnh SQL hoàn chỉnh:
              </p>
              <pre className="overflow-x-auto rounded-[18px] border border-[var(--border-default)] bg-[var(--bg-surface-muted)]/60 p-3.5 font-mono text-xs text-[var(--text-primary)]">
                {assembledFadedSql || "-- Điền vào các ô trống ở trên"}
              </pre>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-2">
        {/* Source Pool */}
        <Card
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            handleDropIntoPool();
          }}
        >
          <CardHeader className="border-b border-[var(--border-default)] bg-[var(--bg-surface-muted)]/60 px-4 py-3">
            <CardTitle className="flex items-center justify-between gap-2 text-sm">
              <span>Kho khối lệnh ({poolBlocks.length})</span>
              <Badge variant="secondary" className="text-[11px]">
                Có khối nhiễu
              </Badge>
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 p-3">
            {poolBlocks.length === 0 ? (
              <p className="py-4 text-center text-xs text-[var(--text-secondary)]">
                Tất cả khối lệnh đã được chuyển sang vùng lắp ghép.
              </p>
            ) : (
              poolBlocks.map((block) => (
                <div
                  key={block.id}
                  draggable
                  onDragStart={() =>
                    setDragPayload({ id: block.id, source: "pool" })
                  }
                  onDragEnd={() => setDragPayload(null)}
                  className="flex items-start justify-between gap-2 rounded-[16px] border border-[var(--border-default)] bg-[var(--bg-surface-muted)]/35 p-3 text-xs transition-[border-color,background-color] duration-150 hover:border-[var(--border-focus)] hover:bg-[var(--bg-surface)]"
                >
                  <div className="flex min-w-0 flex-1 items-start gap-2">
                    <GripVertical className="mt-0.5 h-4 w-4 shrink-0 cursor-grab text-[var(--text-muted)]" />
                    <code className="break-words font-mono text-[12px] leading-relaxed text-[var(--text-primary)]">
                      {block.code}
                    </code>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => addBlock(block.id)}
                    aria-label={`Thêm khối ${block.code}`}
                    className="h-7 shrink-0 px-2 text-xs"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Thêm
                  </Button>
                </div>
              ))
            )}
          </CardContent>
        </Card>

        {/* Target Sequence */}
        <Card
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            handleDropIntoSelected();
          }}
        >
          <CardHeader className="border-b border-[var(--border-default)] bg-[var(--bg-surface-muted)]/60 px-4 py-3">
            <CardTitle className="flex items-center justify-between gap-2 text-sm">
              <span>Thứ tự câu truy vấn ({selectedBlocks.length})</span>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setSelectedIds([])}
                disabled={selectedBlocks.length === 0}
                className="h-7 px-2 text-xs text-[var(--text-secondary)]"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Làm mới
              </Button>
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 p-3">
            {selectedBlocks.length === 0 ? (
              <div className="rounded-[18px] border border-dashed border-[var(--border-default)] bg-[var(--bg-surface-muted)]/35 px-4 py-8 text-center text-xs text-[var(--text-secondary)]">
                Kéo khối lệnh từ bên trái hoặc bấm nút <strong>Thêm</strong> để
                lắp ghép truy vấn theo đúng thứ tự (bỏ qua khối nhiễu).
              </div>
            ) : (
              selectedBlocks.map((block, index) => (
                <div
                  key={block.id}
                  draggable
                  onDragStart={() =>
                    setDragPayload({ id: block.id, source: "selected" })
                  }
                  onDragEnd={() => setDragPayload(null)}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    handleDropIntoSelected(index);
                  }}
                  className={cn(
                    "flex items-start justify-between gap-2 rounded-[16px] border border-[var(--border-focus)]/50 bg-[var(--bg-editor)] p-3 text-xs"
                  )}
                >
                  <div className="flex min-w-0 flex-1 items-start gap-2">
                    <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[var(--brand-primary)] font-mono text-[11px] font-semibold text-white tabular-nums">
                      {index + 1}
                    </span>
                    <code className="break-words font-mono text-[12px] leading-relaxed text-[var(--text-primary)]">
                      {block.code}
                    </code>
                  </div>

                  <div className="flex shrink-0 items-center gap-1">
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      disabled={index === 0}
                      onClick={() => moveBlock(index, -1)}
                      aria-label="Di chuyển lên"
                      className="h-7 w-7"
                    >
                      <ArrowUp className="h-3.5 w-3.5" />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      disabled={index === selectedBlocks.length - 1}
                      onClick={() => moveBlock(index, 1)}
                      aria-label="Di chuyển xuống"
                      className="h-7 w-7"
                    >
                      <ArrowDown className="h-3.5 w-3.5" />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      onClick={() => removeBlock(block.id)}
                      aria-label="Bỏ khối khỏi truy vấn"
                      className="h-7 w-7 text-[var(--status-danger)]"
                    >
                      <X className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>

      <div className="space-y-1.5">
        <p className="text-xs font-medium text-[var(--text-secondary)]">
          SQL ghép từ các khối Parsons:
        </p>
        <pre className="overflow-x-auto rounded-[18px] border border-[var(--border-default)] bg-[var(--bg-editor)] p-3.5 font-mono text-xs text-[var(--text-primary)]">
          {assembledParsonsSql || "-- Chưa chọn khối lệnh nào"}
        </pre>
      </div>
    </div>
  );
}
