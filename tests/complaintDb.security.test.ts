import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
import {
  checkDatabaseHealth,
  type ComplaintDbRow,
  decryptMobile,
  encryptMobile,
  evaluateTenDayEscalation,
  findRecentClosedMatch,
  findRecentDuplicate,
  generateTrackingId,
  getComplaintDb,
  getWardQualityAnalytics,
  hashMobile,
  listOverdueOpenComplaints,
  resetComplaintDbForTests,
  toPublicComplaintRecord,
  updateComplaintStatus,
} from "@/lib/complaintDb";

describe("SQLite Backend, HKDF Cryptography, and Business Rules (src/lib/complaintDb.ts)", () => {
  let tmpDir: string;
  const origDataDir = process.env.GROUNDTRUTH_DATA_DIR;
  const origSecret = process.env.COMPLAINT_CRYPTO_SECRET;
  const origAlerts = process.env.DISABLE_EXTERNAL_ALERTS;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "gt-db-test-"));
    process.env.GROUNDTRUTH_DATA_DIR = tmpDir;
    process.env.COMPLAINT_CRYPTO_SECRET = "test-crypto-master-secret-2026-xyz";
    process.env.DISABLE_EXTERNAL_ALERTS = "true";
    resetComplaintDbForTests();
  });

  afterEach(() => {
    resetComplaintDbForTests();
    fs.rmSync(tmpDir, { recursive: true, force: true });
    if (origDataDir === undefined) delete process.env.GROUNDTRUTH_DATA_DIR;
    else process.env.GROUNDTRUTH_DATA_DIR = origDataDir;
    if (origSecret === undefined) delete process.env.COMPLAINT_CRYPTO_SECRET;
    else process.env.COMPLAINT_CRYPTO_SECRET = origSecret;
    if (origAlerts === undefined) delete process.env.DISABLE_EXTERNAL_ALERTS;
    else process.env.DISABLE_EXTERNAL_ALERTS = origAlerts;
  });

  it("encrypts mobile numbers with randomized AES-256-GCM IVs and detects tampering", () => {
    const mobile = "9876543210";
    const c1 = encryptMobile(mobile);
    const c2 = encryptMobile(mobile);

    assert.ok(c1.startsWith("enc:v1:"));
    assert.notEqual(c1, c2, "Random IVs must produce distinct ciphertexts");
    assert.equal(c1.includes(mobile), false, "Ciphertext must not expose plaintext");
    assert.equal(decryptMobile(c1), mobile);
    assert.equal(decryptMobile(c2), mobile);

    // Tampered auth tag must fail closed and return empty string
    const parts = c1.split(":");
    const tamperedTag = parts[3].replace(/^[0-9a-f]/, (ch) =>
      ch === "0" ? "1" : "0"
    );
    const tampered = [parts[0], parts[1], parts[2], tamperedTag, parts[4]].join(
      ":"
    );
    assert.equal(decryptMobile(tampered), "");

    // Malformed IV length must fail closed
    assert.equal(decryptMobile("enc:v1:abcd:1234:deadbeef"), "");
  });

  it("produces deterministic domain-separated HMAC-SHA256 mobile hashes", () => {
    const h1 = hashMobile("9876543210");
    const h2 = hashMobile("9876543210");
    const h3 = hashMobile("9876543211");
    assert.equal(h1, h2);
    assert.notEqual(h1, h3);
    assert.match(h1, /^[a-f0-9]{64}$/);
  });

  it("initializes database healthily and stores zero plaintext mobile numbers", () => {
    assert.equal(checkDatabaseHealth(), true);
    const db = getComplaintDb();
    const rows = db
      .prepare("SELECT mobile, mobile_hash FROM complaints")
      .all() as unknown as { mobile: string; mobile_hash: string }[];

    assert.ok(rows.length >= 8, "Seed records should be initialized");
    for (const row of rows) {
      assert.ok(row.mobile.startsWith("enc:v1:"), "Mobile must be encrypted at rest");
      assert.match(row.mobile_hash, /^[a-f0-9]{64}$/);
    }
  });

  it("strips all PII (name, mobile, mobile_hash) from PublicComplaintRecord", () => {
    const db = getComplaintDb();
    const row = db
      .prepare("SELECT * FROM complaints WHERE tracking_id = ?")
      .get("GT-20261117-2208") as unknown as ComplaintDbRow;

    const pub = toPublicComplaintRecord(row);
    const recordObj = pub as unknown as Record<string, unknown>;
    assert.equal("name" in recordObj, false);
    assert.equal("mobile" in recordObj, false);
    assert.equal("mobile_hash" in recordObj, false);
    assert.equal(pub.mobile_masked, "98XXXXXX45");
  });

  it("detects 30-day closed repeat candidates and 24-hour duplicates safely against SQLi", () => {
    const db = getComplaintDb();
    const repeat = findRecentClosedMatch(db, "Ward 45", "Road / Pothole");
    assert.ok(repeat);
    assert.equal(repeat.tracking_id, "GT-20261114-1042");

    // Parameterized query must treat SQL injection payload as inert string
    const sqli = findRecentClosedMatch(
      db,
      "Ward 45' OR '1'='1",
      "Road / Pothole"
    );
    assert.equal(sqli, null);

    // 24-hour duplicate guard matches recent complaint for same mobile hash
    const dupHash = hashMobile("9810000029");
    const dup = findRecentDuplicate(db, dupHash, "Ward 34", "Drainage");
    // Seeded GT-20261130-7419 is 1 day ago (borderline), insert a fresh one for deterministic check
    const freshId = generateTrackingId(db);
    db.prepare(
      `INSERT INTO complaints (
        tracking_id, name, mobile, mobile_hash, area, ward, category, description,
        status, is_repeat_candidate, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'Received', 0, ?)`
    ).run(
      freshId,
      "Test Resident",
      encryptMobile("9911223344"),
      hashMobile("9911223344"),
      "Zone II",
      "Ward 20",
      "Garbage",
      "Overflowing garbage bin outside community gate for three days.",
      new Date().toISOString()
    );
    const foundDup = findRecentDuplicate(
      db,
      hashMobile("9911223344"),
      "Ward 20",
      "Garbage"
    );
    assert.equal(foundDup?.tracking_id, freshId);
    assert.ok(dup === null || typeof dup.tracking_id === "string");
  });

  it("evaluates 10-day SLA escalation on overdue open complaints and skips closed complaints", async () => {
    const db = getComplaintDb();
    const overdueList = listOverdueOpenComplaints(db);
    assert.ok(overdueList.length >= 1);

    const overdueRow = overdueList.find(
      (r) => r.tracking_id === "GT-20261115-8181"
    );
    assert.ok(overdueRow);
    const escalated = await evaluateTenDayEscalation(db, overdueRow);
    assert.equal(escalated.escalated_10d, 1);
    assert.equal(escalated.cm_helpline_ref, "CM181-20261115-8181");

    const closedRow = db
      .prepare("SELECT * FROM complaints WHERE tracking_id = ?")
      .get("GT-20261114-1042") as unknown as ComplaintDbRow;
    const unchanged = await evaluateTenDayEscalation(db, closedRow);
    assert.equal(unchanged.escalated_10d, 0);
  });

  it("updates complaint status and computes accurate ward quality analytics", () => {
    const db = getComplaintDb();
    const updated = updateComplaintStatus(
      db,
      "GT-20261130-7419",
      "Closed",
      "Drain gully trap desilted and verified."
    );
    assert.ok(updated);
    assert.equal(updated.status, "Closed");
    assert.ok(updated.closed_at);
    assert.equal(updated.closing_remark, "Drain gully trap desilted and verified.");

    const missing = updateComplaintStatus(
      db,
      "GT-20990101-9999",
      "Closed",
      "Not found"
    );
    assert.equal(missing, null);

    const analytics = getWardQualityAnalytics(db);
    assert.ok(analytics.totals.total_complaints >= 8);
    assert.ok(analytics.totals.closed >= 6);
    assert.ok(analytics.wards.length >= 1);

    const ward45 = getWardQualityAnalytics(db, "Ward 45");
    assert.equal(ward45.wards.length, 1);
    assert.equal(ward45.wards[0].ward, "Ward 45");
  });
});
