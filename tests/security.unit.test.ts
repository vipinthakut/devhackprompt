import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { NextRequest } from "next/server";
import {
  checkRateLimit,
  generateSecureTicketCode,
  isSafeMediaUrl,
  sanitizePhone,
  sanitizeText,
} from "@/lib/security";
import {
  constantTimeTokenEqual,
  exceedsContentLength,
  extractOfficerToken,
  verifyOfficerAuthorization,
  verifySameOriginCsrf,
} from "@/lib/backendAuth";
import {
  buildRateLimitHeaders,
  checkIpRateLimit,
  getClientIp,
  resetRateLimitStore,
} from "@/lib/serverRateLimit";

describe("Security Primitives (src/lib/security.ts)", () => {
  afterEach(() => {
    delete (globalThis as Record<string, unknown>).window;
  });

  it("strips HTML tags, unclosed angle brackets, control chars, and zero-width spoofing", () => {
    const xssPayload =
      "  <script>alert(1)</script>Hello\u200B\uFEFF\u0007 <img src=x onerror=alert(1)> <svg onload=1  World  ";
    const cleaned = sanitizeText(xssPayload, 200);
    assert.equal(cleaned.includes("<"), false);
    assert.equal(cleaned.includes(">"), false);
    assert.equal(cleaned.includes("\u200B"), false);
    assert.equal(cleaned.includes("\uFEFF"), false);
    assert.equal(cleaned.includes("\u0007"), false);
    assert.equal(cleaned, "alert(1)Hello svg onload=1 World");
  });

  it("enforces strict maxLength truncation and safely handles empty/zero inputs", () => {
    assert.equal(sanitizeText("A".repeat(500), 20), "A".repeat(20));
    assert.equal(sanitizeText("test", 0), "");
    assert.equal(sanitizeText("   \t\n  ", 50), "");
  });

  it("normalizes phone numbers to strict E.164 format and rejects short/invalid inputs", () => {
    assert.equal(sanitizePhone("98765 43210"), "+919876543210");
    assert.equal(sanitizePhone("+91-98765-43210"), "+919876543210");
    assert.equal(sanitizePhone("+1 (415) 555-0199"), "+14155550199");
    assert.equal(sanitizePhone("1234"), "");
    assert.equal(sanitizePhone("abc---"), "");
    assert.equal(sanitizePhone("+" + "9".repeat(30)), "+" + "9".repeat(15));
  });

  it("validates safe media URLs and blocks XSS, SVG data URLs, HTTP, and traversal", () => {
    assert.equal(isSafeMediaUrl("/media/bhopal-mpnagar-after.jpg"), true);
    assert.equal(isSafeMediaUrl("https://example.com/proof/photo.jpg"), true);
    assert.equal(
      isSafeMediaUrl(`data:image/png;base64,${"A".repeat(40)}`),
      true
    );
    assert.equal(
      isSafeMediaUrl(`data:video/mp4;base64,${"A".repeat(40)}`),
      true
    );

    // Malicious / unsafe vectors must be rejected
    assert.equal(isSafeMediaUrl("javascript:alert(1)"), false);
    assert.equal(isSafeMediaUrl("JAVASCRIPT:alert(document.cookie)"), false);
    assert.equal(isSafeMediaUrl("vbscript:msgbox(1)"), false);
    assert.equal(
      isSafeMediaUrl("data:text/html,<script>alert(1)</script>"),
      false
    );
    assert.equal(
      isSafeMediaUrl("data:image/svg+xml;base64,PHN2ZyBvbmxvYWQ9YWxlcnQoMSk+"),
      false
    );
    assert.equal(isSafeMediaUrl("http://insecure.example.com/a.jpg"), false);
    assert.equal(isSafeMediaUrl("/media/../../etc/passwd"), false);
    assert.equal(isSafeMediaUrl("/media/evil\nheader.jpg"), false);
    assert.equal(isSafeMediaUrl(""), false);
  });

  it("generates CSPRNG ticket codes matching PREFIX-XXXX format", () => {
    const codes = new Set<string>();
    for (let i = 0; i < 25; i++) {
      const code = generateSecureTicketCode("bpl");
      assert.match(code, /^BPL-\d{4}$/);
      codes.add(code);
    }
    assert.ok(codes.size > 1, "CSPRNG should produce varied ticket codes");
  });

  it("enforces client sliding-window rate limits and survives corrupt sessionStorage", () => {
    const store = new Map<string, string>();
    (globalThis as Record<string, unknown>).window = {
      sessionStorage: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => store.set(k, v),
      },
    };

    assert.equal(checkRateLimit("otp", 2, 60_000).allowed, true);
    assert.equal(checkRateLimit("otp", 2, 60_000).allowed, true);
    const blocked = checkRateLimit("otp", 2, 60_000);
    assert.equal(blocked.allowed, false);
    assert.ok(blocked.retryAfterSec >= 1);

    // Corrupt storage should recover cleanly instead of throwing
    store.set("pc-rl-v1:corrupt", "{bad-json");
    assert.equal(checkRateLimit("corrupt", 2, 60_000).allowed, true);
  });
});

describe("Backend Auth, CSRF, and IP Rate Limiting", () => {
  const ORIGINAL_KEY = process.env.OFFICER_API_KEY;
  const ORIGINAL_ALLOWED = process.env.ALLOWED_ORIGINS;

  afterEach(() => {
    resetRateLimitStore();
    if (ORIGINAL_KEY === undefined) delete process.env.OFFICER_API_KEY;
    else process.env.OFFICER_API_KEY = ORIGINAL_KEY;

    if (ORIGINAL_ALLOWED === undefined) delete process.env.ALLOWED_ORIGINS;
    else process.env.ALLOWED_ORIGINS = ORIGINAL_ALLOWED;
  });

  it("compares tokens in constant time regardless of length", () => {
    assert.equal(constantTimeTokenEqual("secret-token-1234", "secret-token-1234"), true);
    assert.equal(constantTimeTokenEqual("secret-token-1234", "secret-token-1235"), false);
    assert.equal(constantTimeTokenEqual("short", "much-longer-token-value"), false);
  });

  it("fails closed when OFFICER_API_KEY is missing or too short", () => {
    delete process.env.OFFICER_API_KEY;
    const req = new NextRequest("http://localhost:3000/api/complaints/escalate", {
      method: "POST",
      headers: { authorization: "Bearer any-token-at-all" },
    });
    const res = verifyOfficerAuthorization(req);
    assert.equal(res.authorized, false);
    assert.equal(res.status, 503);

    process.env.OFFICER_API_KEY = "too-short";
    assert.equal(verifyOfficerAuthorization(req).status, 503);
  });

  it("returns 401 for missing token, 403 for invalid token, and 200 for valid Bearer/header key", () => {
    process.env.OFFICER_API_KEY = "super-secure-officer-key-2026";

    const noAuthReq = new NextRequest("http://localhost:3000/api/complaints/escalate", {
      method: "POST",
    });
    assert.equal(verifyOfficerAuthorization(noAuthReq).status, 401);

    const wrongReq = new NextRequest("http://localhost:3000/api/complaints/escalate", {
      method: "POST",
      headers: { authorization: "Bearer wrong-officer-key-9999" },
    });
    assert.equal(verifyOfficerAuthorization(wrongReq).status, 403);

    const validBearerReq = new NextRequest("http://localhost:3000/api/complaints/escalate", {
      method: "POST",
      headers: { authorization: "Bearer super-secure-officer-key-2026" },
    });
    assert.equal(extractOfficerToken(validBearerReq), "super-secure-officer-key-2026");
    assert.equal(verifyOfficerAuthorization(validBearerReq).authorized, true);

    const validHeaderReq = new NextRequest("http://localhost:3000/api/complaints/escalate", {
      method: "POST",
      headers: { "x-officer-api-key": "super-secure-officer-key-2026" },
    });
    assert.equal(verifyOfficerAuthorization(validHeaderReq).authorized, true);
  });

  it("blocks cross-site CSRF requests while permitting same-origin and allowlisted origins", () => {
    const sameOriginReq = new NextRequest("https://groundtruth.mp.gov.in/api/complaints", {
      method: "POST",
      headers: {
        host: "groundtruth.mp.gov.in",
        origin: "https://groundtruth.mp.gov.in",
        "sec-fetch-site": "same-origin",
      },
    });
    assert.equal(verifySameOriginCsrf(sameOriginReq).valid, true);

    const evilOriginReq = new NextRequest("https://groundtruth.mp.gov.in/api/complaints", {
      method: "POST",
      headers: {
        host: "groundtruth.mp.gov.in",
        origin: "https://attacker.evil.example",
      },
    });
    assert.equal(verifySameOriginCsrf(evilOriginReq).valid, false);

    const nullOriginReq = new NextRequest("https://groundtruth.mp.gov.in/api/complaints", {
      method: "POST",
      headers: { host: "groundtruth.mp.gov.in", origin: "null" },
    });
    assert.equal(verifySameOriginCsrf(nullOriginReq).valid, false);

    const crossSiteFetchReq = new NextRequest("https://groundtruth.mp.gov.in/api/complaints", {
      method: "POST",
      headers: {
        host: "groundtruth.mp.gov.in",
        "sec-fetch-site": "cross-site",
      },
    });
    assert.equal(verifySameOriginCsrf(crossSiteFetchReq).valid, false);

    const evilRefererReq = new NextRequest("https://groundtruth.mp.gov.in/api/complaints", {
      method: "POST",
      headers: {
        host: "groundtruth.mp.gov.in",
        referer: "https://phishing.example/form",
      },
    });
    assert.equal(verifySameOriginCsrf(evilRefererReq).valid, false);

    process.env.ALLOWED_ORIGINS = "https://partner.mp.gov.in";
    const allowedOriginReq = new NextRequest("https://groundtruth.mp.gov.in/api/complaints", {
      method: "POST",
      headers: {
        host: "groundtruth.mp.gov.in",
        origin: "https://partner.mp.gov.in",
      },
    });
    assert.equal(verifySameOriginCsrf(allowedOriginReq).valid, true);
  });

  it("detects oversized Content-Length headers", () => {
    const bigReq = new NextRequest("http://localhost:3000/api/complaints", {
      method: "POST",
      headers: { "content-length": "999999" },
    });
    assert.equal(exceedsContentLength(bigReq, 32 * 1024), true);
    assert.equal(exceedsContentLength(bigReq, 2_000_000), false);
  });

  it("sanitizes spoofed IP headers and enforces per-IP rate limiting with headers", () => {
    const spoofedReq = new NextRequest("http://localhost:3000/api/complaints", {
      headers: {
        "x-forwarded-for": "<script>alert(1)</script>, 10.0.0.1",
        "x-real-ip": "203.0.113.55",
      },
    });
    assert.equal(getClientIp(spoofedReq), "203.0.113.55");

    const r1 = checkIpRateLimit(spoofedReq, "unit-bucket", 2, 60_000);
    assert.equal(r1.allowed, true);
    assert.equal(r1.remaining, 1);

    const r2 = checkIpRateLimit(spoofedReq, "unit-bucket", 2, 60_000);
    assert.equal(r2.allowed, true);
    assert.equal(r2.remaining, 0);

    const r3 = checkIpRateLimit(spoofedReq, "unit-bucket", 2, 60_000);
    assert.equal(r3.allowed, false);
    const headers = buildRateLimitHeaders(r3);
    assert.equal(headers["X-RateLimit-Limit"], "2");
    assert.equal(headers["X-RateLimit-Remaining"], "0");
    assert.ok(Number(headers["Retry-After"]) >= 1);
  });
});
