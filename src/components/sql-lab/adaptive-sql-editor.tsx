"use client";

import * as React from "react";
import dynamic from "next/dynamic";
import type { OnMount } from "@monaco-editor/react";
import { Check, Code2, RotateCcw, Terminal } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import type { ParsedTableSchema } from "./schema-explorer-sidebar";

function EditorLoadingSkeleton() {
  return (
    <div className="space-y-2 rounded-md border border-[var(--border-default)] bg-[var(--bg-editor)] p-4">
      <Skeleton className="h-4 w-48" />
      <Skeleton className="h-4 w-full" />
      <Skeleton className="h-4 w-5/6" />
      <Skeleton className="h-4 w-2/3" />
      <Skeleton className="h-24 w-full" />
    </div>
  );
}

const DynamicMonacoEditor = dynamic(() => import("@monaco-editor/react"), {
  ssr: false,
  loading: () => <EditorLoadingSkeleton />,
});

interface CodeMirrorSqlProps {
  value: string;
  onChange: (value: string) => void;
  schema: Record<string, string[]>;
  themeMode: "light" | "dark";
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
      themeMode,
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
          height="260px"
          theme={themeMode}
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

const MYSQL_KEYWORDS = [
  "SELECT",
  "DISTINCT",
  "FROM",
  "WHERE",
  "INNER JOIN",
  "LEFT JOIN",
  "RIGHT JOIN",
  "ON",
  "GROUP BY",
  "HAVING",
  "ORDER BY",
  "ASC",
  "DESC",
  "LIMIT",
  "COALESCE",
  "CASE",
  "WHEN",
  "THEN",
  "ELSE",
  "END",
  "COUNT",
  "SUM",
  "AVG",
  "MIN",
  "MAX",
  "EXISTS",
  "NOT EXISTS",
  "IN",
  "BETWEEN",
  "LIKE",
  "IS NULL",
  "IS NOT NULL",
  "UNION",
  "UNION ALL",
  "WITH",
  "OVER",
  "PARTITION BY",
  "ROW_NUMBER",
  "RANK",
  "DENSE_RANK",
  "INSERT INTO",
  "VALUES",
  "UPDATE",
  "SET",
  "DELETE FROM",
  "CREATE TABLE",
  "ALTER TABLE",
  "PRIMARY KEY",
  "FOREIGN KEY",
  "REFERENCES",
  "NOT NULL",
  "UNIQUE",
  "CHECK",
  "CONSTRAINT",
];

function detectDarkMode(): boolean {
  if (typeof document === "undefined") return false;
  return document.documentElement.classList.contains("dark");
}

function subscribeDarkTheme(callback: () => void): () => void {
  if (typeof window === "undefined" || typeof document === "undefined") {
    return () => {};
  }
  window.addEventListener("kpractice-theme-change", callback);
  const observer = new MutationObserver(callback);
  observer.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["class"],
  });
  return () => {
    window.removeEventListener("kpractice-theme-change", callback);
    observer.disconnect();
  };
}

function getServerDarkSnapshot(): boolean {
  return false;
}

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

  const [isDesktop, setIsDesktop] = React.useState<boolean | null>(null);
  const isDark = React.useSyncExternalStore(
    subscribeDarkTheme,
    detectDarkMode,
    getServerDarkSnapshot
  );
  const [hydratedDraftKey, setHydratedDraftKey] = React.useState<string | null>(
    null
  );
  const [draftSavedAt, setDraftSavedAt] = React.useState<string | null>(null);
  const draftHydrated = hydratedDraftKey === draftKey;

  const tablesRef = React.useRef<ParsedTableSchema[]>(tables);
  const onRunShortcutRef = React.useRef(onRunShortcut);
  const onChangeRef = React.useRef(onChange);
  const valueRef = React.useRef(value);

  React.useEffect(() => {
    tablesRef.current = tables;
    onRunShortcutRef.current = onRunShortcut;
    onChangeRef.current = onChange;
    valueRef.current = value;
  }, [onChange, onRunShortcut, tables, value]);

  const completionDisposableRef = React.useRef<{ dispose: () => void } | null>(
    null
  );

  // Detect viewport width (< 768px -> CodeMirror 6, >= 768px -> Monaco Editor)
  React.useEffect(() => {
    const updateViewport = () => {
      setIsDesktop(window.innerWidth >= 768);
    };
    updateViewport();
    window.addEventListener("resize", updateViewport);
    return () => window.removeEventListener("resize", updateViewport);
  }, []);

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

  // Dispose Monaco completion provider on unmount
  React.useEffect(() => {
    return () => {
      completionDisposableRef.current?.dispose();
      completionDisposableRef.current = null;
    };
  }, []);

  const codeMirrorSchema = React.useMemo(() => {
    const map: Record<string, string[]> = {};
    for (const tbl of tables) {
      map[tbl.name] = tbl.columns.map((c) => c.name);
    }
    return map;
  }, [tables]);

  const handleMonacoMount: OnMount = React.useCallback((editor, monaco) => {
    completionDisposableRef.current?.dispose();

    completionDisposableRef.current =
      monaco.languages.registerCompletionItemProvider("sql", {
        triggerCharacters: [" ", ".", "\n"],
        provideCompletionItems(
          model: {
            getWordUntilPosition: (pos: {
              lineNumber: number;
              column: number;
            }) => {
              startColumn: number;
              endColumn: number;
            };
          },
          position: { lineNumber: number; column: number }
        ) {
          const word = model.getWordUntilPosition(position);
          const range = {
            startLineNumber: position.lineNumber,
            endLineNumber: position.lineNumber,
            startColumn: word.startColumn,
            endColumn: word.endColumn,
          };

          const suggestions: Array<{
            label: string;
            kind: number;
            insertText: string;
            detail: string;
            range: typeof range;
          }> = [];

          const seen = new Set<string>();

          for (const tbl of tablesRef.current) {
            if (!seen.has(`tbl:${tbl.name}`)) {
              seen.add(`tbl:${tbl.name}`);
              suggestions.push({
                label: tbl.name,
                kind: monaco.languages.CompletionItemKind.Struct,
                insertText: tbl.name,
                detail: "Bảng dữ liệu",
                range,
              });
            }

            for (const col of tbl.columns) {
              if (!seen.has(`col:${col.name}`)) {
                seen.add(`col:${col.name}`);
                suggestions.push({
                  label: col.name,
                  kind: monaco.languages.CompletionItemKind.Field,
                  insertText: col.name,
                  detail: `Cột (${tbl.name}) • ${col.dataType}`,
                  range,
                });
              }

              const qualified = `${tbl.name}.${col.name}`;
              if (!seen.has(`q:${qualified}`)) {
                seen.add(`q:${qualified}`);
                suggestions.push({
                  label: qualified,
                  kind: monaco.languages.CompletionItemKind.Property,
                  insertText: qualified,
                  detail: `Cột thuộc ${tbl.name} (${col.dataType})`,
                  range,
                });
              }
            }
          }

          for (const kw of MYSQL_KEYWORDS) {
            if (!seen.has(`kw:${kw}`)) {
              seen.add(`kw:${kw}`);
              suggestions.push({
                label: kw,
                kind: monaco.languages.CompletionItemKind.Keyword,
                insertText: kw,
                detail: "Từ khóa MySQL 8.0",
                range,
              });
            }
          }

          return { suggestions };
        },
      });

    editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.Enter, () => {
      onRunShortcutRef.current?.();
    });
  }, []);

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
    <div className="overflow-hidden rounded-lg border border-[var(--border-default)] bg-[var(--bg-editor)]">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-default)] bg-[var(--bg-surface-muted)]/70 px-3 py-2">
        <div className="flex items-center gap-2">
          {isDesktop ? (
            <Code2 className="h-4 w-4 text-[var(--brand-primary)]" />
          ) : (
            <Terminal className="h-4 w-4 text-[var(--brand-secondary)]" />
          )}
          <span className="text-xs font-medium text-[var(--text-primary)]">
            {isDesktop === null
              ? "Đang khởi tạo trình soạn thảo SQL..."
              : isDesktop
                ? "Monaco SQL Editor"
                : "CodeMirror 6 Mobile SQL"}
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
        {isDesktop === null ? (
          <EditorLoadingSkeleton />
        ) : isDesktop ? (
          <DynamicMonacoEditor
            height="300px"
            defaultLanguage="sql"
            language="sql"
            theme={isDark ? "vs-dark" : "light"}
            value={value}
            onChange={(nextVal) => onChange(nextVal ?? "")}
            onMount={handleMonacoMount}
            options={{
              minimap: { enabled: false },
              fontSize: 14,
              fontFamily: "var(--font-mono), ui-monospace, monospace",
              lineNumbers: "on",
              wordWrap: "on",
              scrollBeyondLastLine: false,
              automaticLayout: true,
              tabSize: 2,
              readOnly,
              suggestOnTriggerCharacters: true,
              quickSuggestions: true,
              padding: { top: 12, bottom: 12 },
            }}
          />
        ) : (
          <DynamicCodeMirrorSql
            value={value}
            onChange={onChange}
            schema={codeMirrorSchema}
            themeMode={isDark ? "dark" : "light"}
            readOnly={readOnly}
          />
        )}
      </div>
    </div>
  );
}
