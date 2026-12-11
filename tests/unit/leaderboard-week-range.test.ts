import { describe, expect, it } from "vitest";
import { resolveLeaderboardPeriodWindow } from "@/lib/leaderboard/week-range";

describe("resolveLeaderboardPeriodWindow", () => {
  it("computes UTC+7 Monday 00:00 to Sunday 23:59:59.999 for this_week and last_week", () => {
    // 2026-12-09T12:00:00+07:00 is Wednesday Dec 9, 2026
    const wednesday = new Date("2026-12-09T05:00:00.000Z");
    const thisWeek = resolveLeaderboardPeriodWindow("this_week", wednesday);
    const lastWeek = resolveLeaderboardPeriodWindow("last_week", wednesday);
    const allTime = resolveLeaderboardPeriodWindow("all", wednesday);

    // Monday 2026-12-07 00:00:00+07:00 == 2026-12-06T17:00:00.000Z
    expect(thisWeek.start?.toISOString()).toBe("2026-12-06T17:00:00.000Z");
    // Sunday 2026-12-13 23:59:59.999+07:00 == 2026-12-13T16:59:59.999Z
    expect(thisWeek.end?.toISOString()).toBe("2026-12-13T16:59:59.999Z");

    expect(lastWeek.start?.toISOString()).toBe("2026-11-29T17:00:00.000Z");
    expect(lastWeek.end?.toISOString()).toBe("2026-12-06T16:59:59.999Z");

    expect(allTime.start).toBeNull();
    expect(allTime.end).toBeNull();
  });
});
