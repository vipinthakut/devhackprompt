import { NextRequest, NextResponse } from "next/server";
import { GLOBAL_SECURITY_HEADERS } from "@/lib/securityHeaders";

const ALLOWED_METHODS = new Set(["GET", "HEAD", "POST", "PATCH", "OPTIONS"]);

export function middleware(req: NextRequest) {
  if (!ALLOWED_METHODS.has(req.method.toUpperCase())) {
    return NextResponse.json(
      { error: "Method not allowed." },
      {
        status: 405,
        headers: {
          Allow: Array.from(ALLOWED_METHODS).join(", "),
          "X-Content-Type-Options": "nosniff",
        },
      }
    );
  }

  const response = NextResponse.next();
  const requestId =
    typeof globalThis.crypto?.randomUUID === "function"
      ? globalThis.crypto.randomUUID()
      : `${Date.now()}`;

  response.headers.set("X-Request-Id", requestId);

  const pathname = req.nextUrl.pathname;
  for (const header of GLOBAL_SECURITY_HEADERS) {
    if (
      header.key === "Content-Security-Policy" &&
      pathname.startsWith("/api/uploads/")
    ) {
      response.headers.set("Content-Security-Policy", "default-src 'none'; sandbox");
      continue;
    }
    response.headers.set(header.key, header.value);
  }

  if (
    pathname.startsWith("/api/") &&
    !pathname.startsWith("/api/wards") &&
    !pathname.startsWith("/api/uploads/")
  ) {
    response.headers.set("Cache-Control", "no-store, max-age=0");
    response.headers.set("Pragma", "no-cache");
  }

  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
