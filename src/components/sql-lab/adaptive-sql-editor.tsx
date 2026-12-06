"use client";

import * as React from "react";
import dynamic from "next/dynamic";
import { Check, Code2, RotateCcw } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import type { ParsedTableSchema } from "./schema-explorer-sidebar";

function EditorLoadingSkeleton() {
  return (
    <div className="space-y-2 rounded-[16px] border border-[var(--border-default)] bg-[var(--bg-editor)] p-4">
      <Skeleton className="h-4 w-48" />
      <Skeleton className="h-4 w-full" />
      <Skeleton className="h-4 w-5/6" />
      <Skeleton className="h-4 w-2/3" />
      <Skeleton className="h-24 w-full" />
    </div>
  );
}

interface CodeMirrorSqlProps {
  value: string;
  onChange: (value: string) => void;
  schema: Record<string, string[]>;
  readOnly?: boolean;
}

const DynamicCodeMirrorSql = dynamic<CodeMirrorSqlProps>(
  async () => {
    const [cmMod, sqlMod] = await Promise.all([
      import("@uiw/react-codemirror"),
      import("@codemirror/lang-sql"),
    ]);
    const ReactCodeMirror = cmMod.default;
    const { sql, MySQL } = sqlMod;

    return function CodeMirrorSqlWrapper({
      value,
      onChange,
      schema,
      readOnly = false,
    }: CodeMirrorSqlProps) {
      const extensions = React.useMemo(
        () => [
          sql({
            dialect: MySQL,
            schema,
            upperCaseKeywords: true,
          }),
        ],
        [schema]
      );

      return (
        <ReactCodeMirror
          value={value}
          height="280px"
          theme="light"
          extensions={extensions}
          editable={!readOnly}
          onChange={(nextVal) => onChange(nextVal)}
          basicSetup={{
            lineNumbers: true,
            highlightActiveLineGutter: true,
            foldGutter: false,
            autocompletion: true,
          }}
        />
      );
    };
  },
  {
    ssr: false,
    loading: () => <EditorLoadingSkeleton />,
  }
);

export interface AdaptiveSqlEditorProps {
  studyItemId: string;
  value: string;
  onChange: (nextSql: string) => void;
  tables: ParsedTableSchema[];
  defaultValue?: string;
  readOnly?: boolean;
  onRunShortcut?: () => void;
}

export function AdaptiveSqlEditor({
  studyItemId,
  value,
  onChange,
  tables,
  defaultValue = "",
  readOnly = false,
  onRunShortcut,
}: AdaptiveSqlEditorProps) {
  const draftKey = `kpractice_sql_draft_${studyItemId}`;

  const [hydratedDraftKey, setHydratedDraftKey] = React.useState<string | null>(
    null
  );
  const [draftSavedAt, setDraftSavedAt] = React.useState<string | null>(null);
  const draftHydrated = hydratedDraftKey === draftKey;

  const onRunShortcutRef = React.useRef(onRunShortcut);
  const onChangeRef = React.useRef(onChange);
  const valueRef = React.useRef(value);

  React.useEffect(() => {
    onRunShortcutRef.current = onRunShortcut;
    onChangeRef.current = onChange;
    valueRef.current = value;
  }, [onChange, onRunShortcut, value]);

  // Hydrate draft from localStorage once per studyItemId
  React.useEffect(() => {
    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled) return;
      try {
        const saved = window.localStorage.getItem(draftKey);
        if (saved !== null && saved !== valueRef.current) {
          onChangeRef.current(saved);
        }
      } catch {
        // Ignore storage errors
      } finally {
        setHydratedDraftKey(draftKey);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [draftKey]);

  // Auto-save draft to localStorage
  React.useEffect(() => {
    if (!draftHydrated) return;
    const timer = window.setTimeout(() => {
      try {
        window.localStorage.setItem(draftKey, value);
        const now = new Date();
        setDraftSavedAt(
          `${String(now.getHours()).padStart(2, "0")}:${String(
            now.getMinutes()
          ).padStart(2, "0")}`
        );
      } catch {
        // Ignore quota errors
      }
    }, 250);

    return () => window.clearTimeout(timer);
  }, [draftHydrated, draftKey, value]);

  const codeMirrorSchema = React.useMemo(() => {
    const map: Record<string, string[]> = {};
    for (const tbl of tables) {
      map[tbl.name] = tbl.columns.map((c) => c.name);
    }
    return map;
  }, [tables]);

  const handleResetDraft = () => {
    try {
      window.localStorage.removeItem(draftKey);
    } catch {
      // Ignore
    }
    onChange(defaultValue);
    setDraftSavedAt(null);
  };

  return (
    <div
      onKeyDown={(event) => {
        if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
          event.preventDefault();
          onRunShortcutRef.current?.();
        }
      }}
      className="overflow-hidden rounded-[20px] border border-[var(--border-default)] bg-[var(--bg-editor)]"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-default)] bg-[var(--bg-surface-muted)]/70 px-3 py-2">
        <div className="flex items-center gap-2">
          <Code2 className="h-4 w-4 text-[var(--brand-primary)]" />
          <span className="text-xs font-medium text-[var(--text-primary)]">
            CodeMirror 6 SQL Editor
          </span>
          <Badge variant="outline" className="font-mono text-[10px]">
            MySQL 8.0
          </Badge>
        </div>

        <div className="flex items-center gap-2">
          {draftSavedAt && (
            <span className="inline-flex items-center gap-1 text-[11px] text-[var(--text-secondary)]">
              <Check className="h-3 w-3 text-[var(--status-success)]" />
              Lưu nháp {draftSavedAt}
            </span>
          )}
          {!readOnly && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={handleResetDraft}
              className="h-7 px-2 text-xs text-[var(--text-secondary)]"
            >
              <RotateCcw className="h-3 w-3" />
              Xóa nháp
            </Button>
          )}
        </div>
      </div>

      <div className="w-full">
        <DynamicCodeMirrorSql
          value={value}
          onChange={onChange}
          schema={codeMirrorSchema}
          readOnly={readOnly}
        />
      </div>
    </div>
  );
}
