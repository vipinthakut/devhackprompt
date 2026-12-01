import { NextRequest, NextResponse } from "next/server";
import { VALID_WARD_LABELS } from "@/data/wards";
import {
  getComplaintDb,
  getWardQualityAnalytics,
} from "@/lib/complaintDb";
import { sanitizePlainText } from "@/lib/complaintValidation";
import { API_NO_STORE_HEADERS } from "@/lib/securityHeaders";
import {
  buildRateLimitHeaders,
  checkIpRateLimit,
} from "@/lib/serverRateLimit";

export const runtime = "nodejs";

/**
 * GET /api/analytics/wards?ward=Ward+45
 * Returns aggregated, strictly non-PII resolution quality & 30-day paper-closure metrics.
 */
export async function GET(req: NextRequest) {
  const rl = checkIpRateLimit(req, "analytics-wards", 60, 15 * 60 * 1000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many analytics requests. Please wait and retry." },
      {
        status: 429,
        headers: {
          ...API_NO_STORE_HEADERS,
          ...buildRateLimitHeaders(rl),
        },
      }
    );
  }

  const rawWard = req.nextUrl.searchParams.get("ward");
  let filterWard: string | undefined;

  if (rawWard !== null && rawWard.trim() !== "") {
    const cleanWard = sanitizePlainText(rawWard, 40);
    if (!VALID_WARD_LABELS.has(cleanWard)) {
      return NextResponse.json(
        { error: "Invalid ward filter. Choose a valid ward between Ward 1 and Ward 85." },
        {
          status: 400,
          headers: {
            ...API_NO_STORE_HEADERS,
            ...buildRateLimitHeaders(rl),
          },
        }
      );
    }
    filterWard = cleanWard;
  }

  try {
    const db = getComplaintDb();
    const report = getWardQualityAnalytics(db, filterWard);
    return NextResponse.json(report, {
      status: 200,
      headers: {
        ...API_NO_STORE_HEADERS,
        ...buildRateLimitHeaders(rl),
      },
    });
  } catch {
    return NextResponse.json(
      { error: "Unable to compute ward quality analytics right now." },
      {
        status: 500,
        headers: {
          ...API_NO_STORE_HEADERS,
          ...buildRateLimitHeaders(rl),
        },
      }
    );
  }
}
