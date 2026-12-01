import { NextRequest } from "next/server";

interface RateLimitEntry {
  timestamps: number[];
}

export interface RateLimitResult {
  allowed: boolean;
  limit: number;
  remaining: number;
  retryAfterSec: number;
}

declare global {
  var __gtRateLimitStore: Map<string, RateLimitEntry> | undefined;
}

const MAX_STORE_ENTRIES = 2000;
const SAFE_IP_PATTERN = /^[0-9a-fA-F:.,%\s-]{2,64}$/;

function getStore(): Map<string, RateLimitEntry> {
  if (!globalThis.__gtRateLimitStore) {
    globalThis.__gtRateLimitStore = new Map<string, RateLimitEntry>();
  }
  return globalThis.__gtRateLimitStore;
}

/**
 * Clears in-memory IP rate-limit buckets (intended for deterministic test suites).
 */
export function resetRateLimitStore(): void {
  globalThis.__gtRateLimitStore?.clear();
}

function normalizeCandidateIp(raw: string | null): string | null {
  if (!raw) return null;
  const first = raw.split(",")[0]?.trim() ?? "";
  if (!first || first.length > 64 || !SAFE_IP_PATTERN.test(first)) {
    return null;
  }
  return first.replace(/[^0-9a-fA-F:.]/g, "").slice(0, 45) || null;
}

export function getClientIp(req: NextRequest): string {
  const fromForwarded = normalizeCandidateIp(req.headers.get("x-forwarded-for"));
  if (fromForwarded) return fromForwarded;

  const fromRealIp = normalizeCandidateIp(req.headers.get("x-real-ip"));
  if (fromRealIp) return fromRealIp;

  return "127.0.0.1";
}

export function checkIpRateLimit(
  req: NextRequest,
  bucket: string,
  maxRequests = 15,
  windowMs = 15 * 60 * 1000
): RateLimitResult {
  const ip = getClientIp(req);
  const key = `${bucket}:${ip}`;
  const now = Date.now();
  const store = getStore();

  // Opportunistic pruning when map grows large to bound memory usage
  if (store.size > MAX_STORE_ENTRIES) {
    for (const [k, v] of store.entries()) {
      const fresh = v.timestamps.filter((t) => now - t < windowMs);
      if (fresh.length === 0) store.delete(k);
      else v.timestamps = fresh;
    }
  }

  const entry = store.get(key) ?? { timestamps: [] };
  entry.timestamps = entry.timestamps.filter((t) => now - t < windowMs);

  if (entry.timestamps.length >= maxRequests) {
    const oldest = entry.timestamps[0] ?? now;
    const retryAfterSec = Math.max(
      1,
      Math.ceil((windowMs - (now - oldest)) / 1000)
    );
    store.set(key, entry);
    return {
      allowed: false,
      limit: maxRequests,
      remaining: 0,
      retryAfterSec,
    };
  }

  entry.timestamps.push(now);
  store.set(key, entry);
  return {
    allowed: true,
    limit: maxRequests,
    remaining: Math.max(0, maxRequests - entry.timestamps.length),
    retryAfterSec: 0,
  };
}

export function buildRateLimitHeaders(
  rl: RateLimitResult
): Record<string, string> {
  const headers: Record<string, string> = {
    "X-RateLimit-Limit": String(rl.limit),
    "X-RateLimit-Remaining": String(rl.remaining),
  };
  if (!rl.allowed && rl.retryAfterSec > 0) {
    headers["Retry-After"] = String(rl.retryAfterSec);
  }
  return headers;
}
