import { NextRequest, NextResponse } from "next/server";
import {
  exceedsContentLength,
  verifyOfficerAuthorization,
  verifySameOriginCsrf,
} from "@/lib/backendAuth";
import {
  type ComplaintDbRow,
  type ComplaintStatus,
  evaluateTenDayEscalation,
  getComplaintDb,
  toPublicComplaintRecord,
  updateComplaintStatus,
  VALID_COMPLAINT_STATUSES,
} from "@/lib/complaintDb";
import { sanitizePlainText } from "@/lib/complaintValidation";
import { API_NO_STORE_HEADERS } from "@/lib/securityHeaders";
import {
  buildRateLimitHeaders,
  checkIpRateLimit,
} from "@/lib/serverRateLimit";

export const runtime = "nodejs";

const TRACKING_ID_REGEX = /^GT-\d{8}-[A-Z0-9]{4}$/;
const MAX_PATCH_BODY_BYTES = 8 * 1024; // 8 KB

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ trackingId: string }> }
) {
  const rl = checkIpRateLimit(req, "track-complaint", 45, 15 * 60 * 1000);
  if (!rl.allowed) {
    return NextResponse.json(
      {
        error: `Too many status lookup requests. Please wait ${rl.retryAfterSec} seconds and try again.`,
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

  const { trackingId: rawId } = await context.params;
  const normalized = sanitizePlainText(rawId ?? "", 32).toUpperCase();

  if (!TRACKING_ID_REGEX.test(normalized)) {
    return NextResponse.json(
      {
        error:
          "Enter a valid tracking ID in the format GT-YYYYMMDD-XXXX (for example GT-20261117-2208).",
      },
      {
        status: 400,
        headers: {
          ...API_NO_STORE_HEADERS,
          ...buildRateLimitHeaders(rl),
        },
      }
    );
  }

  try {
    const db = getComplaintDb();
    const row = db
      .prepare("SELECT * FROM complaints WHERE tracking_id = ? LIMIT 1")
      .get(normalized) as unknown as ComplaintDbRow | undefined;

    if (!row) {
      return NextResponse.json(
        {
          error: `No complaint found for tracking ID ${normalized}. Please check the ID and try again.`,
        },
        {
          status: 404,
          headers: {
            ...API_NO_STORE_HEADERS,
            ...buildRateLimitHeaders(rl),
          },
        }
      );
    }

    // Evaluate 10-day no-response SLA: triggers Officer Gmail alert & CM Helpline 181 reference
    const evaluated = await evaluateTenDayEscalation(db, row);

    // Strictly returns non-PII public view (no citizen name, mobile masked as 98XXXXXX21)
    return NextResponse.json(
      {
        complaint: toPublicComplaintRecord(evaluated),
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
      { error: "Unable to look up complaint status right now." },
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
 * PATCH /api/complaints/[trackingId]
 * Officer-authorized status transition endpoint ("Received" | "In progress" | "Closed").
 * Enforces CSRF protection, per-IP rate limiting, timing-safe officer Bearer auth,
 * payload size limits, and sanitized closing remarks.
 */
export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ trackingId: string }> }
) {
  const csrf = verifySameOriginCsrf(req);
  if (!csrf.valid) {
    return NextResponse.json(
      { error: csrf.reason || "Forbidden cross-origin request." },
      { status: 403, headers: API_NO_STORE_HEADERS }
    );
  }

  const rl = checkIpRateLimit(req, "patch-complaint", 30, 15 * 60 * 1000);
  if (!rl.allowed) {
    return NextResponse.json(
      {
        error: `Too many update requests. Please wait ${rl.retryAfterSec} seconds and try again.`,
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

  if (exceedsContentLength(req, MAX_PATCH_BODY_BYTES)) {
    return NextResponse.json(
      { error: "Request body exceeds maximum allowed size." },
      {
        status: 413,
        headers: {
          ...API_NO_STORE_HEADERS,
          ...buildRateLimitHeaders(rl),
        },
      }
    );
  }

  const { trackingId: rawId } = await context.params;
  const normalized = sanitizePlainText(rawId ?? "", 32).toUpperCase();
  if (!TRACKING_ID_REGEX.test(normalized)) {
    return NextResponse.json(
      { error: "Invalid tracking ID format." },
      {
        status: 400,
        headers: {
          ...API_NO_STORE_HEADERS,
          ...buildRateLimitHeaders(rl),
        },
      }
    );
  }

  let body: { status?: unknown; closing_remark?: unknown };
  try {
    const rawText = await req.text();
    if (Buffer.byteLength(rawText, "utf8") > MAX_PATCH_BODY_BYTES) {
      return NextResponse.json(
        { error: "Request body exceeds maximum allowed size." },
        {
          status: 413,
          headers: {
            ...API_NO_STORE_HEADERS,
            ...buildRateLimitHeaders(rl),
          },
        }
      );
    }
    const parsed = JSON.parse(rawText) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return NextResponse.json(
        { error: "Expected a JSON object body." },
        {
          status: 400,
          headers: {
            ...API_NO_STORE_HEADERS,
            ...buildRateLimitHeaders(rl),
          },
        }
      );
    }
    body = parsed as { status?: unknown; closing_remark?: unknown };
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON request body." },
      {
        status: 400,
        headers: {
          ...API_NO_STORE_HEADERS,
          ...buildRateLimitHeaders(rl),
        },
      }
    );
  }

  const nextStatus = sanitizePlainText(
    typeof body.status === "string" ? body.status : "",
    24
  ) as ComplaintStatus;

  if (!VALID_COMPLAINT_STATUSES.has(nextStatus)) {
    return NextResponse.json(
      {
        error:
          "Invalid status. Allowed values: Received, In progress, or Closed.",
      },
      {
        status: 400,
        headers: {
          ...API_NO_STORE_HEADERS,
          ...buildRateLimitHeaders(rl),
        },
      }
    );
  }

  const remark =
    typeof body.closing_remark === "string"
      ? sanitizePlainText(body.closing_remark, 300)
      : "";

  if (nextStatus === "Closed" && remark.length < 5) {
    return NextResponse.json(
      {
        error:
          "Closing remark must be at least 5 characters when marking a complaint Closed.",
      },
      {
        status: 400,
        headers: {
          ...API_NO_STORE_HEADERS,
          ...buildRateLimitHeaders(rl),
        },
      }
    );
  }

  try {
    const db = getComplaintDb();
    const updated = updateComplaintStatus(
      db,
      normalized,
      nextStatus,
      nextStatus === "Closed" ? remark : null
    );

    if (!updated) {
      return NextResponse.json(
        { error: `No complaint found for tracking ID ${normalized}.` },
        {
          status: 404,
          headers: {
            ...API_NO_STORE_HEADERS,
            ...buildRateLimitHeaders(rl),
          },
        }
      );
    }

    return NextResponse.json(
      { complaint: toPublicComplaintRecord(updated) },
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
      { error: "Unable to update complaint status right now." },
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
