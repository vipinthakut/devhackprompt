import { NextRequest, NextResponse } from "next/server";
import { WARDS } from "@/data/wards";
import { sanitizePlainText } from "@/lib/complaintValidation";
import {
  buildRateLimitHeaders,
  checkIpRateLimit,
} from "@/lib/serverRateLimit";

export const runtime = "nodejs";

export async function GET(req: NextRequest) {
  const rl = checkIpRateLimit(req, "get-wards", 120, 15 * 60 * 1000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many ward directory requests. Please try again shortly." },
      { status: 429, headers: buildRateLimitHeaders(rl) }
    );
  }

  const rawQuery = req.nextUrl.searchParams.get("q") ?? "";
  const q = sanitizePlainText(rawQuery, 40).toLowerCase();

  const wards = q
    ? WARDS.filter(
        (w) =>
          w.label.toLowerCase().includes(q) ||
          String(w.number) === q ||
          w.zone.toLowerCase().includes(q)
      )
    : WARDS;

  return NextResponse.json(
    { wards, total: wards.length },
    {
      status: 200,
      headers: {
        "Cache-Control": "public, max-age=3600",
        "X-Content-Type-Options": "nosniff",
        ...buildRateLimitHeaders(rl),
      },
    }
  );
}
