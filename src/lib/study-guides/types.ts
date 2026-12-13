export type SubjectProfile = "A_STEM_ESSAY" | "B_THEORY_MCQ" | "C_STEM_MIXED";
export type PdfPreset = "a4-source-of-truth" | "compact-cheatsheet";
export type PageSize = "A4" | "A5" | "A6" | "A7";

export type StudyGuideSourceType =
  | "textbook"
  | "slide"
  | "question_bank"
  | "lecture_note";

export interface StudyGuideSource {
  id: string;
  title: string;
  type: StudyGuideSourceType;
  fileName: string;
  pageOffset?: number;
}

export interface StudyGuideStats {
  totalBankQuestions: number;
  coveredQuestions: number;
  coveragePercent: number;
  sectionCount?: number;
  diagramCount?: number;
  discrepancyCount?: number;
}

export interface StudyGuideMetadata {
  slug: string;
  subjectCode?: string;
  subjectName: string;
  subtitle?: string;
  headerLeft?: string;
  headerRight?: string;
  language?: string;
  profile: SubjectProfile;
  pdfPreset: PdfPreset;
  pageSize?: PageSize;
  columns?: 1 | 2;
  generatedAt?: string;
  sources: StudyGuideSource[];
  stats: StudyGuideStats;
}

export type PedagogicalTag =
  | "Why"
  | "What"
  | "How"
  | "Specific"
  | "Intro"
  | "Timeline"
  | "Formula"
  | "Mechanism"
  | "WorkedExamples"
  | "Conclusion"
  | "General";

export interface ListItem {
  label?: string;
  text: string;
  subItems?: string[];
}

export interface MathVariable {
  symbol: string;
  meaning: string;
  unit?: string;
}

export interface WorkedExampleTable {
  caption?: string;
  headers: string[];
  rows: string[][];
}

export interface TimelineSubPoint {
  label?: string;
  text: string;
}

export type ExamTrapSeverity = "trap" | "discrepancy" | "typo_in_textbook";

export type StudyGuideBlock =
  | {
      type: "paragraph";
      text: string;
    }
  | {
      type: "bullet_list";
      title?: string;
      items: ListItem[];
    }
  | {
      type: "ordered_list";
      title?: string;
      start?: number;
      items: ListItem[];
    }
  | {
      type: "definition_card";
      term: string;
      englishTerm?: string;
      definition: string;
      note?: string;
      examples?: string[];
    }
  | {
      type: "comparison_table";
      caption?: string;
      headers: string[];
      rows: string[][];
      colWidths?: string[];
    }
  | {
      type: "data_table";
      caption?: string;
      compact?: boolean;
      headers: string[];
      rows: string[][];
      colWidths?: string[];
    }
  | {
      type: "math_block";
      label?: string;
      latex: string;
      variables?: MathVariable[];
    }
  | {
      type: "chem_block";
      label?: string;
      mhchem: string;
      conditions?: string;
      notes?: string;
    }
  | {
      type: "code_block";
      language: string;
      title?: string;
      code: string;
    }
  | {
      type: "svg_diagram";
      id: string;
      caption: string;
      drawInExam?: boolean;
      svg: string;
      fallbackDescription: string;
    }
  | {
      type: "image_ref";
      id: string;
      caption: string;
      src: string;
      sourceRef: string;
      drawInExam?: boolean;
    }
  | {
      type: "worked_example";
      title: string;
      questionRef?: string;
      problem: string;
      steps: string[];
      tables?: WorkedExampleTable[];
      finalAnswer: string;
    }
  | {
      type: "exam_trap";
      severity: ExamTrapSeverity;
      title: string;
      content: string;
      relatedQuestionIds?: string[];
    }
  | {
      type: "timeline_item";
      dateLabel: string;
      headline: string;
      summary?: string;
      subPoints?: TimelineSubPoint[];
      traps?: string[];
    };

export type StudyGuideBlockType = StudyGuideBlock["type"];

export interface StudyGuideSection {
  id: string;
  parentId?: string | null;
  level: 1 | 2 | 3;
  number?: string;
  title: string;
  pedagogicalTag?: PedagogicalTag;
  questionIds: string[];
  bankCoverageNote?: string;
  isBackgroundOnly?: boolean;
  sourcePages?: {
    textbook?: string;
    pdf?: string;
    slide?: string;
  };
  blocks: StudyGuideBlock[];
}

export type GlossaryCategory = "person" | "quote" | "term" | "symbol" | "law";

export interface GlossaryEntry {
  category: GlossaryCategory;
  key: string;
  englishKey?: string;
  summary: string;
  highlightKeywords?: string[];
  sourceRef?: string;
}

export interface KeywordIndexEntry {
  keyword: string;
  sectionIds: string[];
  textbookPages?: string;
  pdfPages?: string;
}

export type QuestionBankType =
  | "essay"
  | "mcq"
  | "calculation"
  | "code"
  | "mixed";

export type CoverageStatus =
  | "covered"
  | "covered_with_discrepancy"
  | "missing";

export interface CoverageMatrixEntry {
  questionId: string;
  subPart?: string;
  questionSummary: string;
  questionType: QuestionBankType;
  answerSectionIds: string[];
  status: CoverageStatus;
  notes?: string;
}

export interface DiscrepancyLogEntry {
  id: string;
  topic: string;
  textbookClaim: string;
  bankClaim: string;
  resolutionNote: string;
  affectedQuestionIds: string[];
}

export interface StudyGuideV1 {
  schemaVersion: "1.0.0";
  metadata: StudyGuideMetadata;
  sections: StudyGuideSection[];
  glossary: GlossaryEntry[];
  keywordIndex: KeywordIndexEntry[];
  coverageMatrix: CoverageMatrixEntry[];
  discrepancyLog: DiscrepancyLogEntry[];
}

export interface SourceInventoryItem {
  id: string;
  title: string;
  type: StudyGuideSourceType;
  fileName: string;
  pageCount?: number;
  pageOffset?: number;
  citationExample?: string;
}

export interface BankManifestItem {
  questionId: string;
  subPart?: string;
  questionSummary: string;
  questionType: QuestionBankType;
  bankAnswer?: string;
  distractorTraps?: string[];
}

export type AuditGateStatus = "PASS" | "FAIL";

export interface AuditGateResult {
  gate: 1 | 2 | 3 | 4;
  name: string;
  status: AuditGateStatus;
  details: string[];
}

export interface StudyGuideAuditReport {
  overallStatus: AuditGateStatus;
  checkedAt: string;
  errorsCount: number;
  warningsCount: number;
  gates: AuditGateResult[];
}
