import { NextRequest, NextResponse } from "next/server";
import { checkDatabaseHealth } from "@/lib/complaintDb";
import { API_NO_STORE_HEADERS } from "@/lib/securityHeaders";
import {
  buildRateLimitHeaders,
  checkIpRateLimit,
} from "@/lib/serverRateLimit";

export const runtime = "nodejs";

/**
 * GET /api/health
 * Lightweight backend readiness probe checking SQLite connectivity without
 * leaking stack traces, environment variables, or filesystem paths.
 */
export async function GET(req: NextRequest) {
  const rl = checkIpRateLimit(req, "health", 60, 60 * 1000);
  if (!rl.allowed) {
    return NextResponse.json(
      { status: "rate_limited", error: "Too many health checks." },
      {
        status: 429,
        headers: {
          ...API_NO_STORE_HEADERS,
          ...buildRateLimitHeaders(rl),
        },
      }
    );
  }

  const dbOk = checkDatabaseHealth();
  return NextResponse.json(
    {
      status: dbOk ? "ok" : "degraded",
      service: "groundtruth-api",
      database: dbOk ? "ok" : "unavailable",
      timestamp: new Date().toISOString(),
    },
    {
      status: dbOk ? 200 : 503,
      headers: {
        ...API_NO_STORE_HEADERS,
        ...buildRateLimitHeaders(rl),
      },
    }
  );
}
