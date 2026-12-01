import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";

export const PDF_TEXT_DENSITY_THRESHOLD = 80;
export const DEFAULT_PDF_BATCH_SIZE = 12;

export type PdfExtractionMode = "pdfjs_text" | "gemini_vision_scan";

export interface PdfPageText {
  pageNumber: number;
  text: string;
  validCharCount: number;
}

export interface ParsedPdfResult {
  totalPages: number;
  mode: PdfExtractionMode;
  averageValidCharsPerPage: number;
  pages: PdfPageText[];
  batches: PdfPageText[][];
  pagedMarkdown: string;
}

let workerConfigured = false;

async function loadPdfJsNode() {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  if (!workerConfigured) {
    try {
      const require = createRequire(import.meta.url);
      const workerPath = require.resolve("pdfjs-dist/legacy/build/pdf.worker.mjs");
      pdfjs.GlobalWorkerOptions.workerSrc = pathToFileURL(workerPath).href;
    } catch {
      // Fallback: pdfjs legacy build resolves its adjacent ./pdf.worker.mjs automatically
    }
    workerConfigured = true;
  }
  return pdfjs;
}

/**
 * Counts non-whitespace, meaningful characters on a PDF page to distinguish
 * selectable-text PDFs from scanned image PDFs.
 */
export function countValidPdfChars(text: string): number {
  return text.replace(/\s+/g, "").length;
}

/**
 * Determines whether a PDF can be processed as zero-token extracted text (`pdfjs_text`)
 * or requires Gemini Vision OCR (`gemini_vision_scan`), based on `>= 80` valid chars/page.
 */
export function classifyPdfExtractionMode(
  pages: PdfPageText[],
  threshold = PDF_TEXT_DENSITY_THRESHOLD
): PdfExtractionMode {
  if (pages.length === 0) {
    return "gemini_vision_scan";
  }

  const totalValidChars = pages.reduce(
    (sum, page) => sum + page.validCharCount,
    0
  );
  const avgChars = totalValidChars / pages.length;
  return avgChars >= threshold ? "pdfjs_text" : "gemini_vision_scan";
}

/**
 * Slices an array of pages (or items) into consecutive batches of at most `batchSize` (default 12).
 */
export function slicePageBatches<T>(
  pages: T[],
  batchSize = DEFAULT_PDF_BATCH_SIZE
): T[][] {
  if (pages.length === 0) return [];
  const safeBatchSize = Math.max(1, Math.floor(batchSize));
  const batches: T[][] = [];

  for (let i = 0; i < pages.length; i += safeBatchSize) {
    batches.push(pages.slice(i, i + safeBatchSize));
  }

  return batches;
}

function formatPdfPagedMarkdown(pages: PdfPageText[]): string {
  return pages
    .map((page) => `<!-- PAGE:${page.pageNumber} -->\n${page.text}`)
    .join("\n\n");
}

function normalizePdfPageText(items: Array<{ str?: string; hasEOL?: boolean }>): string {
  const parts: string[] = [];
  for (const item of items) {
    if (typeof item.str !== "string") continue;
    parts.push(item.str);
    parts.push(item.hasEOL ? "\n" : " ");
  }
  return parts
    .join("")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/[ \t]{2,}/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/**
 * Extracts per-page text from a PDF Buffer/Uint8Array using `pdfjs-dist` legacy build
 * safely configured for Node.js, computes character density, and slices pages into batches of 12.
 */
export async function parsePdfBuffer(
  input: Buffer | Uint8Array,
  options: { batchSize?: number; densityThreshold?: number } = {}
): Promise<ParsedPdfResult> {
  const bytes =
    input instanceof Uint8Array
      ? new Uint8Array(input.buffer, input.byteOffset, input.byteLength)
      : new Uint8Array(input);

  if (bytes.byteLength === 0) {
    throw new Error("Tệp PDF rỗng.");
  }

  const pdfjs = await loadPdfJsNode();
  const loadingTask = pdfjs.getDocument({
    data: bytes.slice(),
    useSystemFonts: true,
    disableFontFace: true,
    isOffscreenCanvasSupported: false,
    isImageDecoderSupported: false,
    useWorkerFetch: false,
    verbosity: 0,
  });

  const pdfDoc = await loadingTask.promise;
  const pages: PdfPageText[] = [];

  try {
    for (let pageNum = 1; pageNum <= pdfDoc.numPages; pageNum += 1) {
      const page = await pdfDoc.getPage(pageNum);
      const textContent = await page.getTextContent();
      const rawItems = textContent.items as Array<{
        str?: string;
        hasEOL?: boolean;
      }>;
      const text = normalizePdfPageText(rawItems);
      pages.push({
        pageNumber: pageNum,
        text,
        validCharCount: countValidPdfChars(text),
      });
      page.cleanup();
    }
  } finally {
    await pdfDoc.cleanup();
    await loadingTask.destroy();
  }

  const totalPages = pages.length;
  const totalChars = pages.reduce((sum, p) => sum + p.validCharCount, 0);
  const averageValidCharsPerPage =
    totalPages > 0 ? Math.round((totalChars / totalPages) * 100) / 100 : 0;

  const mode = classifyPdfExtractionMode(
    pages,
    options.densityThreshold ?? PDF_TEXT_DENSITY_THRESHOLD
  );
  const batches = slicePageBatches(
    pages,
    options.batchSize ?? DEFAULT_PDF_BATCH_SIZE
  );

  return {
    totalPages,
    mode,
    averageValidCharsPerPage,
    pages,
    batches,
    pagedMarkdown: mode === "pdfjs_text" ? formatPdfPagedMarkdown(pages) : "",
  };
}
