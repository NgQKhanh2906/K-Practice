import { z } from "zod";
import { subjects } from "@/lib/db/schema";

export const SUBJECT_COLOR_PRESETS = [
  "#2563EB",
  "#0D9488",
  "#7C3AED",
  "#D97706",
  "#DC2626",
  "#4F46E5",
] as const;

export function buildSubjectSlug(name: string, fallbackId?: string): string {
  const folded = name
    .normalize("NFC")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  if (folded) return folded.slice(0, 80);
  return fallbackId ? `mon-${fallbackId.slice(0, 8)}` : "mon-hoc";
}

export function deriveDepartmentPrefix(
  code?: string | null,
  name?: string | null
): string | null {
  const rawCode = (code ?? "").trim().toUpperCase();
  const codeMatch = rawCode.match(/^([A-Z]{2,5})\d/);
  if (codeMatch) {
    return codeMatch[1];
  }
  const lettersOnly = rawCode.match(/^([A-Z]{2,5})$/);
  if (lettersOnly) {
    return lettersOnly[1];
  }
  const normalizedName = (name ?? "").toLowerCase();
  if (
    normalizedName.includes("lịch sử đảng") ||
    normalizedName.includes("triết học") ||
    normalizedName.includes("kinh tế chính trị") ||
    normalizedName.includes("chủ nghĩa xã hội") ||
    normalizedName.includes("tư tưởng hồ chí minh") ||
    normalizedName.includes("giải tích") ||
    normalizedName.includes("đại số")
  ) {
    return "BAS";
  }
  if (
    normalizedName.includes("cơ sở dữ liệu") ||
    normalizedName.includes("hệ điều hành") ||
    normalizedName.includes("mạng máy tính") ||
    normalizedName.includes("lập trình") ||
    normalizedName.includes("cấu trúc dữ liệu") ||
    normalizedName.includes("công nghệ phần mềm")
  ) {
    return "INT";
  }
  return null;
}

export function getTodayHcmDateString(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Ho_Chi_Minh",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

export function isValidCalendarDate(dateStr: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return false;
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

export function computeDaysLeft(examDate: string, todayStr: string): number {
  const [ey, em, ed] = examDate.split("-").map(Number);
  const [ty, tm, td] = todayStr.split("-").map(Number);
  const examMs = Date.UTC(ey, em - 1, ed);
  const todayMs = Date.UTC(ty, tm - 1, td);
  return Math.max(0, Math.round((examMs - todayMs) / 86_400_000));
}

export const createSubjectSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Tên môn học không được để trống.")
    .max(160, "Tên môn học tối đa 160 ký tự."),
  code: z
    .string()
    .trim()
    .max(32, "Mã học phần tối đa 32 ký tự.")
    .optional()
    .nullable(),
  exam_date: z
    .string()
    .refine(
      isValidCalendarDate,
      "Ngày thi không hợp lệ (định dạng YYYY-MM-DD)."
    )
    .refine(
      (val) => val >= getTodayHcmDateString(),
      "Ngày thi phải từ hôm nay trở đi."
    ),
  buffer_days: z
    .number()
    .int("Số ngày đệm phải là số nguyên.")
    .min(0, "Số ngày đệm tối thiểu là 0.")
    .max(7, "Số ngày đệm tối đa là 7.")
    .default(2),
  severity_weight: z
    .number()
    .min(0.8, "Trọng số tối thiểu là 0.8.")
    .max(1.5, "Trọng số tối đa là 1.5.")
    .default(1.0),
  daily_unit_minutes: z
    .number()
    .int("Thời lượng đơn vị phải là số nguyên.")
    .min(1, "Thời lượng đơn vị tối thiểu 1 phút.")
    .max(60, "Thời lượng đơn vị tối đa 60 phút.")
    .default(3),
  color: z.enum(SUBJECT_COLOR_PRESETS).default("#2563EB"),
});

export const updateSubjectSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Tên môn học không được để trống.")
    .max(160, "Tên môn học tối đa 160 ký tự.")
    .optional(),
  code: z
    .string()
    .trim()
    .max(32, "Mã học phần tối đa 32 ký tự.")
    .optional()
    .nullable(),
  exam_date: z
    .string()
    .refine(
      isValidCalendarDate,
      "Ngày thi không hợp lệ (định dạng YYYY-MM-DD)."
    )
    .refine(
      (val) => val >= getTodayHcmDateString(),
      "Ngày thi phải từ hôm nay trở đi."
    )
    .optional(),
  buffer_days: z
    .number()
    .int("Số ngày đệm phải là số nguyên.")
    .min(0, "Số ngày đệm tối thiểu là 0.")
    .max(7, "Số ngày đệm tối đa là 7.")
    .optional(),
  severity_weight: z
    .number()
    .min(0.8, "Trọng số tối thiểu là 0.8.")
    .max(1.5, "Trọng số tối đa là 1.5.")
    .optional(),
  daily_unit_minutes: z
    .number()
    .int("Thời lượng đơn vị phải là số nguyên.")
    .min(1, "Thời lượng đơn vị tối thiểu 1 phút.")
    .max(60, "Thời lượng đơn vị tối đa 60 phút.")
    .optional(),
  color: z.enum(SUBJECT_COLOR_PRESETS).optional(),
});

export function serializeSubject(
  row: typeof subjects.$inferSelect,
  dueCardsCount: number,
  pendingVerifyCount: number,
  todayStr: string = getTodayHcmDateString()
) {
  const daysLeft = computeDaysLeft(row.examDate, todayStr);
  const targetRetention = daysLeft <= 14 ? 0.95 : Number(row.targetRetention);
  const slug = row.slug || buildSubjectSlug(row.name, row.id);
  const departmentPrefix =
    row.departmentPrefix ?? deriveDepartmentPrefix(row.code, row.name);
  return {
    id: row.id,
    is_system: row.isSystem,
    name: row.name,
    code: row.code,
    slug,
    department_prefix: departmentPrefix,
    exam_date: row.examDate,
    buffer_days: row.bufferDays,
    severity_weight: Number(row.severityWeight),
    daily_unit_minutes: row.dailyUnitMinutes,
    target_retention: targetRetention,
    mastery_score: Number(row.masteryScore),
    color: row.color,
    days_left: daysLeft,
    due_cards_count: dueCardsCount,
    pending_verify_count: pendingVerifyCount,
    created_at: row.createdAt.toISOString(),
    updated_at: row.updatedAt.toISOString(),
  };
}
