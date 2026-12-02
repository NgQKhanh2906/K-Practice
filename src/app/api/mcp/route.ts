import { NextResponse } from "next/server";
import {
  authenticateMcpBearerToken,
  createKPracticeMcpHandler,
} from "@/lib/mcp/server";

export const dynamic = "force-dynamic";

function unauthorizedResponse() {
  return NextResponse.json(
    {
      error: {
        code: "UNAUTHORIZED",
        message: "Thiếu hoặc sai Bearer Token cho cổng MCP.",
      },
      meta: {
        timestamp: new Date().toISOString(),
      },
    },
    { status: 401 }
  );
}

async function handleMcpRequest(request: Request) {
  const auth = await authenticateMcpBearerToken(
    request.headers.get("authorization")
  );
  if (!auth) {
    return unauthorizedResponse();
  }

  const handler = createKPracticeMcpHandler(auth.userId);
  return handler(request);
}

export async function GET(request: Request) {
  return handleMcpRequest(request);
}

export async function POST(request: Request) {
  return handleMcpRequest(request);
}

export async function DELETE(request: Request) {
  return handleMcpRequest(request);
}
