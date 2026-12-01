import { describe, expect, it } from "vitest";
import {
  allocateLargestRemainder,
  buildPomodoroBlocks,
  calculateDaysLeft,
  computeDailySchedule,
  type SchedulerSubjectInput,
} from "@/lib/fsrs/scheduler";

const SEED_LIKE_SUBJECTS: SchedulerSubjectInput[] = [
  {
    subjectId: "subj_csdl",
    subjectName: "Cơ sở dữ liệu (PTIT)",
    code: "INT1313",
    color: "#2563EB",
    daysLeft: 10,
    bufferDays: 2,
    pendingUnits: 260,
    unitMinutes: 5,
    severityWeight: 1.4,
    masteryScore: 0.35,
    dueCardsCount: 40,
    newCardsCount: 220,
    sqlCount: 12,
    topSqlTaxonomy: "06_relational_division",
  },
  {
    subjectId: "subj_mmt",
    subjectName: "Mạng máy tính",
    code: "INT1332",
    color: "#0D9488",
    daysLeft: 21,
    bufferDays: 2,
    pendingUnits: 620,
    unitMinutes: 3,
    severityWeight: 1.2,
    masteryScore: 0.5,
    dueCardsCount: 100,
    newCardsCount: 520,
    mcqCount: 300,
  },
  {
    subjectId: "subj_trr2",
    subjectName: "Toán rời rạc 2",
    code: "INT1359",
    color: "#7C3AED",
    daysLeft: 35,
    bufferDays: 3,
    pendingUnits: 850,
    unitMinutes: 4,
    severityWeight: 1.1,
    masteryScore: 0.6,
    dueCardsCount: 120,
    newCardsCount: 730,
    mcqCount: 480,
  },
];

describe("scheduler - Largest Remainder Method & FR-06.1 formulas", () => {
  it("sums allocated minutes to EXACTLY 240 using Largest Remainder Method", () => {
    const weights = [1 / 3, 1 / 3, 1 / 3];
    const allocated = allocateLargestRemainder(weights, 240);
    expect(allocated).toEqual([80, 80, 80]);
    expect(allocated.reduce((a, b) => a + b, 0)).toBe(240);

    // Non-divisible fractional weights
    const awkwardWeights = [17.123, 29.456, 41.789, 11.632];
    const allocatedAwkward = allocateLargestRemainder(awkwardWeights, 240);
    expect(allocatedAwkward.every((m) => Number.isInteger(m) && m >= 0)).toBe(
      true
    );
    expect(allocatedAwkward.reduce((a, b) => a + b, 0)).toBe(240);
  });

  it("computes exact FR-06.1 D_eff, E_i, P_i, Phi_i and sum(allocated_mins) = 240", () => {
    const subjects: SchedulerSubjectInput[] = [
      {
        subjectId: "s1",
        subjectName: "Môn A",
        daysLeft: 10,
        bufferDays: 2,
        pendingUnits: 30,
        unitMinutes: 5,
        severityWeight: 1.4,
        masteryScore: 0.35,
      },
      {
        subjectId: "s2",
        subjectName: "Môn B",
        daysLeft: 21,
        bufferDays: 2,
        pendingUnits: 40,
        unitMinutes: 3,
        severityWeight: 1.2,
        masteryScore: 0.5,
      },
      {
        subjectId: "s3",
        subjectName: "Môn C",
        daysLeft: 1,
        bufferDays: 3, // daysLeft < bufferDays -> D_eff clamped to 1
        pendingUnits: 10,
        unitMinutes: 4,
        severityWeight: 1.1,
        masteryScore: 0.6,
      },
    ];

    const result = computeDailySchedule(subjects, 240, {
      planDate: "2026-12-01",
    });

    const totalAllocated = result.allocations.reduce(
      (sum, a) => sum + a.allocated_mins,
      0
    );
    expect(totalAllocated).toBe(240);

    const a1 = result.allocations[0];
    // D_eff = max(1, 10 - 2) = 8
    expect(a1.effective_days).toBe(8);
    // E_1 = 30 * 5 * (1 - 0.4 * 0.35) = 150 * 0.86 = 129
    expect(a1.effective_workload_e).toBeCloseTo(129, 3);
    // P_1 = 129 / 8 = 16.125
    expect(a1.daily_pressure_p).toBeCloseTo(16.125, 3);
    // Phi_1 = 16.125 * 1.4 * (1 + 0.5 * 0.65) = 16.125 * 1.4 * 1.325 = 29.911875
    expect(a1.priority_score_phi).toBeCloseTo(29.912, 3);
    // daysLeft = 10 <= 14 -> target_retention = 0.95
    expect(a1.target_retention).toBe(0.95);

    const a2 = result.allocations[1];
    expect(a2.target_retention).toBe(0.9);

    const a3 = result.allocations[2];
    expect(a3.effective_days).toBe(1);
    expect(a3.target_retention).toBe(0.95);
  });

  it("handles 0-subject, 0-unit, and mixed 0-unit subjects gracefully", () => {
    const empty = computeDailySchedule([], 240);
    expect(empty.allocations).toEqual([]);
    expect(empty.overloadRatio).toBe(0);
    expect(empty.recoveryOptions).toEqual([]);

    const zeroUnits = computeDailySchedule(
      [
        {
          subjectId: "s_zero",
          subjectName: "Môn trống",
          daysLeft: 10,
          bufferDays: 2,
          pendingUnits: 0,
          unitMinutes: 5,
          severityWeight: 1.0,
          masteryScore: 0.5,
        },
      ],
      240
    );
    expect(zeroUnits.overloadRatio).toBe(0);
    expect(zeroUnits.allocations[0].allocated_mins).toBe(0);
    expect(zeroUnits.allocations[0].pomodoro_blocks).toEqual([]);

    const mixed = computeDailySchedule(
      [
        {
          subjectId: "s_zero",
          subjectName: "Môn đã xong",
          daysLeft: 10,
          bufferDays: 2,
          pendingUnits: 0,
          unitMinutes: 5,
          severityWeight: 1.0,
          masteryScore: 1.0,
        },
        {
          subjectId: "s_active_1",
          subjectName: "Môn đang học 1",
          daysLeft: 12,
          bufferDays: 2,
          pendingUnits: 20,
          unitMinutes: 5,
          severityWeight: 1.3,
          masteryScore: 0.2,
        },
        {
          subjectId: "s_active_2",
          subjectName: "Môn đang học 2",
          daysLeft: 20,
          bufferDays: 2,
          pendingUnits: 30,
          unitMinutes: 4,
          severityWeight: 1.0,
          masteryScore: 0.4,
        },
      ],
      240
    );
    expect(mixed.allocations[0].allocated_mins).toBe(0);
    expect(
      mixed.allocations.reduce((sum, a) => sum + a.allocated_mins, 0)
    ).toBe(240);
  });

  it("triggers Overload > 1.0 and generates all 3 recovery modes", () => {
    const result = computeDailySchedule(SEED_LIKE_SUBJECTS, 240, {
      planDate: "2026-12-01",
    });

    expect(result.overloadRatio).toBeGreaterThan(1.0);
    expect(result.recoveryOptions).toHaveLength(3);

    const modes = result.recoveryOptions.map((o) => o.mode);
    expect(modes).toEqual([
      "increase_budget",
      "compress_buffer",
      "core_80_20",
    ]);

    const incOpt = result.recoveryOptions[0];
    expect(incOpt.extra_mins).toBe(
      Math.ceil(result.totalDailyPressureP - 240)
    );
    expect(incOpt.suggested_budget_mins).toBe(240 + (incOpt.extra_mins ?? 0));

    // Mode 1: increase_budget resolves overload (<= 1.0)
    const afterBudget = computeDailySchedule(
      SEED_LIKE_SUBJECTS,
      incOpt.suggested_budget_mins!,
      { recoveryMode: "increase_budget" }
    );
    expect(afterBudget.overloadRatio).toBeLessThanOrEqual(1.0);
    expect(
      afterBudget.allocations.reduce((s, a) => s + a.allocated_mins, 0)
    ).toBe(incOpt.suggested_budget_mins);

    // Mode 2: compress_buffer targets lowest-priority subject (subj_trr2)
    const compressOpt = result.recoveryOptions[1];
    expect(compressOpt.target_subject_id).toBe("subj_trr2");
    expect(compressOpt.from_buffer_days).toBe(3);
    expect(compressOpt.to_buffer_days).toBe(1);

    const compressedSubjects = SEED_LIKE_SUBJECTS.map((s) =>
      s.subjectId === compressOpt.target_subject_id
        ? { ...s, bufferDays: compressOpt.to_buffer_days! }
        : s
    );
    const afterCompress = computeDailySchedule(compressedSubjects, 240, {
      recoveryMode: "compress_buffer",
    });
    expect(afterCompress.totalDailyPressureP).toBeLessThan(
      result.totalDailyPressureP
    );

    // Mode 3: core_80_20 focuses 80% on lowest-priority subject and marks its blocks
    const coreOpt = result.recoveryOptions[2];
    expect(coreOpt.target_subject_id).toBe("subj_trr2");
    const afterCore = computeDailySchedule(SEED_LIKE_SUBJECTS, 240, {
      recoveryMode: "core_80_20",
    });
    const trr2Alloc = afterCore.allocations.find(
      (a) => a.subject_id === "subj_trr2"
    );
    const csdlAlloc = afterCore.allocations.find(
      (a) => a.subject_id === "subj_csdl"
    );
    const prevCsdlAlloc = result.allocations.find(
      (a) => a.subject_id === "subj_csdl"
    );

    expect(trr2Alloc?.is_core_80_20).toBe(true);
    expect(trr2Alloc?.pomodoro_blocks[0]?.focus_task).toContain("Cốt lõi 80/20");
    expect(csdlAlloc!.allocated_mins).toBeGreaterThanOrEqual(
      prevCsdlAlloc!.allocated_mins
    );
    expect(
      afterCore.allocations.reduce((s, a) => s + a.allocated_mins, 0)
    ).toBe(240);
  });

  it("converts allocated minutes into 25-min Pomodoro blocks + remainder block", () => {
    const blocks = buildPomodoroBlocks(65, SEED_LIKE_SUBJECTS[0]);
    expect(blocks).toHaveLength(3);
    expect(blocks[0]).toMatchObject({
      label: "Phiên Pomodoro 1",
      minutes: 25,
      done: false,
    });
    expect(blocks[1]).toMatchObject({
      label: "Phiên Pomodoro 2",
      minutes: 25,
      done: false,
    });
    expect(blocks[2]).toMatchObject({
      label: "Phiên nhanh",
      minutes: 15,
      done: false,
    });
    expect(blocks.reduce((sum, b) => sum + b.minutes, 0)).toBe(65);
  });

  it("computes Vietnam calendar daysLeft accurately", () => {
    // 2026-12-01T20:00:00Z = 2026-12-02 03:00:00 (+07:00)
    const now = new Date("2026-12-01T20:00:00.000Z");
    expect(calculateDaysLeft("2026-12-12", now)).toBe(10);
    expect(calculateDaysLeft("2026-11-20", now)).toBe(0);
  });
});
