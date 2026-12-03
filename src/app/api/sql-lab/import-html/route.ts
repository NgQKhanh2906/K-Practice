import { AppError, handleApiError } from "@/lib/api-response";

export async function POST() {
  return handleApiError(
    new AppError(
      "FEATURE_IN_DEVELOPMENT",
      "Tính năng nhập đề SQL cá nhân đang trong quá trình phát triển. Vui lòng sử dụng kho Tài liệu chung và bài tập SQL có sẵn.",
      501
    )
  );
}
