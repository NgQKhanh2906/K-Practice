export interface ChunkOptions {
  minChars?: number;
  maxChars?: number;
  overlapChars?: number;
  defaultPage?: number;
}

export interface MarkdownChunk {
  chunk_index: number;
  page_number: number;
  heading_path: string | null;
  content: string;
  token_count: number;
}

interface HeadingSegment {
  pageNumber: number;
  headingPath: string | null;
  text: string;
}

const DEFAULT_MIN_CHARS = 500;
const DEFAULT_MAX_CHARS = 800;
const DEFAULT_OVERLAP_CHARS = 100;
const MAX_HEADING_PATH_LENGTH = 500;

/**
 * Estimates token count for Vietnamese/English academic text and LaTeX.
 */
export function estimateTokenCount(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return Math.max(1, Math.ceil(trimmed.length / 4));
}

function formatHeadingPath(stack: Array<{ level: number; text: string }>): string | null {
  if (stack.length === 0) return null;
  const joined = stack.map((item) => item.text).join(" > ");
  return joined.length > MAX_HEADING_PATH_LENGTH
    ? joined.slice(0, MAX_HEADING_PATH_LENGTH)
    : joined;
}

function splitIntoHeadingSegments(
  markdown: string,
  defaultPage: number
): HeadingSegment[] {
  const normalized = markdown.replace(/\r\n/g, "\n");
  const lines = normalized.split("\n");

  const headingStack: Array<{ level: number; text: string }> = [];
  let currentPage = Math.max(1, Math.floor(defaultPage));
  let buffer: string[] = [];
  const segments: HeadingSegment[] = [];

  const flushBuffer = () => {
    const text = buffer.join("\n").trim();
    buffer = [];
    if (!text) return;
    segments.push({
      pageNumber: currentPage,
      headingPath: formatHeadingPath(headingStack),
      text,
    });
  };

  for (const rawLine of lines) {
    const pageMarkerMatch = rawLine.match(/^\s*<!--\s*PAGE:\s*(\d+)\s*-->\s*$/i);
    if (pageMarkerMatch) {
      flushBuffer();
      currentPage = Math.max(1, Number(pageMarkerMatch[1]) || currentPage);
      continue;
    }

    // Also handle inline <!-- PAGE:N --> markers appearing mid-line
    if (/<!--\s*PAGE:\s*\d+\s*-->/i.test(rawLine)) {
      const parts = rawLine.split(/(<!--\s*PAGE:\s*\d+\s*-->)/i);
      for (const part of parts) {
        const inlineMatch = part.match(/^<!--\s*PAGE:\s*(\d+)\s*-->$/i);
        if (inlineMatch) {
          flushBuffer();
          currentPage = Math.max(1, Number(inlineMatch[1]) || currentPage);
        } else if (part.trim()) {
          buffer.push(part);
        }
      }
      continue;
    }

    const headingMatch = rawLine.match(/^(#{1,6})\s+(.+?)\s*#*$/);
    if (headingMatch) {
      flushBuffer();
      const level = headingMatch[1].length;
      const title = headingMatch[2].trim();
      while (
        headingStack.length > 0 &&
        headingStack[headingStack.length - 1].level >= level
      ) {
        headingStack.pop();
      }
      headingStack.push({ level, text: title });
      continue;
    }

    buffer.push(rawLine);
  }

  flushBuffer();
  return segments;
}

function findBreakIndex(
  text: string,
  start: number,
  minChars: number,
  maxChars: number
): number {
  const maxEnd = Math.min(text.length, start + maxChars);
  if (maxEnd >= text.length) {
    return text.length;
  }

  const minBreak = Math.min(maxEnd, start + minChars);

  const paraBreak = text.lastIndexOf("\n\n", maxEnd);
  if (paraBreak >= minBreak) return paraBreak;

  const lineBreak = text.lastIndexOf("\n", maxEnd);
  if (lineBreak >= minBreak) return lineBreak;

  const sentenceBreak = text.lastIndexOf(". ", maxEnd);
  if (sentenceBreak >= minBreak) return sentenceBreak + 1;

  const spaceBreak = text.lastIndexOf(" ", maxEnd);
  if (spaceBreak >= minBreak) return spaceBreak;

  return maxEnd;
}

function findOverlapStart(
  text: string,
  prevStart: number,
  prevEnd: number,
  overlapChars: number
): number {
  if (overlapChars <= 0) return prevEnd;

  const rawStart = Math.max(prevStart + 1, prevEnd - overlapChars);
  if (rawStart >= prevEnd) return prevStart + 1;

  // Snap to a nearby whitespace boundary so we don't slice mid-word when avoidable
  const spaceAfter = text.indexOf(" ", rawStart);
  if (spaceAfter !== -1 && spaceAfter < prevEnd - Math.floor(overlapChars * 0.4)) {
    const candidate = spaceAfter + 1;
    if (candidate > prevStart && prevEnd - candidate >= Math.floor(overlapChars * 0.5)) {
      return candidate;
    }
  }

  const spaceBefore = text.lastIndexOf(" ", rawStart);
  if (
    spaceBefore > prevStart &&
    prevEnd - (spaceBefore + 1) <= overlapChars + 40
  ) {
    return spaceBefore + 1;
  }

  return rawStart;
}

/**
 * Splits Markdown content into 500-800 char chunks with ~100 char overlap,
 * preserving page numbers (`<!-- PAGE:N -->`) and hierarchical `heading_path` (`Chương X > Mục Y`).
 */
export function chunkMarkdownByHeadings(
  markdown: string,
  options: ChunkOptions = {}
): MarkdownChunk[] {
  if (!markdown || !markdown.trim()) {
    return [];
  }

  const maxChars = Math.max(100, Math.floor(options.maxChars ?? DEFAULT_MAX_CHARS));
  const minChars = Math.min(
    maxChars,
    Math.max(50, Math.floor(options.minChars ?? DEFAULT_MIN_CHARS))
  );
  const overlapChars = Math.min(
    maxChars - 1,
    Math.max(0, Math.floor(options.overlapChars ?? DEFAULT_OVERLAP_CHARS))
  );
  const defaultPage = Math.max(1, Math.floor(options.defaultPage ?? 1));

  const segments = splitIntoHeadingSegments(markdown, defaultPage);
  const chunks: MarkdownChunk[] = [];
  let chunkIndex = 0;

  for (const segment of segments) {
    const text = segment.text.trim();
    if (!text) continue;

    if (text.length <= maxChars) {
      chunks.push({
        chunk_index: chunkIndex,
        page_number: segment.pageNumber,
        heading_path: segment.headingPath,
        content: text,
        token_count: estimateTokenCount(text),
      });
      chunkIndex += 1;
      continue;
    }

    let start = 0;
    while (start < text.length) {
      while (start < text.length && /\s/.test(text[start])) {
        start += 1;
      }
      if (start >= text.length) break;

      const end = findBreakIndex(text, start, minChars, maxChars);
      const slice = text.slice(start, end).trim();

      if (slice.length > 0) {
        chunks.push({
          chunk_index: chunkIndex,
          page_number: segment.pageNumber,
          heading_path: segment.headingPath,
          content: slice,
          token_count: estimateTokenCount(slice),
        });
        chunkIndex += 1;
      }

      if (end >= text.length) break;

      const nextStart = findOverlapStart(text, start, end, overlapChars);
      start = nextStart > start ? nextStart : end;
    }
  }

  return chunks;
}
