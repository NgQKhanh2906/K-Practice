import type {
  AuditGateResult,
  BankManifestItem,
  StudyGuideAuditReport,
  StudyGuideBlock,
  StudyGuideV1,
} from "./types";

const VALID_PROFILES = new Set(["A_STEM_ESSAY", "B_THEORY_MCQ", "C_STEM_MIXED"]);
const VALID_PRESETS = new Set(["a4-source-of-truth", "compact-cheatsheet"]);
const VALID_BLOCK_TYPES = new Set([
  "paragraph",
  "bullet_list",
  "ordered_list",
  "definition_card",
  "comparison_table",
  "data_table",
  "math_block",
  "chem_block",
  "code_block",
  "svg_diagram",
  "image_ref",
  "worked_example",
  "exam_trap",
  "timeline_item",
]);
const VALID_TRAP_SEVERITIES = new Set([
  "trap",
  "discrepancy",
  "typo_in_textbook",
]);
const VALID_GLOSSARY_CATS = new Set([
  "person",
  "quote",
  "term",
  "symbol",
  "law",
]);
const REAL_CODE_LANGS = new Set([
  "c",
  "cpp",
  "c++",
  "java",
  "python",
  "py",
  "javascript",
  "js",
  "typescript",
  "ts",
  "sql",
  "bash",
  "sh",
  "powershell",
  "ps1",
  "html",
  "css",
  "json",
  "xml",
  "yaml",
  "asm",
  "assembly",
  "csharp",
  "cs",
  "go",
  "rust",
  "dart",
  "php",
  "pseudocode",
]);

export interface ValidationResult {
  valid: boolean;
  errors: string[];
  warnings: string[];
  stats: {
    sectionCount: number;
    diagramCount: number;
    trapCount: number;
    formulaCount: number;
    coveragePercent: number;
  };
}

function stripInlineCode(text: string): string {
  return String(text || "").replace(/`[^`]*`/g, "");
}

function checkBalancedMathDelimiters(
  text: string,
  loc: string,
  errors: string[]
): void {
  const cleaned = stripInlineCode(text);
  let i = 0;
  let inDisplay = false;
  let inInline = false;
  while (i < cleaned.length) {
    if (cleaned[i] === "\\" && i + 1 < cleaned.length) {
      i += 2;
      continue;
    }
    if (cleaned[i] === "$") {
      if (cleaned[i + 1] === "$") {
        if (inInline) {
          errors.push(`[MATH] ${loc}: Nested '$$' inside inline '$...$'`);
          return;
        }
        inDisplay = !inDisplay;
        i += 2;
        continue;
      } else {
        if (!inDisplay) {
          inInline = !inInline;
        }
        i += 1;
        continue;
      }
    }
    i += 1;
  }
  if (inDisplay) errors.push(`[MATH] ${loc}: Unclosed display math '$$'`);
  if (inInline) errors.push(`[MATH] ${loc}: Unclosed inline math '$'`);
}

function checkBalancedBraces(
  str: string,
  loc: string,
  label: string,
  errors: string[]
): void {
  let depth = 0;
  for (let i = 0; i < str.length; i += 1) {
    if (str[i] === "\\" && i + 1 < str.length) {
      i += 1;
      continue;
    }
    if (str[i] === "{") depth += 1;
    else if (str[i] === "}") {
      depth -= 1;
      if (depth < 0) {
        errors.push(`[${label}] ${loc}: Extra closing brace '}'`);
        return;
      }
    }
  }
  if (depth !== 0) {
    errors.push(
      `[${label}] ${loc}: Unbalanced braces '{' / '}' (unclosed=${depth})`
    );
  }
}

function checkTextAntiCorruption(
  text: string,
  loc: string,
  errors: string[],
  warnings: string[]
): void {
  if (typeof text !== "string") return;
  checkBalancedMathDelimiters(text, loc, errors);

  const noCode = stripInlineCode(text);
  const proseOnly = noCode
    .replace(/\$\$[\s\S]*?\$\$/g, " ")
    .replace(/(?<!\\)\$[^$]+\$/g, " ");

  if (
    /(?:1024|4096|512)\s*Bytes?\s*=\s*2(?:10|12|9)\s*Bytes?/i.test(proseOnly)
  ) {
    errors.push(
      `[NOTATION] ${loc}: Detected lost superscript (e.g. '210Bytes' instead of '$2^{10}$ Bytes').`
    );
  }

  const rawPowerMatch = proseOnly.match(
    /\b(?:2|10|[a-zA-Z])\^(?:\{[^}]+\}|-?\d+[a-zA-Z]?|[nmk])\b/
  );
  if (rawPowerMatch) {
    errors.push(
      `[NOTATION] ${loc}: Raw caret power '${rawPowerMatch[0]}' outside KaTeX math ($...$).`
    );
  }

  if (/\\ce\{/.test(proseOnly)) {
    errors.push(
      `[CHEM] ${loc}: '\\ce{...}' found outside '$...$' math delimiters.`
    );
  }

  const ceMatches = noCode.matchAll(/\\ce\{/g);
  for (const m of ceMatches) {
    let depth = 0;
    let closed = false;
    const startIdx = (m.index ?? 0) + 3;
    for (let i = startIdx; i < noCode.length; i += 1) {
      if (noCode[i] === "\\" && i + 1 < noCode.length) {
        i += 1;
        continue;
      }
      if (noCode[i] === "{") depth += 1;
      else if (noCode[i] === "}") {
        depth -= 1;
        if (depth === 0) {
          closed = true;
          break;
        }
      }
    }
    if (!closed) {
      errors.push(`[CHEM] ${loc}: Unclosed '\\ce{...}' expression.`);
    }
  }

  if (
    /\+[-=]{3,}\+/.test(noCode) ||
    /\|\s*[^|\n]+\s*\|\s*--+>/.test(noCode)
  ) {
    errors.push(
      `[DIAGRAM] ${loc}: ASCII art box diagram detected. Use a structured 'svg_diagram' block instead.`
    );
  }

  if (/<->|<=>/.test(proseOnly) && /[A-Z][a-z]?\d*/.test(proseOnly)) {
    warnings.push(
      `[CHEM] ${loc}: Possible raw chemical reaction arrow ('<->'/'<=>') in prose; consider 'chem_block' or '$\\ce{...}$'.`
    );
  }
}

function validateSvg(
  svg: string,
  loc: string,
  errors: string[],
  warnings: string[]
): void {
  if (
    typeof svg !== "string" ||
    !svg.includes("<svg") ||
    !svg.includes("</svg>")
  ) {
    errors.push(`[SVG] ${loc}: Invalid SVG markup (missing <svg>...</svg>).`);
    return;
  }
  if (!/viewBox\s*=\s*["'][^"']+["']/i.test(svg)) {
    errors.push(
      `[SVG] ${loc}: Missing 'viewBox' attribute on <svg> (required for responsive rendering).`
    );
  }
  if (/<script\b/i.test(svg) || /\son[a-z]+\s*=/i.test(svg)) {
    errors.push(
      `[SVG] ${loc}: Unsafe <script> or inline event handler inside SVG.`
    );
  }
  if (/\b(?:TODO|TBD|FIXME|placeholder)\b/i.test(svg)) {
    errors.push(`[SVG] ${loc}: Placeholder text found inside SVG.`);
  }
  if (!/<text\b/i.test(svg)) {
    warnings.push(`[SVG] ${loc}: SVG has no <text> labels; verify labels.`);
  } else {
    const fsMatches = svg.matchAll(
      /font-size\s*[:=]\s*["']?([0-9]+(?:\.[0-9]+)?)/gi
    );
    for (const m of fsMatches) {
      const sz = Number(m[1]);
      if (!Number.isNaN(sz) && sz < 13) {
        errors.push(
          `[SVG-FONT] ${loc}: SVG text font-size=${sz} < 13 (minimum readable size on A4 is 13).`
        );
      }
    }
  }
}

function validateTable(
  table: { headers?: string[]; rows?: string[][] },
  loc: string,
  errors: string[],
  warnings: string[]
): void {
  if (!Array.isArray(table.headers) || table.headers.length === 0) {
    errors.push(`[TABLE] ${loc}: Table missing non-empty 'headers' array.`);
    return;
  }
  if (!Array.isArray(table.rows) || table.rows.length === 0) {
    errors.push(`[TABLE] ${loc}: Table missing non-empty 'rows' array.`);
    return;
  }
  const colCount = table.headers.length;
  table.headers.forEach((h, idx) => {
    checkTextAntiCorruption(h, `${loc}.headers[${idx}]`, errors, warnings);
  });
  table.rows.forEach((row, rIdx) => {
    if (!Array.isArray(row)) {
      errors.push(`[TABLE] ${loc}.rows[${rIdx}]: Row is not an array.`);
      return;
    }
    if (row.length !== colCount) {
      errors.push(
        `[TABLE] ${loc}.rows[${rIdx}]: Column count mismatch (expected ${colCount}, got ${row.length}).`
      );
    }
    row.forEach((cell, cIdx) => {
      checkTextAntiCorruption(
        cell,
        `${loc}.rows[${rIdx}][${cIdx}]`,
        errors,
        warnings
      );
    });
  });
}

function validateBlock(
  block: StudyGuideBlock,
  bLoc: string,
  errors: string[],
  warnings: string[]
): { isDiagram: boolean; isTrap: boolean; isFormula: boolean } {
  let isDiagram = false;
  let isTrap = false;
  let isFormula = false;

  if (!block || typeof block !== "object") {
    errors.push(`[BLOCK] ${bLoc}: Block must be an object.`);
    return { isDiagram, isTrap, isFormula };
  }

  if (!VALID_BLOCK_TYPES.has(block.type)) {
    errors.push(`[BLOCK] ${bLoc}: Unknown block.type '${String(block.type)}'.`);
    return { isDiagram, isTrap, isFormula };
  }

  switch (block.type) {
    case "paragraph":
      if (!block.text?.trim()) {
        errors.push(`[BLOCK] ${bLoc}: paragraph missing 'text'.`);
      } else {
        checkTextAntiCorruption(block.text, bLoc, errors, warnings);
      }
      break;
    case "bullet_list":
    case "ordered_list":
      if (!Array.isArray(block.items) || block.items.length === 0) {
        errors.push(`[BLOCK] ${bLoc}: ${block.type} must have non-empty 'items'.`);
      } else {
        block.items.forEach((it, idx) => {
          checkTextAntiCorruption(
            it.text,
            `${bLoc}.items[${idx}]`,
            errors,
            warnings
          );
          it.subItems?.forEach((sub, sIdx) => {
            checkTextAntiCorruption(
              sub,
              `${bLoc}.items[${idx}].subItems[${sIdx}]`,
              errors,
              warnings
            );
          });
        });
      }
      break;
    case "definition_card":
      if (!block.term?.trim() || !block.definition?.trim()) {
        errors.push(
          `[BLOCK] ${bLoc}: definition_card requires 'term' and 'definition'.`
        );
      }
      checkTextAntiCorruption(block.definition, bLoc, errors, warnings);
      if (block.note) {
        checkTextAntiCorruption(block.note, `${bLoc}.note`, errors, warnings);
      }
      break;
    case "comparison_table":
    case "data_table":
      validateTable(block, bLoc, errors, warnings);
      break;
    case "math_block":
      isFormula = true;
      if (!block.latex?.trim()) {
        errors.push(`[MATH] ${bLoc}: math_block missing 'latex'.`);
      } else {
        checkBalancedBraces(block.latex, bLoc, "MATH", errors);
      }
      break;
    case "chem_block":
      isFormula = true;
      if (!block.mhchem?.trim()) {
        errors.push(`[CHEM] ${bLoc}: chem_block missing 'mhchem'.`);
      } else {
        checkBalancedBraces(block.mhchem, bLoc, "CHEM", errors);
      }
      break;
    case "code_block":
      if (!block.code?.trim()) {
        errors.push(`[CODE] ${bLoc}: code_block missing 'code'.`);
      } else {
        const lang = String(block.language || "").toLowerCase();
        if (!REAL_CODE_LANGS.has(lang) && /\+[-=]{3,}\+/.test(block.code)) {
          errors.push(
            `[DIAGRAM] ${bLoc}: code_block contains ASCII art diagram; use 'svg_diagram' instead.`
          );
        }
      }
      break;
    case "svg_diagram":
      isDiagram = true;
      validateSvg(block.svg, bLoc, errors, warnings);
      break;
    case "image_ref":
      if (!block.src?.trim() || !block.sourceRef?.trim()) {
        errors.push(
          `[IMAGE] ${bLoc}: image_ref requires 'src' and 'sourceRef'.`
        );
      }
      break;
    case "worked_example":
      if (
        !block.title?.trim() ||
        !block.problem?.trim() ||
        !Array.isArray(block.steps) ||
        block.steps.length === 0 ||
        !block.finalAnswer?.trim()
      ) {
        errors.push(
          `[EXAMPLE] ${bLoc}: worked_example requires title, problem, steps[], and finalAnswer.`
        );
      } else {
        checkTextAntiCorruption(
          block.problem,
          `${bLoc}.problem`,
          errors,
          warnings
        );
        block.steps.forEach((step, idx) =>
          checkTextAntiCorruption(
            step,
            `${bLoc}.steps[${idx}]`,
            errors,
            warnings
          )
        );
        checkTextAntiCorruption(
          block.finalAnswer,
          `${bLoc}.finalAnswer`,
          errors,
          warnings
        );
        block.tables?.forEach((t, tIdx) =>
          validateTable(t, `${bLoc}.tables[${tIdx}]`, errors, warnings)
        );
      }
      break;
    case "exam_trap":
      isTrap = true;
      if (!VALID_TRAP_SEVERITIES.has(block.severity)) {
        errors.push(
          `[TRAP] ${bLoc}: invalid exam_trap severity '${String(block.severity)}'.`
        );
      }
      if (!block.title?.trim() || !block.content?.trim()) {
        errors.push(
          `[TRAP] ${bLoc}: exam_trap requires 'title' and 'content'.`
        );
      } else {
        checkTextAntiCorruption(block.content, bLoc, errors, warnings);
      }
      break;
    case "timeline_item":
      if (!block.dateLabel?.trim() || !block.headline?.trim()) {
        errors.push(
          `[TIMELINE] ${bLoc}: timeline_item requires 'dateLabel' and 'headline'.`
        );
      }
      if (block.summary) {
        checkTextAntiCorruption(
          block.summary,
          `${bLoc}.summary`,
          errors,
          warnings
        );
      }
      block.subPoints?.forEach((sp, idx) =>
        checkTextAntiCorruption(
          sp.text,
          `${bLoc}.subPoints[${idx}]`,
          errors,
          warnings
        )
      );
      break;
  }

  return { isDiagram, isTrap, isFormula };
}

export function validateStudyGuideV1(
  guide: StudyGuideV1,
  bankManifest?: BankManifestItem[]
): ValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (!guide || typeof guide !== "object") {
    return {
      valid: false,
      errors: ["[SCHEMA] Study guide payload must be a JSON object."],
      warnings: [],
      stats: {
        sectionCount: 0,
        diagramCount: 0,
        trapCount: 0,
        formulaCount: 0,
        coveragePercent: 0,
      },
    };
  }

  if (guide.schemaVersion !== "1.0.0") {
    errors.push(
      `[SCHEMA] schemaVersion must be "1.0.0", got "${String(guide.schemaVersion)}".`
    );
  }

  const requiredTop = [
    "metadata",
    "sections",
    "glossary",
    "keywordIndex",
    "coverageMatrix",
    "discrepancyLog",
  ] as const;
  for (const key of requiredTop) {
    if (guide[key] === undefined) {
      errors.push(`[SCHEMA] Missing required top-level field '${key}'.`);
    }
  }

  const meta = guide.metadata;
  if (!meta) {
    errors.push("[META] metadata is required.");
  } else {
    if (!meta.slug || !/^[a-z0-9-]+$/.test(meta.slug)) {
      errors.push(
        `[META] metadata.slug must match /^[a-z0-9-]+$/, got "${String(meta.slug)}".`
      );
    }
    if (!meta.subjectName?.trim()) {
      errors.push("[META] metadata.subjectName is required.");
    }
    if (!VALID_PROFILES.has(meta.profile)) {
      errors.push(`[META] metadata.profile invalid: "${String(meta.profile)}".`);
    }
    if (!VALID_PRESETS.has(meta.pdfPreset)) {
      errors.push(
        `[META] metadata.pdfPreset invalid: "${String(meta.pdfPreset)}".`
      );
    }
    if (!Array.isArray(meta.sources) || meta.sources.length === 0) {
      errors.push("[META] metadata.sources must be a non-empty array.");
    }
  }

  const sectionIds = new Set<string>();
  let diagramCount = 0;
  let trapCount = 0;
  let formulaCount = 0;

  if (!Array.isArray(guide.sections) || guide.sections.length === 0) {
    errors.push("[SECTIONS] sections must be a non-empty array.");
  } else {
    guide.sections.forEach((sec, sIdx) => {
      const sLoc = `sections[${sIdx}](${sec.id || "no-id"})`;
      if (!sec.id || !/^[a-z0-9-_]+$/.test(sec.id)) {
        errors.push(`[SECTIONS] ${sLoc}: invalid or missing id.`);
      } else if (sectionIds.has(sec.id)) {
        errors.push(`[SECTIONS] ${sLoc}: duplicate section id '${sec.id}'.`);
      } else {
        sectionIds.add(sec.id);
      }

      if (![1, 2, 3].includes(sec.level)) {
        errors.push(`[SECTIONS] ${sLoc}: level must be 1, 2, or 3.`);
      } else if (
        sec.level === 1 &&
        sec.number &&
        !/\b(I|II|III|IV|V|VI|VII|VIII|IX|X|XI|XII)\b/.test(sec.number)
      ) {
        warnings.push(
          `[STRUCTURE] ${sLoc}: level 1 chapter number '${sec.number}' should use Roman numerals (e.g., 'CHƯƠNG I.').`
        );
      }

      if (!sec.title?.trim()) {
        errors.push(`[SECTIONS] ${sLoc}: missing title.`);
      }
      if (!Array.isArray(sec.questionIds)) {
        errors.push(`[SECTIONS] ${sLoc}: questionIds must be an array.`);
      }
      if (!Array.isArray(sec.blocks)) {
        errors.push(`[SECTIONS] ${sLoc}: blocks must be an array.`);
      } else {
        if (
          sec.level === 1 &&
          sec.blocks.length > 0 &&
          sec.blocks[0]?.type !== "definition_card"
        ) {
          warnings.push(
            `[STRUCTURE] ${sLoc}: level 1 chapter should open with a 'definition_card' explaining why it exists.`
          );
        }
        sec.blocks.forEach((blk, bIdx) => {
          const res = validateBlock(
            blk,
            `${sLoc}.blocks[${bIdx}]`,
            errors,
            warnings
          );
          if (res.isDiagram) diagramCount += 1;
          if (res.isTrap) trapCount += 1;
          if (res.isFormula) formulaCount += 1;
        });
      }
    });
  }

  if (Array.isArray(guide.glossary)) {
    guide.glossary.forEach((g, idx) => {
      const gLoc = `glossary[${idx}]`;
      if (!VALID_GLOSSARY_CATS.has(g.category)) {
        errors.push(
          `[GLOSSARY] ${gLoc}: invalid category '${String(g.category)}'.`
        );
      }
      if (!g.key?.trim() || !g.summary?.trim()) {
        errors.push(`[GLOSSARY] ${gLoc}: missing 'key' or 'summary'.`);
      } else {
        checkTextAntiCorruption(g.summary, gLoc, errors, warnings);
      }
    });
  }

  if (Array.isArray(guide.keywordIndex)) {
    guide.keywordIndex.forEach((kw, idx) => {
      if (!kw.keyword?.trim()) {
        errors.push(`[INDEX] keywordIndex[${idx}]: missing keyword.`);
      }
      if (!Array.isArray(kw.sectionIds) || kw.sectionIds.length === 0) {
        errors.push(
          `[INDEX] keywordIndex[${idx}]: sectionIds must be non-empty.`
        );
      } else {
        kw.sectionIds.forEach((sid) => {
          if (!sectionIds.has(sid)) {
            errors.push(
              `[INDEX] keywordIndex[${idx}]: unknown sectionId '${sid}'.`
            );
          }
        });
      }
    });
  }

  const coveredIds = new Set<string>();
  let missingCount = 0;
  if (Array.isArray(guide.coverageMatrix)) {
    guide.coverageMatrix.forEach((entry, idx) => {
      const cLoc = `coverageMatrix[${idx}](${entry.questionId || "no-id"})`;
      if (!entry.questionId) {
        errors.push(`[COVERAGE] ${cLoc}: missing questionId.`);
      } else {
        coveredIds.add(entry.questionId);
      }
      if (entry.status === "missing") {
        missingCount += 1;
        errors.push(
          `[COVERAGE] ${cLoc}: question '${entry.questionId}' has status 'missing'.`
        );
      }
      if (
        !Array.isArray(entry.answerSectionIds) ||
        entry.answerSectionIds.length === 0
      ) {
        errors.push(
          `[COVERAGE] ${cLoc}: answerSectionIds must reference >= 1 section.`
        );
      } else {
        entry.answerSectionIds.forEach((sid) => {
          if (!sectionIds.has(sid)) {
            errors.push(
              `[COVERAGE] ${cLoc}: unknown answerSectionId '${sid}'.`
            );
          }
        });
      }
    });
  }

  if (Array.isArray(bankManifest) && bankManifest.length > 0) {
    for (const item of bankManifest) {
      if (!coveredIds.has(item.questionId)) {
        errors.push(
          `[BANK] Question '${item.questionId}' from bank-manifest is missing in coverageMatrix.`
        );
      }
    }
  }

  const totalMatrix = Array.isArray(guide.coverageMatrix)
    ? guide.coverageMatrix.length
    : 0;
  const coveragePercent =
    totalMatrix === 0
      ? guide.metadata?.stats?.coveragePercent ?? 0
      : Math.round(((totalMatrix - missingCount) / totalMatrix) * 100);

  return {
    valid: errors.length === 0,
    errors,
    warnings,
    stats: {
      sectionCount: Array.isArray(guide.sections) ? guide.sections.length : 0,
      diagramCount,
      trapCount,
      formulaCount,
      coveragePercent,
    },
  };
}

export function runStudyGuideAudit(
  guide: StudyGuideV1,
  bankManifest?: BankManifestItem[]
): StudyGuideAuditReport {
  const validation = validateStudyGuideV1(guide, bankManifest);

  const gate1Details =
    validation.errors.length === 0
      ? [
          `0 lỗi schema & validator (${validation.stats.sectionCount} mục, ${validation.stats.diagramCount} sơ đồ SVG, ${validation.stats.formulaCount} công thức).`,
        ]
      : validation.errors.slice(0, 12);

  const missingMatrix = (guide.coverageMatrix ?? []).filter(
    (c) => c.status === "missing" || c.answerSectionIds.length === 0
  );
  const gate2Passed =
    (guide.coverageMatrix?.length ?? 0) > 0 &&
    missingMatrix.length === 0 &&
    (!bankManifest ||
      bankManifest.every((b) =>
        guide.coverageMatrix.some((c) => c.questionId === b.questionId)
      ));

  const gate2Details = gate2Passed
    ? [
        `100% câu hỏi (${guide.coverageMatrix.length}/${guide.coverageMatrix.length}) đã ánh xạ rõ ràng tới sectionIds trả lời trực tiếp.`,
      ]
    : [
        missingMatrix.length > 0
          ? `Còn ${missingMatrix.length} câu hỏi có trạng thái 'missing' hoặc chưa gắn sectionId.`
          : "Chưa có coverageMatrix hoặc thiếu câu hỏi so với bank-manifest.",
      ];

  const notationErrors = validation.errors.filter(
    (e) =>
      e.startsWith("[NOTATION]") ||
      e.startsWith("[MATH]") ||
      e.startsWith("[CHEM]")
  );
  const discrepancyCount = guide.discrepancyLog?.length ?? 0;
  const trapDiscrepancyCount = (guide.sections ?? []).reduce(
    (acc, sec) =>
      acc +
      (sec.blocks ?? []).filter(
        (b) =>
          b.type === "exam_trap" &&
          (b.severity === "discrepancy" || b.severity === "typo_in_textbook")
      ).length,
    0
  );

  const gate3Passed =
    notationErrors.length === 0 &&
    (discrepancyCount === 0 || trapDiscrepancyCount > 0);
  const gate3Details: string[] = [];
  if (notationErrors.length > 0) {
    gate3Details.push(...notationErrors.slice(0, 6));
  } else {
    gate3Details.push(
      "Không phát hiện lỗi mất chỉ số mũ/dưới, caret thô hoặc KaTeX/mhchem lỗi cú pháp."
    );
  }
  if (discrepancyCount > 0 && trapDiscrepancyCount === 0) {
    gate3Details.push(
      `Có ${discrepancyCount} mục trong discrepancyLog nhưng thiếu block exam_trap cảnh báo trực tiếp.`
    );
  } else if (discrepancyCount > 0) {
    gate3Details.push(
      `Đã đối chiếu ${discrepancyCount} điểm sai lệch nguồn kèm ${trapDiscrepancyCount} block cảnh báo inline.`
    );
  }

  const svgOrTableErrors = validation.errors.filter(
    (e) =>
      e.startsWith("[SVG") ||
      e.startsWith("[TABLE]") ||
      e.startsWith("[DIAGRAM]")
  );
  const gate4Passed = svgOrTableErrors.length === 0;
  const gate4Details = gate4Passed
    ? [
        "Kiểm tra cấu trúc hiển thị đạt chuẩn: SVG có viewBox & font >= 13px, bảng cân đối cột, không có ASCII art.",
      ]
    : svgOrTableErrors.slice(0, 8);

  const gates: AuditGateResult[] = [
    {
      gate: 1,
      name: "Gate 1 — Mechanical Validator",
      status: validation.errors.length === 0 ? "PASS" : "FAIL",
      details: gate1Details,
    },
    {
      gate: 2,
      name: "Gate 2 — 100% Explicit Answerability",
      status: gate2Passed ? "PASS" : "FAIL",
      details: gate2Details,
    },
    {
      gate: 3,
      name: "Gate 3 — Terminology, Notation & Discrepancy",
      status: gate3Passed ? "PASS" : "FAIL",
      details: gate3Details,
    },
    {
      gate: 4,
      name: "Gate 4 — Visual & Print Readiness",
      status: gate4Passed ? "PASS" : "FAIL",
      details: gate4Details,
    },
  ];

  const overallStatus = gates.every((g) => g.status === "PASS")
    ? "PASS"
    : "FAIL";

  return {
    overallStatus,
    checkedAt: new Date().toISOString(),
    errorsCount: validation.errors.length,
    warningsCount: validation.warnings.length,
    gates,
  };
}
