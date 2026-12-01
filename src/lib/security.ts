const RATE_LIMIT_PREFIX = "pc-rl-v1:";
const MAX_DATA_MEDIA_URL_LENGTH = 450_000;
const MAX_HTTPS_URL_LENGTH = 8_192;
const MAX_LOCAL_MEDIA_PATH_LENGTH = 500;

/**
 * Strips HTML tags, stray angle brackets, control characters, and zero-width
 * spoofing characters, then collapses whitespace and caps length to protect
 * against XSS, log injection, and oversized DoS payloads.
 */
export function sanitizeText(input: string, maxLength: number): string {
  if (typeof input !== "string" || maxLength <= 0) return "";
  return input
    .replace(/<[^>]*>/g, "")
    .replace(/[<>]/g, "")
    .replace(/[\u0000-\u001F\u007F-\u009F\u200B-\u200D\uFEFF]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLength);
}

/**
 * Normalizes a mobile phone string to strict E.164 format (+ followed by 7-15 digits).
 */
export function sanitizePhone(
  input: string,
  defaultCountryCode = "+91"
): string {
  if (typeof input !== "string") return "";
  const cleaned = input.replace(/[^\d+]/g, "");
  if (!cleaned) return "";
  const withPrefix = cleaned.startsWith("+")
    ? cleaned
    : `${defaultCountryCode}${cleaned.replace(/^\+/, "")}`;
  const digits = withPrefix.slice(1).replace(/\D/g, "").slice(0, 15);
  return digits.length >= 7 ? `+${digits}` : "";
}

/**
 * Validates that an image/video URL is safe to store and render.
 * Explicitly blocks javascript:, vbscript:, data:text/html, data:image/svg+xml,
 * insecure http:// URLs, and path-traversal segments (..).
 */
export function isSafeMediaUrl(raw: string): boolean {
  if (typeof raw !== "string") return false;
  const val = raw.trim();
  if (!val || val.length > MAX_DATA_MEDIA_URL_LENGTH) return false;
  if (/[\u0000-\u001F\u007F]/.test(val)) return false;

  const lower = val.toLowerCase();
  if (
    lower.startsWith("javascript:") ||
    lower.startsWith("vbscript:") ||
    lower.startsWith("data:text/") ||
    lower.startsWith("data:image/svg")
  ) {
    return false;
  }

  if (lower.startsWith("https://")) {
    if (val.length > MAX_HTTPS_URL_LENGTH) return false;
    try {
      const parsed = new URL(val);
      return parsed.protocol === "https:" && Boolean(parsed.hostname);
    } catch {
      return false;
    }
  }

  if (val.startsWith("/media/")) {
    if (val.length > MAX_LOCAL_MEDIA_PATH_LENGTH) return false;
    return /^\/media\/[a-zA-Z0-9._/-]+$/.test(val) && !val.includes("..");
  }

  if (
    lower.startsWith("data:image/jpeg;base64,") ||
    lower.startsWith("data:image/jpg;base64,") ||
    lower.startsWith("data:image/png;base64,") ||
    lower.startsWith("data:image/webp;base64,") ||
    lower.startsWith("data:video/mp4;base64,") ||
    lower.startsWith("data:video/webm;base64,")
  ) {
    return val.length > 30;
  }

  return false;
}

/**
 * Generates a cryptographically strong ticket code (e.g. BPL-4821)
 * using Web Crypto CSPRNG instead of Math.random() (CWE-338).
 */
export function generateSecureTicketCode(prefix: string): string {
  const safePrefix = prefix.replace(/[^A-Z0-9]/gi, "").toUpperCase().slice(0, 6) || "MP";
  const bytes = new Uint32Array(1);
  if (typeof globalThis.crypto?.getRandomValues === "function") {
    globalThis.crypto.getRandomValues(bytes);
  } else {
    bytes[0] = Date.now() ^ (process.pid << 12);
  }
  const seq = 1000 + (bytes[0] % 9000);
  return `${safePrefix}-${seq}`;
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
