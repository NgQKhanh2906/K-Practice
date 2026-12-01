import zlib from "node:zlib";
import { OfficeToMarkdown } from "@aidalinfo/office-to-markdown";

export interface DocxEmbeddedFormulaImage {
  filename: string;
  mimeType: string;
  base64: string;
}

export interface DocxPageSection {
  pageNumber: number;
  headingPath: string | null;
  markdown: string;
}

export interface ParsedDocxResult {
  markdown: string;
  title: string | null;
  sections: DocxPageSection[];
  totalPages: number;
  hasOmmlMath: boolean;
  hasOleFormulas: boolean;
  embeddedFormulaImages: DocxEmbeddedFormulaImage[];
}

export interface DocxConverterAdapter {
  convertDocx(
    source: Buffer | Uint8Array,
    options?: { convertMath?: boolean; preserveTables?: boolean }
  ): Promise<{ markdown: string; title?: string }>;
}

export interface ParseDocxOptions {
  filename?: string;
  maxSectionChars?: number;
  converter?: DocxConverterAdapter;
}

interface ZipEntryRecord {
  name: string;
  data: Buffer;
}

const DEFAULT_SECTION_MAX_CHARS = 3000;

/**
 * Lightweight ZIP central-directory reader using Node built-in zlib so we can inspect
 * OMML tags and embedded OLE/Equation media in DOCX buffers without extra dependencies.
 */
function readZipEntries(buffer: Buffer): ZipEntryRecord[] {
  const entries: ZipEntryRecord[] = [];
  if (buffer.length < 22) return entries;

  // Locate End of Central Directory signature 0x06054b50 from the end
  let eocdOffset = -1;
  const minOffset = Math.max(0, buffer.length - 65557);
  for (let i = buffer.length - 22; i >= minOffset; i -= 1) {
    if (
      buffer[i] === 0x50 &&
      buffer[i + 1] === 0x4b &&
      buffer[i + 2] === 0x05 &&
      buffer[i + 3] === 0x06
    ) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset === -1) return entries;

  const totalEntries = buffer.readUInt16LE(eocdOffset + 10);
  const cdOffset = buffer.readUInt32LE(eocdOffset + 16);
  let cursor = cdOffset;

  for (let idx = 0; idx < totalEntries && cursor + 46 <= buffer.length; idx += 1) {
    if (buffer.readUInt32LE(cursor) !== 0x02014b50) break;

    const compressionMethod = buffer.readUInt16LE(cursor + 10);
    const compressedSize = buffer.readUInt32LE(cursor + 20);
    const fileNameLen = buffer.readUInt16LE(cursor + 28);
    const extraLen = buffer.readUInt16LE(cursor + 30);
    const commentLen = buffer.readUInt16LE(cursor + 32);
    const localHeaderOffset = buffer.readUInt32LE(cursor + 42);

    const nameStart = cursor + 46;
    const name = buffer
      .subarray(nameStart, nameStart + fileNameLen)
      .toString("utf8");
    cursor = nameStart + fileNameLen + extraLen + commentLen;

    if (
      localHeaderOffset + 30 > buffer.length ||
      buffer.readUInt32LE(localHeaderOffset) !== 0x04034b50
    ) {
      continue;
    }

    const localNameLen = buffer.readUInt16LE(localHeaderOffset + 26);
    const localExtraLen = buffer.readUInt16LE(localHeaderOffset + 28);
    const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen;
    const dataEnd = dataStart + compressedSize;
    if (dataEnd > buffer.length) continue;

    const rawSlice = buffer.subarray(dataStart, dataEnd);
    try {
      if (compressionMethod === 0) {
        entries.push({ name, data: Buffer.from(rawSlice) });
      } else if (compressionMethod === 8) {
        entries.push({ name, data: zlib.inflateRawSync(rawSlice) });
      }
    } catch {
      // Skip malformed entry safely
    }
  }

  return entries;
}

function guessMediaMimeType(filename: string): string {
  const lower = filename.toLowerCase();
  if (lower.endsWith(".png")) return "image/png";
  if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
  if (lower.endsWith(".webp")) return "image/webp";
  if (lower.endsWith(".wmf")) return "image/wmf";
  if (lower.endsWith(".emf")) return "image/emf";
  return "application/octet-stream";
}

function inspectDocxZipMetadata(buffer: Buffer): {
  hasOmmlMath: boolean;
  hasOleFormulas: boolean;
  embeddedFormulaImages: DocxEmbeddedFormulaImage[];
} {
  const entries = readZipEntries(buffer);
  let hasOmmlMath = false;
  let hasOleFormulas = false;
  const embeddedFormulaImages: DocxEmbeddedFormulaImage[] = [];

  for (const entry of entries) {
    if (entry.name === "word/document.xml") {
      const xml = entry.data.toString("utf8");
      if (/<(m:)?oMath(Para)?\b/i.test(xml)) {
        hasOmmlMath = true;
      }
      if (
        /<(w:)?object\b/i.test(xml) ||
        /Equation\.(3|DSMT4|KSO)/i.test(xml) ||
        /<o:OLEObject\b/i.test(xml)
      ) {
        hasOleFormulas = true;
      }
    }

    if (entry.name.startsWith("word/embeddings/")) {
      hasOleFormulas = true;
    }

    if (
      entry.name.startsWith("word/media/") &&
      /\.(png|jpe?g|webp|wmf|emf)$/i.test(entry.name)
    ) {
      // Cap extracted media payloads to keep memory well under Render Free 350 MB limit
      if (entry.data.length <= 2 * 1024 * 1024 && embeddedFormulaImages.length < 20) {
        embeddedFormulaImages.push({
          filename: entry.name.split("/").pop() || entry.name,
          mimeType: guessMediaMimeType(entry.name),
          base64: entry.data.toString("base64"),
        });
      }
    }
  }

  return {
    hasOmmlMath,
    hasOleFormulas,
    embeddedFormulaImages: hasOleFormulas ? embeddedFormulaImages : [],
  };
}

function normalizeMarkdownTables(markdown: string): string {
  const lines = markdown.split("\n");
  const out: string[] = [];

  for (let i = 0; i < lines.length; i += 1) {
    let line = lines[i];
    if (/^\|.*\|$/.test(line.trim())) {
      // Ensure consistent "| cell | cell |" spacing
      const cells = line
        .trim()
        .slice(1, -1)
        .split("|")
        .map((c) => c.trim());
      line = `| ${cells.join(" | ")} |`;

      const prevWasTable =
        out.length > 0 && /^\|.*\|$/.test(out[out.length - 1].trim());
      const nextLine = lines[i + 1]?.trim() ?? "";
      const nextIsSeparator = /^\|\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)*\|$/.test(
        nextLine
      );
      const currentIsSeparator =
        /^\|\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)*\|$/.test(line);

      out.push(line);
      if (!prevWasTable && !currentIsSeparator && !nextIsSeparator) {
        out.push(`| ${cells.map(() => "---").join(" | ")} |`);
      }
      continue;
    }

    out.push(line);
  }

  return out.join("\n");
}

function normalizeDocxMarkdown(markdown: string): string {
  const cleaned = markdown
    .replace(/\r\n/g, "\n")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  return normalizeMarkdownTables(cleaned);
}

/**
 * Splits clean Markdown into logical page-like sections by headings and paragraph boundaries
 * so downstream batch processing and source citations can reference page numbers consistently.
 */
export function splitMarkdownIntoSections(
  markdown: string,
  maxSectionChars = DEFAULT_SECTION_MAX_CHARS
): DocxPageSection[] {
  const clean = normalizeDocxMarkdown(markdown);
  if (!clean) {
    return [{ pageNumber: 1, headingPath: null, markdown: "" }];
  }

  const blocks = clean.split(/\n{2,}/);
  const sections: DocxPageSection[] = [];
  let currentBlocks: string[] = [];
  let currentLength = 0;
  let currentHeading: string | null = null;
  let sectionHeading: string | null = null;

  for (const block of blocks) {
    const trimmed = block.trim();
    if (!trimmed) continue;

    const headingMatch = trimmed.match(/^(#{1,4})\s+(.+)$/);
    if (headingMatch) {
      currentHeading = headingMatch[2].trim();
      if (!sectionHeading) {
        sectionHeading = currentHeading;
      }
    }

    const addedLen = trimmed.length + 2;
    const shouldSplitForHeading =
      Boolean(headingMatch) &&
      currentBlocks.length > 0 &&
      currentLength >= Math.floor(maxSectionChars * 0.45);
    const shouldSplitForSize =
      currentBlocks.length > 0 && currentLength + addedLen > maxSectionChars;

    if (shouldSplitForHeading || shouldSplitForSize) {
      sections.push({
        pageNumber: sections.length + 1,
        headingPath: sectionHeading,
        markdown: currentBlocks.join("\n\n"),
      });
      currentBlocks = [trimmed];
      currentLength = trimmed.length;
      sectionHeading = currentHeading;
    } else {
      currentBlocks.push(trimmed);
      currentLength += addedLen;
      if (!sectionHeading && currentHeading) {
        sectionHeading = currentHeading;
      }
    }
  }

  if (currentBlocks.length > 0) {
    sections.push({
      pageNumber: sections.length + 1,
      headingPath: sectionHeading,
      markdown: currentBlocks.join("\n\n"),
    });
  }

  return sections.length > 0
    ? sections
    : [{ pageNumber: 1, headingPath: null, markdown: clean }];
}

/**
 * Formats parsed DOCX sections with `<!-- PAGE:N -->` markers so batch processing
 * can slice up to 12 sections per Gemini request cleanly.
 */
export function formatPagedMarkdown(sections: DocxPageSection[]): string {
  return sections
    .map((section) => `<!-- PAGE:${section.pageNumber} -->\n${section.markdown}`)
    .join("\n\n");
}

/**
 * Converts a `.docx` Buffer/Uint8Array into clean Markdown preserving tables & OMML -> LaTeX,
 * inspects embedded MathType/OLE formula objects, and splits into logical page sections.
 */
export async function parseDocxBuffer(
  input: Buffer | Uint8Array,
  options: ParseDocxOptions = {}
): Promise<ParsedDocxResult> {
  const buffer = Buffer.isBuffer(input) ? input : Buffer.from(input);
  if (buffer.byteLength === 0) {
    throw new Error("Tệp DOCX rỗng.");
  }

  const converter =
    options.converter ??
    new OfficeToMarkdown({
      convertMath: true,
      preserveTables: true,
      headingStyle: "atx",
    });

  const zipMeta = inspectDocxZipMetadata(buffer);
  const converted = await converter.convertDocx(buffer, {
    convertMath: true,
    preserveTables: true,
  });

  const cleanMarkdown = normalizeDocxMarkdown(converted.markdown || "");
  const sections = splitMarkdownIntoSections(
    cleanMarkdown,
    options.maxSectionChars ?? DEFAULT_SECTION_MAX_CHARS
  );

  const fallbackTitle = options.filename
    ? options.filename.replace(/\.(docx|doc)$/i, "").trim()
    : null;

  return {
    markdown: formatPagedMarkdown(sections),
    title: converted.title?.trim() || fallbackTitle || null,
    sections,
    totalPages: sections.length,
    hasOmmlMath: zipMeta.hasOmmlMath || /\$\$?[^$]+\$\$?/.test(cleanMarkdown),
    hasOleFormulas: zipMeta.hasOleFormulas,
    embeddedFormulaImages: zipMeta.embeddedFormulaImages,
  };
}
