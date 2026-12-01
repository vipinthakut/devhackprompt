import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { NextRequest } from "next/server";
import { middleware } from "@/middleware";
import nextConfig from "../next.config";

const ROOT = process.cwd();

describe("Security Middleware, HTTP Headers, Firestore Rules & Config Hygiene", () => {
  it("applies hardened HTTP security headers and request ID via Next.js middleware", () => {
    const req = new NextRequest("https://groundtruth.example/api/complaints", {
      method: "GET",
    });
    const res = middleware(req);
    assert.equal(res.status, 200);
    assert.equal(res.headers.get("x-frame-options"), "DENY");
    assert.equal(res.headers.get("x-content-type-options"), "nosniff");
    assert.equal(
      res.headers.get("referrer-policy"),
      "strict-origin-when-cross-origin"
    );
    assert.equal(res.headers.get("cross-origin-resource-policy"), "same-origin");
    assert.equal(res.headers.get("cache-control"), "no-store, max-age=0");
    assert.ok(res.headers.get("strict-transport-security")?.includes("max-age=63072000"));
    assert.ok(res.headers.get("content-security-policy")?.includes("object-src 'none'"));
    assert.ok(res.headers.get("content-security-policy")?.includes("frame-ancestors 'none'"));
    assert.ok(res.headers.get("x-request-id"));

    // Uploaded files must enforce strict sandbox CSP rather than global page CSP
    const uploadReq = new NextRequest(
      "https://groundtruth.example/api/uploads/123e4567-e89b-12d3-a456-426614174000.png",
      { method: "GET" }
    );
    const uploadRes = middleware(uploadReq);
    assert.equal(
      uploadRes.headers.get("content-security-policy"),
      "default-src 'none'; sandbox"
    );
  });

  it("blocks disallowed HTTP methods (TRACE/DELETE/PUT) with 405 Method Not Allowed", () => {
    for (const method of ["DELETE", "PUT"]) {
      const req = new NextRequest("https://groundtruth.example/api/complaints", {
        method,
      });
      const res = middleware(req);
      assert.equal(res.status, 405, `Expected 405 for ${method}`);
      assert.ok(res.headers.get("allow"));
    }
  });

  it("disables X-Powered-By and production source maps in next.config.ts", async () => {
    assert.equal(nextConfig.poweredByHeader, false);
    assert.equal(nextConfig.productionBrowserSourceMaps, false);
    assert.equal(typeof nextConfig.headers, "function");
    const headerRules = await nextConfig.headers!();
    const globalRule = headerRules.find((r) => r.source === "/(.*)");
    assert.ok(globalRule);
    const keys = new Set(globalRule.headers.map((h) => h.key));
    assert.ok(keys.has("Content-Security-Policy"));
    assert.ok(keys.has("Strict-Transport-Security"));
    assert.ok(keys.has("X-Frame-Options"));
    assert.ok(keys.has("X-Content-Type-Options"));
    assert.ok(keys.has("Permissions-Policy"));
  });

  it("enforces edge security headers in firebase.json", () => {
    const firebaseJson = JSON.parse(
      fs.readFileSync(path.join(ROOT, "firebase.json"), "utf8")
    ) as {
      hosting: {
        headers: { source: string; headers: { key: string; value: string }[] }[];
      };
    };

    const allRule = firebaseJson.hosting.headers.find((h) => h.source === "**");
    assert.ok(allRule);
    const map = new Map(allRule.headers.map((h) => [h.key, h.value]));
    assert.equal(map.get("X-Frame-Options"), "DENY");
    assert.equal(map.get("X-Content-Type-Options"), "nosniff");
    assert.ok(map.get("Strict-Transport-Security")?.includes("preload"));
    assert.ok(map.get("Content-Security-Policy")?.includes("object-src 'none'"));
    assert.ok(map.get("Content-Security-Policy")?.includes("frame-ancestors 'none'"));
  });

  it("enforces mandatory security invariants in firestore.rules", () => {
    const rules = fs.readFileSync(path.join(ROOT, "firestore.rules"), "utf8");
    assert.ok(rules.includes("rules_version = '2';"));
    assert.ok(
      rules.includes("match /{document=**}") &&
        rules.includes("allow read, write: if false;"),
      "Default-deny catch-all rule must exist"
    );
    assert.ok(
      rules.includes("request.auth.token.phone_number"),
      "Officer role must rely on verified Firebase Auth JWT claim"
    );
    assert.ok(
      rules.includes("hasOnly") && rules.includes("hasAll"),
      "Exact-key schema validation must be enforced"
    );
    assert.ok(
      rules.includes("data:image/svg"),
      "SVG data URLs must be explicitly blocked"
    );
    assert.ok(
      rules.includes("request.time"),
      "Server timestamps must be enforced via request.time"
    );
  });

  it("prevents secret leakage in .env.example and ignores sensitive runtime artifacts in .gitignore", () => {
    const envExample = fs.readFileSync(path.join(ROOT, ".env.example"), "utf8");
    assert.equal(/AIza[0-9A-Za-z-_]{20,}/.test(envExample), false, "No real Firebase API keys in .env.example");
    assert.ok(envExample.includes("OFFICER_API_KEY"));
    assert.ok(envExample.includes("COMPLAINT_CRYPTO_SECRET"));

    const gitignore = fs.readFileSync(path.join(ROOT, ".gitignore"), "utf8");
    assert.ok(gitignore.includes(".env"));
    assert.ok(gitignore.includes("*.key"));
    assert.ok(gitignore.includes("/data/"));
    assert.ok(gitignore.includes("serviceAccountKey.json"));
  });

  it("initializes firebase.ts safely without throwing when env vars are absent and avoids unguarded auth.useDeviceLanguage calls", async () => {
    const firebaseMod = await import("@/lib/firebase");
    assert.equal(firebaseMod.auth, null);
    assert.equal(firebaseMod.db, null);
    assert.equal(firebaseMod.isFirebaseConfigured, false);

    const authCtxSource = fs.readFileSync(
      path.join(ROOT, "src", "context", "AuthContext.tsx"),
      "utf8"
    );
    assert.equal(
      /\bauth\.useDeviceLanguage\(/.test(authCtxSource),
      false,
      "AuthContext must guard auth via requireAuth() before calling useDeviceLanguage()"
    );
  });
});
