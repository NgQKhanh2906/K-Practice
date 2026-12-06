export interface NumericParseOptions {
  min?: number;
  max?: number;
  integer?: boolean;
  label?: string;
}

export interface NumericParseResult {
  valid: boolean;
  value: number | null;
  error: string | null;
}

/**
 * Sanitizes raw text typed into a numeric input while explicitly preserving
 * empty strings ("") and intermediate decimal entries ("0.") so users can
 * clear and retype freely without forced fallback values.
 */
export function sanitizeNumericDraft(
  raw: string,
  options?: { allowDecimal?: boolean }
): string {
  const allowDecimal = Boolean(options?.allowDecimal);
  const normalized = allowDecimal ? raw.replace(/,/g, ".") : raw;

  let out = "";
  let seenDot = false;

  for (const ch of normalized) {
    if (ch >= "0" && ch <= "9") {
      out += ch;
    } else if (allowDecimal && ch === "." && !seenDot) {
      out += out.length === 0 ? "0." : ".";
      seenDot = true;
    }
  }

  return out;
}

export function clampNumericValue(
  value: number,
  options?: Pick<NumericParseOptions, "min" | "max" | "integer">
): number {
  let next = options?.integer ? Math.round(value) : value;
  if (typeof options?.min === "number") {
    next = Math.max(options.min, next);
  }
  if (typeof options?.max === "number") {
    next = Math.min(options.max, next);
  }
  return next;
}

export function parseNumericDraft(
  raw: string,
  options: NumericParseOptions = {}
): NumericParseResult {
  const label = options.label ?? "Giá trị";
  const trimmed = raw.trim();

  if (!trimmed || trimmed === ".") {
    return {
      valid: false,
      value: null,
      error: `Vui lòng nhập ${label.toLowerCase()}.`,
    };
  }

  const parsed = Number(trimmed);
  if (!Number.isFinite(parsed)) {
    return {
      valid: false,
      value: null,
      error: `${label} không hợp lệ.`,
    };
  }

  if (options.integer && !Number.isInteger(parsed)) {
    return {
      valid: false,
      value: null,
      error: `${label} phải là số nguyên.`,
    };
  }

  if (typeof options.min === "number" && parsed < options.min) {
    return {
      valid: false,
      value: null,
      error: `${label} tối thiểu là ${options.min}.`,
    };
  }

  if (typeof options.max === "number" && parsed > options.max) {
    return {
      valid: false,
      value: null,
      error: `${label} tối đa là ${options.max}.`,
    };
  }

  return {
    valid: true,
    value: parsed,
    error: null,
  };
}
