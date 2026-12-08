/**
 * Pure text helpers for inline/option KaTeX rendering without triggering
 * Markdown block syntax (such as `> n` becoming a blockquote).
 */

export function hasInlineRichMarkdownOrMath(text: string): boolean {
  return text.includes("==") || /[$\\`*_#\[\]|~]/.test(text);
}

export function escapeLeadingBlockMarkdown(text: string): string {
  const tokens = text.split(/(```[\s\S]*?```|`[^`\n]*`)/g);
  return tokens
    .map((part, index) => {
      if (index % 2 === 1) return part;
      return part.replace(/^(\s*)>/gm, "$1\\>");
    })
    .join("");
}
