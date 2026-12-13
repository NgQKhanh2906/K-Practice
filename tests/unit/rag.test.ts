import { describe, expect, it } from "vitest";
import {
  chunkMarkdownByHeadings,
  estimateTokenCount,
} from "@/lib/rag/chunker";
import {
  computeKeywordOverlapScore,
  cosineSimilarity,
  isFulltextFallbackError,
  mergeRrf,
  rankHybridCandidates,
  validateFeynmanExplanation,
  verifyChecklistEvidence,
  type HybridCandidate,
} from "@/lib/rag/hybrid-search";

describe("RAG Chunker (chunkMarkdownByHeadings)", () => {
  it("targets 500-800 chars with ~100 char overlap while preserving page_number and heading_path", () => {
    const paragraph =
      "Trong hệ quản trị cơ sở dữ liệu quan hệ, một giao dịch (Transaction) phải đảm bảo bốn tính chất ACID gồm Atomicity, Consistency, Isolation và Durability. Khi có sự cố mất điện hoặc lỗi ràng buộc khóa ngoại xảy ra giữa chừng, hệ thống sử dụng nhật ký redo và undo log để khôi phục trạng thái nhất quán.";
    // Repeat enough paragraphs (~1800 chars) under Chương 4 > Giao dịch & ACID
    const longBody = Array.from({ length: 6 }, (_, i) => `Đoạn ${i + 1}: ${paragraph}`).join("\n\n");

    const markdown = [
      "<!-- PAGE:41 -->",
      "# Chương 4: Giao dịch",
      "Phần mở đầu ngắn về khái niệm giao dịch đồng thời.",
      "<!-- PAGE:42 -->",
      "## Giao dịch & ACID",
      longBody,
      "### Khóa hai pha 2PL",
      "Giao thức khóa hai pha giúp đảm bảo tính khả tuần tự xung đột cho lịch thực thi.",
    ].join("\n\n");

    const chunks = chunkMarkdownByHeadings(markdown, {
      minChars: 500,
      maxChars: 800,
      overlapChars: 100,
    });

    expect(chunks.length).toBeGreaterThanOrEqual(4);

    // First chunk is from page 41 under Chương 4: Giao dịch
    expect(chunks[0].page_number).toBe(41);
    expect(chunks[0].heading_path).toBe("Chương 4: Giao dịch");
    expect(chunks[0].token_count).toBe(estimateTokenCount(chunks[0].content));

    // Chunks from the long section on page 42
    const acidChunks = chunks.filter(
      (c) =>
        c.page_number === 42 &&
        c.heading_path === "Chương 4: Giao dịch > Giao dịch & ACID"
    );
    expect(acidChunks.length).toBeGreaterThanOrEqual(2);

    // Intermediate chunks respect 500-800 char range
    for (let i = 0; i < acidChunks.length - 1; i += 1) {
      expect(acidChunks[i].content.length).toBeGreaterThanOrEqual(500);
      expect(acidChunks[i].content.length).toBeLessThanOrEqual(800);

      // Verify genuine overlap between consecutive chunks (~100 chars)
      const tail = acidChunks[i].content.slice(-140);
      const nextHead = acidChunks[i + 1].content.slice(0, 140);
      const sharedWords = nextHead
        .split(/\s+/)
        .filter((w) => w.length >= 3 && tail.includes(w));
      expect(sharedWords.length).toBeGreaterThanOrEqual(5);
    }

    // Last chunk inherits Chương 4 > Giao dịch & ACID > Khóa hai pha 2PL on page 42
    const lastChunk = chunks[chunks.length - 1];
    expect(lastChunk.page_number).toBe(42);
    expect(lastChunk.heading_path).toBe(
      "Chương 4: Giao dịch > Giao dịch & ACID > Khóa hai pha 2PL"
    );
  });
});

describe("Hybrid Search (Cosine Similarity, RRF k=60, Seed Ranking)", () => {
  it("computes cosineSimilarity accurately and handles edge cases", () => {
    expect(cosineSimilarity([1, 0, 0], [1, 0, 0])).toBeCloseTo(1, 6);
    expect(cosineSimilarity([1, 0], [0, 1])).toBeCloseTo(0, 6);
    expect(cosineSimilarity([1, 2, 3], [2, 4, 6])).toBeCloseTo(1, 6);
    expect(cosineSimilarity([], [])).toBe(0);
    expect(cosineSimilarity([1, 2], [1, 2, 3])).toBe(0);
    expect(cosineSimilarity([0, 0], [1, 1])).toBe(0);
  });

  it("merges FTS and Vector rankings with RRF k=60", () => {
    const merged = mergeRrf(
      ["c1", "c2", "c3"],
      ["c2", "c4", "c1"],
      60
    );

    // c1: 1/61 + 1/63; c2: 1/62 + 1/61 -> c2 slightly ahead of c1
    expect(merged[0].id).toBe("c2");
    expect(merged[1].id).toBe("c1");
    expect(merged[0].score).toBeCloseTo(1 / 62 + 1 / 61, 8);
    expect(merged[1].score).toBeCloseTo(1 / 61 + 1 / 63, 8);
  });

  it("ranks chunk_csdl_01 (page 42) #1 for 'tính chất ACID chuyển khoản' in < 50 ms", () => {
    const candidates: HybridCandidate[] = [
      {
        chunk_id: "chunk_mmt_01",
        document_id: "doc_mmt_seed",
        document_title: "Bài giảng Mạng máy tính - Tầng giao vận",
        page_number: 18,
        heading_path: "Chương 3 > Bắt tay 3 bước TCP",
        content:
          "Giao thức TCP thiết lập kết nối tin cậy bằng quy trình bắt tay 3 bước (3-way handshake). Bước 1, Client gửi gói tin cờ SYN=1 kèm số thứ tự khởi tạo seq=x.",
        embedding: [0.1, 0.2, 0.9],
        fts_score: 0,
      },
      {
        chunk_id: "chunk_csdl_01",
        document_id: "doc_csdl_seed",
        document_title: "Giáo trình Cơ sở dữ liệu PTIT",
        page_number: 42,
        heading_path: "Chương 4 > Giao dịch & ACID",
        content:
          "Trong hệ quản trị CSDL, một giao dịch (Transaction) phải đảm bảo 4 tính chất ACID. Atomicity (Tính nguyên tố) đảm bảo mọi thao tác trong giao dịch hoặc thành công toàn bộ hoặc hủy bỏ (Rollback) toàn bộ. Consistency (Tính nhất quán) đảm bảo giao dịch đưa CSDL từ trạng thái hợp lệ này sang trạng thái hợp lệ khác tuân thủ mọi ràng buộc toàn vẹn. Isolation (Tính cô lập) đảm bảo các giao dịch thực thi đồng thời không làm sai lệch trạng thái trung gian của nhau. Durability (Tính bền vững) đảm bảo kết quả sau khi Commit được lưu vĩnh viễn ngay cả khi mất điện.",
        embedding: [0.95, 0.25, 0.05],
        fts_score: 2.4,
      },
      {
        chunk_id: "chunk_csdl_02",
        document_id: "doc_csdl_seed",
        document_title: "Giáo trình Cơ sở dữ liệu PTIT",
        page_number: 55,
        heading_path: "Chương 5 > Chuẩn hóa BCNF",
        content:
          "Dạng chuẩn BCNF yêu cầu với mọi phụ thuộc hàm không tầm thường X -> Y thì X phải là siêu khóa của quan hệ.",
        embedding: [0.3, 0.7, 0.1],
        fts_score: 0,
      },
    ];

    const start = performance.now();
    const ranked = rankHybridCandidates(
      candidates,
      "tính chất ACID chuyển khoản",
      [0.98, 0.2, 0.0],
      6
    );
    const elapsedMs = performance.now() - start;

    expect(elapsedMs).toBeLessThan(50);
    expect(ranked.length).toBeGreaterThanOrEqual(1);
    expect(ranked[0].chunk_id).toBe("chunk_csdl_01");
    expect(ranked[0].page_number).toBe(42);
    expect(
      computeKeywordOverlapScore(
        "tính chất ACID chuyển khoản",
        candidates[1].content
      )
    ).toBeGreaterThan(0.4);
  });
});

describe("Essay Evidence Grounding & Feynman Gate Validation", () => {
  it("verifyChecklistEvidence keeps verified quotes as full and downgrades fabricated quotes from full to partial", () => {
    const checklist = [
      {
        id: "chk_1",
        key_concept: "Atomicity: thực hiện trọn vẹn hoặc Rollback toàn bộ.",
        point_weight: 0.5,
        source_chunk_id: "chunk_csdl_01",
        source_page: 42,
      },
      {
        id: "chk_2",
        key_concept: "Durability: lưu bền sau khi Commit.",
        point_weight: 0.5,
        source_chunk_id: "chunk_csdl_01",
        source_page: 42,
      },
    ];

    const studentAnswer =
      "Atomicity là thực hiện trọn vẹn toàn bộ giao dịch hoặc rollback lại nếu lỗi xảy ra.";

    const rawResults = [
      {
        checklist_id: "chk_1",
        status: "full" as const,
        student_quote:
          "Atomicity   là thực hiện trọn vẹn toàn bộ giao dịch hoặc rollback lại",
        comment: "Chính xác.",
      },
      {
        checklist_id: "chk_2",
        status: "full" as const,
        student_quote:
          "Durability đảm bảo ghi dữ liệu vào redo log vĩnh viễn trên ổ cứng",
        comment: "AI bịa trích dẫn không có trong bài làm.",
      },
    ];

    const verified = verifyChecklistEvidence(
      studentAnswer,
      checklist,
      rawResults
    );

    expect(verified[0].status).toBe("full");
    expect(verified[0].evidence_verified).toBe(true);
    expect(verified[1].status).toBe("partial");
    expect(verified[1].evidence_verified).toBe(false);
    expect(verified[1].student_quote).toBe("");
  });

  it("validateFeynmanExplanation requires >= 40 chars and >= 2 sentences", () => {
    expect(validateFeynmanExplanation("Quá ngắn. Chưa đủ.").valid).toBe(false);

    // >= 40 chars but only 1 sentence
    expect(
      validateFeynmanExplanation(
        "Lần trước mình hiểu sai khái niệm giao dịch ACID trong cơ sở dữ liệu quan hệ"
      ).valid
    ).toBe(false);

    // >= 40 chars and 2 sentences
    const validResult = validateFeynmanExplanation(
      "Lần trước mình nhầm Consistency với Isolation khi làm bài chuyển khoản. Thực ra Consistency giữ ràng buộc toàn vẹn còn Isolation cô lập các giao dịch đồng thời."
    );
    expect(validResult.valid).toBe(true);
    expect(validResult.sentenceCount).toBe(2);
  });
});

describe("RAG FULLTEXT Error Classification (isFulltextFallbackError)", () => {
  it("returns true for missing/unsupported FULLTEXT errors and nested causes", () => {
    expect(isFulltextFallbackError({ errno: 1191 })).toBe(true);
    expect(isFulltextFallbackError({ errno: 1064 })).toBe(true);
    expect(
      isFulltextFallbackError({
        message: "DrizzleQueryError",
        cause: { errno: 1191, message: "Can't find FULLTEXT index matching the column list" },
      })
    ).toBe(true);
    expect(
      isFulltextFallbackError(new Error("TiDB does not support FULLTEXT index here"))
    ).toBe(true);
    expect(
      isFulltextFallbackError(new Error("Function not supported in this mode"))
    ).toBe(true);
    expect(
      isFulltextFallbackError(new Error("syntax error near '@test'"))
    ).toBe(true);
    expect(
      isFulltextFallbackError(new Error("Cannot find FULLTEXT index matching column list"))
    ).toBe(true);
  });

  it("returns false for real DB connection, timeout, or unrelated errors", () => {
    expect(
      isFulltextFallbackError(
        Object.assign(new Error("connect ECONNREFUSED 127.0.0.1:3306"), {
          code: "ECONNREFUSED",
          errno: -4078,
        })
      )
    ).toBe(false);
    expect(
      isFulltextFallbackError({
        message: "Query execution was interrupted",
        cause: { code: "ETIMEDOUT", errno: 2002 },
      })
    ).toBe(false);
    expect(isFulltextFallbackError(null)).toBe(false);
    expect(isFulltextFallbackError(undefined)).toBe(false);
  });
});
