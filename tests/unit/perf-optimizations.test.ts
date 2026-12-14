import { describe, expect, it } from "vitest";
import { validateLatexSyntax } from "@/components/shared/katex-renderer";
import { computeAnalyticsSummary } from "@/lib/analytics/overview";
import { runInBackground } from "@/lib/server/background-task";
import { combineSqlStatements } from "@/lib/sql-judge/runner";

describe("performance optimizations regression suite", () => {
  it("combines non-empty SQL setup scripts cleanly with semicolons", () => {
    expect(combineSqlStatements(["", "   ", undefined])).toBe("");
    expect(
      combineSqlStatements([
        "CREATE TABLE users (id INT PRIMARY KEY)",
        "   ",
        "INSERT INTO users VALUES (1);",
      ])
    ).toBe("CREATE TABLE users (id INT PRIMARY KEY);\nINSERT INTO users VALUES (1);");
  });

  it("matches analytics summary between raw logs and SQL logBuckets", () => {
    const now = new Date("2026-12-07T04:00:00.000Z"); // 11:00 Asia/Ho_Chi_Minh
    const rawLogs = [
      { reviewedAt: new Date("2026-12-07T02:00:00.000Z") },
      { reviewedAt: new Date("2026-12-07T03:00:00.000Z") },
      { reviewedAt: new Date("2026-12-06T09:00:00.000Z") },
      { reviewedAt: new Date("2026-12-05T10:00:00.000Z") },
    ];

    const fromRaw = computeAnalyticsSummary({
      subjects: [],
      items: [],
      cards: [],
      logs: rawLogs,
      attempts: [],
      now,
    });

    const fromBuckets = computeAnalyticsSummary({
      subjects: [],
      items: [],
      cards: [],
      logs: [],
      logBuckets: [
        { vnDate: "2026-12-07", count: 2 },
        { vnDate: "2026-12-06", count: 1 },
        { vnDate: "2026-12-05", count: 1 },
      ],
      totalReviewsCount: 4,
      attempts: [],
      now,
    });

    expect(fromBuckets.study_streak_days).toBe(fromRaw.study_streak_days);
    expect(fromBuckets.reviews_today).toBe(fromRaw.reviews_today);
    expect(fromBuckets.reviews_last_7_days).toEqual(fromRaw.reviews_last_7_days);
    expect(fromBuckets.totals.total_reviews).toBe(fromRaw.totals.total_reviews);
  });

  it("runs background tasks safely outside Next.js request scope", async () => {
    let executed = false;
    let releaseBarrier!: () => void;
    const barrier = new Promise<void>((resolve) => {
      releaseBarrier = resolve;
    });

    runInBackground("vitest-bg-test", async () => {
      try {
        executed = true;
      } finally {
        releaseBarrier();
      }
    });

    await barrier;
    expect(executed).toBe(true);
  });

  it("validates LaTeX syntax accurately for valid vs broken formulas", () => {
    expect(validateLatexSyntax("Văn bản thuần tiếng Việt 100%").valid).toBe(
      true
    );
    expect(validateLatexSyntax("Cho hàm số $f(x) = \\frac{1}{2}x^2$.").valid).toBe(
      true
    );
    expect(validateLatexSyntax("Lỗi ngoặc $\\frac{1{2}$").valid).toBe(false);
  });
});
