import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
import { NextRequest } from "next/server";
import { GET as getHealth } from "@/app/api/health/route";
import { GET as getWards } from "@/app/api/wards/route";
import { GET as getComplaintsRepeat, POST as postComplaint } from "@/app/api/complaints/route";
import {
  GET as getComplaintById,
  PATCH as patchComplaintById,
} from "@/app/api/complaints/[trackingId]/route";
import {
  GET as getEscalations,
  POST as postEscalations,
} from "@/app/api/complaints/escalate/route";
import { GET as getUpload } from "@/app/api/uploads/[filename]/route";
import { GET as getWardAnalytics } from "@/app/api/analytics/wards/route";
import { resetComplaintDbForTests } from "@/lib/complaintDb";
import { resetRateLimitStore } from "@/lib/serverRateLimit";

const TEST_OFFICER_KEY = "gt-test-officer-secret-key-2026";
const VALID_PNG_BYTES = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
  0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
]);
const VALID_JPEG_BYTES = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46]);

describe("Backend API Integration & Security Test Suite", () => {
  let tmpDir: string;
  const origDataDir = process.env.GROUNDTRUTH_DATA_DIR;
  const origSecret = process.env.COMPLAINT_CRYPTO_SECRET;
  const origOfficerKey = process.env.OFFICER_API_KEY;
  const origAlerts = process.env.DISABLE_EXTERNAL_ALERTS;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "gt-api-test-"));
    process.env.GROUNDTRUTH_DATA_DIR = tmpDir;
    process.env.COMPLAINT_CRYPTO_SECRET = "api-test-crypto-secret-key-2026";
    process.env.OFFICER_API_KEY = TEST_OFFICER_KEY;
    process.env.DISABLE_EXTERNAL_ALERTS = "true";
    resetComplaintDbForTests();
    resetRateLimitStore();
  });

  afterEach(() => {
    resetComplaintDbForTests();
    resetRateLimitStore();
    fs.rmSync(tmpDir, { recursive: true, force: true });
    if (origDataDir === undefined) delete process.env.GROUNDTRUTH_DATA_DIR;
    else process.env.GROUNDTRUTH_DATA_DIR = origDataDir;
    if (origSecret === undefined) delete process.env.COMPLAINT_CRYPTO_SECRET;
    else process.env.COMPLAINT_CRYPTO_SECRET = origSecret;
    if (origOfficerKey === undefined) delete process.env.OFFICER_API_KEY;
    else process.env.OFFICER_API_KEY = origOfficerKey;
    if (origAlerts === undefined) delete process.env.DISABLE_EXTERNAL_ALERTS;
    else process.env.DISABLE_EXTERNAL_ALERTS = origAlerts;
  });

  it("GET /api/health returns 200 ok with no-store headers and no leaked internals", async () => {
    const req = new NextRequest("http://localhost:3000/api/health", {
      headers: { "x-forwarded-for": "198.51.100.10" },
    });
    const res = await getHealth(req);
    assert.equal(res.status, 200);
    assert.equal(res.headers.get("cache-control"), "no-store, max-age=0");
    assert.equal(res.headers.get("x-content-type-options"), "nosniff");

    const body = (await res.json()) as Record<string, unknown>;
    assert.equal(body.status, "ok");
    assert.equal(body.database, "ok");
    assert.equal(body.service, "groundtruth-api");
    assert.equal(JSON.stringify(body).includes(tmpDir), false);
  });

  it("GET /api/wards returns all 85 wards and safely filters sanitized queries", async () => {
    const allRes = await getWards(
      new NextRequest("http://localhost:3000/api/wards")
    );
    assert.equal(allRes.status, 200);
    const allData = (await allRes.json()) as { wards: unknown[]; total: number };
    assert.equal(allData.total, 85);

    const filteredRes = await getWards(
      new NextRequest("http://localhost:3000/api/wards?q=45")
    );
    const filtered = (await filteredRes.json()) as {
      wards: { number: number; label: string }[];
    };
    assert.ok(filtered.wards.some((w) => w.label === "Ward 45"));

    const xssRes = await getWards(
      new NextRequest("http://localhost:3000/api/wards?q=%3Cscript%3Ealert(1)%3C/script%3E")
    );
    assert.equal(xssRes.status, 200);
    const xssData = (await xssRes.json()) as { total: number };
    assert.equal(xssData.total, 0);
  });

  it("POST /api/complaints creates a complaint, links 30-day closed repeat, strips PII, and blocks 24h duplicates", async () => {
    const payload = {
      name: "<b>Rohan Verma</b>",
      mobile: "9876543210",
      area: "MP Nagar Zone II Commercial Road",
      ward: "Ward 45",
      category: "Road / Pothole",
      description:
        "The patched road crater opened up again after light rain and is hazardous for commuters.",
    };

    const req1 = new NextRequest("http://localhost:3000/api/complaints", {
      method: "POST",
      headers: {
        host: "localhost:3000",
        origin: "http://localhost:3000",
        "content-type": "application/json",
        "x-forwarded-for": "198.51.100.21",
      },
      body: JSON.stringify(payload),
    });

    const res1 = await postComplaint(req1);
    assert.equal(res1.status, 201);
    assert.equal(res1.headers.get("cache-control"), "no-store, max-age=0");
    assert.ok(res1.headers.get("x-ratelimit-remaining"));

    const data1 = (await res1.json()) as {
      complaint: Record<string, unknown>;
    };
    assert.match(String(data1.complaint.tracking_id), /^GT-\d{8}-[A-Z0-9]{4}$/);
    assert.equal(data1.complaint.is_repeat_candidate, true);
    assert.equal(data1.complaint.linked_closed_complaint_id, "GT-20261114-1042");
    assert.equal(data1.complaint.mobile_masked, "98XXXXXX10");
    assert.equal("name" in data1.complaint, false, "Citizen name must never leak in public payload");
    assert.equal("mobile" in data1.complaint, false, "Raw mobile must never leak in public payload");

    // Second submission within 24 hours with same mobile + ward + category -> 409 DUPLICATE_24H
    const req2 = new NextRequest("http://localhost:3000/api/complaints", {
      method: "POST",
      headers: {
        host: "localhost:3000",
        origin: "http://localhost:3000",
        "content-type": "application/json",
        "x-forwarded-for": "198.51.100.21",
      },
      body: JSON.stringify(payload),
    });
    const res2 = await postComplaint(req2);
    assert.equal(res2.status, 409);
    const data2 = (await res2.json()) as {
      code: string;
      existing_tracking_id: string;
    };
    assert.equal(data2.code, "DUPLICATE_24H");
    assert.equal(data2.existing_tracking_id, data1.complaint.tracking_id);
  });

  it("POST /api/complaints validates magic-byte photo uploads and serves them with sandbox CSP", async () => {
    const form = new FormData();
    form.append("name", "Meera Patel");
    form.append("mobile", "9826012345");
    form.append("area", "Arera Colony E-5");
    form.append("ward", "Ward 15");
    form.append("category", "Streetlight");
    form.append(
      "description",
      "Three consecutive streetlights near the community park are non-functional for five nights."
    );
    form.append(
      "photo",
      new File([VALID_PNG_BYTES], "evidence.png", { type: "image/png" })
    );

    const req = new NextRequest("http://localhost:3000/api/complaints", {
      method: "POST",
      headers: { "x-forwarded-for": "198.51.100.22" },
      body: form,
    });

    const res = await postComplaint(req);
    assert.equal(res.status, 201);
    const data = (await res.json()) as {
      complaint: { photo_url: string | null };
    };
    assert.ok(data.complaint.photo_url);
    const filename = data.complaint.photo_url.replace("/api/uploads/", "");
    assert.match(filename, /^[a-f0-9-]{36}\.png$/);

    // Fetch uploaded evidence via GET /api/uploads/[filename]
    const imgRes = await getUpload(
      new NextRequest(`http://localhost:3000/api/uploads/${filename}`),
      { params: Promise.resolve({ filename }) }
    );
    assert.equal(imgRes.status, 200);
    assert.equal(imgRes.headers.get("content-type"), "image/png");
    assert.equal(imgRes.headers.get("x-content-type-options"), "nosniff");
    assert.equal(
      imgRes.headers.get("content-security-policy"),
      "default-src 'none'; sandbox"
    );
    assert.equal(imgRes.headers.get("cross-origin-resource-policy"), "same-origin");
  });

  it("POST /api/complaints rejects polyglot script files, MIME mismatches, CSRF attacks, oversized bodies, and rate-limit abuse", async () => {
    // 1. Cross-origin CSRF attempt -> 403
    const csrfReq = new NextRequest("http://localhost:3000/api/complaints", {
      method: "POST",
      headers: {
        host: "localhost:3000",
        origin: "https://evil-attacker.example",
        "content-type": "application/json",
      },
      body: JSON.stringify({}),
    });
    assert.equal((await postComplaint(csrfReq)).status, 403);

    // 2. Oversized JSON payload (> 32 KB) -> 413
    const hugeReq = new NextRequest("http://localhost:3000/api/complaints", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-forwarded-for": "198.51.100.30",
      },
      body: JSON.stringify({ description: "X".repeat(40_000) }),
    });
    assert.equal((await postComplaint(hugeReq)).status, 413);

    // 3. Polyglot HTML/SVG disguised as image/jpeg -> 400
    const fakeImgForm = new FormData();
    fakeImgForm.append("name", "Priya Joshi");
    fakeImgForm.append("mobile", "9893011122");
    fakeImgForm.append("area", "Kolar Road");
    fakeImgForm.append("ward", "Ward 19");
    fakeImgForm.append("category", "Drainage");
    fakeImgForm.append(
      "description",
      "Stormwater drain overflowing onto main avenue for several days."
    );
    fakeImgForm.append(
      "photo",
      new File(["<svg onload=alert(1)></svg>"], "attack.jpg", {
        type: "image/jpeg",
      })
    );
    const fakeImgRes = await postComplaint(
      new NextRequest("http://localhost:3000/api/complaints", {
        method: "POST",
        headers: { "x-forwarded-for": "198.51.100.31" },
        body: fakeImgForm,
      })
    );
    assert.equal(fakeImgRes.status, 400);
    const fakeImgJson = (await fakeImgRes.json()) as {
      errors?: { photo?: string };
    };
    assert.ok(fakeImgJson.errors?.photo);

    // 4. MIME mismatch: PNG magic bytes claiming image/jpeg -> 400
    const mismatchForm = new FormData();
    mismatchForm.append("name", "Priya Joshi");
    mismatchForm.append("mobile", "9893011123");
    mismatchForm.append("area", "Kolar Road");
    mismatchForm.append("ward", "Ward 19");
    mismatchForm.append("category", "Drainage");
    mismatchForm.append(
      "description",
      "Stormwater drain overflowing onto main avenue for several days."
    );
    mismatchForm.append(
      "photo",
      new File([VALID_PNG_BYTES], "spoofed.jpg", { type: "image/jpeg" })
    );
    const mismatchRes = await postComplaint(
      new NextRequest("http://localhost:3000/api/complaints", {
        method: "POST",
        headers: { "x-forwarded-for": "198.51.100.32" },
        body: mismatchForm,
      })
    );
    assert.equal(mismatchRes.status, 400);

    // 5. Valid JPEG magic bytes accepted (sanity check alongside rejection tests)
    const validJpgForm = new FormData();
    validJpgForm.append("name", "Priya Joshi");
    validJpgForm.append("mobile", "9893011124");
    validJpgForm.append("area", "Kolar Road");
    validJpgForm.append("ward", "Ward 19");
    validJpgForm.append("category", "Drainage");
    validJpgForm.append(
      "description",
      "Stormwater drain overflowing onto main avenue for several days."
    );
    validJpgForm.append(
      "photo",
      new File([VALID_JPEG_BYTES], "real.jpg", { type: "image/jpeg" })
    );
    const validJpgRes = await postComplaint(
      new NextRequest("http://localhost:3000/api/complaints", {
        method: "POST",
        headers: { "x-forwarded-for": "198.51.100.33" },
        body: validJpgForm,
      })
    );
    assert.equal(validJpgRes.status, 201);

    // 6. IP rate-limit enforcement (16th request from same IP -> 429 with Retry-After)
    const spamIp = "198.51.100.99";
    let status429 = 0;
    for (let i = 0; i < 16; i++) {
      const r = await postComplaint(
        new NextRequest("http://localhost:3000/api/complaints", {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "x-forwarded-for": spamIp,
          },
          body: JSON.stringify({ name: "x" }),
        })
      );
      if (r.status === 429) {
        status429 = r.status;
        assert.ok(Number(r.headers.get("retry-after")) >= 1);
      }
    }
    assert.equal(status429, 429);
  });

  it("GET /api/complaints checks 30-day repeats safely and handles invalid params", async () => {
    const hitRes = await getComplaintsRepeat(
      new NextRequest(
        "http://localhost:3000/api/complaints?ward=Ward+45&category=Road+%2F+Pothole"
      )
    );
    assert.equal(hitRes.status, 200);
    const hit = (await hitRes.json()) as {
      is_repeat_candidate: boolean;
      linked_closed_complaint_id: string;
    };
    assert.equal(hit.is_repeat_candidate, true);
    assert.equal(hit.linked_closed_complaint_id, "GT-20261114-1042");

    const invalidRes = await getComplaintsRepeat(
      new NextRequest(
        "http://localhost:3000/api/complaints?ward=Ward+999&category=Other"
      )
    );
    assert.equal(invalidRes.status, 200);
    const invalid = (await invalidRes.json()) as { is_repeat_candidate: boolean };
    assert.equal(invalid.is_repeat_candidate, false);
  });

  it("GET & PATCH /api/complaints/[trackingId] enforce validation, officer auth, CSRF, and status transitions", async () => {
    // Malformed / SQLi tracking ID -> 400
    const badIdRes = await getComplaintById(
      new NextRequest("http://localhost:3000/api/complaints/GT-1'OR'1'='1"),
      { params: Promise.resolve({ trackingId: "GT-1'OR'1'='1" }) }
    );
    assert.equal(badIdRes.status, 400);

    // Unknown valid tracking ID -> 404
    const notFoundRes = await getComplaintById(
      new NextRequest("http://localhost:3000/api/complaints/GT-20261117-9999"),
      { params: Promise.resolve({ trackingId: "GT-20261117-9999" }) }
    );
    assert.equal(notFoundRes.status, 404);

    // Known overdue ticket -> 200 with 10-day escalation metadata & masked mobile
    const okRes = await getComplaintById(
      new NextRequest("http://localhost:3000/api/complaints/GT-20261115-8181"),
      { params: Promise.resolve({ trackingId: "GT-20261115-8181" }) }
    );
    assert.equal(okRes.status, 200);
    const okData = (await okRes.json()) as {
      complaint: { escalated_10d: boolean; cm_helpline_ref: string; mobile_masked: string };
    };
    assert.equal(okData.complaint.escalated_10d, true);
    assert.equal(okData.complaint.cm_helpline_ref, "CM181-20261115-8181");
    assert.equal(okData.complaint.mobile_masked, "98XXXXXX81");

    // PATCH without Authorization header -> 401
    const unauthPatch = await patchComplaintById(
      new NextRequest("http://localhost:3000/api/complaints/GT-20261130-7419", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ status: "In progress" }),
      }),
      { params: Promise.resolve({ trackingId: "GT-20261130-7419" }) }
    );
    assert.equal(unauthPatch.status, 401);
    assert.ok(unauthPatch.headers.get("www-authenticate"));

    // PATCH with wrong Bearer token -> 403
    const forbiddenPatch = await patchComplaintById(
      new NextRequest("http://localhost:3000/api/complaints/GT-20261130-7419", {
        method: "PATCH",
        headers: {
          authorization: "Bearer wrong-token-value-123456",
          "content-type": "application/json",
        },
        body: JSON.stringify({ status: "In progress" }),
      }),
      { params: Promise.resolve({ trackingId: "GT-20261130-7419" }) }
    );
    assert.equal(forbiddenPatch.status, 403);

    // PATCH with valid Officer Bearer token -> 200 & strips HTML from closing_remark
    const validPatch = await patchComplaintById(
      new NextRequest("http://localhost:3000/api/complaints/GT-20261130-7419", {
        method: "PATCH",
        headers: {
          host: "localhost:3000",
          origin: "http://localhost:3000",
          authorization: `Bearer ${TEST_OFFICER_KEY}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({
          status: "Closed",
          closing_remark: "<b>Drain cleared</b> and jetted completely.",
        }),
      }),
      { params: Promise.resolve({ trackingId: "GT-20261130-7419" }) }
    );
    assert.equal(validPatch.status, 200);
    const patchedData = (await validPatch.json()) as {
      complaint: { status: string; closing_remark: string; closed_at: string };
    };
    assert.equal(patchedData.complaint.status, "Closed");
    assert.equal(
      patchedData.complaint.closing_remark,
      "Drain cleared and jetted completely."
    );
    assert.ok(patchedData.complaint.closed_at);

    // PATCH cross-site CSRF -> 403
    const csrfPatch = await patchComplaintById(
      new NextRequest("http://localhost:3000/api/complaints/GT-20261130-7419", {
        method: "PATCH",
        headers: {
          host: "localhost:3000",
          origin: "https://evil.example",
          authorization: `Bearer ${TEST_OFFICER_KEY}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({ status: "In progress" }),
      }),
      { params: Promise.resolve({ trackingId: "GT-20261130-7419" }) }
    );
    assert.equal(csrfPatch.status, 403);

    // PATCH invalid status -> 400
    const badStatusPatch = await patchComplaintById(
      new NextRequest("http://localhost:3000/api/complaints/GT-20261130-7419", {
        method: "PATCH",
        headers: {
          authorization: `Bearer ${TEST_OFFICER_KEY}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({ status: "Deleted" }),
      }),
      { params: Promise.resolve({ trackingId: "GT-20261130-7419" }) }
    );
    assert.equal(badStatusPatch.status, 400);

    // PATCH Closed with too-short remark -> 400
    const shortRemarkPatch = await patchComplaintById(
      new NextRequest("http://localhost:3000/api/complaints/GT-20261130-7419", {
        method: "PATCH",
        headers: {
          authorization: `Bearer ${TEST_OFFICER_KEY}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({ status: "Closed", closing_remark: "ok" }),
      }),
      { params: Promise.resolve({ trackingId: "GT-20261130-7419" }) }
    );
    assert.equal(shortRemarkPatch.status, 400);

    // PATCH unknown tracking ID -> 404
    const missingPatch = await patchComplaintById(
      new NextRequest("http://localhost:3000/api/complaints/GT-20261130-9999", {
        method: "PATCH",
        headers: {
          authorization: `Bearer ${TEST_OFFICER_KEY}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({ status: "In progress" }),
      }),
      { params: Promise.resolve({ trackingId: "GT-20261130-9999" }) }
    );
    assert.equal(missingPatch.status, 404);
  });

  it("GET & POST /api/complaints/escalate enforce officer auth and CSRF on POST and return non-PII summaries", async () => {
    const getRes = await getEscalations(
      new NextRequest("http://localhost:3000/api/complaints/escalate")
    );
    assert.equal(getRes.status, 200);
    const getData = (await getRes.json()) as { overdue_count: number };
    assert.ok(getData.overdue_count >= 1);

    // Cross-site POST -> 403
    const csrfPost = await postEscalations(
      new NextRequest("http://localhost:3000/api/complaints/escalate", {
        method: "POST",
        headers: {
          host: "localhost:3000",
          origin: "https://evil.example",
          authorization: `Bearer ${TEST_OFFICER_KEY}`,
        },
      })
    );
    assert.equal(csrfPost.status, 403);

    // Anonymous POST must be rejected with 401
    const unauthPost = await postEscalations(
      new NextRequest("http://localhost:3000/api/complaints/escalate", {
        method: "POST",
      })
    );
    assert.equal(unauthPost.status, 401);

    // Authorized officer POST succeeds with 200
    const authPost = await postEscalations(
      new NextRequest("http://localhost:3000/api/complaints/escalate", {
        method: "POST",
        headers: { authorization: `Bearer ${TEST_OFFICER_KEY}` },
      })
    );
    assert.equal(authPost.status, 200);
    const postData = (await authPost.json()) as { escalated_count: number };
    assert.ok(postData.escalated_count >= 1);
  });

  it("GET /api/uploads/[filename] blocks path traversal, dotfile disclosure, SVG, and symlinks", async () => {
    const badNames = [
      "../../../etc/passwd",
      "..%2F..%2Fpackage.json",
      ".crypto.key",
      "groundtruth.sqlite",
      "123e4567-e89b-12d3-a456-426614174000.svg",
    ];
    for (const filename of badNames) {
      const res = await getUpload(
        new NextRequest(`http://localhost:3000/api/uploads/${encodeURIComponent(filename)}`),
        { params: Promise.resolve({ filename }) }
      );
      assert.equal(res.status, 400, `Expected 400 for unsafe filename: ${filename}`);
    }

    // Valid UUID that does not exist -> 404
    const missingUuid = "123e4567-e89b-12d3-a456-426614174000.png";
    const res404 = await getUpload(
      new NextRequest(`http://localhost:3000/api/uploads/${missingUuid}`),
      { params: Promise.resolve({ filename: missingUuid }) }
    );
    assert.equal(res404.status, 404);

    // Symlink placed inside uploads directory must be rejected (404)
    const uploadsDir = path.join(tmpDir, "uploads");
    fs.mkdirSync(uploadsDir, { recursive: true });
    const secretTarget = path.join(tmpDir, "secret.txt");
    fs.writeFileSync(secretTarget, "top-secret");
    const symlinkName = "223e4567-e89b-12d3-a456-426614174000.png";
    fs.symlinkSync(secretTarget, path.join(uploadsDir, symlinkName));
    const symlinkRes = await getUpload(
      new NextRequest(`http://localhost:3000/api/uploads/${symlinkName}`),
      { params: Promise.resolve({ filename: symlinkName }) }
    );
    assert.equal(symlinkRes.status, 404);
  });

  it("GET /api/analytics/wards returns non-PII resolution metrics, filters by valid ward, and rejects invalid ward", async () => {
    const res = await getWardAnalytics(
      new NextRequest("http://localhost:3000/api/analytics/wards")
    );
    assert.equal(res.status, 200);
    const report = (await res.json()) as {
      totals: { total_complaints: number; closed: number };
      wards: { ward: string }[];
    };
    assert.ok(report.totals.total_complaints >= 8);
    assert.ok(report.totals.closed >= 5);
    assert.ok(report.wards.length >= 1);

    const wardRes = await getWardAnalytics(
      new NextRequest("http://localhost:3000/api/analytics/wards?ward=Ward+45")
    );
    assert.equal(wardRes.status, 200);
    const wardReport = (await wardRes.json()) as { wards: { ward: string }[] };
    assert.equal(wardReport.wards.length, 1);
    assert.equal(wardReport.wards[0].ward, "Ward 45");

    const badWardRes = await getWardAnalytics(
      new NextRequest("http://localhost:3000/api/analytics/wards?ward=Ward+999")
    );
    assert.equal(badWardRes.status, 400);
  });
});
