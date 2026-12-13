import { generateObject } from "ai";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { AppError, handleApiError, ok } from "@/lib/api-response";
import {
  getGeminiModels,
  resolveGeminiKeyChain,
  runWithGeminiRotation,
} from "@/lib/ai/key-manager";
import { buildSocraticHintSystemPrompt } from "@/lib/ai/prompts";
import { socraticHintSchema } from "@/lib/ai/schemas";
import { requireSession } from "@/lib/auth/session";
import { ensureSharedCatalogReady } from "@/lib/catalog/bootstrap";
import { visibleStudyItemsWhere } from "@/lib/catalog/shared-catalog";
import { appDb } from "@/lib/db";
import {
  fsrsCards,
  studyItems,
  users,
  type SqlContent,
  type SqlTaxonomyTag,
} from "@/lib/db/schema";
import { isFeynmanLockActive, isLeechCard } from "@/lib/fsrs/fsrs-engine";
import { enforceUserRateLimit } from "@/lib/server/rate-limit";

const hintRequestSchema = z.object({
  study_item_id: z.string().trim().min(1, "Thiếu mã bài tập study_item_id."),
  current_sql: z.string().optional().default(""),
  hint_level: z.union([z.literal(1), z.literal(2), z.literal(3)]),
});

interface ParsedTableSummary {
  name: string;
  columns: string[];
  foreignKeys: string[];
}

function isPlaceholderApiKey(key: string): boolean {
  const trimmed = key.trim();
  if (!trimmed) return true;
  if (/^your_/i.test(trimmed)) return true;
  if (trimmed.includes("replace_with")) return true;
  return false;
}

function summarizeSchemaFromDdl(
  setupDdlSql: string,
  targetTables: string[]
): { summaryText: string; tables: ParsedTableSummary[] } {
  const tables: ParsedTableSummary[] = [];
  const createRegex = /CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?`?([a-zA-Z0-9_]+)`?\s*\(/gi;

  let match: RegExpExecArray | null;
  while ((match = createRegex.exec(setupDdlSql)) !== null) {
    const tableName = match[1];
    const openParenIdx = match.index + match[0].length - 1;
    let depth = 0;
    let closeParenIdx = -1;

    for (let i = openParenIdx; i < setupDdlSql.length; i += 1) {
      const ch = setupDdlSql[i];
      if (ch === "(") depth += 1;
      else if (ch === ")") {
        depth -= 1;
        if (depth === 0) {
          closeParenIdx = i;
          break;
        }
      }
    }

    if (closeParenIdx === -1) continue;
    const body = setupDdlSql.slice(openParenIdx + 1, closeParenIdx);
    const cols: string[] = [];
    const fks: string[] = [];

    // Split top-level comma items inside CREATE TABLE (...)
    const items: string[] = [];
    let current = "";
    let innerDepth = 0;
    for (let i = 0; i < body.length; i += 1) {
      const ch = body[i];
      if (ch === "(") innerDepth += 1;
      else if (ch === ")") innerDepth = Math.max(0, innerDepth - 1);
      if (ch === "," && innerDepth === 0) {
        if (current.trim()) items.push(current.trim());
        current = "";
      } else {
        current += ch;
      }
    }
    if (current.trim()) items.push(current.trim());

    for (const item of items) {
      const fkMatch = item.match(
        /FOREIGN\s+KEY\s*\(`?([a-zA-Z0-9_]+)`?\)\s*REFERENCES\s+`?([a-zA-Z0-9_]+)`?\s*\(`?([a-zA-Z0-9_]+)`?\)/i
      );
      if (fkMatch) {
        fks.push(`${tableName}.${fkMatch[1]} -> ${fkMatch[2]}.${fkMatch[3]}`);
        continue;
      }

      if (/^(PRIMARY\s+KEY|UNIQUE|KEY|INDEX|CONSTRAINT|CHECK)\b/i.test(item)) {
        continue;
      }

      const colMatch = item.match(/^`?([a-zA-Z0-9_]+)`?\s+([a-zA-Z0-9_]+(?:\([^)]*\))?)/i);
      if (colMatch) {
        cols.push(`${colMatch[1]} (${colMatch[2]})`);
        const inlineFk = item.match(
          /REFERENCES\s+`?([a-zA-Z0-9_]+)`?\s*\(`?([a-zA-Z0-9_]+)`?\)/i
        );
        if (inlineFk) {
          fks.push(`${tableName}.${colMatch[1]} -> ${inlineFk[1]}.${inlineFk[2]}`);
        }
      }
    }

    tables.push({ name: tableName, columns: cols, foreignKeys: fks });
  }

  if (tables.length === 0 && targetTables.length > 0) {
    for (const tbl of targetTables) {
      tables.push({ name: tbl, columns: [], foreignKeys: [] });
    }
  }

  const summaryText =
    tables.length > 0
      ? tables
          .map((t) => {
            const colsStr = t.columns.length > 0 ? t.columns.join(", ") : "(tạo bảng mới)";
            const fkStr = t.foreignKeys.length > 0 ? ` | FK: ${t.foreignKeys.join("; ")}` : "";
            return `- Bảng \`${t.name}\`: ${colsStr}${fkStr}`;
          })
          .join("\n")
      : "Chưa có lược đồ bảng khởi tạo (bài DDL tạo bảng từ đầu).";

  return { summaryText, tables };
}

function getTaxonomyTechniqueGuidance(
  taxonomyTag: SqlTaxonomyTag | null,
  gradingMode: SqlContent["grading_mode"]
): string {
  if (gradingMode === "ddl") {
    return "Kiểm tra kỹ kiểu dữ liệu, ràng buộc `PRIMARY KEY`, `NOT NULL`, `UNIQUE`, `FOREIGN KEY ... REFERENCES ...` và biểu thức `CHECK (...)` theo đúng tên cột đề yêu cầu.";
  }

  if (gradingMode === "dml") {
    return "Kiểm tra kỹ điều kiện `WHERE` (phân biệt `AND` với `OR` và các phép so sánh `<`, `<=`, `=`) để tránh cập nhật hoặc xóa nhầm những bản ghi không thỏa điều kiện.";
  }

  switch (taxonomyTag) {
    case "02_aggregation":
    case "03_grouping_having":
      return "Chú ý: nếu đề yêu cầu giữ cả bản ghi không có dữ liệu liên kết, hãy cân nhắc `LEFT JOIN` thay vì `INNER JOIN`; bọc `COALESCE(..., 0)` cho giá trị `NULL`; đặt điều kiện lọc bản ghi trước khi gom nhóm trong `WHERE` (hoặc trong `CASE WHEN` bên trong `SUM/COUNT`), và chỉ dùng `HAVING` để lọc trên kết quả hàm tổng hợp. Đừng quên liệt kê đủ cột không tổng hợp vào `GROUP BY`.";
    case "04_pivoting":
      return "Sử dụng biểu thức điều kiện `CASE WHEN ... THEN ... ELSE ... END` lồng bên trong `SUM(...)` hoặc `COUNT(...)` để biến đổi các trạng thái/nhãn thành nhiều cột tổng hợp trong một lần quét.";
    case "05_set_operations":
      return "Kiểm tra số lượng cột và tương thích kiểu dữ liệu giữa các nhánh truy vấn trước khi ghép bằng `UNION` (loại trùng) hoặc `UNION ALL` (giữ trùng).";
    case "06_relational_division":
      return "Với phép chia quan hệ ('tất cả / mọi'), có thể dùng mẫu `NOT EXISTS` kép hoặc gom nhóm `GROUP BY ... HAVING COUNT(DISTINCT ...) = (SELECT COUNT(*) ...)` và kiểm tra trường hợp tập rỗng.";
    case "07_complex_join":
      return "Đặt bí danh (alias) rõ ràng khi tự nối bảng (`SELF JOIN`), kiểm tra điều kiện tránh ghép cặp trùng lặp (`a.id < b.id` hoặc `a.id <> b.id`) và tương quan truy vấn con (`Correlated Subquery`).";
    case "08_filtering":
      return "Kiểm tra kỹ điều kiện lọc chuỗi (`LIKE`, `REGEXP`), xử lý giá trị `NULL` (`IS NULL` / `IS NOT NULL`), và các hàm ngày tháng MySQL 8.0 (`DATE_FORMAT`, `DATEDIFF`, `YEAR`).";
    case "10_complex":
      return "Chia bài toán thành từng bước nhỏ bằng CTE `WITH ... AS (...)`, kết hợp Window Function (`ROW_NUMBER()`, `RANK()`, `DENSE_RANK()`, `SUM() OVER (...)`) trước khi lọc kết quả cuối cùng.";
    default:
      return "Kiểm tra các cột đầu ra cần chọn trong `SELECT`, điều kiện nối bảng ở `ON`, điều kiện lọc ở `WHERE` và loại bỏ trùng lặp nếu cần (`DISTINCT`).";
  }
}

function buildDeterministicSocraticHint(params: {
  hintLevel: 1 | 2 | 3;
  sqlContent: SqlContent;
  taxonomyTag: SqlTaxonomyTag | null;
  currentSql: string;
  tables: ParsedTableSummary[];
}): string {
  const { hintLevel, sqlContent, taxonomyTag, currentSql, tables } = params;
  const tableNames =
    tables.length > 0
      ? tables.map((t) => `\`${t.name}\``).join(", ")
      : sqlContent.target_tables.map((t) => `\`${t}\``).join(", ");
  const allFks = tables.flatMap((t) => t.foreignKeys);

  if (hintLevel === 1) {
    if (sqlContent.grading_mode === "ddl") {
      return [
        "**Nấc 1 — Xác định bảng & cấu trúc thực thể:**",
        `- Các bảng cần định nghĩa trong bài này: ${tableNames || "theo mô tả đề bài"}.`,
        "- Hãy liệt kê trước từng bảng, xác định cột nào là khóa chính (`PRIMARY KEY`), cột nào bắt buộc có dữ liệu (`NOT NULL`), cột nào là duy nhất (`UNIQUE`) và cột nào tham chiếu sang bảng khác (`FOREIGN KEY`).",
      ].join("\n");
    }

    const fkLine =
      allFks.length > 0
        ? `- Quan hệ khóa ngoại hiện có: ${allFks.map((fk) => `\`${fk}\``).join("; ")}. Đây chính là cặp cột dùng để ghép bảng ở mệnh đề \`ON\`.`
        : "- Kiểm tra các cột cùng tên hoặc khóa chính giữa các bảng để xác định khóa nối.";

    return [
      "**Nấc 1 — Xác định bảng & khóa nối:**",
      `- Các bảng cần làm việc: ${tableNames || "xem lại trong Schema Explorer"}.`,
      fkLine,
      sqlContent.grading_mode === "dml"
        ? "- Đây là bài thao tác dữ liệu (`DML`), bạn cần xác định đúng bảng đích cần thay đổi và các cột điều kiện."
        : "- Xác định trước bảng gốc cần giữ đủ bản ghi (nếu có) trước khi nối sang bảng chi tiết.",
    ].join("\n");
  }

  if (hintLevel === 2) {
    const technique = getTaxonomyTechniqueGuidance(taxonomyTag, sqlContent.grading_mode);
    const notes: string[] = [
      "**Nấc 2 — Kỹ thuật xử lý & Trường hợp biên:**",
      `- ${technique}`,
    ];

    if (sqlContent.check_order) {
      notes.push(
        "- Bài này kiểm tra thứ tự dòng đầu ra (`check_order = true`): đừng quên viết đầy đủ mệnh đề `ORDER BY` kèm tiêu chí phụ (tie-breaker) nếu đề bài yêu cầu."
      );
    }

    const upperCurrent = currentSql.toUpperCase();
    if (
      sqlContent.grading_mode === "dql" &&
      upperCurrent.includes("INNER JOIN") &&
      (taxonomyTag === "02_aggregation" || taxonomyTag === "03_grouping_having")
    ) {
      notes.push(
        "- Quan sát truy vấn hiện tại của bạn: bạn đang dùng `INNER JOIN`, điều này sẽ làm mất những bản ghi ở bảng bên trái không có dữ liệu khớp ở bảng bên phải."
      );
    }

    return notes.join("\n");
  }

  // Level 3: SQL Pseudocode outline (never reveal verbatim reference_sql)
  if (sqlContent.grading_mode === "ddl") {
    return [
      "**Nấc 3 — Dàn ý mã giả DDL:**",
      "```sql",
      "-- Bước 1: Tạo bảng cha trước (bảng được tham chiếu bởi khóa ngoại)",
      "CREATE TABLE <bang_cha> (",
      "  <khoa_chinh> <KIEU_DU_LIEU> PRIMARY KEY,",
      "  <cot_khac> <KIEU_DU_LIEU> NOT NULL UNIQUE",
      ");",
      "",
      "-- Bước 2: Tạo bảng con kèm khóa ngoại và ràng buộc kiểm tra",
      "CREATE TABLE <bang_con> (",
      "  <khoa_chinh> <KIEU_DU_LIEU> PRIMARY KEY,",
      "  <khoa_ngoai> <KIEU_DU_LIEU> NOT NULL,",
      "  ...,",
      "  FOREIGN KEY (<khoa_ngoai>) REFERENCES <bang_cha>(<khoa_chinh>),",
      "  CHECK (<dieu_kien_hop_le>)",
      ");",
      "```",
    ].join("\n");
  }

  if (sqlContent.grading_mode === "dml") {
    return [
      "**Nấc 3 — Dàn ý mã giả DML:**",
      "```sql",
      "-- Bước 1: Chỉ định bảng cần cập nhật / thêm / xóa",
      "UPDATE <ten_bang> -- hoặc INSERT INTO / DELETE FROM",
      "-- Bước 2: Gán giá trị mới cho cột mục tiêu theo biểu thức đề bài",
      "SET <cot_muc_tieu> = <bieu_thuc_moi>",
      "-- Bước 3: Khoanh vùng chính xác các dòng cần tác động",
      "WHERE <dieu_kien_1> AND <dieu_kien_2>;",
      "```",
    ].join("\n");
  }

  return [
    "**Nấc 3 — Dàn ý mã giả DQL từng bước:**",
    "```sql",
    "-- Bước 1: Liệt kê đúng tên cột & bí danh đầu ra theo đề bài",
    "SELECT <cac_cot_dinh_danh>, <COALESCE(HAM_TONG_HOP(CASE WHEN ... END), 0) AS ten_cot>",
    `-- Bước 2: Chọn bảng chính (${tables[0]?.name ?? "bang_chinh"}) và nối sang bảng phụ`,
    "FROM <bang_chinh> <alias_1>",
    "<LEFT|INNER> JOIN <bang_phu> <alias_2> ON <alias_1.khoa> = <alias_2.khoa>",
    "-- Bước 3: Lọc điều kiện bản ghi (nếu không làm rơi dòng LEFT JOIN) và gom nhóm",
    "GROUP BY <cac_cot_khong_tong_hop>",
    "-- Bước 4: Lọc nhóm (HAVING nếu cần) và sắp xếp kết quả",
    "ORDER BY <tieu_chi_1> DESC, <tieu_chi_2> ASC;",
    "```",
  ].join("\n");
}

function containsVerbatimReferenceSql(hintText: string, referenceSql: string): boolean {
  const normalize = (s: string) =>
    s
      .replace(/--.*$/gm, "")
      .replace(/\s+/g, " ")
      .trim()
      .toLowerCase();
  const normRef = normalize(referenceSql);
  if (normRef.length < 15) return false;
  return normalize(hintText).includes(normRef);
}

export async function POST(request: Request) {
  try {
    await ensureSharedCatalogReady();
    const session = await requireSession();
    enforceUserRateLimit(session.user.id, {
      namespace: "ai-sql",
      maxRequests: 20,
      windowMs: 60_000,
    });
    const rawBody: unknown = await request.json();
    const parsed = hintRequestSchema.parse(rawBody);

    const [itemRows, userRows, cardRows] = await Promise.all([
      appDb
        .select()
        .from(studyItems)
        .where(
          and(
            eq(studyItems.id, parsed.study_item_id),
            visibleStudyItemsWhere(session.user.id),
            eq(studyItems.itemType, "sql")
          )
        )
        .limit(1),
      appDb
        .select({
          encryptedGeminiKeys: users.encryptedGeminiKeys,
          feynmanGateEnabled: users.feynmanGateEnabled,
        })
        .from(users)
        .where(eq(users.id, session.user.id))
        .limit(1),
      appDb
        .select({
          lapses: fsrsCards.lapses,
          consecutiveAgain: fsrsCards.consecutiveAgain,
        })
        .from(fsrsCards)
        .where(
          and(
            eq(fsrsCards.studyItemId, parsed.study_item_id),
            eq(fsrsCards.userId, session.user.id)
          )
        )
        .limit(1),
    ]);

    const item = itemRows[0];
    if (!item) {
      throw new AppError("NOT_FOUND", "Không tìm thấy bài tập SQL.", 404);
    }

    const sqlContent = item.contentJson as SqlContent;
    const { summaryText, tables } = summarizeSchemaFromDdl(
      sqlContent.setup_ddl_sql ?? "",
      sqlContent.target_tables ?? []
    );

    const rawKeyChain = resolveGeminiKeyChain({
      userEncryptedKeysJson: userRows[0]?.encryptedGeminiKeys,
      purpose: "sql",
    });
    const usableKeys = rawKeyChain.filter((k) => !isPlaceholderApiKey(k));

    let hintMarkdown = "";

    if (usableKeys.length > 0) {
      try {
        const aiHint = await runWithGeminiRotation(usableKeys, async (apiKey) => {
          const { lite } = getGeminiModels(apiKey);
          const { object } = await generateObject({
            model: lite,
            schema: socraticHintSchema,
            system: buildSocraticHintSystemPrompt({
              hintLevel: parsed.hint_level,
              problemTitle: sqlContent.title,
              promptMarkdown: sqlContent.prompt_markdown,
              schemaSummary: summaryText,
              currentSql: parsed.current_sql,
            }),
            prompt: `Hãy đưa ra gợi ý Socratic Nấc ${parsed.hint_level} cho bài tập SQL này.`,
            abortSignal: AbortSignal.timeout(30_000),
          });
          return object;
        });

        hintMarkdown = aiHint.hint_markdown;
      } catch (aiError) {
        if (aiError instanceof AppError && aiError.code === "GEMINI_RATE_LIMITED") {
          throw aiError;
        }
        // Fallback an toàn cho môi trường dev offline hoặc khi key không hợp lệ
        hintMarkdown = "";
      }
    }

    if (
      !hintMarkdown.trim() ||
      containsVerbatimReferenceSql(hintMarkdown, sqlContent.reference_sql ?? "")
    ) {
      hintMarkdown = buildDeterministicSocraticHint({
        hintLevel: parsed.hint_level,
        sqlContent,
        taxonomyTag: item.taxonomyTag,
        currentSql: parsed.current_sql,
        tables,
      });
    }

    const card = cardRows[0];
    const isLeech = card ? isLeechCard(card.lapses, card.consecutiveAgain) : false;
    const feynmanGateEnabled = Boolean(userRows[0]?.feynmanGateEnabled);
    const solutionUnlocked = parsed.hint_level >= 3;
    const feynmanLocked =
      solutionUnlocked && isFeynmanLockActive(isLeech, feynmanGateEnabled);

    return ok({
      hint_level: parsed.hint_level,
      hint_markdown: hintMarkdown,
      solution_unlocked: solutionUnlocked,
      feynman_locked: feynmanLocked,
      reference_sql:
        solutionUnlocked && !feynmanLocked ? sqlContent.reference_sql : null,
      explanation:
        solutionUnlocked && !feynmanLocked ? sqlContent.explanation : null,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
