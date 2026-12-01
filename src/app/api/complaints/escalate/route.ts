import { NextRequest, NextResponse } from "next/server";
import {
  verifyOfficerAuthorization,
  verifySameOriginCsrf,
} from "@/lib/backendAuth";
import {
  CM_HELPLINE_NUMBER,
  CM_HELPLINE_PORTAL_URL,
  type ComplaintDbRow,
  evaluateTenDayEscalation,
  getComplaintDb,
  listOverdueOpenComplaints,
  OFFICER_ALERT_GMAIL,
  SLA_ESCALATION_DAYS,
  toPublicComplaintRecord,
} from "@/lib/complaintDb";
import { API_NO_STORE_HEADERS } from "@/lib/securityHeaders";
import {
  buildRateLimitHeaders,
  checkIpRateLimit,
} from "@/lib/serverRateLimit";

export const runtime = "nodejs";

/**
 * GET /api/complaints/escalate
 * Returns non-PII list of open complaints that exceeded the 10-day response SLA
 * and are eligible for / routed to Officer Gmail alert & CM Helpline 181.
 */
export async function GET(req: NextRequest) {
  const rl = checkIpRateLimit(req, "get-escalate", 30, 15 * 60 * 1000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many escalation status requests. Please retry shortly." },
      {
        status: 429,
        headers: {
          ...API_NO_STORE_HEADERS,
          ...buildRateLimitHeaders(rl),
        },
      }
    );
  }

  try {
    const db = getComplaintDb();
    const rows = listOverdueOpenComplaints(db);

    return NextResponse.json(
      {
        sla_days: SLA_ESCALATION_DAYS,
        officer_gmail: OFFICER_ALERT_GMAIL,
        cm_helpline_number: CM_HELPLINE_NUMBER,
        cm_helpline_portal: CM_HELPLINE_PORTAL_URL,
        overdue_count: rows.length,
        complaints: rows.map(toPublicComplaintRecord),
      },
      {
        status: 200,
        headers: {
          ...API_NO_STORE_HEADERS,
          ...buildRateLimitHeaders(rl),
        },
      }
    );
  } catch {
    return NextResponse.json(
      { error: "Unable to query overdue escalation records right now." },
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

/**
 * POST /api/complaints/escalate
 * Officer-authorized SLA sweep: evaluates all open complaints past 10 days,
 * sends Officer Gmail escalation alerts, and assigns CM Helpline 181 references.
 */
export async function POST(req: NextRequest) {
  const csrf = verifySameOriginCsrf(req);
  if (!csrf.valid) {
    return NextResponse.json(
      { error: csrf.reason || "Forbidden cross-origin request." },
      { status: 403, headers: API_NO_STORE_HEADERS }
    );
  }

  const rl = checkIpRateLimit(req, "post-escalate", 10, 15 * 60 * 1000);
  if (!rl.allowed) {
    return NextResponse.json(
      {
        error: `Too many escalation sweep requests. Please wait ${rl.retryAfterSec} seconds.`,
      },
      {
        status: 429,
        headers: {
          ...API_NO_STORE_HEADERS,
          ...buildRateLimitHeaders(rl),
        },
      }
    );
  }

  const auth = verifyOfficerAuthorization(req);
  if (!auth.authorized) {
    return NextResponse.json(
      { error: auth.error },
      {
        status: auth.status,
        headers: {
          ...API_NO_STORE_HEADERS,
          ...buildRateLimitHeaders(rl),
          ...(auth.status === 401
            ? { "WWW-Authenticate": 'Bearer realm="groundtruth-officer"' }
            : {}),
        },
      }
    );
  }

  try {
    const db = getComplaintDb();
    const rows = listOverdueOpenComplaints(db);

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
      {
        status: 200,
        headers: {
          ...API_NO_STORE_HEADERS,
          ...buildRateLimitHeaders(rl),
        },
      }
    );
  } catch {
    return NextResponse.json(
      { error: "Unable to complete 10-day escalation sweep right now." },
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
