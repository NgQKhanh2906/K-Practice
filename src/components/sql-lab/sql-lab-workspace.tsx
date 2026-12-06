"use client";

import * as React from "react";
import Link from "next/link";
import {
  ArrowLeft,
  CheckCircle2,
  Code2,
  Database,
  Layers,
  Lightbulb,
  Play,
  Puzzle,
  Send,
  Sparkles,
  Type,
} from "lucide-react";
import { KatexRenderer } from "@/components/shared/katex-renderer";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useToast } from "@/components/ui/toast";
import type { SqlContent, SqlTaxonomyTag } from "@/lib/db/schema";
import { SQL_TAXONOMY_MAP } from "@/lib/sql-judge/taxonomy";
import { AdaptiveSqlEditor } from "./adaptive-sql-editor";
import { ParsonsSqlBuilder } from "./parsons-sql-builder";
import {
  ResultDiffTable,
  type SqlJudgeResultData,
  type SqlRunResultData,
} from "./result-diff-table";
import {
  SchemaExplorerSidebar,
  parseSqlSchemaFromProblem,
} from "./schema-explorer-sidebar";
import { SocraticHintDrawer } from "./socratic-hint-drawer";

export type SqlScaffoldingTab = "parsons" | "faded" | "free_coding";

export interface SqlWorkspaceFsrsCard {
  id: string;
  state: "new" | "learning" | "review" | "relearning";
  due: string;
  reps: number;
  lapses: number;
  consecutiveAgain: number;
}

export interface SqlLabWorkspaceProps {
  studyItemId: string;
  subjectName: string;
  subjectColor: string;
  taxonomyTag: SqlTaxonomyTag | null;
  difficultyLevel: number;
  sqlContent: SqlContent;
  fsrsCard: SqlWorkspaceFsrsCard | null;
}

const FSRS_STATE_LABELS: Record<SqlWorkspaceFsrsCard["state"], string> = {
  new: "Chưa làm",
  learning: "Đang học",
  review: "Đã hoàn thành",
  relearning: "Cần ôn lại",
};

function getDifficultyLabel(level: number): string {
  if (level <= 1) return "Cơ bản";
  if (level === 2) return "Trung bình";
  return "Nâng cao";
}

function getTaxonomyCssSlug(tag: SqlTaxonomyTag): string {
  return tag.replace(/_/g, "-");
}

export function SqlLabWorkspace({
  studyItemId,
  subjectName,
  subjectColor,
  taxonomyTag,
  difficultyLevel,
  sqlContent,
  fsrsCard,
}: SqlLabWorkspaceProps) {
  const { toast } = useToast();
  const hasParsons =
    Array.isArray(sqlContent.parsons_blocks) &&
    sqlContent.parsons_blocks.length > 0;
  const hasFaded = Boolean(sqlContent.faded_template?.trim());

  const [activeTab, setActiveTab] = React.useState<SqlScaffoldingTab>(
    hasParsons ? "parsons" : hasFaded ? "faded" : "free_coding"
  );

  const [parsonsSql, setParsonsSql] = React.useState("");
  const [fadedSql, setFadedSql] = React.useState("");
  const [freeSql, setFreeSql] = React.useState("");

  const [running, setRunning] = React.useState(false);
  const [judging, setJudging] = React.useState(false);
  const [coldStartBanner, setColdStartBanner] = React.useState(false);

  const [resultMode, setResultMode] = React.useState<
    "idle" | "run" | "judge" | "error"
  >("idle");
  const [runResult, setRunResult] = React.useState<SqlRunResultData | null>(
    null
  );
  const [judgeResult, setJudgeResult] =
    React.useState<SqlJudgeResultData | null>(null);
  const [errorMessage, setErrorMessage] = React.useState<string | null>(null);

  const [isAccepted, setIsAccepted] = React.useState(false);
  const [feynmanLockedFromJudge, setFeynmanLockedFromJudge] =
    React.useState(false);
  const [cardStateLabel, setCardStateLabel] = React.useState<string>(
    fsrsCard ? FSRS_STATE_LABELS[fsrsCard.state] : "Chưa làm"
  );
  const [mobileHintOpen, setMobileHintOpen] = React.useState(false);

  const startedAtRef = React.useRef<number | null>(null);

  React.useEffect(() => {
    startedAtRef.current = Date.now();
  }, [studyItemId]);

  const parsedTables = React.useMemo(
    () =>
      parseSqlSchemaFromProblem({
        setupDdlSql: sqlContent.setup_ddl_sql ?? "",
        seedDmlSql: sqlContent.seed_dml_sql ?? "",
        ddlAssertions: sqlContent.ddl_assertions,
      }),
    [
      sqlContent.ddl_assertions,
      sqlContent.seed_dml_sql,
      sqlContent.setup_ddl_sql,
    ]
  );

  const activeSql =
    activeTab === "parsons"
      ? parsonsSql
      : activeTab === "faded"
        ? fadedSql
        : freeSql;

  const initialIsLeech = Boolean(
    fsrsCard && (fsrsCard.lapses >= 2 || fsrsCard.consecutiveAgain >= 2)
  );

  const taxonomyMeta = taxonomyTag ? SQL_TAXONOMY_MAP[taxonomyTag] : null;
  const taxonomySlug = taxonomyTag ? getTaxonomyCssSlug(taxonomyTag) : null;

  const handleInsertSnippet = React.useCallback((snippet: string) => {
    setFreeSql((prev) => {
      if (!prev.trim()) return snippet;
      return prev.endsWith(" ") || prev.endsWith("\n")
        ? `${prev}${snippet}`
        : `${prev} ${snippet}`;
    });
    setActiveTab("free_coding");
  }, []);

  const handleCopyToFreeCoding = () => {
    if (!activeSql.trim()) return;
    setFreeSql(activeSql);
    setActiveTab("free_coding");
  };

  const handleRunQuery = async () => {
    if (running || judging) return;
    if (!activeSql.trim()) {
      const msg =
        "Vui lòng nhập hoặc lắp ghép câu lệnh SQL trước khi chạy.";
      setResultMode("error");
      setErrorMessage(msg);
      toast.error("Chưa có truy vấn SQL", msg);
      return;
    }

    setRunning(true);
    setErrorMessage(null);

    const coldTimer = window.setTimeout(() => {
      setColdStartBanner(true);
    }, 3000);

    try {
      const res = await fetch("/api/sql-lab/run", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          study_item_id: studyItemId,
          user_sql: activeSql,
        }),
      });

      const json = (await res.json()) as {
        data?: SqlRunResultData;
        error?: { code?: string; message?: string };
      };

      if (!res.ok || !json.data) {
        const msg =
          json.error?.message ?? "Không thể chạy thử câu lệnh SQL lúc này.";
        setResultMode("error");
        setErrorMessage(msg);
        toast.error("Chạy thử SQL thất bại", msg);
        return;
      }

      setRunResult(json.data);
      setResultMode("run");
    } catch {
      const msg =
        "Lỗi kết nối máy chủ khi chạy thử SQL. Truy vấn của bạn đã được giữ an toàn.";
      setResultMode("error");
      setErrorMessage(msg);
      toast.error("Mất kết nối máy chủ", msg);
    } finally {
      window.clearTimeout(coldTimer);
      setColdStartBanner(false);
      setRunning(false);
    }
  };

  const handleSubmitJudge = async () => {
    if (running || judging) return;
    if (!activeSql.trim()) {
      const msg = "Vui lòng nhập hoặc lắp ghép câu lệnh SQL trước khi nộp.";
      setResultMode("error");
      setErrorMessage(msg);
      toast.error("Chưa có truy vấn SQL", msg);
      return;
    }

    setJudging(true);
    setErrorMessage(null);

    const coldTimer = window.setTimeout(() => {
      setColdStartBanner(true);
    }, 3000);

    try {
      const durationMs =
        startedAtRef.current !== null
          ? Math.max(0, Date.now() - startedAtRef.current)
          : 0;
      const res = await fetch("/api/sql-lab/judge", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          study_item_id: studyItemId,
          attempt_mode: activeTab,
          user_sql: activeSql,
          duration_ms: durationMs,
        }),
      });

      const json = (await res.json()) as {
        data?: SqlJudgeResultData;
        error?: { code?: string; message?: string };
      };

      if (!res.ok || !json.data) {
        const errCode = json.error?.code;
        if (
          errCode === "SQL_SYNTAX_ERROR" ||
          errCode === "SQL_EXECUTION_TIMEOUT"
        ) {
          setJudgeResult({
            verdict:
              errCode === "SQL_EXECUTION_TIMEOUT"
                ? "Time Limit Exceeded"
                : "Syntax Error",
            grading_mode: sqlContent.grading_mode,
            execution_time_ms: errCode === "SQL_EXECUTION_TIMEOUT" ? 3000 : 0,
            feynman_locked: false,
            diff: null,
            error_message:
              json.error?.message ?? "Lỗi thực thi truy vấn trên MySQL 8.0.",
          });
          setResultMode("judge");
          toast.error(
            errCode === "SQL_EXECUTION_TIMEOUT"
              ? "Truy vấn vượt quá giới hạn thời gian"
              : "Lỗi cú pháp SQL"
          );
          return;
        }

        const msg =
          json.error?.message ?? "Không thể chấm bài SQL lúc này.";
        setResultMode("error");
        setErrorMessage(msg);
        toast.error("Chấm bài chưa thành công", msg);
        return;
      }

      setJudgeResult(json.data);
      setResultMode("judge");

      if (json.data.verdict === "Accepted") {
        setIsAccepted(true);
        setFeynmanLockedFromJudge(false);
        setCardStateLabel("Đã đạt Accepted");
        toast.success("Accepted! Truy vấn chính xác");
      } else {
        if (json.data.feynman_locked) {
          setFeynmanLockedFromJudge(true);
        }
        toast.info(`Kết quả: ${json.data.verdict}`);
      }
    } catch {
      const msg =
        "Lỗi kết nối máy chủ khi nộp bài SQL. Truy vấn của bạn đã được giữ an toàn.";
      setResultMode("error");
      setErrorMessage(msg);
      toast.error("Mất kết nối máy chủ", msg);
    } finally {
      window.clearTimeout(coldTimer);
      setColdStartBanner(false);
      setJudging(false);
    }
  };

  return (
    <div className="space-y-4">
      {coldStartBanner && (
        <Alert variant="info">
          <div className="flex items-start gap-2.5">
            <Sparkles className="mt-0.5 h-4 w-4 shrink-0" />
            <div>
              <AlertTitle>Đang đánh thức máy chủ Render Free</AlertTitle>
              <AlertDescription className="text-xs">
                Thao tác đầu tiên sau thời gian nghỉ thường mất 30–50 giây. Nội
                dung SQL bạn đang nhập vẫn được giữ an toàn trong trình duyệt.
              </AlertDescription>
            </div>
          </div>
        </Alert>
      )}

      {/* Workspace Top Bar */}
      <div className="flex flex-wrap items-start justify-between gap-3 rounded-[22px] border border-[var(--border-default)] bg-[var(--bg-surface)] p-4 shadow-[var(--shadow-bento-card)] md:p-5">
        <div className="min-w-0 flex-1 space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/sql-lab"
              className="inline-flex h-8 items-center gap-1.5 rounded-full border border-[var(--border-default)] bg-[var(--bg-surface-muted)]/50 px-3.5 text-xs font-medium text-[var(--text-secondary)] transition-[background-color,color] duration-150 hover:bg-[var(--bg-surface-muted)] hover:text-[var(--text-primary)]"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Danh sách SQL Lab
            </Link>

            <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 py-1 text-xs font-medium text-[var(--text-primary)]">
              <span
                className="h-2 w-2 rounded-full"
                style={{ backgroundColor: subjectColor }}
              />
              {subjectName}
            </span>

            {taxonomyMeta && taxonomySlug && (
              <span
                title={`${taxonomyMeta.code}. ${taxonomyMeta.name}`}
                className="inline-flex max-w-full items-center truncate rounded-full px-3 py-1 text-xs font-medium leading-tight"
                style={{
                  color: `var(--tax-${taxonomySlug}-text)`,
                  backgroundColor: `var(--tax-${taxonomySlug}-bg)`,
                }}
              >
                {taxonomyMeta.code}. {taxonomyMeta.name}
              </span>
            )}

            <Badge variant="outline" className="font-mono uppercase">
              {sqlContent.grading_mode}
            </Badge>

            <Badge variant="secondary">
              {getDifficultyLabel(difficultyLevel)}
            </Badge>

            <Badge variant={isAccepted ? "success" : "info"}>
              {isAccepted && <CheckCircle2 className="mr-1 h-3 w-3" />}
              {cardStateLabel}
            </Badge>
          </div>

          <h1 className="text-lg font-bold tracking-tight text-[var(--text-primary)] md:text-xl">
            {sqlContent.title}
          </h1>
        </div>

        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => setMobileHintOpen((prev) => !prev)}
          className="xl:hidden"
        >
          <Lightbulb className="h-4 w-4 text-[var(--status-warning)]" />
          {mobileHintOpen ? "Ẩn Gia sư Socratic" : "Mở Gia sư Socratic"}
        </Button>
      </div>

      {/* Main Responsive Grid: Mobile stacks vertically; Desktop shows Schema | Editor+Result | Socratic */}
      <div className="grid gap-4 xl:grid-cols-[290px_minmax(0,1fr)_320px]">
        {/* Left Column: Prompt & Schema Explorer */}
        <div className="min-w-0 space-y-4">
          <Card>
            <CardHeader className="border-b border-[var(--border-default)] bg-[var(--bg-surface-muted)]/60 px-4 py-3">
              <CardTitle className="flex items-center justify-between gap-2 text-sm">
                <span className="flex items-center gap-2">
                  <Database className="h-4 w-4 text-[var(--brand-primary)]" />
                  Đề bài & Yêu cầu
                </span>
                {sqlContent.check_order && (
                  <Badge variant="info" className="text-[10px]">
                    Kiểm tra thứ tự
                  </Badge>
                )}
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 p-4">
              <div className="min-w-0 overflow-x-auto">
                <KatexRenderer content={sqlContent.prompt_markdown} />
              </div>
              {sqlContent.target_tables.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5 border-t border-[var(--border-default)] pt-2.5">
                  <span className="text-[11px] font-medium text-[var(--text-secondary)]">
                    Bảng liên quan:
                  </span>
                  {sqlContent.target_tables.map((tbl) => (
                    <Badge
                      key={tbl}
                      variant="secondary"
                      className="font-mono text-[11px]"
                    >
                      {tbl}
                    </Badge>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          <SchemaExplorerSidebar
            setupDdlSql={sqlContent.setup_ddl_sql ?? ""}
            seedDmlSql={sqlContent.seed_dml_sql ?? ""}
            ddlAssertions={sqlContent.ddl_assertions}
            gradingMode={sqlContent.grading_mode}
            onInsertSnippet={handleInsertSnippet}
          />
        </div>

        {/* Center Column: 3-Tab Scaffolding + Action Bar + Result/Diff */}
        <div className="min-w-0 space-y-4">
          <Tabs
            value={activeTab}
            onValueChange={(v) => setActiveTab(v as SqlScaffoldingTab)}
          >
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <TabsList className="w-full overflow-x-auto bg-[var(--bg-glass)] p-1.5 shadow-[var(--shadow-bento-float)] backdrop-blur-md sm:w-auto">
                <TabsTrigger value="parsons" className="gap-1.5 text-xs sm:text-sm">
                  <Puzzle className="h-3.5 w-3.5" />
                  <span>SQL Parsons</span>
                </TabsTrigger>
                <TabsTrigger value="faded" className="gap-1.5 text-xs sm:text-sm">
                  <Type className="h-3.5 w-3.5" />
                  <span>Faded SQL</span>
                </TabsTrigger>
                <TabsTrigger value="free_coding" className="gap-1.5 text-xs sm:text-sm">
                  <Code2 className="h-3.5 w-3.5" />
                  <span>Free Coding</span>
                </TabsTrigger>
              </TabsList>

              {activeTab !== "free_coding" && activeSql.trim() && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={handleCopyToFreeCoding}
                  className="text-xs text-[var(--brand-primary)]"
                >
                  <Layers className="h-3.5 w-3.5" />
                  Chuyển sang Free Coding
                </Button>
              )}
            </div>

            <TabsContent value="parsons">
              <ParsonsSqlBuilder
                mode="parsons"
                studyItemId={studyItemId}
                blocks={sqlContent.parsons_blocks ?? []}
                fadedTemplate={sqlContent.faded_template ?? ""}
                onSqlChange={setParsonsSql}
              />
            </TabsContent>

            <TabsContent value="faded">
              <ParsonsSqlBuilder
                mode="faded"
                studyItemId={studyItemId}
                blocks={sqlContent.parsons_blocks ?? []}
                fadedTemplate={sqlContent.faded_template ?? ""}
                onSqlChange={setFadedSql}
              />
            </TabsContent>

            <TabsContent value="free_coding">
              <AdaptiveSqlEditor
                studyItemId={studyItemId}
                value={freeSql}
                onChange={setFreeSql}
                tables={parsedTables}
                onRunShortcut={() => void handleRunQuery()}
              />
            </TabsContent>
          </Tabs>

          {/* Action Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-[22px] border border-[var(--border-default)] bg-[var(--bg-surface)] px-4 py-3 shadow-[var(--shadow-bento-card)]">
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="outline"
                loading={running}
                loadingText="Đang chạy thử..."
                disabled={judging}
                onClick={() => void handleRunQuery()}
              >
                <Play className="h-4 w-4" />
                <span>Chạy thử (Run)</span>
              </Button>

              <Button
                type="button"
                variant="default"
                loading={judging}
                loadingText="Đang chấm Sandbox..."
                disabled={running}
                onClick={() => void handleSubmitJudge()}
              >
                <Send className="h-4 w-4" />
                <span>Nộp bài (Submit Judge)</span>
              </Button>
            </div>

            <span className="hidden items-center gap-1 rounded-full bg-[var(--bg-surface-muted)] px-3 py-1 text-xs text-[var(--text-muted)] md:inline-flex">
              Mẹo: <kbd className="rounded-full bg-[var(--bg-surface)] px-1.5 font-mono text-[11px] text-[var(--text-primary)]">Ctrl</kbd>{" "}
              + <kbd className="rounded-full bg-[var(--bg-surface)] px-1.5 font-mono text-[11px] text-[var(--text-primary)]">Enter</kbd> để chạy thử
            </span>
          </div>

          {/* Mobile/Tablet Socratic Hint Toggle Area */}
          {mobileHintOpen && (
            <div className="xl:hidden">
              <SocraticHintDrawer
                studyItemId={studyItemId}
                currentSql={activeSql}
                isAccepted={isAccepted}
                initialIsLeech={initialIsLeech}
                feynmanLockedFromJudge={feynmanLockedFromJudge}
                referenceSql={sqlContent.reference_sql}
                explanation={sqlContent.explanation}
              />
            </div>
          )}

          {/* Output & Result Diff Table */}
          <ResultDiffTable
            mode={resultMode}
            runResult={runResult}
            judgeResult={judgeResult}
            errorMessage={errorMessage}
          />
        </div>

        {/* Right Column: Socratic Hint Drawer (Always visible on Desktop >= 1280px) */}
        <div className="hidden min-w-0 xl:block">
          <div className="sticky top-20">
            <SocraticHintDrawer
              studyItemId={studyItemId}
              currentSql={activeSql}
              isAccepted={isAccepted}
              initialIsLeech={initialIsLeech}
              feynmanLockedFromJudge={feynmanLockedFromJudge}
              referenceSql={sqlContent.reference_sql}
              explanation={sqlContent.explanation}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
