import crypto from "node:crypto";
import { NextRequest } from "next/server";

const MIN_OFFICER_KEY_LEN = 16;

export interface OfficerAuthResult {
  authorized: boolean;
  status: 200 | 401 | 403 | 503;
  error?: string;
}

export interface CsrfCheckResult {
  valid: boolean;
  reason?: string;
}

/**
 * Constant-time string comparison using SHA-256 digests so secret length
 * cannot be inferred via timing side channels.
 */
export function constantTimeTokenEqual(a: string, b: string): boolean {
  const hashA = crypto.createHash("sha256").update(a, "utf8").digest();
  const hashB = crypto.createHash("sha256").update(b, "utf8").digest();
  return crypto.timingSafeEqual(hashA, hashB) && a.length === b.length;
}

/**
 * Extracts a candidate officer credential from `Authorization: Bearer <token>`
 * or `x-officer-api-key`.
 */
export function extractOfficerToken(req: NextRequest): string | null {
  const authHeader = req.headers.get("authorization");
  if (authHeader) {
    const match = /^Bearer\s+(.+)$/i.exec(authHeader.trim());
    if (match?.[1]?.trim()) {
      return match[1].trim();
    }
  }

  const apiKeyHeader = req.headers.get("x-officer-api-key")?.trim();
  if (apiKeyHeader) {
    return apiKeyHeader;
  }

  return null;
}

/**
 * Strictly verifies Officer backend authorization (fail-closed).
 * - Requires `OFFICER_API_KEY` env var (>= 16 chars) on the server.
 * - Returns 503 if misconfigured, 401 if token missing, 403 if token invalid.
 */
export function verifyOfficerAuthorization(req: NextRequest): OfficerAuthResult {
  const configuredKey = process.env.OFFICER_API_KEY?.trim() ?? "";
  if (configuredKey.length < MIN_OFFICER_KEY_LEN) {
    return {
      authorized: false,
      status: 503,
      error:
        "Officer administrative API authentication is not configured on this server.",
    };
  }

  const provided = extractOfficerToken(req);
  if (!provided) {
    return {
      authorized: false,
      status: 401,
      error: "Authentication required. Provide a valid officer Bearer token.",
    };
  }

  if (!constantTimeTokenEqual(provided, configuredKey)) {
    return {
      authorized: false,
      status: 403,
      error: "Forbidden. Invalid officer credentials.",
    };
  }

  return { authorized: true, status: 200 };
}

/**
 * Verifies same-origin browser requests on state-changing endpoints to defend
 * against Cross-Site Request Forgery (CSRF).
 *
 * Allows non-browser API clients (no Origin/Referer and no cross-site Sec-Fetch-Site),
 * while strictly blocking cross-site browser origins unless explicitly listed in
 * `ALLOWED_ORIGINS`.
 */
export function verifySameOriginCsrf(req: NextRequest): CsrfCheckResult {
  const secFetchSite = req.headers.get("sec-fetch-site")?.trim().toLowerCase();
  if (secFetchSite && secFetchSite === "cross-site") {
    return {
      valid: false,
      reason: "Cross-site state-changing requests are forbidden.",
    };
  }

  const allowedExtras = new Set(
    (process.env.ALLOWED_ORIGINS ?? "")
      .split(",")
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean)
  );

  const host = (
    req.headers.get("x-forwarded-host") ||
    req.headers.get("host") ||
    req.nextUrl.host ||
    ""
  )
    .split(",")[0]
    ?.trim()
    .toLowerCase();

  const origin = req.headers.get("origin")?.trim();
  if (origin) {
    if (origin === "null") {
      return {
        valid: false,
        reason: "Null origin is not permitted for state-changing requests.",
      };
    }
    try {
      const parsed = new URL(origin);
      const originHost = parsed.host.toLowerCase();
      const normalizedOrigin = parsed.origin.toLowerCase();
      if (host && originHost !== host && !allowedExtras.has(normalizedOrigin)) {
        return {
          valid: false,
          reason: "Origin header does not match server host.",
        };
      }
    } catch {
      return { valid: false, reason: "Malformed Origin header." };
    }
  }

  const referer = req.headers.get("referer")?.trim();
  if (!origin && referer) {
    try {
      const parsed = new URL(referer);
      const refererHost = parsed.host.toLowerCase();
      const normalizedOrigin = parsed.origin.toLowerCase();
      if (host && refererHost !== host && !allowedExtras.has(normalizedOrigin)) {
        return {
          valid: false,
          reason: "Referer header does not match server host.",
        };
      }
    } catch {
      return { valid: false, reason: "Malformed Referer header." };
    }
  }

  return { valid: true };
}

/**
 * Checks declared Content-Length against an upper byte ceiling before parsing
 * request payloads to mitigate memory exhaustion (DoS).
 */
export function exceedsContentLength(
  req: NextRequest,
  maxBytes: number
): boolean {
  const raw = req.headers.get("content-length");
  if (!raw) return false;
  const parsed = Number(raw);
  return Number.isFinite(parsed) && parsed > maxBytes;
}
