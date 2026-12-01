# Security Policy

## Supported Versions

| Version | Supported |
| ------- | --------- |
| `main`  | Yes       |

## Implemented Security Controls

1. **Secrets & Environment Isolation**
   - All client and server configuration values are loaded from `.env.local` (excluded via `.gitignore`) and never hardcoded in committed source code.
   - Server-only secrets (`COMPLAINT_CRYPTO_SECRET`, `OFFICER_API_KEY`) are never exposed via `NEXT_PUBLIC_*`.
   - `.env.example` provides non-sensitive placeholder keys for local setup and CI builds.
2. **Edge & Server HTTP Security Headers (`src/middleware.ts`, `next.config.ts`, `firebase.json`)**
   - Strict `Content-Security-Policy` (`default-src 'self'`, `object-src 'none'`, `frame-ancestors 'none'`, `upgrade-insecure-requests`).
   - `Strict-Transport-Security` (2-year HSTS with `includeSubDomains; preload`), `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Cross-Origin-Resource-Policy: same-origin`, `Permissions-Policy`, and `Cache-Control: no-store` on dynamic API responses.
   - Disallowed HTTP methods (such as `PUT`/`DELETE` on public routes) are rejected at middleware with `405 Method Not Allowed`.
3. **Backend API Authentication, CSRF & Rate Limiting (`src/lib/backendAuth.ts`, `src/lib/serverRateLimit.ts`)**
   - Fail-closed, constant-time (`crypto.timingSafeEqual`) Officer Bearer / API-key verification on administrative mutation endpoints (`PATCH /api/complaints/[trackingId]`, `POST /api/complaints/escalate`).
   - Same-origin CSRF validation (`Origin`, `Referer`, `Sec-Fetch-Site`) on state-changing endpoints.
   - Sliding-window per-IP rate limiting with sanitized IP extraction and standard `X-RateLimit-*` / `Retry-After` headers across all API routes.
   - Request payload size caps (32 KB JSON / 6 MB multipart) to prevent memory DoS.
4. **Cryptography, Storage & Upload Safety (`src/lib/complaintDb.ts`, `src/app/api/uploads/[filename]/route.ts`)**
   - HKDF-SHA256 key derivation separating AES-256-GCM encryption keys from HMAC-SHA256 duplicate-detection hash keys.
   - Parameterized SQLite queries prevent SQL injection; public API views strictly exclude PII and mask mobile numbers (`98XXXXXX21`).
   - Photo uploads verify MIME allowlist, actual byte size (<= 5 MB), and file magic bytes (JPEG/PNG) with strict MIME-to-magic-byte matching; served with `Content-Security-Policy: default-src 'none'; sandbox`, UUID allowlisting, path-traversal containment checks, and symlink rejection.
5. **Database Security Rules (`firestore.rules`)**
   - Strict owner-only and verified-Officer isolation (`request.auth.token.phone_number`), exact-key schema validation (`hasOnly` + `hasAll`), immutable fields, server timestamps (`request.time`), SVG data-URL blocking, and default-deny catch-all.
6. **Input Hygiene & Automated Security Test Suite (`src/lib/security.ts`, `tests/`)**
   - Strips HTML tags, stray angle brackets, control characters, and zero-width spoofing characters; validates safe media URLs; uses Web Crypto CSPRNG for ticket generation.
   - Automated unit, backend API integration, security attack-defense, config invariant, and UI accessibility tests run via `npm test` and in GitHub Actions CI.

## Reporting a Vulnerability

If you discover a security vulnerability, please do **not** open a public GitHub issue with exploit details. Instead, enable **GitHub Private Vulnerability Reporting** in repository settings or contact the repository owner directly with reproduction steps.
