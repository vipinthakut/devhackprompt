import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { NextRequest, NextResponse } from "next/server";
import {
  ALLOWED_PHOTO_MIMES,
  ComplaintFormFields,
  MAX_PHOTO_BYTES,
  sanitizePlainText,
  validateComplaintPayload,
} from "@/lib/complaintValidation";
import {
  ComplaintDbRow,
  encryptMobile,
  ensureUploadsDir,
  findRecentClosedMatch,
  findRecentDuplicate,
  generateTrackingId,
  getComplaintDb,
  hashMobile,
  toPublicComplaintRecord,
} from "@/lib/complaintDb";
import { checkIpRateLimit } from "@/lib/serverRateLimit";
import { VALID_WARD_LABELS } from "@/data/wards";
import { VALID_ISSUE_CATEGORIES } from "@/lib/complaintValidation";

export const runtime = "nodejs";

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

/**
 * GET /api/complaints?ward=Ward+12&category=Road+%2F+Pothole
 * Non-PII check for recently closed (<= 30 days) complaints in the same ward & category.
 */
export async function GET(req: NextRequest) {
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
      { status: 200 }
    );
  }

  const db = getComplaintDb();
  const match = findRecentClosedMatch(db, ward, category);

  return NextResponse.json(
    {
      is_repeat_candidate: Boolean(match),
      linked_closed_complaint_id: match?.tracking_id ?? null,
      closed_at: match?.closed_at ?? null,
      closing_remark: match?.closing_remark ?? null,
    },
    { status: 200 }
  );
}

/**
 * POST /api/complaints
 * Validates inputs server-side, sanitises text, rate-limits per IP,
 * enforces 24-hour mobile+ward+category duplicate guard, links 30-day closed repeats,
 * encrypts mobile before saving to SQLite, and returns tracking_id.
 */
export async function POST(req: NextRequest) {
  const rl = checkIpRateLimit(req, "post-complaint", 15, 15 * 60 * 1000);
  if (!rl.allowed) {
    return NextResponse.json(
      {
        error: `Too many complaint submissions from this network. Please wait ${rl.retryAfterSec} seconds and try again.`,
      },
      {
        status: 429,
        headers: {
          "Retry-After": String(rl.retryAfterSec),
        },
      }
    );
  }

  const contentType = req.headers.get("content-type") ?? "";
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
    if (contentType.includes("multipart/form-data")) {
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
      const body = (await req.json()) as Partial<ComplaintFormFields>;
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
      { status: 400 }
    );
  }

  const validation = validateComplaintPayload(rawFields);
  const errors = { ...validation.errors };

  // Validate optional photo file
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
      const detected = detectImageExtension(buf);
      if (!detected) {
        errors.photo = "Invalid image file. Upload a valid JPG or PNG photo.";
      } else {
        photoBuffer = buf;
        photoExt = detected;
      }
    }
  }

  if (!validation.valid || Object.keys(errors).length > 0) {
    return NextResponse.json(
      {
        error: "Please fix the highlighted fields before submitting.",
        errors,
      },
      { status: 400 }
    );
  }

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
      { status: 409 }
    );
  }

  // Persist validated photo safely
  let photoUrl: string | null = null;
  if (photoBuffer && photoExt) {
    const uploadsDir = ensureUploadsDir();
    const safeFilename = `${crypto.randomUUID()}${photoExt}`;
    fs.writeFileSync(path.join(uploadsDir, safeFilename), photoBuffer);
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
    { status: 201 }
  );
}
