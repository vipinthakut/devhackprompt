import { NextRequest } from "next/server";

interface RateLimitEntry {
  timestamps: number[];
}

declare global {
  var __gtRateLimitStore: Map<string, RateLimitEntry> | undefined;
}

function getStore(): Map<string, RateLimitEntry> {
  if (!globalThis.__gtRateLimitStore) {
    globalThis.__gtRateLimitStore = new Map<string, RateLimitEntry>();
  }
  return globalThis.__gtRateLimitStore;
}

export function getClientIp(req: NextRequest): string {
  const forwarded = req.headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first;
  }
  const realIp = req.headers.get("x-real-ip")?.trim();
  if (realIp) return realIp;
  return "127.0.0.1";
}

export function checkIpRateLimit(
  req: NextRequest,
  bucket: string,
  maxRequests = 15,
  windowMs = 15 * 60 * 1000
): { allowed: boolean; remaining: number; retryAfterSec: number } {
  const ip = getClientIp(req);
  const key = `${bucket}:${ip}`;
  const now = Date.now();
  const store = getStore();

  // Opportunistic pruning when map grows large
  if (store.size > 2000) {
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
    return { allowed: false, remaining: 0, retryAfterSec };
  }

  entry.timestamps.push(now);
  store.set(key, entry);
  return {
    allowed: true,
    remaining: Math.max(0, maxRequests - entry.timestamps.length),
    retryAfterSec: 0,
  };
}
