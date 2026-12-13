import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import zlib from "node:zlib";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { env } from "@/lib/env";
import {
  parseDocxBuffer,
  type DocxConverterAdapter,
} from "@/lib/parsers/docx-parser";
import {
  computeContentHash,
  readStoredFileBytes,
  storeUploadedFile,
} from "@/lib/storage";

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

function buildZipBuffer(
  files: Array<{
    name: string;
    content: Buffer | string;
    compressionMethod?: 0 | 8;
  }>
): Buffer {
  const localChunks: Buffer[] = [];
  const centralChunks: Buffer[] = [];
  let offset = 0;

  for (const file of files) {
    const nameBuf = Buffer.from(file.name, "utf8");
    const rawBuf = Buffer.isBuffer(file.content)
      ? file.content
      : Buffer.from(file.content, "utf8");
    const method = file.compressionMethod ?? 0;
    const payloadBuf = method === 8 ? zlib.deflateRawSync(rawBuf) : rawBuf;
    const crc = crc32(rawBuf);

    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0);
    localHeader.writeUInt16LE(20, 4);
    localHeader.writeUInt16LE(0, 6);
    localHeader.writeUInt16LE(method, 8);
    localHeader.writeUInt16LE(0, 10);
    localHeader.writeUInt16LE(0, 12);
    localHeader.writeUInt32LE(crc, 14);
    localHeader.writeUInt32LE(payloadBuf.length, 18);
    localHeader.writeUInt32LE(rawBuf.length, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28);

    localChunks.push(localHeader, nameBuf, payloadBuf);

    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014b50, 0);
    centralHeader.writeUInt16LE(20, 4);
    centralHeader.writeUInt16LE(20, 6);
    centralHeader.writeUInt16LE(0, 8);
    centralHeader.writeUInt16LE(method, 10);
    centralHeader.writeUInt16LE(0, 12);
    centralHeader.writeUInt16LE(0, 14);
    centralHeader.writeUInt32LE(crc, 16);
    centralHeader.writeUInt32LE(payloadBuf.length, 20);
    centralHeader.writeUInt32LE(rawBuf.length, 24);
    centralHeader.writeUInt16LE(nameBuf.length, 28);
    centralHeader.writeUInt16LE(0, 30);
    centralHeader.writeUInt16LE(0, 32);
    centralHeader.writeUInt16LE(0, 34);
    centralHeader.writeUInt16LE(0, 36);
    centralHeader.writeUInt32LE(0, 38);
    centralHeader.writeUInt32LE(offset, 42);

    centralChunks.push(centralHeader, nameBuf);
    offset += localHeader.length + nameBuf.length + payloadBuf.length;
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

describe("storage security - path traversal & supabase key validation", () => {
  let tempBaseDir = "";
  let storageRoot = "";
  let evilSiblingDir = "";
  const originalStorageDir = process.env.KPRACTICE_STORAGE_DIR;
  const originalSupabaseUrl = env.SUPABASE_URL;
  const originalSupabaseKey = env.SUPABASE_SERVICE_ROLE_KEY;

  beforeEach(async () => {
    tempBaseDir = await fs.mkdtemp(path.join(os.tmpdir(), "kpractice-sec-"));
    storageRoot = path.join(tempBaseDir, "kpractice-storage");
    evilSiblingDir = path.join(tempBaseDir, "kpractice-storage-evil");
    await fs.mkdir(storageRoot, { recursive: true });
    await fs.mkdir(evilSiblingDir, { recursive: true });
    await fs.writeFile(
      path.join(evilSiblingDir, "secret.txt"),
      "TOP_SECRET_DATA",
      "utf8"
    );

    process.env.KPRACTICE_STORAGE_DIR = storageRoot;
    (env as { SUPABASE_URL: string }).SUPABASE_URL = "";
    (env as { SUPABASE_SERVICE_ROLE_KEY: string }).SUPABASE_SERVICE_ROLE_KEY = "";
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    if (originalStorageDir === undefined) {
      delete process.env.KPRACTICE_STORAGE_DIR;
    } else {
      process.env.KPRACTICE_STORAGE_DIR = originalStorageDir;
    }
    (env as { SUPABASE_URL: string }).SUPABASE_URL = originalSupabaseUrl;
    (env as { SUPABASE_SERVICE_ROLE_KEY: string }).SUPABASE_SERVICE_ROLE_KEY =
      originalSupabaseKey;

    if (tempBaseDir) {
      await fs.rm(tempBaseDir, { recursive: true, force: true });
    }
  });

  it("rejects prefix-bypass and parent traversal local:// paths", async () => {
    const prefixBypass = await readStoredFileBytes(
      "local://../kpractice-storage-evil/secret.txt"
    );
    expect(prefixBypass).toBeNull();

    const dotDotTraversal = await readStoredFileBytes(
      "local://../../etc/passwd"
    );
    expect(dotDotTraversal).toBeNull();

    const emptyRelative = await readStoredFileBytes("local://");
    expect(emptyRelative).toBeNull();
  });

  it("rejects invalid, traversal, and query-smuggled supabase:// keys without calling fetch", async () => {
    (env as { SUPABASE_URL: string }).SUPABASE_URL =
      "https://example.supabase.co";
    (env as { SUPABASE_SERVICE_ROLE_KEY: string }).SUPABASE_SERVICE_ROLE_KEY =
      "service-role-secret";

    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(new Response(Buffer.from("ok"), { status: 200 }));

    const invalidKeys = [
      "supabase://kpractice-uploads/../other-bucket/secret.pdf",
      "supabase://other-bucket/user1/file.pdf",
      "supabase://kpractice-uploads/user1/file.pdf?download=1",
      "supabase://kpractice-uploads/user1/file.pdf#fragment",
      "supabase://kpractice-uploads/user1/..hidden.pdf",
      "supabase://kpractice-uploads/user1/nested/file.pdf",
      "supabase://kpractice-uploads/user1/noext",
      "supabase://",
    ];

    for (const badKey of invalidKeys) {
      const result = await readStoredFileBytes(badKey);
      expect(result).toBeNull();
    }
    expect(fetchSpy).not.toHaveBeenCalled();

    const validBytes = await readStoredFileBytes(
      "supabase://kpractice-uploads/user_1/abc123def456.pdf"
    );
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(validBytes?.toString("utf8")).toBe("ok");
  });

  it("completes normal storeUploadedFile and readStoredFileBytes roundtrip in temp dir", async () => {
    const payload = Buffer.from("Noi dung de thi thu K-Practice 2026", "utf8");
    const contentHash = computeContentHash(payload);

    const stored = await storeUploadedFile({
      userId: "user-roundtrip-1",
      filename: "de-thi.pdf",
      mimeType: "application/pdf",
      data: payload,
      contentHash,
      sourceType: "pdf",
    });

    expect(stored.storageKey).toBe(
      `local://user-roundtrip-1/${contentHash}.pdf`
    );
    const readBack = await readStoredFileBytes(stored.storageKey);
    expect(readBack).not.toBeNull();
    expect(readBack?.equals(payload)).toBe(true);
  });
});

describe("docx-parser security - ZIP bomb and malformed central directory protection", () => {
  const stubConverter: DocxConverterAdapter = {
    async convertDocx() {
      return {
        markdown: "# Tai lieu kiem thu\n\nNoi dung hop le.",
        title: "Tai lieu kiem thu",
      };
    },
  };

  it("safely handles a Deflate ZIP bomb in word/document.xml exceeding maxOutputLength", async () => {
    // 11 MB of repetitive XML compresses via Deflate to a few KB, exceeding 10 MB limit
    const bombXml = Buffer.concat([
      Buffer.from("<w:document>", "utf8"),
      Buffer.alloc(11 * 1024 * 1024, 0x20),
      Buffer.from("</w:document>", "utf8"),
    ]);

    const docxBomb = buildZipBuffer([
      {
        name: "word/document.xml",
        content: bombXml,
        compressionMethod: 8,
      },
    ]);

    const parsed = await parseDocxBuffer(docxBomb, {
      filename: "bomb-doc.docx",
      converter: stubConverter,
    });

    expect(parsed.markdown).toContain("Tai lieu kiem thu");
    expect(parsed.hasOmmlMath).toBe(false);
    expect(parsed.hasOleFormulas).toBe(false);
    expect(parsed.embeddedFormulaImages).toEqual([]);
  });

  it("safely skips oversized Deflate media bomb while extracting valid media when OLE is present", async () => {
    const validDocXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:o="urn:schemas-microsoft-com:office:office">
  <w:body><w:p><w:r><w:object><o:OLEObject Type="Embed" ProgID="Equation.3"/></w:object></w:r></w:p></w:body>
</w:document>`;

    // 3 MB media bomb exceeds 2 MB per-media limit
    const mediaBomb = Buffer.alloc(3 * 1024 * 1024, 0x00);
    const smallValidPng = Buffer.from([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
    ]);

    const docxBuffer = buildZipBuffer([
      { name: "word/document.xml", content: validDocXml, compressionMethod: 8 },
      { name: "word/media/bomb.png", content: mediaBomb, compressionMethod: 8 },
      { name: "word/media/valid.png", content: smallValidPng, compressionMethod: 8 },
    ]);

    const parsed = await parseDocxBuffer(docxBuffer, {
      converter: stubConverter,
    });

    expect(parsed.hasOleFormulas).toBe(true);
    expect(parsed.embeddedFormulaImages).toHaveLength(1);
    expect(parsed.embeddedFormulaImages[0].filename).toBe("valid.png");
    expect(parsed.embeddedFormulaImages[0].base64).toBe(
      smallValidPng.toString("base64")
    );
  });

  it("tracks word/embeddings/ existence without inflating oversized embedding binary payloads", async () => {
    const validDocXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body><w:p><w:r><w:t>Simple text</w:t></w:r></w:p></w:body>
</w:document>`;
    const hugeEmbedding = Buffer.alloc(12 * 1024 * 1024, 0x41);

    const docxBuffer = buildZipBuffer([
      { name: "word/document.xml", content: validDocXml, compressionMethod: 8 },
      {
        name: "word/embeddings/oleObject1.bin",
        content: hugeEmbedding,
        compressionMethod: 8,
      },
    ]);

    const parsed = await parseDocxBuffer(docxBuffer, {
      converter: stubConverter,
    });

    expect(parsed.hasOleFormulas).toBe(true);
    expect(parsed.embeddedFormulaImages).toEqual([]);
  });

  it("handles malformed cdOffset beyond buffer length safely", async () => {
    const validDocXml = `<w:document><w:body></w:body></w:document>`;
    const docxBuffer = buildZipBuffer([
      { name: "word/document.xml", content: validDocXml, compressionMethod: 0 },
    ]);

    // Corrupt EOCD cdOffset (last 22 bytes, offset + 16) to point past buffer.length
    const corrupted = Buffer.from(docxBuffer);
    corrupted.writeUInt32LE(corrupted.length + 1000, corrupted.length - 6);

    const parsed = await parseDocxBuffer(corrupted, {
      converter: stubConverter,
    });
    expect(parsed.hasOmmlMath).toBe(false);
    expect(parsed.hasOleFormulas).toBe(false);
  });
});
