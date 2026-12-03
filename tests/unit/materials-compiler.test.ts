import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  compileMaterialsDirectory,
  deterministicUuid,
  discoverSubjectFolders,
  isValidLatexMarkdown,
  slugifySubjectName,
  type SubjectCompiledManifest,
} from "@/lib/materials/compiler";

const tempDirs: string[] = [];

async function makeTempDir(): Promise<string> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "kpractice-materials-"));
  tempDirs.push(dir);
  return dir;
}

afterEach(async () => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) {
      await fs.rm(dir, { recursive: true, force: true });
    }
  }
});

describe("materials compiler", () => {
  it("generates deterministic UUIDs and folds Vietnamese subject names cleanly", () => {
    const idA = deterministicUuid("subject:co-so-du-lieu");
    const idB = deterministicUuid("subject:co-so-du-lieu");
    const idC = deterministicUuid("subject:mang-may-tinh");

    expect(idA).toBe(idB);
    expect(idA).not.toBe(idC);
    expect(idA).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/
    );

    expect(slugifySubjectName("Cơ sở dữ liệu (PTIT)")).toBe(
      "co-so-du-lieu-ptit"
    );
    expect(slugifySubjectName("Đồ họa máy tính")).toBe("do-hoa-may-tinh");
  });

  it("validates LaTeX delimiters and ignores code spans", () => {
    expect(isValidLatexMarkdown("Công thức $\\sum_{i=1}^n i = \\frac{n(n+1)}{2}$")).toBe(true);
    expect(isValidLatexMarkdown("Code `$not_closed` và SQL `SELECT $1`")).toBe(true);
    expect(isValidLatexMarkdown("Lỗi thiếu ngoặc $\\frac{a}{b$")).toBe(false);
    expect(isValidLatexMarkdown("Lỗi thiếu đóng $x + y")).toBe(false);
  });

  it("compiles subject folders into checkpoint artifacts and hits SHA-256 cache on re-run", async () => {
    const root = await makeTempDir();
    const subjDir = path.join(root, "Toán rời rạc 2");
    await fs.mkdir(subjDir, { recursive: true });

    await fs.writeFile(
      path.join(subjDir, "_subject.json"),
      JSON.stringify({
        code: "INT1359",
        exam_date: "2026-12-28",
        buffer_days: 3,
        severity_weight: 1.25,
        color: "#7C3AED",
      }),
      "utf8"
    );

    await fs.writeFile(
      path.join(subjDir, "Chuong1_DoThi.md"),
      [
        "# Chương 1: Đồ thị Euler",
        "",
        "Đồ thị vô hướng liên thông $G = (V, E)$ có chu trình Euler khi và chỉ khi mọi đỉnh đều có bậc chẵn.",
        "Nếu có đúng hai đỉnh bậc lẻ thì đồ thị có đường đi Euler xuất phát từ một đỉnh bậc lẻ và kết thúc ở đỉnh bậc lẻ còn lại.",
      ].join("\n"),
      "utf8"
    );

    await fs.writeFile(
      path.join(subjDir, "Bo_de.items.json"),
      JSON.stringify([
        {
          item_type: "mcq",
          topic_tag: "Đồ thị Euler",
          difficulty_level: 2,
          question_markdown: "Điều kiện có chu trình Euler trên đồ thị vô hướng liên thông là gì?",
          options: [
            "Mọi đỉnh đều có bậc chẵn",
            "Có đúng 2 đỉnh bậc lẻ",
            "Mọi đỉnh có bậc >= 2",
            "Đồ thị là cây",
          ],
          correct_answer: 0,
          explanation: "Theo định lý Euler.",
        },
        {
          item_type: "essay",
          topic_tag: "Đồ thị Hamilton",
          difficulty_level: 3,
          prompt_markdown: "Phát biểu định lý Dirac về chu trình Hamilton.",
          model_answer_markdown:
            "Nếu đơn đồ thị vô hướng có n >= 3 đỉnh và mọi đỉnh đều có bậc >= n/2 thì đồ thị có chu trình Hamilton.",
        },
      ]),
      "utf8"
    );

    const discovered = await discoverSubjectFolders(root);
    expect(discovered).toHaveLength(1);
    expect(discovered[0].name).toBe("Toán rời rạc 2");
    expect(discovered[0].config.code).toBe("INT1359");
    expect(discovered[0].files).toHaveLength(2);

    const firstRun = await compileMaterialsDirectory({
      materialsRoot: root,
      useAi: false,
      verifySqlSandbox: false,
      logger: { log: () => {}, warn: () => {}, error: () => {} },
    });

    expect(firstRun.subjectsScanned).toBe(1);
    expect(firstRun.filesCompiled).toBe(2);
    expect(firstRun.filesSkippedFromCache).toBe(0);
    expect(firstRun.totalChunks).toBeGreaterThanOrEqual(2);
    expect(firstRun.totalItems).toBe(2);

    const manifestPath = path.join(
      root,
      ".compiled",
      "toan-roi-rac-2",
      "manifest.json"
    );
    const manifest = JSON.parse(
      await fs.readFile(manifestPath, "utf8")
    ) as SubjectCompiledManifest;
    expect(manifest.subject_name).toBe("Toán rời rạc 2");
    expect(Object.keys(manifest.files)).toHaveLength(2);

    const secondRun = await compileMaterialsDirectory({
      materialsRoot: root,
      useAi: false,
      verifySqlSandbox: false,
      logger: { log: () => {}, warn: () => {}, error: () => {} },
    });

    expect(secondRun.filesCompiled).toBe(0);
    expect(secondRun.filesSkippedFromCache).toBe(2);
  }, 15_000);
});
