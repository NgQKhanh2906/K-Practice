"use client";

import * as React from "react";
import dynamic from "next/dynamic";
import katex from "katex";
import "katex/dist/katex.min.css";
import ReactMarkdown, { type Options as ReactMarkdownOptions } from "react-markdown";
import rehypeKatex from "rehype-katex";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import { AlertTriangle, Info, Lightbulb, ShieldAlert } from "lucide-react";
import { CodeBlock } from "@/components/shared/os-visuals/code-block";
import { MermaidBlock } from "@/components/shared/os-visuals/mermaid-block";
import { remarkHighlightMark } from "@/lib/essay/markdown-highlight";

const OsVisualBlock = dynamic(
  () =>
    import("@/components/shared/os-visuals/os-visual-block").then(
      (m) => m.OsVisualBlock
    ),
  {
    ssr: false,
    loading: () => (
      <div className="my-3 h-32 w-full animate-pulse rounded-[16px] border border-[var(--border-default)] bg-[var(--bg-surface-muted)]/60" />
    ),
  }
);
import {
  escapeLeadingBlockMarkdown,
  hasInlineRichMarkdownOrMath,
} from "@/lib/essay/katex-text-helpers";
import { cn } from "@/lib/utils";

const REMARK_PLUGINS: NonNullable<ReactMarkdownOptions["remarkPlugins"]> = [
  remarkGfm,
  remarkMath,
  remarkHighlightMark,
];
const REHYPE_PLUGINS: NonNullable<ReactMarkdownOptions["rehypePlugins"]> = [
  [rehypeKatex, { throwOnError: false, strict: false }],
];

function hasRichMarkdownOrMath(text: string): boolean {
  return (
    text.includes("==") ||
    /[$\\`*_#\[\]|<>~]/.test(text) ||
    /^\s*(?:\d+\.|[-+])\s/m.test(text)
  );
}

export interface LatexValidationResult {
  valid: boolean;
  errors: string[];
}

interface ExtractedMathSegment {
  expression: string;
  displayMode: boolean;
}

function isEscaped(text: string, index: number): boolean {
  let backslashCount = 0;
  for (let i = index - 1; i >= 0 && text[i] === "\\"; i -= 1) {
    backslashCount += 1;
  }
  return backslashCount % 2 === 1;
}

function stripFencedAndInlineCode(text: string): string {
  // Replace code blocks and inline code with spaces so `$` or `{}` in SQL/code are ignored
  return text
    .replace(/```[\s\S]*?```/g, (m) => " ".repeat(m.length))
    .replace(/`[^`\n]*`/g, (m) => " ".repeat(m.length));
}

function checkBalancedBraces(expr: string): string | null {
  let depth = 0;
  for (let i = 0; i < expr.length; i += 1) {
    const ch = expr[i];
    if (ch === "{" && !isEscaped(expr, i)) {
      depth += 1;
    } else if (ch === "}" && !isEscaped(expr, i)) {
      depth -= 1;
      if (depth < 0) {
        return "Dư dấu ngoặc nhọn đóng '}' trong công thức LaTeX.";
      }
    }
  }
  if (depth > 0) {
    return `Thiếu ${depth} dấu ngoặc nhọn đóng '}' trong công thức LaTeX.`;
  }
  return null;
}

function extractMathSegments(text: string): {
  segments: ExtractedMathSegment[];
  delimiterErrors: string[];
} {
  const clean = stripFencedAndInlineCode(text);
  const segments: ExtractedMathSegment[] = [];
  const delimiterErrors: string[] = [];

  let i = 0;
  while (i < clean.length) {
    // Check $$...$$
    if (clean[i] === "$" && clean[i + 1] === "$" && !isEscaped(clean, i)) {
      let closeIdx = -1;
      for (let j = i + 2; j < clean.length - 1; j += 1) {
        if (clean[j] === "$" && clean[j + 1] === "$" && !isEscaped(clean, j)) {
          closeIdx = j;
          break;
        }
      }
      if (closeIdx === -1) {
        delimiterErrors.push("Thiếu dấu đóng '$$' cho khối công thức toán.");
        break;
      }
      segments.push({
        expression: clean.slice(i + 2, closeIdx).trim(),
        displayMode: true,
      });
      i = closeIdx + 2;
      continue;
    }

    // Check $...$
    if (clean[i] === "$" && !isEscaped(clean, i)) {
      // Ignore currency amounts like $50 when followed by digit and no closing $
      let closeIdx = -1;
      for (let j = i + 1; j < clean.length; j += 1) {
        if (clean[j] === "\n") break;
        if (clean[j] === "$" && !isEscaped(clean, j)) {
          closeIdx = j;
          break;
        }
      }
      if (closeIdx === -1) {
        delimiterErrors.push("Thiếu dấu đóng '$' cho công thức toán inline.");
        break;
      }
      const expr = clean.slice(i + 1, closeIdx).trim();
      if (expr.length > 0) {
        segments.push({
          expression: expr,
          displayMode: false,
        });
      }
      i = closeIdx + 1;
      continue;
    }

    // Check \[...\]
    if (clean[i] === "\\" && clean[i + 1] === "[" && !isEscaped(clean, i)) {
      const closeIdx = clean.indexOf("\\]", i + 2);
      if (closeIdx === -1) {
        delimiterErrors.push("Thiếu dấu đóng '\\]' cho khối công thức toán.");
        break;
      }
      segments.push({
        expression: clean.slice(i + 2, closeIdx).trim(),
        displayMode: true,
      });
      i = closeIdx + 2;
      continue;
    }

    // Check \(...\)
    if (clean[i] === "\\" && clean[i + 1] === "(" && !isEscaped(clean, i)) {
      const closeIdx = clean.indexOf("\\)", i + 2);
      if (closeIdx === -1) {
        delimiterErrors.push("Thiếu dấu đóng '\\)' cho công thức toán inline.");
        break;
      }
      segments.push({
        expression: clean.slice(i + 2, closeIdx).trim(),
        displayMode: false,
      });
      i = closeIdx + 2;
      continue;
    }

    i += 1;
  }

  return { segments, delimiterErrors };
}

/**
 * Validates LaTeX math delimiters, balanced curly braces, and KaTeX renderability
 * per math segment so malformed LaTeX is detected before crashing UI rendering.
 */
export function validateLatexSyntax(text: string): LatexValidationResult {
  if (!text || typeof text !== "string") {
    return { valid: true, errors: [] };
  }

  const errors: string[] = [];
  const { segments, delimiterErrors } = extractMathSegments(text);
  errors.push(...delimiterErrors);

  for (const segment of segments) {
    const braceErr = checkBalancedBraces(segment.expression);
    if (braceErr) {
      errors.push(`${braceErr} (${segment.expression.slice(0, 60)})`);
      continue;
    }

    if (!segment.expression) {
      errors.push("Công thức LaTeX rỗng.");
      continue;
    }

    try {
      katex.renderToString(segment.expression, {
        displayMode: segment.displayMode,
        throwOnError: true,
        strict: false,
      });
    } catch (error) {
      const msg =
        error instanceof Error ? error.message : "Lỗi cú pháp KaTeX.";
      errors.push(msg);
    }
  }

  return {
    valid: errors.length === 0,
    errors,
  };
}

function normalizeLatexDelimitersForMarkdown(text: string): string {
  // Convert \(...\) -> $...$ and \[...\] -> $$...$$ outside fenced/inline code
  const tokens = text.split(/(```[\s\S]*?```|`[^`\n]*`)/g);
  return tokens
    .map((part, index) => {
      if (index % 2 === 1) return part;
      return part
        .replace(/\\\[([\s\S]*?)\\\]/g, (_m, inner: string) => `$$${inner}$$`)
        .replace(/\\\(([\s\S]*?)\\\)/g, (_m, inner: string) => `$${inner}$`);
    })
    .join("");
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

class KatexErrorBoundary extends React.Component<
  { fallbackContent: string; children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { fallbackContent: string; children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: "" };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error.message || "Không thể hiển thị công thức toán học.",
    };
  }

  componentDidUpdate(prevProps: { fallbackContent: string }) {
    if (
      this.state.hasError &&
      prevProps.fallbackContent !== this.props.fallbackContent
    ) {
      this.setState({ hasError: false, message: "" });
    }
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="space-y-2 rounded-md border border-[var(--status-danger)]/40 bg-[var(--status-danger-bg)] p-3 text-sm text-[var(--status-danger)]">
          <div className="flex items-center gap-2 font-medium">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>Lỗi hiển thị công thức LaTeX: {this.state.message}</span>
          </div>
          <pre className="overflow-x-auto whitespace-pre-wrap rounded bg-[var(--bg-surface)] p-2 font-mono text-xs text-[var(--text-primary)]">
            {this.props.fallbackContent}
          </pre>
        </div>
      );
    }

    return this.props.children;
  }
}

export {
  escapeLeadingBlockMarkdown,
  hasInlineRichMarkdownOrMath,
} from "@/lib/essay/katex-text-helpers";

export interface KatexRendererProps {
  content: string;
  className?: string;
  preValidate?: boolean;
  inline?: boolean;
}

function extractPlainText(node: React.ReactNode): string {
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(extractPlainText).join("");
  if (React.isValidElement<{ children?: React.ReactNode }>(node)) {
    return extractPlainText(node.props.children);
  }
  return "";
}

type CalloutKind = "IMPORTANT" | "TIP" | "NOTE" | "WARNING";

const CALLOUT_META: Record<
  CalloutKind,
  {
    label: string;
    containerClass: string;
    titleClass: string;
    icon: React.ComponentType<{ className?: string }>;
  }
> = {
  IMPORTANT: {
    label: "Trọng tâm ăn điểm",
    containerClass:
      "border-[var(--brand-primary)]/35 bg-[#E4F1FA]/55 text-[var(--text-primary)]",
    titleClass: "text-[var(--brand-primary-hover)]",
    icon: ShieldAlert,
  },
  TIP: {
    label: "Mẹo ghi nhớ nhanh",
    containerClass:
      "border-[var(--brand-meadow)]/40 bg-[var(--bg-surface-meadow)]/65 text-[var(--text-primary)]",
    titleClass: "text-[var(--status-success)]",
    icon: Lightbulb,
  },
  NOTE: {
    label: "Ghi chú thêm",
    containerClass:
      "border-[var(--brand-sky)]/35 bg-[var(--status-info-bg)]/55 text-[var(--text-primary)]",
    titleClass: "text-[var(--status-info)]",
    icon: Info,
  },
  WARNING: {
    label: "Lưu ý dễ nhầm",
    containerClass:
      "border-[var(--brand-sun)]/45 bg-[var(--bg-surface-sun)]/75 text-[var(--text-primary)]",
    titleClass: "text-[var(--status-warning)]",
    icon: AlertTriangle,
  },
};

function stripCalloutMarkerFromNode(
  node: React.ReactNode,
  marker: string
): { stripped: boolean; node: React.ReactNode } {
  if (typeof node === "string") {
    const idx = node.indexOf(marker);
    if (idx !== -1) {
      return {
        stripped: true,
        node: node.slice(idx + marker.length).replace(/^\s+/, ""),
      };
    }
    return { stripped: false, node };
  }
  if (Array.isArray(node)) {
    let stripped = false;
    const next = node.map((child) => {
      if (stripped) return child;
      const res = stripCalloutMarkerFromNode(child, marker);
      if (res.stripped) {
        stripped = true;
        return res.node;
      }
      return child;
    });
    return { stripped, node: next };
  }
  if (React.isValidElement<{ children?: React.ReactNode }>(node)) {
    const res = stripCalloutMarkerFromNode(node.props.children, marker);
    if (res.stripped) {
      return {
        stripped: true,
        node: React.cloneElement(node, undefined, res.node),
      };
    }
  }
  return { stripped: false, node };
}

const MARKDOWN_COMPONENTS: NonNullable<ReactMarkdownOptions["components"]> = {
  img({ src, alt, ...props }) {
    return (
      /* eslint-disable-next-line @next/next/no-img-element */
      <img
        {...props}
        src={src}
        alt={alt ?? "Hình minh họa câu hỏi"}
        loading="lazy"
        className="my-3 max-h-[380px] max-w-full rounded-[12px] border border-[var(--border-default)] bg-white object-contain p-1.5 shadow-2xs"
      />
    );
  },
  table({ children, ...props }) {
    return (
      <div className="my-3 w-full overflow-x-auto rounded-[16px] border border-[var(--border-default)] bg-[var(--bg-surface)] shadow-2xs">
        <table
          {...props}
          className="w-full min-w-[420px] border-collapse text-left text-[13.5px] leading-relaxed"
        >
          {children}
        </table>
      </div>
    );
  },
  thead({ children, ...props }) {
    return (
      <thead {...props} className="bg-[var(--bg-surface-muted)]/80">
        {children}
      </thead>
    );
  },
  tr({ children, ...props }) {
    return (
      <tr
        {...props}
        className="border-b border-[var(--border-default)]/80 last:border-b-0 even:bg-[var(--bg-surface-muted)]/22"
      >
        {children}
      </tr>
    );
  },
  th({ children, ...props }) {
    return (
      <th
        {...props}
        className="border-r border-[var(--border-default)]/70 px-3 py-2 font-semibold text-[var(--text-primary)] last:border-r-0"
      >
        {children}
      </th>
    );
  },
  td({ children, ...props }) {
    return (
      <td
        {...props}
        className="border-r border-[var(--border-default)]/60 px-3 py-2 align-top text-[var(--text-primary)] last:border-r-0"
      >
        {children}
      </td>
    );
  },
  strong({ children, ...props }) {
    return (
      <strong
        {...props}
        className="font-bold text-[#0B2230]"
      >
        {children}
      </strong>
    );
  },
  blockquote({ children, ...props }) {
    const rawText = extractPlainText(children).trimStart();
    const match = rawText.match(/^\[!(IMPORTANT|TIP|NOTE|WARNING)\]/);
    if (match) {
      const kind = match[1] as CalloutKind;
      const meta = CALLOUT_META[kind];
      const Icon = meta.icon;
      const cleaned = stripCalloutMarkerFromNode(children, `[!${kind}]`).node;
      return (
        <div
          className={cn(
            "my-3 rounded-[16px] border px-4 py-3 text-[14px] leading-relaxed",
            meta.containerClass
          )}
        >
          <div
            className={cn(
              "mb-1 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide",
              meta.titleClass
            )}
          >
            <Icon className="h-4 w-4 shrink-0" />
            <span>{meta.label}</span>
          </div>
          <div className="space-y-1.5">{cleaned}</div>
        </div>
      );
    }

    return (
      <blockquote
        {...props}
        className="my-3 rounded-r-[14px] border-l-4 border-[var(--brand-primary)] bg-[var(--bg-surface-muted)]/45 px-4 py-2.5 text-[14px] text-[var(--text-secondary)]"
      >
        {children}
      </blockquote>
    );
  },
  code({ className, children, ...props }) {
    const isBlock = Boolean(className && /language-/.test(className));
    if (isBlock) {
      return (
        <code className={className} {...props}>
          {children}
        </code>
      );
    }
    return (
      <code
        {...props}
        className="rounded-md border border-[var(--border-default)] bg-[var(--bg-surface-muted)]/65 px-1.5 py-0.5 font-mono text-[12.5px] font-medium text-[var(--brand-primary-hover)]"
      >
        {children}
      </code>
    );
  },
  pre({ children }) {
    const childArray = React.Children.toArray(children);
    const first = childArray[0];
    if (
      React.isValidElement<{ className?: string; children?: React.ReactNode }>(
        first
      )
    ) {
      const cls = first.props.className ?? "";
      const langMatch = cls.match(/language-([a-zA-Z0-9_-]+)/);
      const lang = langMatch ? langMatch[1].toLowerCase() : "text";
      const rawCode = extractPlainText(first.props.children);

      if (lang === "os-visual") {
        return <OsVisualBlock raw={rawCode} />;
      }
      if (lang === "mermaid") {
        return <MermaidBlock code={rawCode} />;
      }
      return <CodeBlock code={rawCode} language={lang} />;
    }

    return (
      <pre className="my-3 overflow-x-auto rounded-[16px] bg-[var(--bg-surface-muted)] p-3 font-mono text-xs">
        {children}
      </pre>
    );
  },
};

const CONTENT_CONTAINER_CLASS =
  "katex-content max-w-full overflow-x-auto break-words text-[15px] leading-relaxed text-[var(--text-primary)] [&_h1]:mt-4 [&_h1]:mb-2 [&_h1]:text-lg [&_h1]:font-bold [&_h2]:mt-4 [&_h2]:mb-2 [&_h2]:text-base [&_h2]:font-bold [&_h2]:text-[var(--brand-primary-hover)] [&_h3]:mt-3 [&_h3]:mb-1.5 [&_h3]:text-[15px] [&_h3]:font-bold [&_h3]:text-[var(--text-primary)] [&_p]:mb-2.5 [&_p:last-child]:mb-0 [&_ul]:mb-2.5 [&_ul]:list-disc [&_ul]:pl-5 [&_ul]:space-y-1 [&_ol]:mb-2.5 [&_ol]:list-decimal [&_ol]:pl-5 [&_ol]:space-y-1 [&_li]:leading-relaxed";

/**
 * Safely renders Markdown + inline/display KaTeX math inside a horizontal scroll container.
 * Uses plain-text fast-path when no math/markdown tokens are present, and only runs
 * explicit pre-validation when `preValidate` is enabled (e.g. editor preview).
 */
export const KatexRenderer = React.memo(function KatexRenderer({
  content,
  className,
  preValidate = false,
  inline = false,
}: KatexRendererProps) {
  const safeContent = content ?? "";

  const isPlainText = React.useMemo(
    () =>
      !preValidate &&
      (inline
        ? !hasInlineRichMarkdownOrMath(safeContent)
        : !hasRichMarkdownOrMath(safeContent)),
    [inline, preValidate, safeContent]
  );

  const validation = React.useMemo(
    () => (preValidate ? validateLatexSyntax(safeContent) : { valid: true, errors: [] }),
    [preValidate, safeContent]
  );

  const normalizedMarkdown = React.useMemo(() => {
    if (isPlainText) return "";
    const normalized = normalizeLatexDelimitersForMarkdown(safeContent);
    return inline ? escapeLeadingBlockMarkdown(normalized) : normalized;
  }, [inline, isPlainText, safeContent]);

  if (isPlainText) {
    const paragraphs = safeContent.split(/\n{2,}/);
    return (
      <div className={cn(CONTENT_CONTAINER_CLASS, className)}>
        {paragraphs.map((para, idx) => (
          <p key={idx} className="whitespace-pre-wrap">
            {para}
          </p>
        ))}
      </div>
    );
  }

  if (!validation.valid) {
    return (
      <div
        className={cn(
          "space-y-2 overflow-x-auto rounded-md border border-[var(--status-danger)]/40 bg-[var(--status-danger-bg)] p-3 text-sm text-[var(--status-danger)]",
          className
        )}
      >
        <div className="flex items-start gap-2 font-medium">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <div>
            <p>Phát hiện lỗi cú pháp LaTeX (đang hiển thị văn bản thô an toàn):</p>
            <p className="mt-0.5 text-xs opacity-90">{validation.errors[0]}</p>
          </div>
        </div>
        <pre className="overflow-x-auto whitespace-pre-wrap rounded border border-[var(--border-default)] bg-[var(--bg-surface)] p-2.5 font-mono text-xs text-[var(--text-primary)]">
          {safeContent}
        </pre>
      </div>
    );
  }

  return (
    <KatexErrorBoundary fallbackContent={safeContent}>
      <div className={cn(CONTENT_CONTAINER_CLASS, className)}>
        <ReactMarkdown
          remarkPlugins={REMARK_PLUGINS}
          rehypePlugins={REHYPE_PLUGINS}
          components={MARKDOWN_COMPONENTS}
        >
          {normalizedMarkdown}
        </ReactMarkdown>
      </div>
    </KatexErrorBoundary>
  );
});
