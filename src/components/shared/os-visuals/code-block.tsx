"use client";

import * as React from "react";
import { Check, Copy, Terminal } from "lucide-react";
import { Button } from "@/components/ui/button";

const KEYWORDS = new Set([
  "if",
  "else",
  "while",
  "for",
  "do",
  "repeat",
  "until",
  "return",
  "break",
  "continue",
  "void",
  "int",
  "bool",
  "boolean",
  "char",
  "struct",
  "typedef",
  "const",
  "true",
  "false",
  "NULL",
  "monitor",
  "condition",
  "semaphore",
  "procedure",
  "function",
  "begin",
  "end",
  "wait",
  "signal",
  "P",
  "V",
  "Test_and_Set",
  "TestAndSet",
  "cobegin",
  "coend",
  "parbegin",
  "parend",
]);

function highlightLineTokens(line: string): React.ReactNode[] {
  const tokenRegex =
    /(\/\/.*$|\/\*.*?\*\/|"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|\b\d+\b|\b[A-Za-z_][A-Za-z0-9_]*\b)/g;

  const nodes: React.ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = tokenRegex.exec(line)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(line.slice(lastIndex, match.index));
    }

    const token = match[0];
    const key = `${match.index}-${token}`;

    if (token.startsWith("//") || token.startsWith("/*")) {
      nodes.push(
        <span key={key} className="italic text-[#577688]">
          {token}
        </span>
      );
    } else if (token.startsWith('"') || token.startsWith("'")) {
      nodes.push(
        <span key={key} className="text-[#166534]">
          {token}
        </span>
      );
    } else if (/^\d+$/.test(token)) {
      nodes.push(
        <span key={key} className="font-semibold text-[#B87D04]">
          {token}
        </span>
      );
    } else if (KEYWORDS.has(token)) {
      nodes.push(
        <span key={key} className="font-semibold text-[#1B6B74]">
          {token}
        </span>
      );
    } else {
      nodes.push(token);
    }

    lastIndex = tokenRegex.lastIndex;
  }

  if (lastIndex < line.length) {
    nodes.push(line.slice(lastIndex));
  }

  return nodes.length > 0 ? nodes : [" "];
}

function formatLanguageLabel(language: string): string {
  const lower = language.toLowerCase();
  if (!lower || lower === "text" || lower === "txt") return "Sơ đồ / Mã minh họa";
  if (lower === "c" || lower === "cpp") return "C / Giả mã HĐH";
  if (lower === "pseudocode" || lower === "pseudo") return "Giả mã thuật toán";
  return language.toUpperCase();
}

export function CodeBlock({
  code,
  language,
}: {
  code: string;
  language: string;
}) {
  const [copied, setCopied] = React.useState(false);
  const cleanCode = code.replace(/\n$/, "");
  const lines = React.useMemo(() => cleanCode.split("\n"), [cleanCode]);
  const isCodeLike = /^(c|cpp|pseudocode|pseudo|sql|js|ts|python)$/i.test(
    language
  );

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(cleanCode);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard denial
    }
  };

  return (
    <div className="my-3 overflow-hidden rounded-[18px] border border-[var(--border-default)] bg-[var(--bg-editor)] shadow-xs">
      <div className="flex items-center justify-between gap-2 border-b border-[var(--border-default)] bg-[var(--bg-surface-muted)]/75 px-4 py-2">
        <span className="inline-flex items-center gap-1.5 font-mono text-[11px] font-semibold text-[var(--text-secondary)]">
          <Terminal className="h-3.5 w-3.5 text-[var(--brand-primary)]" />
          {formatLanguageLabel(language)}
        </span>

        <Button
          type="button"
          size="sm"
          variant="ghost"
          onClick={() => void handleCopy()}
          className="h-7 px-2 text-[11px] text-[var(--text-secondary)]"
          aria-label="Sao chép đoạn mã"
        >
          {copied ? (
            <>
              <Check className="h-3.5 w-3.5 text-[var(--status-success)]" />
              Đã chép
            </>
          ) : (
            <>
              <Copy className="h-3.5 w-3.5" />
              Sao chép
            </>
          )}
        </Button>
      </div>

      <div className="overflow-x-auto p-3 font-mono text-[13px] leading-relaxed text-[var(--text-primary)]">
        <table className="w-full border-collapse">
          <tbody>
            {lines.map((line, idx) => (
              <tr key={`line-${idx}`} className="hover:bg-[var(--bg-surface-muted)]/40">
                {isCodeLike && (
                  <td className="w-9 select-none pr-3 text-right align-top text-[11px] text-[var(--text-muted)]">
                    {idx + 1}
                  </td>
                )}
                <td className="whitespace-pre align-top">
                  {isCodeLike ? highlightLineTokens(line) : line || " "}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
