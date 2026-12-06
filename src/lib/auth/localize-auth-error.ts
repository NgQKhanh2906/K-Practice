const AUTH_ERROR_MAP: ReadonlyArray<{ match: RegExp; message: string }> = [
  {
    match: /invalid email or password/i,
    message: "Email hoặc mật khẩu chưa chính xác.",
  },
  {
    match: /user not found/i,
    message: "Không tìm thấy tài khoản với địa chỉ email này.",
  },
  {
    match: /user already exists/i,
    message: "Email này đã được đăng ký. Vui lòng đăng nhập hoặc dùng email khác.",
  },
  {
    match: /invalid email/i,
    message: "Địa chỉ email không đúng định dạng.",
  },
  {
    match: /password is too short/i,
    message: "Mật khẩu quá ngắn. Vui lòng nhập tối thiểu 8 ký tự.",
  },
  {
    match: /password is too long/i,
    message: "Mật khẩu vượt quá độ dài cho phép.",
  },
  {
    match: /too many requests/i,
    message: "Bạn thao tác quá nhanh. Vui lòng đợi một lát rồi thử lại.",
  },
  {
    match: /invalid password/i,
    message: "Mật khẩu không hợp lệ.",
  },
];

export function localizeAuthError(
  rawMessage: string | null | undefined,
  fallback: string
): string {
  const trimmed = rawMessage?.trim();
  if (!trimmed) {
    return fallback;
  }

  for (const entry of AUTH_ERROR_MAP) {
    if (entry.match.test(trimmed)) {
      return entry.message;
    }
  }

  return trimmed;
}
