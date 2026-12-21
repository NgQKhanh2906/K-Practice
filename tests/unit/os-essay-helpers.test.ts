import fs from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { parseOsVisualSpec } from "@/components/shared/os-visuals/types";
import {
  compareEssayItems,
  getPointTierLabel,
  getSourceOriginLabel,
  parseQuestionCodeSortKey,
} from "@/lib/essay/helpers";
import {
  buildEssayTutorSystemInstruction,
  essayTutorRequestSchema,
  GEMINI_TUTOR_MODEL,
} from "@/lib/essay/tutor-prompt";
import {
  type MdastNode,
  transformMdastHighlights,
} from "@/lib/essay/markdown-highlight";
import { isValidLatexMarkdown } from "@/lib/materials/compiler";

describe("OS essay helpers and visualizers", () => {
  it("sorts essay question codes naturally across point tiers and Word supplements", () => {
    const items = [
      { question_code: "BS-2", point_tier: 1 as const, source_origin: "word" as const },
      { question_code: "4.10", point_tier: 4 as const, source_origin: "pdf" as const },
      { question_code: "2.7b", point_tier: 2 as const, source_origin: "pdf" as const },
      { question_code: "1.10", point_tier: 1 as const, source_origin: "merged" as const },
      { question_code: "1.2", point_tier: 1 as const, source_origin: "merged" as const },
      { question_code: "2.7a", point_tier: 2 as const, source_origin: "merged" as const },
      { question_code: "BS-1", point_tier: 2 as const, source_origin: "word" as const },
    ];

    const sorted = [...items].sort(compareEssayItems);
    expect(sorted.map((x) => x.question_code)).toEqual([
      "1.2",
      "1.10",
      "2.7a",
      "2.7b",
      "4.10",
      "BS-1",
      "BS-2",
    ]);

    expect(parseQuestionCodeSortKey("1.11a")).toEqual({
      group: 1,
      major: 1,
      minor: 11,
      suffix: "a",
    });
    expect(getPointTierLabel(3)).toBe("3 điểm");
    expect(getSourceOriginLabel("merged")).toBe("Gộp PDF + Word");
    expect(getSourceOriginLabel("word")).toBe("Bổ sung (Word)");
  });

  it("parses all 5 OS visual spec types and rejects malformed JSON safely", () => {
    expect(
      parseOsVisualSpec(
        JSON.stringify({
          type: "gantt",
          title: "FCFS",
          segments: [{ label: "P1", start: 0, end: 10 }],
        })
      ).ok
    ).toBe(true);

    expect(
      parseOsVisualSpec(
        JSON.stringify({
          type: "page_replacement",
          title: "OPT",
          algorithm: "OPT",
          framesCount: 3,
          referenceString: ["1", "2"],
          steps: [
            { ref: "1", frames: ["1", null, null], fault: true },
            { ref: "2", frames: ["1", "2", null], fault: true },
          ],
          totalFaults: 2,
        })
      ).ok
    ).toBe(true);

    expect(
      parseOsVisualSpec(
        JSON.stringify({
          type: "address_translation",
          title: "Paging",
          mode: "Paging",
          logicalFields: [{ name: "p" }, { name: "o" }],
          steps: [{ title: "Tra bảng trang" }],
          physicalFields: [{ name: "k" }, { name: "o" }],
        })
      ).ok
    ).toBe(true);

    expect(
      parseOsVisualSpec(
        JSON.stringify({
          type: "memory_layout",
          title: "Partitions",
          layout: "partitions",
          blocks: [{ label: "OS", size: 8, kind: "os" }],
        })
      ).ok
    ).toBe(true);

    expect(
      parseOsVisualSpec(
        JSON.stringify({
          type: "file_allocation",
          title: "Contiguous",
          method: "contiguous",
          blocks: [{ id: 0, state: "file_a", label: "A" }],
        })
      ).ok
    ).toBe(true);

    expect(parseOsVisualSpec("{invalid-json").ok).toBe(false);
    expect(parseOsVisualSpec('{"type":"unknown"}').ok).toBe(false);
  });

  it("validates tutor request schema and builds grounded system instruction", () => {
    expect(GEMINI_TUTOR_MODEL).toBe("gemini-3.8-flash");

    const validReq = essayTutorRequestSchema.safeParse({
      study_item_id: "item-1",
      user_message: "Giải thích ví dụ FCFS",
    });
    expect(validReq.success).toBe(true);

    const invalidReq = essayTutorRequestSchema.safeParse({
      study_item_id: "",
      user_message: "   ",
    });
    expect(invalidReq.success).toBe(false);

    const instruction = buildEssayTutorSystemInstruction({
      topicTag: "Điều độ CPU",
      pointTier: 1,
      questionCode: "1.12",
      promptMarkdown: "Trình bày FCFS",
      modelAnswerMarkdown: "FCFS dùng FIFO",
    });
    expect(instruction).toContain("Mã câu: 1.12");
    expect(instruction).toContain("Mức điểm: 1 điểm");
    expect(instruction).toContain("KHÔNG dùng emoji");
  });

  it("verifies integrity of all compiled OS essay items across 4 point tiers and Word supplements", async () => {
    const osDir = path.resolve("materials/Hệ điều hành");
    // materials/<Môn>/ bị .gitignore nên không có trên CI; chỉ kiểm tra khi có dữ liệu local.
    const osDirExists = await fs
      .access(osDir)
      .then(() => true)
      .catch(() => false);
    if (!osDirExists) return;
    const entries = await fs.readdir(osDir);
    const jsonFiles = entries.filter((f) => f.endsWith(".items.json"));
    expect(jsonFiles.length).toBe(5);

    const seenCodes = new Set<string>();
    const tierCounts = new Map<number, number>();
    let wordOriginCount = 0;

    for (const file of jsonFiles) {
      const parsed = JSON.parse(
        await fs.readFile(path.join(osDir, file), "utf8")
      ) as {
        items: Array<{
          item_type: string;
          point_tier?: number;
          question_code?: string;
          source_origin?: string;
          prompt_markdown: string;
          model_answer_markdown: string;
          rubric_checklist?: Array<{ point_weight: number }>;
        }>;
      };

      for (const item of parsed.items) {
        expect(item.item_type).toBe("essay");
        expect(item.question_code).toBeTruthy();
        expect(seenCodes.has(item.question_code!)).toBe(false);
        seenCodes.add(item.question_code!);

        if (item.point_tier) {
          tierCounts.set(
            item.point_tier,
            (tierCounts.get(item.point_tier) ?? 0) + 1
          );
        }
        if (item.source_origin === "word") {
          wordOriginCount += 1;
        }

        expect(isValidLatexMarkdown(item.prompt_markdown)).toBe(true);
        expect(isValidLatexMarkdown(item.model_answer_markdown)).toBe(true);

        const visualMatches = [
          ...item.model_answer_markdown.matchAll(
            /```os-visual\s*\n([\s\S]*?)```/g
          ),
        ];
        for (const match of visualMatches) {
          const res = parseOsVisualSpec(match[1]);
          expect(res.ok).toBe(true);
        }

        const weightSum = (item.rubric_checklist ?? []).reduce(
          (sum, c) => sum + c.point_weight,
          0
        );
        expect(weightSum).toBeCloseTo(1, 1);
      }
    }

    expect(seenCodes.size).toBeGreaterThanOrEqual(75);
    expect(tierCounts.get(1)).toBeGreaterThanOrEqual(20);
    expect(tierCounts.get(2)).toBeGreaterThanOrEqual(25);
    expect(tierCounts.get(3)).toBeGreaterThanOrEqual(15);
    expect(tierCounts.get(4)).toBeGreaterThanOrEqual(10);
    expect(wordOriginCount).toBeGreaterThanOrEqual(5);
  });

  it("transforms ==...== highlights across single text, inlineCode, inlineMath, and strong nodes without breaking == prose", () => {
    const root: MdastNode = {
      type: "root",
      children: [
        {
          type: "paragraph",
          children: [{ type: "text", value: "Trước ==điểm nhấn== sau" }],
        },
        {
          type: "paragraph",
          children: [
            { type: "text", value: "Chia ==lượng tử thời gian " },
            { type: "inlineCode", value: "q" },
            { type: "text", value: "== và ==" },
            { type: "inlineCode", value: "U == 0" },
            { type: "text", value: "==" },
          ],
        },
        {
          type: "paragraph",
          children: [
            { type: "text", value: "Thỏa ==" },
            { type: "inlineMath", value: "2^{k-1} < S \\le 2^k" },
            {
              type: "text",
              value: "== hoặc ==gộp ngay hai khối thành 1 khối lớn hơn kích thước ",
            },
            { type: "inlineMath", value: "2^{k+1}" },
            { type: "text", value: "==" },
          ],
        },
        {
          type: "paragraph",
          children: [
            {
              type: "strong",
              children: [{ type: "text", value: "==bold highlight==" }],
            },
            { type: "text", value: " và ==" },
            {
              type: "strong",
              children: [{ type: "text", value: "bold" }],
            },
            { type: "text", value: "==" },
          ],
        },
        {
          type: "paragraph",
          children: [
            {
              type: "text",
              value: "So sánh a == b and c == d hoặc ==== không bọc",
            },
          ],
        },
      ],
    };

    transformMdastHighlights(root);

    const paragraphs = root.children ?? [];

    // 1. Single text node
    expect(paragraphs[0]?.children?.map((c) => c.type)).toEqual([
      "text",
      "osHighlight",
      "text",
    ]);
    expect(paragraphs[0]?.children?.[1]?.children?.[0]?.value).toBe("điểm nhấn");

    // 2. Cross-inlineCode
    expect(paragraphs[1]?.children?.map((c) => c.type)).toEqual([
      "text",
      "osHighlight",
      "text",
      "osHighlight",
    ]);
    expect(
      paragraphs[1]?.children?.[1]?.children?.map((c) => `${c.type}:${c.value}`)
    ).toEqual(["text:lượng tử thời gian ", "inlineCode:q"]);
    expect(
      paragraphs[1]?.children?.[3]?.children?.map((c) => `${c.type}:${c.value}`)
    ).toEqual(["inlineCode:U == 0"]);

    // 3. Cross-inlineMath
    expect(paragraphs[2]?.children?.map((c) => c.type)).toEqual([
      "text",
      "osHighlight",
      "text",
      "osHighlight",
    ]);
    expect(
      paragraphs[2]?.children?.[1]?.children?.map((c) => c.type)
    ).toEqual(["inlineMath"]);
    expect(
      paragraphs[2]?.children?.[3]?.children?.map((c) => c.type)
    ).toEqual(["text", "inlineMath"]);

    // 4. Nested inside strong & wrapping strong
    const strongNode = paragraphs[3]?.children?.[0];
    expect(strongNode?.type).toBe("strong");
    expect(strongNode?.children?.[0]?.type).toBe("osHighlight");
    const wrappedStrong = paragraphs[3]?.children?.[2];
    expect(wrappedStrong?.type).toBe("osHighlight");
    expect(wrappedStrong?.children?.[0]?.type).toBe("strong");

    // 5. Unpaired / whitespace-padded / ==== must remain plain text (no osHighlight)
    const plainChildren = paragraphs[4]?.children ?? [];
    expect(plainChildren.some((c) => c.type === "osHighlight")).toBe(false);
  });
});
