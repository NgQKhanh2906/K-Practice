import { describe, expect, it } from "vitest";
import {
  SAMPLE_BANK_MANIFEST,
  SAMPLE_STUDY_GUIDE,
} from "@/lib/study-guides/sample-guide";
import type { StudyGuideV1 } from "@/lib/study-guides/types";
import {
  runStudyGuideAudit,
  validateStudyGuideV1,
} from "@/lib/study-guides/validator";

function cloneSample(): StudyGuideV1 {
  return JSON.parse(JSON.stringify(SAMPLE_STUDY_GUIDE)) as StudyGuideV1;
}

describe("study-guide.v1.json validator & 4-gate auditor", () => {
  it("passes validation and all 4 audit gates for SAMPLE_STUDY_GUIDE", () => {
    const validation = validateStudyGuideV1(
      SAMPLE_STUDY_GUIDE,
      SAMPLE_BANK_MANIFEST
    );
    expect(validation.valid).toBe(true);
    expect(validation.errors).toEqual([]);
    expect(validation.stats.coveragePercent).toBe(100);

    const audit = runStudyGuideAudit(SAMPLE_STUDY_GUIDE, SAMPLE_BANK_MANIFEST);
    expect(audit.overallStatus).toBe("PASS");
    expect(audit.gates).toHaveLength(4);
    expect(audit.gates.every((g) => g.status === "PASS")).toBe(true);
  });

  it("rejects raw caret power outside KaTeX delimiters", () => {
    const guide = cloneSample();
    guide.sections[0].blocks.push({
      type: "paragraph",
      text: "Kích thước tối đa là 2^10 Bytes.",
    });

    const validation = validateStudyGuideV1(guide);
    expect(validation.valid).toBe(false);
    expect(validation.errors.some((e) => e.includes("[NOTATION]"))).toBe(true);
  });

  it("rejects lost superscript like 1024Bytes = 210Bytes", () => {
    const guide = cloneSample();
    guide.sections[0].blocks.push({
      type: "paragraph",
      text: "Ta có 1024Bytes = 210Bytes.",
    });

    const validation = validateStudyGuideV1(guide);
    expect(validation.valid).toBe(false);
    expect(validation.errors.some((e) => e.includes("210Bytes"))).toBe(true);
  });

  it("rejects ASCII art box diagrams in prose", () => {
    const guide = cloneSample();
    guide.sections[0].blocks.push({
      type: "paragraph",
      text: "+------+ -> +------+",
    });

    const validation = validateStudyGuideV1(guide);
    expect(validation.valid).toBe(false);
    expect(validation.errors.some((e) => e.includes("[DIAGRAM]"))).toBe(true);
  });

  it("rejects SVG with <script> or font-size < 13", () => {
    const guide = cloneSample();
    guide.sections[0].blocks.push({
      type: "svg_diagram",
      id: "bad-svg",
      caption: "Bad SVG",
      fallbackDescription: "Test",
      svg: `<svg viewBox="0 0 400 100"><script>alert(1)</script><text x="10" y="20" font-size="10">Tiny</text></svg>`,
    });

    const validation = validateStudyGuideV1(guide);
    expect(validation.valid).toBe(false);
    expect(validation.errors.some((e) => e.includes("<script>"))).toBe(true);
    expect(validation.errors.some((e) => e.includes("[SVG-FONT]"))).toBe(true);
  });

  it("fails Gate 2 when a bank-manifest question is missing from coverageMatrix", () => {
    const guide = cloneSample();
    const extraManifest = [
      ...SAMPLE_BANK_MANIFEST,
      {
        questionId: "9.9",
        questionSummary: "Câu hỏi chưa được ánh xạ",
        questionType: "essay" as const,
      },
    ];

    const audit = runStudyGuideAudit(guide, extraManifest);
    expect(audit.overallStatus).toBe("FAIL");
    expect(audit.gates[0].status).toBe("FAIL");
    expect(audit.gates[1].status).toBe("FAIL");
  });
});
