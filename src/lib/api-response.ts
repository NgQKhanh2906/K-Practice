import { NextResponse } from "next/server";
import { ZodError } from "zod";

export const ERROR_STATUS_MAP = {
  VALIDATION_ERROR: 400,
  SQL_FORBIDDEN_STATEMENT: 400,
  UNAUTHORIZED: 401,
  FORBIDDEN: 403,
  FEYNMAN_GATE_REQUIRED: 403,
  NOT_FOUND: 404,
  DUPLICATE_DOCUMENT: 409,
  PAYLOAD_TOO_LARGE: 413,
  SQL_SYNTAX_ERROR: 422,
  RATE_LIMITED: 429,
  GEMINI_RATE_LIMITED: 429,
  INTERNAL_SERVER_ERROR: 500,
  FEATURE_IN_DEVELOPMENT: 501,
  AI_SERVICE_UNAVAILABLE: 503,
  SANDBOX_UNAVAILABLE: 503,
  SQL_EXECUTION_TIMEOUT: 504,
} as const;

export type AppErrorCode = keyof typeof ERROR_STATUS_MAP;

export class AppError extends Error {
  public readonly code: AppErrorCode;
  public readonly status: number;
  public readonly details?: unknown;

  constructor(
    code: AppErrorCode,
    message: string,
    status?: number,
    details?: unknown
  ) {
    super(message);
    this.name = "AppError";
    this.code = code;
    this.status = status ?? ERROR_STATUS_MAP[code];
    this.details = details;
  }
}

export function ok<T>(
  data: T,
  meta?: Record<string, unknown>,
  status = 200
) {
  return NextResponse.json(
    {
      data,
      meta: {
        timestamp: new Date().toISOString(),
        ...meta,
      },
    },
    { status }
  );
}

export function err(
  code: AppErrorCode,
  message: string,
  status?: number,
  details?: unknown
) {
  const httpStatus = status ?? ERROR_STATUS_MAP[code];
  return NextResponse.json(
    {
      error: {
        code,
        message,
        ...(details !== undefined ? { details } : {}),
      },
    },
    { status: httpStatus }
  );
}

export function handleApiError(error: unknown) {
  if (error instanceof AppError) {
    return err(error.code, error.message, error.status, error.details);
  }

  if (error instanceof ZodError) {
    return err(
      "VALIDATION_ERROR",
      "Dữ liệu đầu vào không hợp lệ.",
      400,
      error.flatten()
    );
  }

  if (error instanceof Error) {
    console.error("[API_ERROR]", error);
    return err(
      "INTERNAL_SERVER_ERROR",
      "Lỗi máy chủ nội bộ không mong muốn.",
      500
    );
  }

  return err(
    "INTERNAL_SERVER_ERROR",
    "Lỗi máy chủ nội bộ không mong muốn.",
    500
  );
}
