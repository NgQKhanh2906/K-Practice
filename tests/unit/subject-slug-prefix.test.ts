import { describe, expect, it } from "vitest";
import {
  buildSubjectSlug,
  deriveDepartmentPrefix,
} from "@/lib/subjects/helpers";

describe("subject slug and department prefix helpers", () => {
  it("normalizes Vietnamese subject names to clean URL slugs", () => {
    expect(buildSubjectSlug("Hệ điều hành")).toBe("he-dieu-hanh");
    expect(buildSubjectSlug("Lịch sử Đảng Cộng sản Việt Nam")).toBe(
      "lich-su-dang-cong-san-viet-nam"
    );
    expect(buildSubjectSlug("Cơ sở dữ liệu")).toBe("co-so-du-lieu");
    expect(buildSubjectSlug("Mạng máy tính")).toBe("mang-may-tinh");
  });

  it("derives department prefixes from PTIT codes or subject names", () => {
    expect(deriveDepartmentPrefix("INT1313", "Cơ sở dữ liệu")).toBe("INT");
    expect(deriveDepartmentPrefix("BAS1153", "Lịch sử Đảng")).toBe("BAS");
    expect(deriveDepartmentPrefix(null, "Hệ điều hành")).toBe("INT");
    expect(deriveDepartmentPrefix(null, "Lịch sử Đảng Cộng sản Việt Nam")).toBe(
      "BAS"
    );
    expect(deriveDepartmentPrefix(null, "Môn tự chọn bất kỳ")).toBeNull();
  });
});
