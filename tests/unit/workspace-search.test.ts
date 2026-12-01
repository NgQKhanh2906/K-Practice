import { describe, expect, it } from "vitest";
import {
  normalizeSearchText,
  rankSearchResults,
  searchQuerySchema,
  type WorkspaceSearchCandidate,
} from "@/lib/search/workspace-search";

const SAMPLE_CANDIDATES: WorkspaceSearchCandidate[] = [
  {
    id: "subj_csdl",
    kind: "subject",
    title: "Cơ sở dữ liệu",
    subtitle: "Mã HP: INT1313 · Ngày thi 2026-12-11",
    href: "/subjects",
    badge: "Môn học",
    subject_name: "Cơ sở dữ liệu",
    searchable_extra: "INT1313",
  },
  {
    id: "doc_csdl",
    kind: "document",
    title: "Cơ sở dữ liệu nâng cao PTIT",
    subtitle: "PDF · 60/60 trang (completed)",
    href: "/ingest",
    badge: "Tài liệu",
    subject_name: "Cơ sở dữ liệu",
  },
  {
    id: "item_essay_acid",
    kind: "essay",
    title: "Phân tích 4 tính chất ACID trong Cơ sở dữ liệu",
    subtitle: "Giao dịch & ACID",
    href: "/essay",
    badge: "Tự luận",
    subject_name: "Cơ sở dữ liệu",
  },
  {
    id: "item_sql_div",
    kind: "sql",
    title: "SQL-DEMO-006: Tìm sinh viên học tất cả các môn",
    subtitle: "Phép chia quan hệ · Phép chia quan hệ",
    href: "/sql-lab/item_sql_div",
    badge: "06_relational_division",
    subject_name: "Cơ sở dữ liệu",
    searchable_extra: "NOT EXISTS relational division",
  },
  {
    id: "item_mcq_mmt",
    kind: "mcq",
    title: "Chia mạng con IPv4 mặt nạ /27",
    subtitle: "Mạng máy tính",
    href: "/quiz",
    badge: "Trắc nghiệm",
    subject_name: "Mạng máy tính",
  },
];

describe("search/workspace-search - Vietnamese normalization & ranking", () => {
  it("normalizes Vietnamese diacritics, đ/Đ, and casing consistently", () => {
    expect(normalizeSearchText("Cơ Sở Dữ Liệu PTIT")).toBe(
      "co so du lieu ptit"
    );
    expect(normalizeSearchText("Định tuyến OSPF & Đường đi Euler")).toBe(
      "dinh tuyen ospf & duong di euler"
    );
  });

  it("prioritizes exact match -> prefix match -> substring match without diacritics", () => {
    const results = rankSearchResults("co so du lieu", SAMPLE_CANDIDATES, 20);

    expect(results.map((r) => r.id)).toEqual([
      "subj_csdl", // exact title match (diacritic-folded)
      "doc_csdl", // prefix title match
      "item_essay_acid", // substring match in title
      "item_sql_div", // secondary match in subject_name
    ]);

    // Verify clean output shape without internal searchable_extra
    expect(results[0]).toEqual({
      id: "subj_csdl",
      kind: "subject",
      title: "Cơ sở dữ liệu",
      subtitle: "Mã HP: INT1313 · Ngày thi 2026-12-11",
      href: "/subjects",
      badge: "Môn học",
      subject_name: "Cơ sở dữ liệu",
    });
  });

  it("ranks accented exact matches higher and supports substring/extra metadata lookup", () => {
    const acidResults = rankSearchResults("ACID", SAMPLE_CANDIDATES, 10);
    expect(acidResults).toHaveLength(1);
    expect(acidResults[0].id).toBe("item_essay_acid");

    const codeResults = rankSearchResults("int1313", SAMPLE_CANDIDATES, 10);
    expect(codeResults).toHaveLength(1);
    expect(codeResults[0].id).toBe("subj_csdl");

    const sqlExtraResults = rankSearchResults(
      "NOT EXISTS",
      SAMPLE_CANDIDATES,
      10
    );
    expect(sqlExtraResults).toHaveLength(1);
    expect(sqlExtraResults[0].id).toBe("item_sql_div");
  });

  it("handles multi-token queries, limit truncation, and empty/unmatched queries", () => {
    const multiToken = rankSearchResults(
      "mang con ipv4",
      SAMPLE_CANDIDATES,
      10
    );
    expect(multiToken.map((r) => r.id)).toEqual(["item_mcq_mmt"]);

    const limited = rankSearchResults("co so du lieu", SAMPLE_CANDIDATES, 2);
    expect(limited).toHaveLength(2);
    expect(limited.map((r) => r.id)).toEqual(["subj_csdl", "doc_csdl"]);

    expect(rankSearchResults("   ", SAMPLE_CANDIDATES, 10)).toEqual([]);
    expect(rankSearchResults("blockchain", SAMPLE_CANDIDATES, 10)).toEqual([]);
  });

  it("validates searchQuerySchema defaults and type filtering", () => {
    const defaults = searchQuerySchema.parse({});
    expect(defaults).toEqual({ q: "", type: "all", limit: 20 });

    const validSql = searchQuerySchema.parse({
      q: "division",
      type: "sql",
      limit: "10",
    });
    expect(validSql).toEqual({ q: "division", type: "sql", limit: 10 });

    expect(() =>
      searchQuerySchema.parse({ q: "test", type: "invalid_kind" })
    ).toThrow();
  });
});
