import { describe, expect, it } from "vitest";
import {
  escapeLeadingBlockMarkdown,
  hasInlineRichMarkdownOrMath,
} from "@/lib/essay/katex-text-helpers";

describe("katex-text-helpers", () => {
  it("keeps plain comparison options like '> n' and '< n' on plain-text fast path", () => {
    expect(hasInlineRichMarkdownOrMath("> n")).toBe(false);
    expect(hasInlineRichMarkdownOrMath("< n")).toBe(false);
    expect(hasInlineRichMarkdownOrMath("0")).toBe(false);
    expect(hasInlineRichMarkdownOrMath("$n^2$")).toBe(true);
    expect(hasInlineRichMarkdownOrMath("`SELECT *`")).toBe(true);
  });

  it("escapes leading '>' outside code spans so math options are not parsed as blockquotes", () => {
    expect(escapeLeadingBlockMarkdown("> $n$")).toBe("\\> $n$");
    expect(escapeLeadingBlockMarkdown("  > $n > 1$")).toBe("  \\> $n > 1$");
    expect(escapeLeadingBlockMarkdown("`> n`")).toBe("`> n`");
  });
});
