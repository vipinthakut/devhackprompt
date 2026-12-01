import { NextRequest, NextResponse } from "next/server";
import {
  ComplaintDbRow,
  evaluateTenDayEscalation,
  getComplaintDb,
  toPublicComplaintRecord,
} from "@/lib/complaintDb";
import { sanitizePlainText } from "@/lib/complaintValidation";

export const runtime = "nodejs";

const TRACKING_ID_REGEX = /^GT-\d{8}-[A-Z0-9]{4}$/;

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ trackingId: string }> }
) {
  const { trackingId: rawId } = await context.params;
  const normalized = sanitizePlainText(rawId ?? "", 32).toUpperCase();

  if (!TRACKING_ID_REGEX.test(normalized)) {
    return NextResponse.json(
      {
        error:
          "Enter a valid tracking ID in the format GT-YYYYMMDD-XXXX (for example GT-20261117-2208).",
      },
      { status: 400 }
    );
  }

  const db = getComplaintDb();
  const row = db
    .prepare("SELECT * FROM complaints WHERE tracking_id = ? LIMIT 1")
    .get(normalized) as unknown as ComplaintDbRow | undefined;

  if (!row) {
    return NextResponse.json(
      {
        error: `No complaint found for tracking ID ${normalized}. Please check the ID and try again.`,
      },
      { status: 404 }
    );
  }

  // Evaluate 10-day no-response SLA: triggers Officer Gmail alert & CM Helpline 181 reference
  const evaluated = await evaluateTenDayEscalation(db, row);

  // Strictly returns non-PII public view (no citizen name, mobile masked as 98XXXXXX21)
  return NextResponse.json(
    {
      complaint: toPublicComplaintRecord(evaluated),
    },
    { status: 200 }
  );
}
