import { AppError, handleApiError } from "@/lib/api-response";

export async function POST() {
  return handleApiError(
    new AppError(
      "FEATURE_IN_DEVELOPMENT",
      "Tính năng xử lý tài liệu cá nhân đang trong quá trình phát triển. Vui lòng sử dụng kho Tài liệu chung có sẵn.",
      501
    )
  );
}
