import type { AllocationItem, PomodoroBlock } from "@/lib/db/schema";

export type RecoveryMode =
  | "none"
  | "increase_budget"
  | "compress_buffer"
  | "core_80_20";

export interface SchedulerSubjectInput {
  subjectId: string;
  subjectName: string;
  code?: string | null;
  color?: string;
  examDate?: string;
  daysLeft: number;
  bufferDays: number;
  pendingUnits: number;
  unitMinutes: number;
  severityWeight: number;
  masteryScore: number;
  dueCardsCount?: number;
  newCardsCount?: number;
  sqlCount?: number;
  essayCount?: number;
  mcqCount?: number;
  topSqlTaxonomy?: string | null;
}

export interface RecoveryOption {
  mode: Exclude<RecoveryMode, "none">;
  label: string;
  suggested_budget_mins?: number;
  extra_mins?: number;
  target_subject_id?: string;
  from_buffer_days?: number;
  to_buffer_days?: number;
}

export interface ComputedSubjectAllocation extends AllocationItem {
  color: string;
  code: string | null;
  exam_date: string | null;
  buffer_days: number;
  severity_weight: number;
  mastery_score: number;
  pending_units: number;
  due_cards_count: number;
  effective_workload_e: number;
  daily_pressure_p: number;
  priority_score_phi: number;
  is_core_80_20?: boolean;
}

export interface DailyScheduleResult {
  planDate: string;
  dailyBudgetMins: number;
  overloadRatio: number;
  totalDailyPressureP: number;
  recoveryMode: RecoveryMode;
  recoveryOptions: RecoveryOption[];
  allocations: ComputedSubjectAllocation[];
}

export interface ComputeDailyScheduleOptions {
  planDate?: string;
  recoveryMode?: RecoveryMode;
  previousBlocksBySubject?: Map<string, PomodoroBlock[]>;
}

const VN_OFFSET_MS = 7 * 60 * 60 * 1000;

/**
 * Returns the current date string (YYYY-MM-DD) in Asia/Ho_Chi_Minh (UTC+7).
 */
export function getVietnamDateString(now: Date = new Date()): string {
  const vnDate = new Date(now.getTime() + VN_OFFSET_MS);
  const year = vnDate.getUTCFullYear();
  const month = String(vnDate.getUTCMonth() + 1).padStart(2, "0");
  const day = String(vnDate.getUTCDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

/**
 * Calculates calendar days left from today (Asia/Ho_Chi_Minh) to examDate (YYYY-MM-DD), clamped >= 0.
 */
export function calculateDaysLeft(
  examDate: string,
  now: Date = new Date()
): number {
  const todayStr = getVietnamDateString(now);
  const examMs = Date.parse(`${examDate}T00:00:00.000Z`);
  const todayMs = Date.parse(`${todayStr}T00:00:00.000Z`);
  if (Number.isNaN(examMs) || Number.isNaN(todayMs)) {
    return 0;
  }
  return Math.max(0, Math.round((examMs - todayMs) / 86_400_000));
}

/**
 * Returns effective target retention per FR-06.2:
 * 0.90 normally; 0.95 when daysLeft <= 14 (capped at 0.97).
 */
export function getSchedulerTargetRetention(daysLeft: number): number {
  const retention = daysLeft <= 14 ? 0.95 : 0.90;
  return Math.min(0.97, retention);
}

/**
 * Converts allocated minutes into 25-minute Pomodoro blocks plus an optional remainder quick block.
 */
export function buildPomodoroBlocks(
  allocatedMins: number,
  subject: SchedulerSubjectInput,
  options?: {
    isCore8020?: boolean;
    previousBlocks?: PomodoroBlock[];
  }
): PomodoroBlock[] {
  if (allocatedMins <= 0) {
    return [];
  }

  const fullBlocks = Math.floor(allocatedMins / 25);
  const remainder = allocatedMins % 25;
  const blocks: PomodoroBlock[] = [];

  const taskPool: string[] = [];
  const dueCount = subject.dueCardsCount ?? 0;
  const newCount = subject.newCardsCount ?? 0;
  const sqlCount = subject.sqlCount ?? 0;
  const essayCount = subject.essayCount ?? 0;
  const mcqCount = subject.mcqCount ?? 0;

  if (dueCount > 0) {
    taskPool.push(`Ôn ${dueCount} thẻ FSRS đến hạn`);
  }
  if (sqlCount > 0) {
    const taxLabel = subject.topSqlTaxonomy
      ? ` nhóm ${subject.topSqlTaxonomy}`
      : "";
    taskPool.push(`Giải ${Math.min(2, sqlCount)} bài SQL${taxLabel}`);
  }
  if (essayCount > 0) {
    taskPool.push(`Luyện ${Math.min(2, essayCount)} câu tự luận RAG`);
  }
  if (mcqCount > 0) {
    taskPool.push("Làm đề trộn Interleaved CBT");
  }
  if (newCount > 0) {
    taskPool.push(`Học ${Math.min(10, newCount)} thẻ mới`);
  }
  if (taskPool.length === 0) {
    taskPool.push(`Ôn tập trọng tâm ${subject.subjectName}`);
  }

  const coreSuffix = options?.isCore8020 ? " (Cốt lõi 80/20)" : "";

  for (let i = 0; i < fullBlocks; i++) {
    const baseTask = taskPool[i % taskPool.length];
    const prevDone = options?.previousBlocks?.[i]?.done ?? false;
    blocks.push({
      label: `Phiên Pomodoro ${i + 1}`,
      minutes: 25,
      focus_task: `${baseTask}${coreSuffix}`,
      done: prevDone,
    });
  }

  if (remainder > 0) {
    const prevDone = options?.previousBlocks?.[fullBlocks]?.done ?? false;
    const quickTask =
      dueCount > 0
        ? `Rà soát thẻ sai & củng cố nhanh${coreSuffix}`
        : `Tổng hợp ghi chú trọng tâm${coreSuffix}`;
    blocks.push({
      label: "Phiên nhanh",
      minutes: remainder,
      focus_task: quickTask,
      done: prevDone,
    });
  }

  return blocks;
}

/**
 * Selects the lowest-priority subject for recovery actions (compress_buffer / core_80_20).
 */
export function findLowestPrioritySubject<
  T extends {
    subjectId: string;
    priorityScorePhi: number;
    severityWeight: number;
    daysLeft: number;
    bufferDays: number;
  },
>(items: T[], requirePositiveBuffer = false): T | null {
  const candidates = requirePositiveBuffer
    ? items.filter((item) => item.bufferDays > 0)
    : items;

  if (candidates.length === 0) {
    return items.length > 0 ? items[items.length - 1] : null;
  }

  const sorted = [...candidates].sort((a, b) => {
    if (a.severityWeight !== b.severityWeight) {
      return a.severityWeight - b.severityWeight;
    }
    if (a.priorityScorePhi !== b.priorityScorePhi) {
      return a.priorityScorePhi - b.priorityScorePhi;
    }
    return b.daysLeft - a.daysLeft;
  });

  return sorted[0] ?? null;
}

/**
 * Allocates integer minutes across items via the Largest Remainder Method (Hamilton method)
 * so that the sum of allocated minutes equals exactly `budget` when `sum(weights) > 0`.
 */
export function allocateLargestRemainder(
  weights: number[],
  budget: number
): number[] {
  const safeBudget = Math.max(0, Math.round(budget));
  const n = weights.length;
  if (n === 0 || safeBudget === 0) {
    return new Array<number>(n).fill(0);
  }

  const sanitized = weights.map((w) => (Number.isFinite(w) && w > 0 ? w : 0));
  const totalWeight = sanitized.reduce((acc, w) => acc + w, 0);

  if (totalWeight <= 0) {
    return new Array<number>(n).fill(0);
  }

  const raw = sanitized.map((w) => (safeBudget * w) / totalWeight);
  const floors = raw.map((val) => Math.floor(val));
  const allocatedSum = floors.reduce((acc, val) => acc + val, 0);
  const remainderToDistribute = safeBudget - allocatedSum;

  const ranked = raw
    .map((val, index) => ({
      index,
      remainder: val - floors[index],
      weight: sanitized[index],
    }))
    .filter((entry) => entry.weight > 0)
    .sort((a, b) => {
      if (Math.abs(b.remainder - a.remainder) > 1e-12) {
        return b.remainder - a.remainder;
      }
      if (Math.abs(b.weight - a.weight) > 1e-12) {
        return b.weight - a.weight;
      }
      return a.index - b.index;
    });

  for (let i = 0; i < remainderToDistribute && i < ranked.length; i++) {
    floors[ranked[i].index] += 1;
  }

  return floors;
}

export interface SubjectRowInput {
  id: string;
  name: string;
  code: string | null;
  examDate: string;
  bufferDays: number;
  severityWeight: string | number;
  dailyUnitMinutes: number;
  masteryScore: string | number;
  color: string;
}

export interface StudyItemRowInput {
  id: string;
  subjectId: string;
  itemType: "mcq" | "essay" | "sql";
  taxonomyTag: string | null;
}

export interface FsrsCardRowInput {
  studyItemId: string;
  state: "new" | "learning" | "review" | "relearning";
  due: Date;
}

/**
 * Returns the end of today (23:59:59.999) in Asia/Ho_Chi_Minh as a UTC Date.
 */
export function getEndOfVietnamDay(now: Date = new Date()): Date {
  const vnDate = new Date(now.getTime() + VN_OFFSET_MS);
  const endVnUtc = Date.UTC(
    vnDate.getUTCFullYear(),
    vnDate.getUTCMonth(),
    vnDate.getUTCDate(),
    23,
    59,
    59,
    999
  );
  return new Date(endVnUtc - VN_OFFSET_MS);
}

/**
 * Aggregates DB subject, study_item, and fsrs_card rows into SchedulerSubjectInput[].
 */
export function buildSchedulerInputsFromRecords(
  subjectRows: SubjectRowInput[],
  itemRows: StudyItemRowInput[],
  cardRows: FsrsCardRowInput[],
  now: Date = new Date()
): SchedulerSubjectInput[] {
  const endOfToday = getEndOfVietnamDay(now);
  const cardByItemId = new Map<string, FsrsCardRowInput>();
  for (const card of cardRows) {
    cardByItemId.set(card.studyItemId, card);
  }

  return subjectRows.map((subj) => {
    const subjItems = itemRows.filter((item) => item.subjectId === subj.id);
    let pendingUnits = 0;
    let dueCardsCount = 0;
    let newCardsCount = 0;
    let sqlCount = 0;
    let essayCount = 0;
    let mcqCount = 0;
    let topSqlTaxonomy: string | null = null;

    for (const item of subjItems) {
      const card = cardByItemId.get(item.id);
      const isNew = !card || card.state === "new";
      const isDue = card ? card.due.getTime() <= endOfToday.getTime() : true;

      if (isNew || isDue) {
        pendingUnits += 1;
        if (isNew) {
          newCardsCount += 1;
        } else {
          dueCardsCount += 1;
        }
        if (item.itemType === "sql") {
          sqlCount += 1;
          if (!topSqlTaxonomy && item.taxonomyTag) {
            topSqlTaxonomy = item.taxonomyTag;
          }
        } else if (item.itemType === "essay") {
          essayCount += 1;
        } else {
          mcqCount += 1;
        }
      }
    }

    return {
      subjectId: subj.id,
      subjectName: subj.name,
      code: subj.code,
      color: subj.color,
      examDate: subj.examDate,
      daysLeft: calculateDaysLeft(subj.examDate, now),
      bufferDays: Number(subj.bufferDays),
      pendingUnits,
      unitMinutes: Number(subj.dailyUnitMinutes),
      severityWeight: Number(subj.severityWeight),
      masteryScore: Number(subj.masteryScore),
      dueCardsCount,
      newCardsCount,
      sqlCount,
      essayCount,
      mcqCount,
      topSqlTaxonomy,
    };
  });
}

/**
 * Computes the FR-06.1 dynamic daily schedule across subjects.
 */
export function computeDailySchedule(
  subjectsInput: SchedulerSubjectInput[],
  dailyBudgetMins: number,
  options: ComputeDailyScheduleOptions = {}
): DailyScheduleResult {
  const planDate = options.planDate ?? getVietnamDateString();
  const recoveryMode = options.recoveryMode ?? "none";
  const safeBudget = Math.max(0, Math.round(dailyBudgetMins));

  if (subjectsInput.length === 0) {
    return {
      planDate,
      dailyBudgetMins: safeBudget,
      overloadRatio: 0,
      totalDailyPressureP: 0,
      recoveryMode,
      recoveryOptions: [],
      allocations: [],
    };
  }

  // First pass computes baseline metrics to identify lowest-priority subject when core_80_20 is active.
  const baseline = subjectsInput.map((subj) => {
    const daysLeft = Math.max(0, Math.floor(subj.daysLeft));
    const bufferDays = Math.max(0, Math.floor(subj.bufferDays));
    const dEff = Math.max(1, daysLeft - bufferDays);
    const pendingUnits = Math.max(0, subj.pendingUnits);
    const unitMinutes = Math.max(1, subj.unitMinutes);
    const masteryScore = Math.min(1, Math.max(0, subj.masteryScore));
    const severityWeight = Math.max(0.1, subj.severityWeight);

    const e = pendingUnits * unitMinutes * (1 - 0.4 * masteryScore);
    const p = e / dEff;
    const phi = p * severityWeight * (1 + 0.5 * (1 - masteryScore));

    return {
      subj,
      daysLeft,
      bufferDays,
      dEff,
      pendingUnits,
      unitMinutes,
      masteryScore,
      severityWeight,
      e,
      p,
      phi,
    };
  });

  const coreTarget =
    recoveryMode === "core_80_20"
      ? findLowestPrioritySubject(
          baseline.map((b) => ({
            subjectId: b.subj.subjectId,
            priorityScorePhi: b.phi,
            severityWeight: b.severityWeight,
            daysLeft: b.daysLeft,
            bufferDays: b.bufferDays,
          })),
          false
        )
      : null;

  const adjusted = baseline.map((item) => {
    const isCoreTarget =
      coreTarget !== null && item.subj.subjectId === coreTarget.subjectId;
    if (!isCoreTarget) {
      return { ...item, isCore8020: false };
    }

    const effectiveUnits =
      item.pendingUnits > 0 ? Math.max(1, Math.round(item.pendingUnits * 0.8)) : 0;
    const e = effectiveUnits * item.unitMinutes * (1 - 0.4 * item.masteryScore);
    const p = e / item.dEff;
    const phi = p * item.severityWeight * (1 + 0.5 * (1 - item.masteryScore));

    return {
      ...item,
      pendingUnits: effectiveUnits,
      e,
      p,
      phi,
      isCore8020: true,
    };
  });

  const totalDailyPressureP = adjusted.reduce((sum, item) => sum + item.p, 0);
  const overloadRatio =
    safeBudget > 0
      ? Number((totalDailyPressureP / safeBudget).toFixed(3))
      : totalDailyPressureP > 0
        ? 99.999
        : 0;

  const allocatedMinutes = allocateLargestRemainder(
    adjusted.map((item) => item.phi),
    safeBudget
  );

  const allocations: ComputedSubjectAllocation[] = adjusted.map((item, idx) => {
    const allocatedMins = allocatedMinutes[idx] ?? 0;
    const prevBlocks = options.previousBlocksBySubject?.get(
      item.subj.subjectId
    );
    const pomodoroBlocks = buildPomodoroBlocks(allocatedMins, item.subj, {
      isCore8020: item.isCore8020,
      previousBlocks: prevBlocks,
    });
    const completedMins = pomodoroBlocks
      .filter((b) => b.done)
      .reduce((sum, b) => sum + b.minutes, 0);

    return {
      subject_id: item.subj.subjectId,
      subject_name: item.subj.subjectName,
      days_left: item.daysLeft,
      effective_days: item.dEff,
      target_retention: getSchedulerTargetRetention(item.daysLeft),
      allocated_mins: allocatedMins,
      completed_mins: completedMins,
      pomodoro_blocks: pomodoroBlocks,
      color: item.subj.color ?? "#2563EB",
      code: item.subj.code ?? null,
      exam_date: item.subj.examDate ?? null,
      buffer_days: item.bufferDays,
      severity_weight: item.severityWeight,
      mastery_score: item.masteryScore,
      pending_units: item.pendingUnits,
      due_cards_count: item.subj.dueCardsCount ?? 0,
      effective_workload_e: Number(item.e.toFixed(3)),
      daily_pressure_p: Number(item.p.toFixed(3)),
      priority_score_phi: Number(item.phi.toFixed(3)),
      is_core_80_20: item.isCore8020,
    };
  });

  const recoveryOptions: RecoveryOption[] = [];
  if (overloadRatio > 1.0) {
    const extraMins = Math.max(1, Math.ceil(totalDailyPressureP - safeBudget));
    const suggestedBudget = safeBudget + extraMins;

    recoveryOptions.push({
      mode: "increase_budget",
      label: `Tăng quỹ hôm nay lên ${suggestedBudget} phút (+${extraMins} phút)`,
      suggested_budget_mins: suggestedBudget,
      extra_mins: extraMins,
    });

    const bufferTarget = findLowestPrioritySubject(
      adjusted.map((b) => ({
        subjectId: b.subj.subjectId,
        subjectName: b.subj.subjectName,
        priorityScorePhi: b.phi,
        severityWeight: b.severityWeight,
        daysLeft: b.daysLeft,
        bufferDays: b.bufferDays,
      })),
      true
    );

    if (bufferTarget) {
      const toBuffer =
        bufferTarget.bufferDays >= 2 ? bufferTarget.bufferDays - 2 : 0;
      recoveryOptions.push({
        mode: "compress_buffer",
        label: `Giảm ngày đệm môn ${bufferTarget.subjectName} từ ${bufferTarget.bufferDays} xuống ${toBuffer} ngày`,
        target_subject_id: bufferTarget.subjectId,
        from_buffer_days: bufferTarget.bufferDays,
        to_buffer_days: toBuffer,
      });
    }

    const coreCandidate = findLowestPrioritySubject(
      adjusted.map((b) => ({
        subjectId: b.subj.subjectId,
        subjectName: b.subj.subjectName,
        priorityScorePhi: b.phi,
        severityWeight: b.severityWeight,
        daysLeft: b.daysLeft,
        bufferDays: b.bufferDays,
      })),
      false
    );

    if (coreCandidate) {
      recoveryOptions.push({
        mode: "core_80_20",
        label: `Chuyển môn ${coreCandidate.subjectName} sang chế độ cốt lõi 80/20`,
        target_subject_id: coreCandidate.subjectId,
      });
    }
  }

  return {
    planDate,
    dailyBudgetMins: safeBudget,
    overloadRatio,
    totalDailyPressureP: Number(totalDailyPressureP.toFixed(3)),
    recoveryMode,
    recoveryOptions,
    allocations,
  };
}
