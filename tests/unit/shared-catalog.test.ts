import { describe, expect, it } from "vitest";
import {
  calculateMasteryFromCardStates,
  mergeSubjectWithSettings,
  type SubjectRecord,
  type UserSubjectSettingsRecord,
} from "@/lib/catalog/shared-catalog";

describe("shared-catalog helpers", () => {
  const baseSubject: SubjectRecord = {
    id: "subj-sys-1",
    userId: "user_system_catalog",
    isSystem: true,
    name: "Cơ sở dữ liệu",
    code: "INT1313",
    slug: "co-so-du-lieu",
    departmentPrefix: "INT",
    examDate: "2026-12-30",
    bufferDays: 2,
    severityWeight: "1.00",
    dailyUnitMinutes: 3,
    targetRetention: "0.90",
    masteryScore: "0.000",
    color: "#2563EB",
    createdAt: new Date("2026-12-01T00:00:00.000Z"),
    updatedAt: new Date("2026-12-01T00:00:00.000Z"),
  };

  it("returns base subject unchanged when user has no custom settings", () => {
    const merged = mergeSubjectWithSettings(baseSubject, null);
    expect(merged).toEqual(baseSubject);
  });

  it("normalizes Date examDate returned by mysql2 driver to YYYY-MM-DD string", () => {
    const merged = mergeSubjectWithSettings(
      {
        ...baseSubject,
        examDate: new Date("2027-01-02T00:00:00.000Z") as unknown as string,
      },
      null
    );
    expect(merged.examDate).toBe("2027-01-02");
  });

  it("merges per-user exam schedule and mastery overrides while preserving system identity", () => {
    const userSettings: UserSubjectSettingsRecord = {
      id: "uss-1",
      userId: "user-abc",
      subjectId: baseSubject.id,
      examDate: "2026-12-20",
      bufferDays: 4,
      severityWeight: "1.40",
      dailyUnitMinutes: 5,
      targetRetention: "0.95",
      masteryScore: "0.725",
      color: "#0D9488",
      createdAt: new Date("2026-12-02T00:00:00.000Z"),
      updatedAt: new Date("2026-12-03T00:00:00.000Z"),
    };

    const merged = mergeSubjectWithSettings(baseSubject, userSettings);
    expect(merged.id).toBe(baseSubject.id);
    expect(merged.name).toBe("Cơ sở dữ liệu");
    expect(merged.code).toBe("INT1313");
    expect(merged.isSystem).toBe(true);
    expect(merged.examDate).toBe("2026-12-20");
    expect(merged.bufferDays).toBe(4);
    expect(merged.severityWeight).toBe("1.40");
    expect(merged.dailyUnitMinutes).toBe(5);
    expect(merged.targetRetention).toBe("0.95");
    expect(merged.masteryScore).toBe("0.725");
    expect(merged.color).toBe("#0D9488");
  });

  it("calculates mastery score accurately across card states", () => {
    expect(calculateMasteryFromCardStates([])).toBe(0);

    const mastery = calculateMasteryFromCardStates([
      { state: "review", lapses: 0, stability: 10 }, // 1.0
      { state: "review", lapses: 2, stability: 2 }, // 0.85
      { state: "learning", lapses: 0, stability: 0 }, // 0.35
      { state: "new", lapses: 0, stability: 0 }, // 0
    ]);
    expect(mastery).toBeCloseTo(2.2 / 4, 4);
  });
});
