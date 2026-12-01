import { describe, expect, it } from "vitest";
import { AppError } from "@/lib/api-response";
import { validateLatexSyntax } from "@/components/shared/katex-renderer";
import { parseDocxBuffer } from "@/lib/parsers/docx-parser";
import {
  classifyPdfExtractionMode,
  countValidPdfChars,
  parsePdfBuffer,
  slicePageBatches,
} from "@/lib/parsers/pdf-parser";
import {
  computeContentHash,
  MAX_DOCUMENT_BYTES,
  MAX_IMAGE_HTML_BYTES,
  validateUploadSize,
} from "@/lib/storage";

// ==========================================
// Helper: Build a real minimal valid ZIP/DOCX buffer in memory (CRC32 + Stored method 0)
// ==========================================
function crc32(buf: Buffer): number {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) {
    crc ^= buf[i];
    for (let j = 0; j < 8; j += 1) {
      const mask = -(crc & 1);
      crc = (crc >>> 1) ^ (0xedb88320 & mask);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function buildMinimalZipBuffer(
  files: Array<{ name: string; content: string | Buffer }>
): Buffer {
  const localChunks: Buffer[] = [];
  const centralChunks: Buffer[] = [];
  let offset = 0;

  for (const file of files) {
    const nameBuf = Buffer.from(file.name, "utf8");
    const dataBuf = Buffer.isBuffer(file.content)
      ? file.content
      : Buffer.from(file.content, "utf8");
    const crc = crc32(dataBuf);

    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0);
    localHeader.writeUInt16LE(20, 4);
    localHeader.writeUInt16LE(0, 6);
    localHeader.writeUInt16LE(0, 8);
    localHeader.writeUInt16LE(0, 10);
    localHeader.writeUInt16LE(0, 12);
    localHeader.writeUInt32LE(crc, 14);
    localHeader.writeUInt32LE(dataBuf.length, 18);
    localHeader.writeUInt32LE(dataBuf.length, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28);

    localChunks.push(localHeader, nameBuf, dataBuf);

    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014b50, 0);
    centralHeader.writeUInt16LE(20, 4);
    centralHeader.writeUInt16LE(20, 6);
    centralHeader.writeUInt16LE(0, 8);
    centralHeader.writeUInt16LE(0, 10);
    centralHeader.writeUInt16LE(0, 12);
    centralHeader.writeUInt16LE(0, 14);
    centralHeader.writeUInt32LE(crc, 16);
    centralHeader.writeUInt32LE(dataBuf.length, 20);
    centralHeader.writeUInt32LE(dataBuf.length, 24);
    centralHeader.writeUInt16LE(nameBuf.length, 28);
    centralHeader.writeUInt16LE(0, 30);
    centralHeader.writeUInt16LE(0, 32);
    centralHeader.writeUInt16LE(0, 34);
    centralHeader.writeUInt16LE(0, 36);
    centralHeader.writeUInt32LE(0, 38);
    centralHeader.writeUInt32LE(offset, 42);

    centralChunks.push(centralHeader, nameBuf);
    offset += localHeader.length + nameBuf.length + dataBuf.length;
  }

  const centralDir = Buffer.concat(centralChunks);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(files.length, 8);
  eocd.writeUInt16LE(files.length, 10);
  eocd.writeUInt32LE(centralDir.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localChunks, centralDir, eocd]);
}

function buildMinimalDocxBuffer(documentXml: string, extraFiles: Array<{ name: string; content: string | Buffer }> = []): Buffer {
  const contentTypes = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/contenttypes">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
</Types>`;
  const rels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`;

  return buildMinimalZipBuffer([
    { name: "[Content_Types].xml", content: contentTypes },
    { name: "_rels/.rels", content: rels },
    { name: "word/document.xml", content: documentXml },
    ...extraFiles,
  ]);
}

// ==========================================
// Helper: Build a real minimal valid PDF 1.4 buffer with exact xref byte offsets
// ==========================================
function buildMinimalPdfBuffer(pageTexts: string[]): Buffer {
  const objects: string[] = [];
  // 1: Catalog, 2: Pages, 3: Font
  const pageObjNums: number[] = [];
  let nextObjNum = 4;

  for (let i = 0; i < pageTexts.length; i += 1) {
    pageObjNums.push(nextObjNum);
    nextObjNum += 2; // Page obj + Content stream obj
  }

  objects.push(`1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n`);
  objects.push(
    `2 0 obj\n<< /Type /Pages /Kids [${pageObjNums
      .map((n) => `${n} 0 R`)
      .join(" ")}] /Count ${pageTexts.length} >>\nendobj\n`
  );
  objects.push(
    `3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n`
  );

  for (let i = 0; i < pageTexts.length; i += 1) {
    const pageObjNum = pageObjNums[i];
    const contentObjNum = pageObjNum + 1;
    // Wrap into lines of <= 60 chars so pdfjs-dist does not clip beyond MediaBox width
    const words = pageTexts[i].split(/\s+/);
    const lines: string[] = [];
    let current = "";
    for (const w of words) {
      if (current && current.length + 1 + w.length > 60) {
        lines.push(current);
        current = w;
      } else {
        current = current ? `${current} ${w}` : w;
      }
    }
    if (current) lines.push(current);

    const textOps = lines
      .map((line, idx) => {
        const escaped = line
          .replace(/\\/g, "\\\\")
          .replace(/\(/g, "\\(")
          .replace(/\)/g, "\\)");
        const move = idx === 0 ? "50 720 Td" : "0 -18 Td";
        return `${move} (${escaped}) Tj`;
      })
      .join(" ");
    const stream = `BT /F1 12 Tf ${textOps} ET`;

    objects.push(
      `${pageObjNum} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents ${contentObjNum} 0 R >>\nendobj\n`
    );
    objects.push(
      `${contentObjNum} 0 obj\n<< /Length ${Buffer.byteLength(stream, "utf8")} >>\nstream\n${stream}\nendstream\nendobj\n`
    );
  }

  let pdf = "%PDF-1.4\n";
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(Buffer.byteLength(pdf, "utf8"));
    pdf += obj;
  }

  const xrefOffset = Buffer.byteLength(pdf, "utf8");
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += "0000000000 65535 f \n";
  for (let i = 1; i < offsets.length; i += 1) {
    pdf += `${String(offsets[i]).padStart(10, "0")} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;

  return Buffer.from(pdf, "utf8");
}

// ==========================================
// Test Suites
// ==========================================
describe("validateLatexSyntax", () => {
  it("accepts valid inline and display LaTeX formulas", () => {
    const sample =
      "Cho đồ thị $G = (V, E)$ với $\\deg(v) \\ge \\frac{|V|}{2}$. Tổng: $$\\sum_{i=1}^{n} i = \\frac{n(n+1)}{2}$$";
    const res = validateLatexSyntax(sample);
    expect(res.valid).toBe(true);
    expect(res.errors).toEqual([]);
  });

  it("ignores dollar signs inside code blocks and escaped dollars", () => {
    const sample = "Giá sách là \\$50 và truy vấn ```sql\nSELECT $1;\n``` hợp lệ.";
    const res = validateLatexSyntax(sample);
    expect(res.valid).toBe(true);
  });

  it("rejects unbalanced curly braces and unclosed delimiters", () => {
    const brokenBrace = validateLatexSyntax("Phân số $\\frac{a}{b$ bị thiếu ngoặc.");
    expect(brokenBrace.valid).toBe(false);
    expect(brokenBrace.errors.length).toBeGreaterThan(0);

    const extraBrace = validateLatexSyntax("Biểu thức $x^{2}}$ dư ngoặc.");
    expect(extraBrace.valid).toBe(false);

    const unclosedDelimiter = validateLatexSyntax("Công thức chưa đóng $\\alpha + \\beta");
    expect(unclosedDelimiter.valid).toBe(false);
  });

  it("rejects invalid KaTeX control sequences", () => {
    const invalidCmd = validateLatexSyntax("Lỗi lệnh $\\unknownkatexmacro{x}$");
    expect(invalidCmd.valid).toBe(false);
    expect(invalidCmd.errors.length).toBeGreaterThan(0);
  });
});

describe("pdf-parser - Batch slicing & density detection", () => {
  it("slices 24 pages into exactly 2 batches of 12 pages", () => {
    const pages = Array.from({ length: 24 }, (_, idx) => ({
      pageNumber: idx + 1,
      text: `Trang ${idx + 1}`,
      validCharCount: 100,
    }));

    const batches = slicePageBatches(pages, 12);
    expect(batches).toHaveLength(2);
    expect(batches[0]).toHaveLength(12);
    expect(batches[1]).toHaveLength(12);
    expect(batches[0][0].pageNumber).toBe(1);
    expect(batches[0][11].pageNumber).toBe(12);
    expect(batches[1][0].pageNumber).toBe(13);
    expect(batches[1][11].pageNumber).toBe(24);
  });

  it("classifies PDF mode based on >= 80 valid chars/page vs < 80", () => {
    const textPages = [
      {
        pageNumber: 1,
        text: "A".repeat(85),
        validCharCount: countValidPdfChars("A".repeat(85)),
      },
    ];
    expect(classifyPdfExtractionMode(textPages)).toBe("pdfjs_text");

    const scanPages = [
      {
        pageNumber: 1,
        text: "Trang scan 1",
        validCharCount: countValidPdfChars("Trang scan 1"),
      },
    ];
    expect(classifyPdfExtractionMode(scanPages)).toBe("gemini_vision_scan");
    expect(classifyPdfExtractionMode([])).toBe("gemini_vision_scan");
  });

  it("parses real minimal PDF buffers with pdfjs-dist in Node.js without DOM errors", async () => {
    const longPage1 =
      "Trong he quan tri co so du lieu, giao dich phai dam bao bon tinh chat ACID gom Atomicity Consistency Isolation va Durability.";
    const longPage2 =
      "Giao thuc TCP thiet lap ket noi tin cay bang quy trinh bat tay ba buoc SYN, SYN-ACK va ACK giua Client va Server.";

    const textPdf = buildMinimalPdfBuffer([longPage1, longPage2]);
    const parsedTextPdf = await parsePdfBuffer(textPdf);

    expect(parsedTextPdf.totalPages).toBe(2);
    expect(parsedTextPdf.mode).toBe("pdfjs_text");
    expect(parsedTextPdf.averageValidCharsPerPage).toBeGreaterThanOrEqual(80);
    expect(parsedTextPdf.pagedMarkdown).toContain("<!-- PAGE:1 -->");
    expect(parsedTextPdf.pagedMarkdown).toContain("<!-- PAGE:2 -->");
    expect(parsedTextPdf.pagedMarkdown).toContain("ACID");

    const sparsePdf = buildMinimalPdfBuffer(["Page 1"]);
    const parsedSparsePdf = await parsePdfBuffer(sparsePdf);
    expect(parsedSparsePdf.totalPages).toBe(1);
    expect(parsedSparsePdf.mode).toBe("gemini_vision_scan");
  });
});

describe("storage - SHA-256 hash & upload size limits", () => {
  it("computes consistent SHA-256 hashes across Buffer, Uint8Array, and string", () => {
    const content = "De thi Co so du lieu PTIT 2026";
    const bufHash = computeContentHash(Buffer.from(content, "utf8"));
    const u8Hash = computeContentHash(new TextEncoder().encode(content));
    const strHash = computeContentHash(content);

    expect(bufHash).toHaveLength(64);
    expect(bufHash).toBe(u8Hash);
    expect(bufHash).toBe(strHash);
    expect(computeContentHash(`${content}!`)).not.toBe(bufHash);
  });

  it("enforces 25 MB limit for PDF/DOCX and 5 MB limit for Image/HTML with 413 PAYLOAD_TOO_LARGE", () => {
    expect(() => validateUploadSize(MAX_DOCUMENT_BYTES, "pdf")).not.toThrow();
    expect(() => validateUploadSize(MAX_IMAGE_HTML_BYTES, "image")).not.toThrow();

    try {
      validateUploadSize(MAX_DOCUMENT_BYTES + 1, "pdf");
      expect.unreachable("Expected PAYLOAD_TOO_LARGE error");
    } catch (error) {
      expect(error).toBeInstanceOf(AppError);
      expect((error as AppError).code).toBe("PAYLOAD_TOO_LARGE");
      expect((error as AppError).status).toBe(413);
    }

    try {
      validateUploadSize(MAX_IMAGE_HTML_BYTES + 1, "image");
      expect.unreachable("Expected PAYLOAD_TOO_LARGE error");
    } catch (error) {
      expect(error).toBeInstanceOf(AppError);
      expect((error as AppError).code).toBe("PAYLOAD_TOO_LARGE");
      expect((error as AppError).status).toBe(413);
    }
  });
});

describe("docx-parser - OMML to LaTeX, tables & OLE detection", () => {
  it("converts real minimal DOCX with OMML fraction & table into valid Markdown + LaTeX", async () => {
    const docXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:m="http://schemas.openxmlformats.org/officeDocument/2006/math">
  <w:body>
    <w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t>Chuong 1: Giai tich</w:t></w:r></w:p>
    <w:p><w:r><w:t>Tinh phan so sau:</w:t></w:r></w:p>
    <m:oMathPara><m:oMath><m:f><m:num><m:r><m:t>a</m:t></m:r></m:num><m:den><m:r><m:t>b</m:t></m:r></m:den></m:f></m:oMath></m:oMathPara>
    <w:tbl>
      <w:tr>
        <w:tc><w:p><w:r><w:t>Cot 1</w:t></w:r></w:p></w:tc>
        <w:tc><w:p><w:r><w:t>Cot 2</w:t></w:r></w:p></w:tc>
      </w:tr>
      <w:tr>
        <w:tc><w:p><w:r><w:t>Gia tri 1</w:t></w:r></w:p></w:tc>
        <w:tc><w:p><w:r><w:t>Gia tri 2</w:t></w:r></w:p></w:tc>
      </w:tr>
    </w:tbl>
  </w:body>
</w:document>`;

    const docxBuffer = buildMinimalDocxBuffer(docXml);
    const parsed = await parseDocxBuffer(docxBuffer, {
      filename: "de-thi-giai-tich.docx",
    });

    expect(parsed.totalPages).toBe(1);
    expect(parsed.hasOmmlMath).toBe(true);
    expect(parsed.hasOleFormulas).toBe(false);
    expect(parsed.markdown).toContain("\\frac{a}{b}");
    expect(parsed.markdown).toContain("| Cot 1 | Cot 2 |");
    expect(validateLatexSyntax(parsed.markdown).valid).toBe(true);
  });

  it("detects embedded OLE formula objects and extracts media images when present", async () => {
    const docXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:o="urn:schemas-microsoft-com:office:office">
  <w:body>
    <w:p><w:r><w:t>Cong thuc MathType:</w:t></w:r></w:p>
    <w:p><w:r><w:object><o:OLEObject Type="Embed" ProgID="Equation.3"/></w:object></w:r></w:p>
  </w:body>
</w:document>`;

    const fakePng = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const docxBuffer = buildMinimalDocxBuffer(docXml, [
      { name: "word/media/image1.png", content: fakePng },
    ]);

    const parsed = await parseDocxBuffer(docxBuffer);
    expect(parsed.hasOleFormulas).toBe(true);
    expect(parsed.embeddedFormulaImages).toHaveLength(1);
    expect(parsed.embeddedFormulaImages[0].filename).toBe("image1.png");
    expect(parsed.embeddedFormulaImages[0].mimeType).toBe("image/png");
  });
});
