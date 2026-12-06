"use client";

import * as React from "react";
import katex from "katex";
import "katex/dist/katex.min.css";
import ReactMarkdown, { type Options as ReactMarkdownOptions } from "react-markdown";
import rehypeKatex from "rehype-katex";
import remarkMath from "remark-math";
import { AlertTriangle } from "lucide-react";
import { cn } from "@/lib/utils";

const REMARK_PLUGINS: NonNullable<ReactMarkdownOptions["remarkPlugins"]> = [
  remarkMath,
];
const REHYPE_PLUGINS: NonNullable<ReactMarkdownOptions["rehypePlugins"]> = [
  [rehypeKatex, { throwOnError: false, strict: false }],
];

function hasRichMarkdownOrMath(text: string): boolean {
  return (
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

export interface KatexRendererProps {
  content: string;
  className?: string;
  preValidate?: boolean;
}

const CONTENT_CONTAINER_CLASS =
  "katex-content max-w-full overflow-x-auto break-words text-[15px] leading-relaxed text-[var(--text-primary)] [&_p]:mb-2 [&_p:last-child]:mb-0 [&_pre]:overflow-x-auto [&_pre]:rounded-md [&_pre]:bg-[var(--bg-surface-muted)] [&_pre]:p-3 [&_code]:font-mono [&_code]:text-[13px] [&_table]:w-full [&_table]:border-collapse [&_th]:border [&_th]:border-[var(--border-default)] [&_th]:bg-[var(--bg-surface-muted)] [&_th]:px-2.5 [&_th]:py-1.5 [&_td]:border [&_td]:border-[var(--border-default)] [&_td]:px-2.5 [&_td]:py-1.5";

/**
 * Safely renders Markdown + inline/display KaTeX math inside a horizontal scroll container.
 * Uses plain-text fast-path when no math/markdown tokens are present, and only runs
 * explicit pre-validation when `preValidate` is enabled (e.g. editor preview).
 */
export const KatexRenderer = React.memo(function KatexRenderer({
  content,
  className,
  preValidate = false,
}: KatexRendererProps) {
  const safeContent = content ?? "";

  const isPlainText = React.useMemo(
    () => !preValidate && !hasRichMarkdownOrMath(safeContent),
    [preValidate, safeContent]
  );

  const validation = React.useMemo(
    () => (preValidate ? validateLatexSyntax(safeContent) : { valid: true, errors: [] }),
    [preValidate, safeContent]
  );

  const normalizedMarkdown = React.useMemo(
    () => (isPlainText ? "" : normalizeLatexDelimitersForMarkdown(safeContent)),
    [isPlainText, safeContent]
  );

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
        >
          {normalizedMarkdown}
        </ReactMarkdown>
      </div>
    </KatexErrorBoundary>
  );
});
