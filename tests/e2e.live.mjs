import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";

const BASE_URL = (process.env.E2E_BASE_URL || "http://127.0.0.1:3000").replace(
  /\/$/,
  ""
);
const OFFICER_KEY =
  process.env.E2E_OFFICER_API_KEY || "live-test-officer-key-2026";

const VALID_PNG_BYTES = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
  0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
]);

describe(`Live Production Server E2E Verification (${BASE_URL})`, () => {
  const routes = [
    { path: "/", expectedText: "Paper-Closure Detector" },
    { path: "/archive", expectedText: "Solved Videos" },
    { path: "/cities", expectedText: "City Dashboard" },
    { path: "/portal", expectedText: "Citizen Portal" },
    { path: "/complaint", expectedText: "Report a problem in your ward" },
    { path: "/officer", expectedText: "RESTRICTED OFFICER DASHBOARD" },
  ];

  for (const route of routes) {
    it(`renders ${route.path} with HTTP 200, security headers, <main>, single <h1>, and skip link`, async () => {
      const res = await fetch(`${BASE_URL}${route.path}`);
      assert.equal(res.status, 200, `${route.path} should return HTTP 200`);

      // Verify full defense-in-depth HTTP headers from middleware + next.config
      assert.equal(res.headers.get("x-frame-options"), "DENY");
      assert.equal(res.headers.get("x-content-type-options"), "nosniff");
      assert.equal(
        res.headers.get("referrer-policy"),
        "strict-origin-when-cross-origin"
      );
      assert.ok(
        res.headers.get("strict-transport-security")?.includes("max-age=63072000")
      );
      assert.ok(
        res.headers.get("content-security-policy")?.includes("object-src 'none'")
      );
      assert.ok(res.headers.get("x-request-id"));
      assert.equal(res.headers.get("x-powered-by"), null);

      const html = await res.text();
      assert.ok(
        html.toLowerCase().includes(route.expectedText.toLowerCase()),
        `${route.path} HTML should contain "${route.expectedText}"`
      );
      assert.ok(
        html.includes('id="main-content"'),
        `${route.path} must include <main id="main-content">`
      );
      const h1Count = (html.match(/<h1[\s>]/g) ?? []).length;
      assert.equal(h1Count, 1, `${route.path} must have exactly one <h1>`);
      assert.ok(
        html.includes("Skip to main content"),
        `${route.path} must include keyboard skip-to-content link`
      );
      assert.ok(
        html.includes('aria-label="Site footer"'),
        `${route.path} must render accessible footer`
      );
      if (route.path === "/officer") {
        assert.equal(
          html.includes("Municipal Officer Command Dashboard"),
          false,
          "/officer must fail closed and never leak Officer dashboard HTML unauthenticated"
        );
      }
    });
  }

  it("returns HTTP 404 with custom accessible 404 page for unknown routes", async () => {
    const res = await fetch(`${BASE_URL}/nonexistent-test-route-xyz`);
    assert.equal(res.status, 404);
    assert.equal(res.headers.get("x-frame-options"), "DENY");
    const html = await res.text();
    assert.ok(html.includes("Route not found"));
    assert.equal((html.match(/<h1[\s>]/g) ?? []).length, 1);
  });

  it("serves all public/media/*.jpg proof images with HTTP 200 and image/jpeg", async () => {
    const mediaDir = path.join(process.cwd(), "public", "media");
    const files = fs.readdirSync(mediaDir).filter((f) => f.endsWith(".jpg"));
    assert.ok(files.length >= 20, "Expected at least 20 archive media photos");

    for (const file of files) {
      const res = await fetch(`${BASE_URL}/media/${file}`);
      assert.equal(res.status, 200, `Media asset /media/${file} should return 200`);
      assert.ok(
        res.headers.get("content-type")?.includes("image/jpeg"),
        `Media asset /media/${file} should be image/jpeg`
      );
    }
  });

  it("blocks disallowed HTTP methods (DELETE / PUT) with 405 Method Not Allowed", async () => {
    for (const method of ["DELETE", "PUT"]) {
      const res = await fetch(`${BASE_URL}/api/complaints`, { method });
      assert.equal(res.status, 405, `Expected 405 for ${method}`);
    }
  });

  it("verifies live backend health, wards directory, analytics, and security headers", async () => {
    const healthRes = await fetch(`${BASE_URL}/api/health`);
    assert.equal(healthRes.status, 200);
    assert.equal(healthRes.headers.get("cache-control"), "no-store, max-age=0");
    const health = await healthRes.json();
    assert.equal(health.status, "ok");
    assert.equal(health.database, "ok");

    const wardsRes = await fetch(`${BASE_URL}/api/wards?q=45`);
    assert.equal(wardsRes.status, 200);
    const wards = await wardsRes.json();
    assert.ok(wards.wards.some((w) => w.label === "Ward 45"));

    const analyticsRes = await fetch(`${BASE_URL}/api/analytics/wards`);
    assert.equal(analyticsRes.status, 200);
    const analytics = await analyticsRes.json();
    assert.ok(analytics.totals.total_complaints >= 8);
    assert.ok(Array.isArray(analytics.wards));
  });

  it("executes full live complaint filing, repeat detection, upload sandbox, duplicate guard, SLA tracking, and officer auth", async () => {
    // 1. Live 30-day repeat check
    const repeatRes = await fetch(
      `${BASE_URL}/api/complaints?ward=Ward+45&category=Road+%2F+Pothole`
    );
    assert.equal(repeatRes.status, 200);
    const repeat = await repeatRes.json();
    assert.equal(repeat.is_repeat_candidate, true);
    assert.equal(repeat.linked_closed_complaint_id, "GT-20261114-1042");

    // 2. Submit valid complaint with PNG evidence photo
    const uniqueMobile = `98${String(Date.now()).slice(-8)}`;
    const form = new FormData();
    form.append("name", "<b>Aarav Sharma</b>");
    form.append("mobile", uniqueMobile);
    form.append("area", "MP Nagar Zone II Market");
    form.append("ward", "Ward 45");
    form.append("category", "Road / Pothole");
    form.append(
      "description",
      "Large pothole reopened right outside the main Zone II commercial market gate."
    );
    form.append(
      "photo",
      new File([VALID_PNG_BYTES], "pothole.png", { type: "image/png" })
    );

    const createRes = await fetch(`${BASE_URL}/api/complaints`, {
      method: "POST",
      body: form,
    });
    assert.equal(createRes.status, 201);
    const created = await createRes.json();
    const trackingId = created.complaint.tracking_id;
    assert.match(trackingId, /^GT-\d{8}-[A-Z0-9]{4}$/);
    assert.equal(created.complaint.is_repeat_candidate, true);
    assert.equal(created.complaint.linked_closed_complaint_id, "GT-20261114-1042");
    assert.equal("name" in created.complaint, false);
    assert.equal("mobile" in created.complaint, false);
    assert.ok(created.complaint.photo_url);

    // 3. Retrieve uploaded photo & check sandbox CSP
    const photoRes = await fetch(`${BASE_URL}${created.complaint.photo_url}`);
    assert.equal(photoRes.status, 200);
    assert.equal(photoRes.headers.get("content-type"), "image/png");
    assert.equal(
      photoRes.headers.get("content-security-policy"),
      "default-src 'none'; sandbox"
    );

    // 4. Duplicate submission within 24h blocked with 409
    const dupRes = await fetch(`${BASE_URL}/api/complaints`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        name: "Aarav Sharma",
        mobile: uniqueMobile,
        area: "MP Nagar Zone II Market",
        ward: "Ward 45",
        category: "Road / Pothole",
        description:
          "Duplicate complaint within twenty four hours for the exact same ward and issue.",
      }),
    });
    assert.equal(dupRes.status, 409);

    // 5. Cross-origin CSRF blocked with 403
    const csrfRes = await fetch(`${BASE_URL}/api/complaints`, {
      method: "POST",
      headers: {
        origin: "https://attacker.evil.example",
        "content-type": "application/json",
      },
      body: JSON.stringify({}),
    });
    assert.equal(csrfRes.status, 403);

    // 6. Track seeded 14-day overdue ticket -> 10-day SLA escalation + CM Helpline 181
    const overdueRes = await fetch(
      `${BASE_URL}/api/complaints/GT-20261115-8181`
    );
    assert.equal(overdueRes.status, 200);
    const overdue = await overdueRes.json();
    assert.equal(overdue.complaint.escalated_10d, true);
    assert.equal(overdue.complaint.cm_helpline_ref, "CM181-20261115-8181");

    // 7. Officer PATCH auth checks: 401 -> 403 -> 200
    const patch401 = await fetch(`${BASE_URL}/api/complaints/${trackingId}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ status: "In progress" }),
    });
    assert.equal(patch401.status, 401);

    const patch403 = await fetch(`${BASE_URL}/api/complaints/${trackingId}`, {
      method: "PATCH",
      headers: {
        authorization: "Bearer invalid-key-value-123456",
        "content-type": "application/json",
      },
      body: JSON.stringify({ status: "In progress" }),
    });
    assert.equal(patch403.status, 403);

    const patch200 = await fetch(`${BASE_URL}/api/complaints/${trackingId}`, {
      method: "PATCH",
      headers: {
        authorization: `Bearer ${OFFICER_KEY}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        status: "Closed",
        closing_remark: "Hot-mix asphalt repair completed and verified on site.",
      }),
    });
    assert.equal(patch200.status, 200);
    const patched = await patch200.json();
    assert.equal(patched.complaint.status, "Closed");

    // 8. Escalate POST auth checks: 401 -> 200
    const esc401 = await fetch(`${BASE_URL}/api/complaints/escalate`, {
      method: "POST",
    });
    assert.equal(esc401.status, 401);

    const esc200 = await fetch(`${BASE_URL}/api/complaints/escalate`, {
      method: "POST",
      headers: { authorization: `Bearer ${OFFICER_KEY}` },
    });
    assert.equal(esc200.status, 200);

    // 9. Path traversal on /api/uploads blocked
    const travRes = await fetch(`${BASE_URL}/api/uploads/..%2F.crypto.key`);
    assert.equal(travRes.status, 400);
  });
});
