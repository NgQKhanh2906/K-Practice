import { describe, expect, it } from "vitest";
import {
  clampNumericValue,
  parseNumericDraft,
  sanitizeNumericDraft,
} from "@/lib/numeric-input";

describe("numeric-input helpers", () => {
  it("preserves empty string when user clears the input completely", () => {
    expect(sanitizeNumericDraft("")).toBe("");
    expect(sanitizeNumericDraft("abc")).toBe("");
  });

  it("strips non-digit characters for integer inputs while keeping digits", () => {
    expect(sanitizeNumericDraft("12a5")).toBe("125");
    expect(sanitizeNumericDraft("-40.5")).toBe("405");
  });

  it("supports decimal separator normalization when allowDecimal is true", () => {
    expect(sanitizeNumericDraft("1,25", { allowDecimal: true })).toBe("1.25");
    expect(sanitizeNumericDraft("1.2.5", { allowDecimal: true })).toBe("1.25");
    expect(sanitizeNumericDraft(".", { allowDecimal: true })).toBe("0.");
  });

  it("validates empty, non-integer, and out-of-range drafts with Vietnamese messages", () => {
    const emptyRes = parseNumericDraft("", {
      min: 1,
      max: 100,
      integer: true,
      label: "Số lượng câu hỏi",
    });
    expect(emptyRes.valid).toBe(false);
    expect(emptyRes.value).toBeNull();
    expect(emptyRes.error?.toLowerCase()).toContain("số lượng câu hỏi");

    const belowMin = parseNumericDraft("1", {
      min: 2,
      integer: true,
      label: "Số lượng câu hỏi",
    });
    expect(belowMin.valid).toBe(false);
    expect(belowMin.error).toContain("tối thiểu là 2");

    const okRes = parseNumericDraft("150", {
      min: 1,
      max: 500,
      integer: true,
      label: "Số lượng câu hỏi",
    });
    expect(okRes).toEqual({ valid: true, value: 150, error: null });
  });

  it("clamps committed values cleanly", () => {
    expect(clampNumericValue(1.426, { min: 0.8, max: 1.5 })).toBe(1.426);
    expect(clampNumericValue(200, { min: 1, max: 120, integer: true })).toBe(
      120
    );
    expect(clampNumericValue(0, { min: 1, max: 120, integer: true })).toBe(1);
  });
});
