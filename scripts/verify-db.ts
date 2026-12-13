import "dotenv/config";
import dotenv from "dotenv";
import crypto from "node:crypto";
import type { RowDataPacket } from "mysql2";

dotenv.config({ path: ".env.local" });

const EXPECTED_TABLES = [
  "users",
  "sessions",
  "accounts",
  "verifications",
  "subjects",
  "user_subject_settings",
  "documents",
  "document_chunks",
  "study_items",
  "fsrs_cards",
  "review_logs",
  "exam_attempts",
  "study_plans_daily",
  "question_reports",
  "mock_contests",
  "mock_contest_entries",
] as const;

function printSetupGuide(missingVars: string[]) {
  console.error("[DB_VERIFY] Thieu bien moi truong bat buoc:", missingVars.join(", "));
  console.error("");
  console.error("Huong dan thiet lap MySQL 8.0 Local nhanh:");
  console.error("  1. Sao chep .env.example thanh .env.local va dien mat khau MySQL hop le:");
  console.error("     DATABASE_URL=\"mysql://root:<mat_khau>@localhost:3306/kpractice_app\"");
  console.error("     SANDBOX_DATABASE_URL=\"mysql://kpractice_sandbox:sandbox_local_pass@localhost:3306\"");
  console.error("  2. Mo MySQL Workbench 8.0 va chay tep: scripts/init-local-mysql.sql");
  console.error("  3. Day luoc do Drizzle len DB: npm run db:push");
  console.error("  4. Nap du lieu mau & chi muc FULLTEXT: npm run db:seed");
  console.error("  5. Chay lai kiem chung: npm run db:verify");
}

function isPlaceholderUrl(value: string | undefined): boolean {
  if (!value) return true;
  const trimmed = value.trim();
  if (!trimmed) return true;
  return trimmed.includes("your_local_password");
}

async function verifyDatabase(): Promise<void> {
  const databaseUrl = process.env.DATABASE_URL?.trim();
  const sandboxUrl = process.env.SANDBOX_DATABASE_URL?.trim();

  const missing: string[] = [];
  if (!databaseUrl) missing.push("DATABASE_URL");
  if (!sandboxUrl) missing.push("SANDBOX_DATABASE_URL");

  if (missing.length > 0) {
    printSetupGuide(missing);
    process.exitCode = 1;
    return;
  }

  if (isPlaceholderUrl(databaseUrl)) {
    console.error("[DB_VERIFY] DATABASE_URL dang dung gia tri mau 'your_local_password'.");
    printSetupGuide(["DATABASE_URL"]);
    process.exitCode = 1;
    return;
  }

  // Cho phep kiem tra DB ngay ca khi cac bien tuy chon khac chua duoc dien day du
  if (!process.env.SKIP_ENV_VALIDATION) {
    process.env.SKIP_ENV_VALIDATION = "true";
  }

  const [{ appPool }, { sandboxPool }] = await Promise.all([
    import("../src/lib/db"),
    import("../src/lib/db/sandbox-pool"),
  ]);

  let hasFailure = false;

  try {
    // 1. Kiem tra appPool
    console.log("[DB_VERIFY] Dang kiem tra ket noi appPool (DATABASE_URL)...");
    const appStart = performance.now();
    await appPool.query("SELECT 1");
    const appLatencyMs = Math.max(0, Math.round(performance.now() - appStart));
    console.log(`[DB_VERIFY] [OK] appPool ket noi thanh cong (${appLatencyMs} ms).`);

    // 2. Kiem tra du 16 bang
    const [tableRows] = await appPool.query<RowDataPacket[]>(
      `SELECT TABLE_NAME AS tableName
       FROM INFORMATION_SCHEMA.TABLES
       WHERE TABLE_SCHEMA = DATABASE()`
    );
    const existingTables = new Set(
      tableRows.map((r) => String(r.tableName ?? r.TABLE_NAME ?? ""))
    );
    const missingTables = EXPECTED_TABLES.filter((t) => !existingTables.has(t));

    if (missingTables.length > 0) {
      console.error(
        `[DB_VERIFY] [FAIL] Thieu ${missingTables.length}/${EXPECTED_TABLES.length} bang trong kpractice_app: ${missingTables.join(", ")}`
      );
      console.error("  -> Hay chay: npm run db:push");
      hasFailure = true;
    } else {
      console.log(
        `[DB_VERIFY] [OK] Da xac nhan du ${EXPECTED_TABLES.length}/${EXPECTED_TABLES.length} bang nghiep vu & xac thuc.`
      );
    }

    // 3. Kiem tra FULLTEXT INDEX idx_chunks_content_ft tren document_chunks
    if (existingTables.has("document_chunks")) {
      const [ftRows] = await appPool.query<RowDataPacket[]>(
        `SELECT INDEX_NAME AS indexName, INDEX_TYPE AS indexType
         FROM INFORMATION_SCHEMA.STATISTICS
         WHERE TABLE_SCHEMA = DATABASE()
           AND TABLE_NAME = 'document_chunks'
           AND INDEX_NAME = 'idx_chunks_content_ft'`
      );
      if (ftRows.length === 0) {
        console.error(
          "[DB_VERIFY] [FAIL] Thieu chi muc FULLTEXT idx_chunks_content_ft tren bang document_chunks."
        );
        console.error("  -> Hay chay: npm run db:seed hoac drizzle/0001_fulltext_index.sql");
        hasFailure = true;
      } else {
        console.log(
          `[DB_VERIFY] [OK] Da co chi muc FULLTEXT idx_chunks_content_ft (${String(ftRows[0]?.indexType ?? "FULLTEXT")}).`
        );
      }
    }

    // 4. Thong ke so luong ban ghi seed
    if (missingTables.length === 0) {
      const countTables = [
        "users",
        "subjects",
        "documents",
        "document_chunks",
        "study_items",
        "fsrs_cards",
      ] as const;
      const counts: Record<string, number> = {};
      for (const tbl of countTables) {
        const [rows] = await appPool.query<RowDataPacket[]>(
          `SELECT COUNT(*) AS cnt FROM \`${tbl}\``
        );
        counts[tbl] = Number(rows[0]?.cnt ?? 0);
      }
      console.log(
        `[DB_VERIFY] [INFO] So ban ghi hien co: users=${counts.users}, subjects=${counts.subjects}, documents=${counts.documents}, chunks=${counts.document_chunks}, study_items=${counts.study_items}, fsrs_cards=${counts.fsrs_cards}`
      );
    }

    // 5. Kiem tra sandboxPool (chi chay tren sbx_verify_<hex>)
    console.log("[DB_VERIFY] Dang kiem tra ket noi sandboxPool (SANDBOX_DATABASE_URL)...");
    const sbxStart = performance.now();
    await sandboxPool.query("SELECT 1");
    const sbxLatencyMs = Math.max(0, Math.round(performance.now() - sbxStart));
    console.log(`[DB_VERIFY] [OK] sandboxPool ket noi thanh cong (${sbxLatencyMs} ms).`);

    const verifyDbName = `sbx_verify_${crypto.randomBytes(6).toString("hex")}`;
    try {
      await sandboxPool.query(
        `CREATE DATABASE \`${verifyDbName}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;` +
          `CREATE TABLE \`${verifyDbName}\`.probe (id INT PRIMARY KEY, label VARCHAR(64) NOT NULL);` +
          `INSERT INTO \`${verifyDbName}\`.probe (id, label) VALUES (1, 'K-Practice Sandbox OK');`
      );

      const [probeRows] = await sandboxPool.query<RowDataPacket[]>(
        `SELECT id, label FROM \`${verifyDbName}\`.probe WHERE id = 1`
      );
      if (probeRows.length !== 1 || probeRows[0]?.label !== "K-Practice Sandbox OK") {
        throw new Error("Truy van SELECT kiem chung trong schema sandbox khong khop ket qua.");
      }
      console.log(
        `[DB_VERIFY] [OK] Vong doi CREATE / INSERT / SELECT / DROP tren ${verifyDbName} hoat dong chuan.`
      );
    } finally {
      await sandboxPool.query(`DROP DATABASE IF EXISTS \`${verifyDbName}\``);
    }

    // 6. Xac nhan khong con schema sbx_% sot lai
    const [leakedRows] = await sandboxPool.query<RowDataPacket[]>(
      "SHOW DATABASES LIKE 'sbx_%'"
    );
    if (leakedRows.length > 0) {
      const leakedNames = leakedRows
        .map((row) => String(Object.values(row)[0] ?? ""))
        .filter(Boolean);
      console.error(
        `[DB_VERIFY] [FAIL] Phat hien schema sandbox chua duoc don dep: ${leakedNames.join(", ")}`
      );
      hasFailure = true;
    } else {
      console.log("[DB_VERIFY] [OK] SHOW DATABASES LIKE 'sbx_%' rong (khong ro ri schema tam).");
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`[DB_VERIFY] [ERROR] Kiem tra co so du lieu that bai: ${message}`);
    hasFailure = true;
  } finally {
    await Promise.allSettled([appPool.end(), sandboxPool.end()]);
  }

  if (hasFailure) {
    process.exitCode = 1;
    console.error("[DB_VERIFY] Ket qua: THAT BAI. Vui long xem chi tiet phia tren.");
  } else {
    console.log("[DB_VERIFY] Ket qua: DAT TAT CA KIEM TRA MySQL 8.0.");
  }
}

void verifyDatabase();
