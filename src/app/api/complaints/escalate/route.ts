import { NextResponse } from "next/server";
import {
  CM_HELPLINE_NUMBER,
  CM_HELPLINE_PORTAL_URL,
  ComplaintDbRow,
  evaluateTenDayEscalation,
  getComplaintDb,
  OFFICER_ALERT_GMAIL,
  SLA_ESCALATION_DAYS,
  toPublicComplaintRecord,
} from "@/lib/complaintDb";

export const runtime = "nodejs";

/**
 * GET /api/complaints/escalate
 * Returns non-PII list of open complaints that exceeded the 10-day response SLA
 * and are eligible for / routed to Officer Gmail alert & CM Helpline 181.
 */
export async function GET() {
  const db = getComplaintDb();
  const cutoffIso = new Date(
    Date.now() - SLA_ESCALATION_DAYS * 24 * 60 * 60 * 1000
  ).toISOString();

  const rows = db
    .prepare(
      `
      SELECT * FROM complaints
      WHERE status != 'Closed'
        AND created_at <= ?
      ORDER BY created_at ASC
    `
    )
    .all(cutoffIso) as unknown as ComplaintDbRow[];

  return NextResponse.json(
    {
      sla_days: SLA_ESCALATION_DAYS,
      officer_gmail: OFFICER_ALERT_GMAIL,
      cm_helpline_number: CM_HELPLINE_NUMBER,
      cm_helpline_portal: CM_HELPLINE_PORTAL_URL,
      overdue_count: rows.length,
      complaints: rows.map(toPublicComplaintRecord),
    },
    { status: 200 }
  );
}

/**
 * POST /api/complaints/escalate
 * Sweeps all open complaints past 10 days with no response,
 * sends Officer Gmail escalation alerts (v22354563@gmail.com),
 * and assigns CM Helpline 181 escalation references.
 */
export async function POST() {
  const db = getComplaintDb();
  const cutoffIso = new Date(
    Date.now() - SLA_ESCALATION_DAYS * 24 * 60 * 60 * 1000
  ).toISOString();

  const rows = db
    .prepare(
      `
      SELECT * FROM complaints
      WHERE status != 'Closed'
        AND created_at <= ?
      ORDER BY created_at ASC
    `
    )
    .all(cutoffIso) as unknown as ComplaintDbRow[];

  const updatedRows: ComplaintDbRow[] = [];
  for (const row of rows) {
    const evaluated = await evaluateTenDayEscalation(db, row);
    updatedRows.push(evaluated);
  }

  return NextResponse.json(
    {
      sla_days: SLA_ESCALATION_DAYS,
      officer_gmail: OFFICER_ALERT_GMAIL,
      cm_helpline_number: CM_HELPLINE_NUMBER,
      cm_helpline_portal: CM_HELPLINE_PORTAL_URL,
      escalated_count: updatedRows.length,
      alerts_sent: updatedRows.filter((r) => Boolean(r.officer_gmail_alert_sent))
        .length,
      complaints: updatedRows.map(toPublicComplaintRecord),
    },
    { status: 200 }
  );
}
