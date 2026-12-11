export type LeaderboardPeriod = "this_week" | "last_week" | "all";

const HCM_OFFSET_MS = 7 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

export interface PeriodWindow {
  start: Date | null;
  end: Date | null;
  label: string;
}

/**
 * Tính khung tuần theo giờ Việt Nam (UTC+7), từ Thứ 2 00:00:00 đến Chủ nhật 23:59:59.999.
 */
export function resolveLeaderboardPeriodWindow(
  period: LeaderboardPeriod,
  now: Date = new Date()
): PeriodWindow {
  if (period === "all") {
    return {
      start: null,
      end: null,
      label: "Toàn thời gian",
    };
  }

  const hcmNowMs = now.getTime() + HCM_OFFSET_MS;
  const hcmDate = new Date(hcmNowMs);
  const dayOfWeek = hcmDate.getUTCDay(); // 0 = Sun, 1 = Mon, ...
  const daysSinceMonday = (dayOfWeek + 6) % 7;

  const hcmMidnightTodayMs = Date.UTC(
    hcmDate.getUTCFullYear(),
    hcmDate.getUTCMonth(),
    hcmDate.getUTCDate()
  );
  const thisMondayHcmMs = hcmMidnightTodayMs - daysSinceMonday * DAY_MS;

  if (period === "this_week") {
    const startUtc = new Date(thisMondayHcmMs - HCM_OFFSET_MS);
    const endUtc = new Date(thisMondayHcmMs + 7 * DAY_MS - 1 - HCM_OFFSET_MS);
    return {
      start: startUtc,
      end: endUtc,
      label: "Tuần này (chốt 23:59 Chủ nhật)",
    };
  }

  const lastMondayHcmMs = thisMondayHcmMs - 7 * DAY_MS;
  const startUtc = new Date(lastMondayHcmMs - HCM_OFFSET_MS);
  const endUtc = new Date(thisMondayHcmMs - 1 - HCM_OFFSET_MS);
  return {
    start: startUtc,
    end: endUtc,
    label: "Tuần trước",
  };
}
