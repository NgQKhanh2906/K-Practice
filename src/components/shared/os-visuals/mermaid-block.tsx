"use client";

import * as React from "react";
import { Code2, Eye, GitFork } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";

let mermaidInitialized = false;

interface MermaidRenderState {
  forCode: string;
  svgHtml: string | null;
  errorMsg: string | null;
}

export function MermaidBlock({ code }: { code: string }) {
  const reactId = React.useId();
  const safeId = React.useMemo(
    () => `mermaid-os-${reactId.replace(/[^a-zA-Z0-9_-]/g, "")}`,
    [reactId]
  );

  const [renderState, setRenderState] = React.useState<MermaidRenderState>({
    forCode: "",
    svgHtml: null,
    errorMsg: null,
  });
  const [showSource, setShowSource] = React.useState(false);

  React.useEffect(() => {
    let cancelled = false;

    async function renderDiagram() {
      try {
        const mermaidModule = await import("mermaid");
        const mermaid = mermaidModule.default;

        if (!mermaidInitialized) {
          mermaid.initialize({
            startOnLoad: false,
            securityLevel: "strict",
            theme: "base",
            fontFamily: "var(--font-sans), sans-serif",
            themeVariables: {
              background: "#FFFFFF",
              primaryColor: "#E4F1FA",
              primaryTextColor: "#0F2938",
              primaryBorderColor: "#1B6B74",
              lineColor: "#395B6E",
              secondaryColor: "#E7F5DF",
              tertiaryColor: "#FEF6D8",
              clusterBkg: "#F5FAFD",
              clusterBorder: "#94A3B8",
              edgeLabelBackground: "#FFFFFF",
              fontSize: "13px",
            },
          });
          mermaidInitialized = true;
        }

        const { svg } = await mermaid.render(safeId, code.trim());
        if (!cancelled) {
          setRenderState({
            forCode: code,
            svgHtml: svg,
            errorMsg: null,
          });
        }
      } catch (err) {
        if (!cancelled) {
          setRenderState({
            forCode: code,
            svgHtml: null,
            errorMsg:
              err instanceof Error ? err.message : "Không thể dựng sơ đồ Mermaid.",
          });
        }
      }
    }

    void renderDiagram();
    return () => {
      cancelled = true;
    };
  }, [code, safeId]);

  const isCurrent = renderState.forCode === code;
  const svgHtml = isCurrent ? renderState.svgHtml : null;
  const errorMsg = isCurrent ? renderState.errorMsg : null;

  return (
    <div className="my-3 overflow-hidden rounded-[18px] border border-[var(--border-default)] bg-[var(--bg-surface)] shadow-xs">
      <div className="flex items-center justify-between gap-2 border-b border-[var(--border-default)] bg-[var(--bg-surface-muted)]/70 px-4 py-2">
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--text-primary)]">
          <GitFork className="h-3.5 w-3.5 text-[var(--brand-primary)]" />
          Sơ đồ minh họa
        </span>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          onClick={() => setShowSource((prev) => !prev)}
          className="h-7 px-2 text-[11px] text-[var(--text-secondary)]"
        >
          {showSource ? (
            <>
              <Eye className="h-3.5 w-3.5" />
              Xem sơ đồ
            </>
          ) : (
            <>
              <Code2 className="h-3.5 w-3.5" />
              Mã sơ đồ
            </>
          )}
        </Button>
      </div>

      {showSource ? (
        <pre className="overflow-x-auto bg-[var(--bg-editor)] p-3 font-mono text-xs leading-relaxed text-[var(--text-primary)]">
          {code}
        </pre>
      ) : errorMsg ? (
        <div className="space-y-2 p-3">
          <p className="text-xs text-[var(--status-danger)]">
            Không thể hiển thị sơ đồ trực quan ({errorMsg}). Hiển thị mã nguồn:
          </p>
          <pre className="overflow-x-auto rounded-lg bg-[var(--bg-surface-muted)] p-3 font-mono text-xs text-[var(--text-primary)]">
            {code}
          </pre>
        </div>
      ) : svgHtml ? (
        <div
          className="mermaid-svg-wrap overflow-x-auto px-3 py-4 [&_svg]:mx-auto [&_svg]:h-auto [&_svg]:max-w-full"
          dangerouslySetInnerHTML={{ __html: svgHtml }}
        />
      ) : (
        <div className="p-4">
          <Skeleton className="h-36 w-full rounded-[14px]" />
        </div>
      )}
    </div>
  );
}
