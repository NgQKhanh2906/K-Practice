import { describe, expect, it } from "vitest";
import { localizeAuthError } from "@/lib/auth/localize-auth-error";

describe("localizeAuthError", () => {
  it("translates known Better Auth English errors into natural Vietnamese", () => {
    expect(
      localizeAuthError("Invalid email or password", "Fallback error")
    ).toBe("Email hoặc mật khẩu chưa chính xác.");
    expect(
      localizeAuthError("User already exists. Use another email.", "Fallback")
    ).toContain("Email này đã được đăng ký");
    expect(localizeAuthError("Password is too short", "Fallback")).toContain(
      "Mật khẩu quá ngắn"
    );
  });

  it("returns fallback when message is empty and preserves unknown text", () => {
    expect(localizeAuthError("", "Lỗi mặc định")).toBe("Lỗi mặc định");
    expect(localizeAuthError(null, "Lỗi mặc định")).toBe("Lỗi mặc định");
    expect(localizeAuthError("Mất kết nối tạm thời", "Lỗi mặc định")).toBe(
      "Mất kết nối tạm thời"
    );
  });
});
