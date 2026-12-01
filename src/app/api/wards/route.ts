import { NextRequest, NextResponse } from "next/server";
import { WARDS } from "@/data/wards";
import { sanitizePlainText } from "@/lib/complaintValidation";

export const runtime = "nodejs";

export async function GET(req: NextRequest) {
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
      },
    }
  );
}
