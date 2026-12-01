const RATE_LIMIT_PREFIX = "pc-rl-v1:";

/**
 * Strips HTML tags, control characters, and zero-width spoofing characters,
 * then trims and caps length to protect against injection and DoS payloads.
 */
export function sanitizeText(input: string, maxLength: number): string {
  return input
    .replace(/<[^>]*>/g, "")
    .replace(/[\u0000-\u001F\u007F-\u009F\u200B-\u200D\uFEFF]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLength);
}

/**
 * Normalizes a mobile phone string to strict E.164 format (+ followed by 7-15 digits).
 */
export function sanitizePhone(input: string, defaultCountryCode = "+91"): string {
  const cleaned = input.replace(/[^\d+]/g, "");
  if (!cleaned) return "";
  const withPrefix = cleaned.startsWith("+")
    ? cleaned
    : `${defaultCountryCode}${cleaned.replace(/^\+/, "")}`;
  const digits = withPrefix.slice(1).replace(/\D/g, "").slice(0, 15);
  return digits.length >= 7 ? `+${digits}` : "";
}

/**
 * Sliding-window client-side rate limiter to deter automated abuse loops.
 */
export function checkRateLimit(
  bucket: string,
  maxAttempts: number,
  windowMs: number
): { allowed: boolean; retryAfterSec: number } {
  if (typeof window === "undefined") {
    return { allowed: true, retryAfterSec: 0 };
  }
  const key = `${RATE_LIMIT_PREFIX}${bucket}`;
  const now = Date.now();
  let timestamps: number[] = [];

  try {
    const raw = window.sessionStorage.getItem(key);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        timestamps = parsed.filter(
          (t): t is number => typeof t === "number" && now - t < windowMs
        );
      }
    }
  } catch {
    timestamps = [];
  }

  if (timestamps.length >= maxAttempts) {
    const oldest = timestamps[0] ?? now;
    const retryAfterSec = Math.max(
      1,
      Math.ceil((windowMs - (now - oldest)) / 1000)
    );
    return { allowed: false, retryAfterSec };
  }

  timestamps.push(now);
  try {
    window.sessionStorage.setItem(key, JSON.stringify(timestamps));
  } catch {
    // Ignore storage quota errors
  }
  return { allowed: true, retryAfterSec: 0 };
}
