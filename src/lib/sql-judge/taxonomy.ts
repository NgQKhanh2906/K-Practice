import type { SqlTaxonomyTag } from "@/lib/db/schema";

export interface SqlTaxonomyEntry {
  id: SqlTaxonomyTag;
  code: string;
  name: string;
  description: string;
  badgeStyleLight: { color: string; backgroundColor: string };
  badgeStyleDark: { color: string; backgroundColor: string };
}

export const SQL_TAXONOMY_LIST: ReadonlyArray<{
  id: SqlTaxonomyTag;
  code: string;
  name: string;
  description: string;
  badgeStyleLight: { color: string; backgroundColor: string };
  badgeStyleDark: { color: string; backgroundColor: string };
}> = [
  {
    id: "01_modification",
    code: "01",
    name: "Thao tác DML/DDL",
    description:
      "INSERT, UPDATE, DELETE, CREATE TABLE, ALTER TABLE, Constraints",
    badgeStyleLight: { color: "#9A3412", backgroundColor: "#FFEDD5" },
    badgeStyleDark: { color: "#FDBA74", backgroundColor: "#431407" },
  },
  {
    id: "02_aggregation",
    code: "02",
    name: "Hàm tổng hợp",
    description: "GROUP BY, COUNT, SUM, AVG, MIN, MAX",
    badgeStyleLight: { color: "#1E40AF", backgroundColor: "#DBEAFE" },
    badgeStyleDark: { color: "#93C5FD", backgroundColor: "#172554" },
  },
  {
    id: "03_grouping_having",
    code: "03",
    name: "Nhóm & Lọc nhóm",
    description: "GROUP BY + HAVING, Top-N mỗi nhóm, Window Functions",
    badgeStyleLight: { color: "#3730A3", backgroundColor: "#E0E7FF" },
    badgeStyleDark: { color: "#A5B4FC", backgroundColor: "#1E1B4B" },
  },
  {
    id: "04_pivoting",
    code: "04",
    name: "Biến đổi hàng-cột",
    description: "CASE WHEN trong SELECT, conditional aggregation",
    badgeStyleLight: { color: "#6B21A8", backgroundColor: "#F3E8FF" },
    badgeStyleDark: { color: "#D8B4FE", backgroundColor: "#3B0764" },
  },
  {
    id: "05_set_operations",
    code: "05",
    name: "Phép toán tập hợp",
    description: "UNION, UNION ALL, INTERSECT, EXCEPT",
    badgeStyleLight: { color: "#0F766E", backgroundColor: "#CCFBF1" },
    badgeStyleDark: { color: "#5EEAD4", backgroundColor: "#042F2E" },
  },
  {
    id: "06_relational_division",
    code: "06",
    name: "Phép chia quan hệ",
    description: "NOT EXISTS kép, ALL",
    badgeStyleLight: { color: "#9F1239", backgroundColor: "#FFE4E6" },
    badgeStyleDark: { color: "#FDA4AF", backgroundColor: "#4C0519" },
  },
  {
    id: "07_complex_join",
    code: "07",
    name: "Kết nối phức tạp",
    description: "SELF JOIN, Range Join, Correlated Subqueries",
    badgeStyleLight: { color: "#92400E", backgroundColor: "#FEF3C7" },
    badgeStyleDark: { color: "#FCD34D", backgroundColor: "#451A03" },
  },
  {
    id: "08_filtering",
    code: "08",
    name: "Lọc & Xử lý chuỗi/thời gian",
    description: "DATE_FORMAT, DATEDIFF, LIKE, REGEXP, BETWEEN",
    badgeStyleLight: { color: "#075985", backgroundColor: "#E0F2FE" },
    badgeStyleDark: { color: "#7DD3FC", backgroundColor: "#082F49" },
  },
  {
    id: "09_retrieval",
    code: "09",
    name: "Truy vấn cơ bản",
    description: "SELECT, INNER/LEFT JOIN đơn giản, WHERE, ORDER BY",
    badgeStyleLight: { color: "#166534", backgroundColor: "#DCFCE7" },
    badgeStyleDark: { color: "#86EFAC", backgroundColor: "#052E16" },
  },
  {
    id: "10_complex",
    code: "10",
    name: "Tổng hợp đa kỹ thuật",
    description: "CTE WITH, Window Functions kết hợp Subquery lồng nhau",
    badgeStyleLight: { color: "#334155", backgroundColor: "#E2E8F0" },
    badgeStyleDark: { color: "#CBD5E1", backgroundColor: "#1E293B" },
  },
] as const;

export const SQL_TAXONOMY_MAP: Record<
  SqlTaxonomyTag,
  (typeof SQL_TAXONOMY_LIST)[number]
> = SQL_TAXONOMY_LIST.reduce(
  (acc, item) => {
    acc[item.id] = item;
    return acc;
  },
  {} as Record<SqlTaxonomyTag, (typeof SQL_TAXONOMY_LIST)[number]>
);
