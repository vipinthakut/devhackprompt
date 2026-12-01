import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { maskIndianMobile } from "@/lib/complaintValidation";

export const SLA_ESCALATION_DAYS = 10;
export const OFFICER_ALERT_GMAIL = "v22354563@gmail.com";
export const CM_HELPLINE_NUMBER = "181";
export const CM_HELPLINE_PORTAL_URL = "https://cmhelpline.mp.gov.in/";

export type ComplaintStatus = "Received" | "In progress" | "Closed";

export interface ComplaintDbRow {
  id: number;
  tracking_id: string;
  name: string;
  mobile: string;
  mobile_hash: string;
  area: string;
  ward: string;
  category: string;
  description: string;
  photo_url: string | null;
  status: ComplaintStatus;
  is_repeat_candidate: number;
  linked_closed_complaint_id: string | null;
  created_at: string;
  closed_at: string | null;
  closing_remark: string | null;
  escalated_10d: number;
  escalated_at: string | null;
  officer_gmail_alert_sent: number;
  cm_helpline_ref: string | null;
}

export interface PublicComplaintRecord {
  tracking_id: string;
  ward: string;
  area: string;
  category: string;
  status: ComplaintStatus;
  is_repeat_candidate: boolean;
  linked_closed_complaint_id: string | null;
  created_at: string;
  closed_at: string | null;
  closing_remark: string | null;
  mobile_masked: string;
  photo_url: string | null;
  days_pending: number;
  sla_days_remaining: number;
  escalated_10d: boolean;
  escalated_at: string | null;
  officer_gmail_alert_sent: boolean;
  cm_helpline_ref: string | null;
  cm_helpline_number: string;
  officer_gmail: string;
}

const DATA_DIR = path.join(process.cwd(), "data");
const UPLOADS_DIR = path.join(DATA_DIR, "uploads");
const DB_PATH = path.join(DATA_DIR, "groundtruth.sqlite");

function getEncryptionKey(): Buffer {
  const envKey = process.env.COMPLAINT_CRYPTO_SECRET;
  if (envKey && envKey.length >= 16) {
    return crypto.createHash("sha256").update(envKey).digest();
  }
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const keyFile = path.join(DATA_DIR, ".crypto.key");
  if (!fs.existsSync(keyFile)) {
    const generated = crypto.randomBytes(32).toString("hex");
    fs.writeFileSync(keyFile, generated, { mode: 0o600 });
  }
  const secret = fs.readFileSync(keyFile, "utf8").trim();
  return crypto.createHash("sha256").update(secret).digest();
}

export function encryptMobile(mobile10: string): string {
  const key = getEncryptionKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([
    cipher.update(mobile10, "utf8"),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();
  return `enc:v1:${iv.toString("hex")}:${tag.toString("hex")}:${encrypted.toString("hex")}`;
}

export function decryptMobile(stored: string): string {
  if (!stored.startsWith("enc:v1:")) {
    return stored;
  }
  const parts = stored.split(":");
  if (parts.length !== 5) return "";
  try {
    const key = getEncryptionKey();
    const iv = Buffer.from(parts[2], "hex");
    const tag = Buffer.from(parts[3], "hex");
    const ciphertext = Buffer.from(parts[4], "hex");
    const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
    decipher.setAuthTag(tag);
    const decrypted = Buffer.concat([
      decipher.update(ciphertext),
      decipher.final(),
    ]);
    return decrypted.toString("utf8");
  } catch {
    return "";
  }
}

export function hashMobile(mobile10: string): string {
  const key = getEncryptionKey();
  return crypto
    .createHmac("sha256", key)
    .update(`gt-mobile:${mobile10}`)
    .digest("hex");
}

export function ensureUploadsDir(): string {
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
  return UPLOADS_DIR;
}

declare global {
  var __groundtruthDb: DatabaseSync | undefined;
}

function ensureEscalationColumns(db: DatabaseSync) {
  const cols = db
    .prepare("PRAGMA table_info(complaints)")
    .all() as unknown as { name: string }[];
  const existing = new Set(cols.map((c) => c.name));

  if (!existing.has("escalated_10d")) {
    db.exec(
      "ALTER TABLE complaints ADD COLUMN escalated_10d INTEGER NOT NULL DEFAULT 0;"
    );
  }
  if (!existing.has("escalated_at")) {
    db.exec("ALTER TABLE complaints ADD COLUMN escalated_at TEXT;");
  }
  if (!existing.has("officer_gmail_alert_sent")) {
    db.exec(
      "ALTER TABLE complaints ADD COLUMN officer_gmail_alert_sent INTEGER NOT NULL DEFAULT 0;"
    );
  }
  if (!existing.has("cm_helpline_ref")) {
    db.exec("ALTER TABLE complaints ADD COLUMN cm_helpline_ref TEXT;");
  }
}

function initDatabase(): DatabaseSync {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });

  const db = new DatabaseSync(DB_PATH);
  db.exec(`
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS complaints (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      tracking_id TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      mobile TEXT NOT NULL,
      mobile_hash TEXT NOT NULL,
      area TEXT NOT NULL,
      ward TEXT NOT NULL,
      category TEXT NOT NULL,
      description TEXT NOT NULL,
      photo_url TEXT,
      status TEXT NOT NULL DEFAULT 'Received',
      is_repeat_candidate INTEGER NOT NULL DEFAULT 0,
      linked_closed_complaint_id TEXT,
      created_at TEXT NOT NULL,
      closed_at TEXT,
      closing_remark TEXT,
      escalated_10d INTEGER NOT NULL DEFAULT 0,
      escalated_at TEXT,
      officer_gmail_alert_sent INTEGER NOT NULL DEFAULT 0,
      cm_helpline_ref TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_complaints_ward_cat_status
      ON complaints (ward, category, status, closed_at);
    CREATE INDEX IF NOT EXISTS idx_complaints_dup_guard
      ON complaints (mobile_hash, ward, category, created_at);
    CREATE INDEX IF NOT EXISTS idx_complaints_tracking
      ON complaints (tracking_id);
  `);

  ensureEscalationColumns(db);

  const countRow = db
    .prepare("SELECT COUNT(*) as total FROM complaints")
    .get() as { total: number };

  const now = Date.now();
  const daysAgo = (days: number) =>
    new Date(now - days * 24 * 60 * 60 * 1000).toISOString();

  if (countRow.total === 0) {
    const seedStmt = db.prepare(`
      INSERT INTO complaints (
        tracking_id, name, mobile, mobile_hash, area, ward, category, description,
        photo_url, status, is_repeat_candidate, linked_closed_complaint_id,
        created_at, closed_at, closing_remark, escalated_10d, escalated_at,
        officer_gmail_alert_sent, cm_helpline_ref
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const seedRows = [
      {
        tracking_id: "GT-20261114-1042",
        name: "Seeded Resident",
        mobile: "9810000012",
        area: "MP Nagar Zone II",
        ward: "Ward 45",
        category: "Road / Pothole",
        description:
          "Deep crater near Zone II commercial lane causing waterlogging and two-wheeler skids.",
        status: "Closed" as ComplaintStatus,
        created_at: daysAgo(21),
        closed_at: daysAgo(14),
        closing_remark: "Road patch levelled with bitumen mix.",
      },
      {
        tracking_id: "GT-20261117-2208",
        name: "Seeded Resident",
        mobile: "9810000045",
        area: "Shastri Nagar Main Road",
        ward: "Ward 12",
        category: "Road / Pothole",
        description:
          "Broken tarmac stretch right outside the community park gate blocking school vans.",
        status: "Closed" as ComplaintStatus,
        created_at: daysAgo(18),
        closed_at: daysAgo(10),
        closing_remark: "Pothole filled and compacted by ward contractor.",
      },
      {
        tracking_id: "GT-20261119-3115",
        name: "Seeded Resident",
        mobile: "9810000071",
        area: "Arera Colony E-4",
        ward: "Ward 7",
        category: "Streetlight",
        description:
          "Six consecutive LED streetlight poles have remained dark for a week along the evening footpath.",
        status: "Closed" as ComplaintStatus,
        created_at: daysAgo(15),
        closed_at: daysAgo(9),
        closing_remark: "Feeder relay replaced and poles tested.",
      },
      {
        tracking_id: "GT-20261121-4090",
        name: "Seeded Resident",
        mobile: "9810000083",
        area: "Kolar Road Sector B",
        ward: "Ward 18",
        category: "Drainage",
        description:
          "Stormwater drain chamber is completely choked and sewage water is overflowing onto the street.",
        status: "Closed" as ComplaintStatus,
        created_at: daysAgo(12),
        closed_at: daysAgo(6),
        closing_remark: "Drain desilted and slab cover restored.",
      },
      {
        tracking_id: "GT-20261124-5124",
        name: "Seeded Resident",
        mobile: "9810000094",
        area: "Subhash Colony Lane 3",
        ward: "Ward 4",
        category: "Water supply",
        description:
          "Main drinking water distribution pipe joint has been leaking heavily every morning.",
        status: "Closed" as ComplaintStatus,
        created_at: daysAgo(10),
        closed_at: daysAgo(4),
        closing_remark: "Rubber gasket and clamp sealed on main valve.",
      },
      {
        tracking_id: "GT-20261128-6301",
        name: "Seeded Resident",
        mobile: "9810000056",
        area: "Vijay Nagar Square",
        ward: "Ward 36",
        category: "Garbage",
        description:
          "Secondary waste collection point has not been cleared for four days causing foul odour.",
        status: "In progress" as ComplaintStatus,
        created_at: daysAgo(3),
        closed_at: null,
        closing_remark: null,
      },
      {
        tracking_id: "GT-20261130-7419",
        name: "Seeded Resident",
        mobile: "9810000029",
        area: "Freeganj Tower Chowk",
        ward: "Ward 34",
        category: "Drainage",
        description:
          "Blocked roadside gully trap near the market lane overflowing after evening shop washdown.",
        status: "Received" as ComplaintStatus,
        created_at: daysAgo(1),
        closed_at: null,
        closing_remark: null,
      },
    ];

    for (const row of seedRows) {
      seedStmt.run(
        row.tracking_id,
        row.name,
        encryptMobile(row.mobile),
        hashMobile(row.mobile),
        row.area,
        row.ward,
        row.category,
        row.description,
        null,
        row.status,
        0,
        null,
        row.created_at,
        row.closed_at,
        row.closing_remark,
        0,
        null,
        0,
        null
      );
    }
  }

  // Ensure a 14-day overdue demo ticket exists so 10-day auto-escalation + CM Helpline 181 can be verified anytime
  const overdueExists = db
    .prepare("SELECT 1 FROM complaints WHERE tracking_id = ? LIMIT 1")
    .get("GT-20261115-8181");
  if (!overdueExists) {
    db.prepare(
      `
      INSERT INTO complaints (
        tracking_id, name, mobile, mobile_hash, area, ward, category, description,
        photo_url, status, is_repeat_candidate, linked_closed_complaint_id,
        created_at, closed_at, closing_remark, escalated_10d, escalated_at,
        officer_gmail_alert_sent, cm_helpline_ref
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL, 'Received', 0, NULL, ?, NULL, NULL, 1, ?, 0, ?)
    `
    ).run(
      "GT-20261115-8181",
      "Seeded Resident",
      encryptMobile("9810000181"),
      hashMobile("9810000181"),
      "MP Nagar Zone II Market Lane",
      "Ward 45",
      "Drainage",
      "Choked main drainage line overflowing onto the commercial lane with zero ward response for over 10 days.",
      daysAgo(14),
      daysAgo(4),
      "CM181-20261115-8181"
    );
  }

  return db;
}

export function getComplaintDb(): DatabaseSync {
  if (!globalThis.__groundtruthDb) {
    globalThis.__groundtruthDb = initDatabase();
  }
  return globalThis.__groundtruthDb;
}

export function generateTrackingId(db: DatabaseSync): string {
  const now = new Date();
  const yyyy = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, "0");
  const dd = String(now.getDate()).padStart(2, "0");
  const datePart = `${yyyy}${mm}${dd}`;
  const checkStmt = db.prepare(
    "SELECT 1 FROM complaints WHERE tracking_id = ? LIMIT 1"
  );

  for (let attempt = 0; attempt < 20; attempt++) {
    const suffix = String(crypto.randomInt(1000, 10000));
    const candidate = `GT-${datePart}-${suffix}`;
    if (!checkStmt.get(candidate)) {
      return candidate;
    }
  }

  return `GT-${datePart}-${crypto.randomBytes(2).toString("hex").toUpperCase()}`;
}

export function computeDaysPending(createdAtIso: string): number {
  const createdMs = Date.parse(createdAtIso);
  if (Number.isNaN(createdMs)) return 0;
  return Math.max(0, Math.floor((Date.now() - createdMs) / (24 * 60 * 60 * 1000)));
}

async function dispatchOfficerGmailEscalationAlert(params: {
  trackingId: string;
  ward: string;
  area: string;
  category: string;
  description: string;
  daysPending: number;
  cmHelplineRef: string;
  mobileMasked: string;
}): Promise<boolean> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    const response = await fetch(
      `https://formsubmit.co/ajax/${OFFICER_ALERT_GMAIL}`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        signal: controller.signal,
        body: JSON.stringify({
          _subject: `[URGENT 10-DAY SLA ALERT → CM HELPLINE 181] Complaint ${params.trackingId} (${params.ward})`,
          _template: "table",
          _captcha: "false",
          Alert_Reason: `No response/resolution within ${SLA_ESCALATION_DAYS} days (${params.daysPending} days overdue)`,
          Tracking_ID: params.trackingId,
          CM_Helpline_Number: CM_HELPLINE_NUMBER,
          CM_Helpline_Ref: params.cmHelplineRef,
          Ward: params.ward,
          Area: params.area,
          Category: params.category,
          Description: params.description,
          Citizen_Mobile_Masked: params.mobileMasked,
          Action_Required: `Immediate officer review required; complaint escalated directly to CM Helpline ${CM_HELPLINE_NUMBER}.`,
        }),
      }
    );
    clearTimeout(timer);
    return response.ok;
  } catch {
    return false;
  }
}

/**
 * Checks whether an open complaint has exceeded 10 days with no resolution.
 * If overdue, marks escalated_10d = 1, assigns a CM Helpline 181 reference,
 * and dispatches an escalation alert to Officer Gmail (v22354563@gmail.com).
 */
export async function evaluateTenDayEscalation(
  db: DatabaseSync,
  row: ComplaintDbRow
): Promise<ComplaintDbRow> {
  if (row.status === "Closed") {
    return row;
  }

  const daysPending = computeDaysPending(row.created_at);
  if (daysPending < SLA_ESCALATION_DAYS) {
    return row;
  }

  const escalatedAt = row.escalated_at || new Date().toISOString();
  const cmHelplineRef =
    row.cm_helpline_ref || `CM181-${row.tracking_id.replace(/^GT-/, "")}`;

  let alertSent = Boolean(row.officer_gmail_alert_sent);
  if (!alertSent) {
    const decrypted = decryptMobile(row.mobile);
    alertSent = await dispatchOfficerGmailEscalationAlert({
      trackingId: row.tracking_id,
      ward: row.ward,
      area: row.area,
      category: row.category,
      description: row.description,
      daysPending,
      cmHelplineRef,
      mobileMasked: maskIndianMobile(decrypted),
    });
  }

  db.prepare(
    `
    UPDATE complaints
    SET escalated_10d = 1,
        escalated_at = ?,
        officer_gmail_alert_sent = ?,
        cm_helpline_ref = ?
    WHERE id = ?
  `
  ).run(escalatedAt, alertSent ? 1 : 0, cmHelplineRef, row.id);

  return {
    ...row,
    escalated_10d: 1,
    escalated_at: escalatedAt,
    officer_gmail_alert_sent: alertSent ? 1 : 0,
    cm_helpline_ref: cmHelplineRef,
  };
}

export function findRecentClosedMatch(
  db: DatabaseSync,
  ward: string,
  category: string
): {
  tracking_id: string;
  closed_at: string;
  closing_remark: string | null;
} | null {
  const cutoffIso = new Date(
    Date.now() - 30 * 24 * 60 * 60 * 1000
  ).toISOString();
  const row = db
    .prepare(
      `
      SELECT tracking_id, closed_at, closing_remark
      FROM complaints
      WHERE ward = ?
        AND category = ?
        AND status = 'Closed'
        AND closed_at IS NOT NULL
        AND closed_at >= ?
      ORDER BY closed_at DESC
      LIMIT 1
    `
    )
    .get(ward, category, cutoffIso) as
    | { tracking_id: string; closed_at: string; closing_remark: string | null }
    | undefined;

  return row ?? null;
}

export function findRecentDuplicate(
  db: DatabaseSync,
  mobileHash: string,
  ward: string,
  category: string
): { tracking_id: string; created_at: string } | null {
  const cutoffIso = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const row = db
    .prepare(
      `
      SELECT tracking_id, created_at
      FROM complaints
      WHERE mobile_hash = ?
        AND ward = ?
        AND category = ?
        AND created_at >= ?
      ORDER BY created_at DESC
      LIMIT 1
    `
    )
    .get(mobileHash, ward, category, cutoffIso) as
    | { tracking_id: string; created_at: string }
    | undefined;

  return row ?? null;
}

export function toPublicComplaintRecord(
  row: ComplaintDbRow
): PublicComplaintRecord {
  const decrypted = decryptMobile(row.mobile);
  const daysPending =
    row.status === "Closed" ? 0 : computeDaysPending(row.created_at);
  const slaRemaining =
    row.status === "Closed"
      ? 0
      : Math.max(0, SLA_ESCALATION_DAYS - daysPending);
  const isEscalated =
    row.status !== "Closed" &&
    (Boolean(row.escalated_10d) || daysPending >= SLA_ESCALATION_DAYS);

  return {
    tracking_id: row.tracking_id,
    ward: row.ward,
    area: row.area,
    category: row.category,
    status: row.status,
    is_repeat_candidate: Boolean(row.is_repeat_candidate),
    linked_closed_complaint_id: row.linked_closed_complaint_id,
    created_at: row.created_at,
    closed_at: row.closed_at,
    closing_remark: row.closing_remark,
    mobile_masked: maskIndianMobile(decrypted),
    photo_url: row.photo_url,
    days_pending: daysPending,
    sla_days_remaining: slaRemaining,
    escalated_10d: isEscalated,
    escalated_at: row.escalated_at,
    officer_gmail_alert_sent: Boolean(row.officer_gmail_alert_sent),
    cm_helpline_ref:
      row.cm_helpline_ref ||
      (isEscalated ? `CM181-${row.tracking_id.replace(/^GT-/, "")}` : null),
    cm_helpline_number: CM_HELPLINE_NUMBER,
    officer_gmail: OFFICER_ALERT_GMAIL,
  };
}
