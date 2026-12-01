import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { NextRequest, NextResponse } from "next/server";
import { VALID_WARD_LABELS } from "@/data/wards";
import {
  exceedsContentLength,
  verifySameOriginCsrf,
} from "@/lib/backendAuth";
import {
  type ComplaintDbRow,
  encryptMobile,
  ensureUploadsDir,
  findRecentClosedMatch,
  findRecentDuplicate,
  generateTrackingId,
  getComplaintDb,
  hashMobile,
  toPublicComplaintRecord,
} from "@/lib/complaintDb";
import {
  ALLOWED_PHOTO_MIMES,
  type ComplaintFormFields,
  MAX_PHOTO_BYTES,
  sanitizePlainText,
  VALID_ISSUE_CATEGORIES,
  validateComplaintPayload,
} from "@/lib/complaintValidation";
import { API_NO_STORE_HEADERS } from "@/lib/securityHeaders";
import {
  buildRateLimitHeaders,
  checkIpRateLimit,
} from "@/lib/serverRateLimit";

export const runtime = "nodejs";

const MAX_JSON_BODY_BYTES = 32 * 1024; // 32 KB
const MAX_MULTIPART_BODY_BYTES = MAX_PHOTO_BYTES + 1024 * 1024; // 6 MB

function detectImageExtension(buffer: Buffer): ".jpg" | ".png" | null {
  // JPEG magic bytes: FF D8 FF
  if (
    buffer.length >= 3 &&
    buffer[0] === 0xff &&
    buffer[1] === 0xd8 &&
    buffer[2] === 0xff
  ) {
    return ".jpg";
  }
  // PNG magic bytes: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return ".png";
  }
  return null;
}

function mimeMatchesExtension(mime: string, ext: ".jpg" | ".png"): boolean {
  return (
    (mime === "image/jpeg" && ext === ".jpg") ||
    (mime === "image/png" && ext === ".png")
  );
}

/**
 * GET /api/complaints?ward=Ward+12&category=Road+%2F+Pothole
 * Non-PII check for recently closed (<= 30 days) complaints in the same ward & category.
 */
export async function GET(req: NextRequest) {
  const rl = checkIpRateLimit(req, "get-repeat-check", 60, 15 * 60 * 1000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many repeat-check requests. Please try again later." },
      {
        status: 429,
        headers: {
          ...API_NO_STORE_HEADERS,
          ...buildRateLimitHeaders(rl),
        },
      }
    );
  }

  const ward = sanitizePlainText(req.nextUrl.searchParams.get("ward") ?? "", 40);
  const category = sanitizePlainText(
    req.nextUrl.searchParams.get("category") ?? "",
    40
  );

  if (!VALID_WARD_LABELS.has(ward) || !VALID_ISSUE_CATEGORIES.has(category)) {
    return NextResponse.json(
      {
        is_repeat_candidate: false,
        linked_closed_complaint_id: null,
        closed_at: null,
        closing_remark: null,
      },
      {
        status: 200,
        headers: {
          ...API_NO_STORE_HEADERS,
          ...buildRateLimitHeaders(rl),
        },
      }
    );
  }

  try {
    const db = getComplaintDb();
    const match = findRecentClosedMatch(db, ward, category);

    return NextResponse.json(
      {
        is_repeat_candidate: Boolean(match),
        linked_closed_complaint_id: match?.tracking_id ?? null,
        closed_at: match?.closed_at ?? null,
        closing_remark: match?.closing_remark ?? null,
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
      { error: "Unable to verify recent ward closures right now." },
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
 * POST /api/complaints
 * Enforces same-origin CSRF protection, per-IP rate limiting, payload size caps,
 * server-side validation & sanitization, magic-byte photo verification,
 * 24-hour mobile+ward+category duplicate guard, 30-day closed repeat linking,
 * and AES-256-GCM mobile encryption before saving to SQLite.
 */
export async function POST(req: NextRequest) {
  const csrf = verifySameOriginCsrf(req);
  if (!csrf.valid) {
    return NextResponse.json(
      { error: csrf.reason || "Forbidden cross-origin request." },
      { status: 403, headers: API_NO_STORE_HEADERS }
    );
  }

  const rl = checkIpRateLimit(req, "post-complaint", 15, 15 * 60 * 1000);
  if (!rl.allowed) {
    return NextResponse.json(
      {
        error: `Too many complaint submissions from this network. Please wait ${rl.retryAfterSec} seconds and try again.`,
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

  const contentType = req.headers.get("content-type") ?? "";
  const isMultipart = contentType.includes("multipart/form-data");
  const maxBodyBytes = isMultipart
    ? MAX_MULTIPART_BODY_BYTES
    : MAX_JSON_BODY_BYTES;

  if (exceedsContentLength(req, maxBodyBytes)) {
    return NextResponse.json(
      { error: "Request payload exceeds the allowed size limit." },
      {
        status: 413,
        headers: {
          ...API_NO_STORE_HEADERS,
          ...buildRateLimitHeaders(rl),
        },
      }
    );
  }

  let rawFields: ComplaintFormFields = {
    name: "",
    mobile: "",
    area: "",
    ward: "",
    category: "",
    description: "",
  };
  let photoFile: File | null = null;

  try {
    if (isMultipart) {
      const formData = await req.formData();
      rawFields = {
        name: String(formData.get("name") ?? ""),
        mobile: String(formData.get("mobile") ?? ""),
        area: String(formData.get("area") ?? ""),
        ward: String(formData.get("ward") ?? ""),
        category: String(formData.get("category") ?? ""),
        description: String(formData.get("description") ?? ""),
      };
      const maybePhoto = formData.get("photo");
      if (maybePhoto instanceof File && maybePhoto.size > 0) {
        photoFile = maybePhoto;
      }
    } else {
      const rawText = await req.text();
      if (Buffer.byteLength(rawText, "utf8") > MAX_JSON_BODY_BYTES) {
        return NextResponse.json(
          { error: "Request payload exceeds the allowed size limit." },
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
          { error: "Invalid request payload. Expected a JSON object." },
          {
            status: 400,
            headers: {
              ...API_NO_STORE_HEADERS,
              ...buildRateLimitHeaders(rl),
            },
          }
        );
      }
      const body = parsed as Partial<ComplaintFormFields>;
      rawFields = {
        name: String(body.name ?? ""),
        mobile: String(body.mobile ?? ""),
        area: String(body.area ?? ""),
        ward: String(body.ward ?? ""),
        category: String(body.category ?? ""),
        description: String(body.description ?? ""),
      };
    }
  } catch {
    return NextResponse.json(
      { error: "Invalid request payload. Please check your form details." },
      {
        status: 400,
        headers: {
          ...API_NO_STORE_HEADERS,
          ...buildRateLimitHeaders(rl),
        },
      }
    );
  }

  const validation = validateComplaintPayload(rawFields);
  const errors = { ...validation.errors };

  // Validate optional photo file (MIME + actual byte length + magic bytes match)
  let photoBuffer: Buffer | null = null;
  let photoExt: ".jpg" | ".png" | null = null;

  if (photoFile) {
    if (photoFile.size > MAX_PHOTO_BYTES) {
      errors.photo = "Photo must be 5 MB or smaller.";
    } else if (!ALLOWED_PHOTO_MIMES.has(photoFile.type)) {
      errors.photo = "Only JPG and PNG images are allowed.";
    } else {
      const arrayBuf = await photoFile.arrayBuffer();
      const buf = Buffer.from(arrayBuf);
      if (buf.length > MAX_PHOTO_BYTES) {
        errors.photo = "Photo must be 5 MB or smaller.";
      } else {
        const detected = detectImageExtension(buf);
        if (!detected || !mimeMatchesExtension(photoFile.type, detected)) {
          errors.photo = "Invalid image file. Upload a valid JPG or PNG photo.";
        } else {
          photoBuffer = buf;
          photoExt = detected;
        }
      }
    }
  }

  if (!validation.valid || Object.keys(errors).length > 0) {
    return NextResponse.json(
      {
        error: "Please fix the highlighted fields before submitting.",
        errors,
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
    const { sanitized } = validation;
    const db = getComplaintDb();
    const mobileHash = hashMobile(sanitized.mobile);

    // 24-hour duplicate guard: same mobile + same ward + same category
    const duplicate = findRecentDuplicate(
      db,
      mobileHash,
      sanitized.ward,
      sanitized.category
    );

    if (duplicate) {
      return NextResponse.json(
        {
          error: `A complaint from this mobile number for ${sanitized.ward} (${sanitized.category}) was already submitted within the last 24 hours. Please check its status using tracking ID ${duplicate.tracking_id}.`,
          code: "DUPLICATE_24H",
          existing_tracking_id: duplicate.tracking_id,
        },
        {
          status: 409,
          headers: {
            ...API_NO_STORE_HEADERS,
            ...buildRateLimitHeaders(rl),
          },
        }
      );
    }

    // Persist validated photo safely with restrictive permissions
    let photoUrl: string | null = null;
    if (photoBuffer && photoExt) {
      const uploadsDir = ensureUploadsDir();
      const safeFilename = `${crypto.randomUUID()}${photoExt}`;
      fs.writeFileSync(path.join(uploadsDir, safeFilename), photoBuffer, {
        mode: 0o600,
      });
      photoUrl = `/api/uploads/${safeFilename}`;
    }

    // 30-day repeat candidate check (server authoritative)
    const recentClosed = findRecentClosedMatch(
      db,
      sanitized.ward,
      sanitized.category
    );
    const isRepeatCandidate = recentClosed ? 1 : 0;
    const linkedClosedId = recentClosed ? recentClosed.tracking_id : null;

    const trackingId = generateTrackingId(db);
    const createdAt = new Date().toISOString();
    const encryptedMobile = encryptMobile(sanitized.mobile);

    db.prepare(
      `
      INSERT INTO complaints (
        tracking_id, name, mobile, mobile_hash, area, ward, category, description,
        photo_url, status, is_repeat_candidate, linked_closed_complaint_id,
        created_at, closed_at, closing_remark
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'Received', ?, ?, ?, NULL, NULL)
    `
    ).run(
      trackingId,
      sanitized.name,
      encryptedMobile,
      mobileHash,
      sanitized.area,
      sanitized.ward,
      sanitized.category,
      sanitized.description,
      photoUrl,
      isRepeatCandidate,
      linkedClosedId,
      createdAt
    );

    const inserted = db
      .prepare("SELECT * FROM complaints WHERE tracking_id = ? LIMIT 1")
      .get(trackingId) as unknown as ComplaintDbRow;

    return NextResponse.json(
      {
        complaint: toPublicComplaintRecord(inserted),
      },
      {
        status: 201,
        headers: {
          ...API_NO_STORE_HEADERS,
          ...buildRateLimitHeaders(rl),
        },
      }
    );
  } catch {
    return NextResponse.json(
      { error: "Unable to save your complaint right now. Please try again." },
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
