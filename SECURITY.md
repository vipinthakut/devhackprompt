# Security Policy

## Supported Versions

| Version | Supported |
| ------- | --------- |
| `main`  | Yes       |

## Implemented Security Controls

1. **Secrets & Environment Isolation**
   - All configuration values are loaded from `.env.local` (excluded via `.gitignore`) and never hardcoded in committed source code.
   - `.env.example` provides non-sensitive placeholder keys for local setup and CI builds.
2. **Edge HTTP Security Headers (`firebase.json`)**
   - Strict `Content-Security-Policy` (`default-src 'self'`, `object-src 'none'`, `frame-ancestors 'none'`, `upgrade-insecure-requests`).
   - `Strict-Transport-Security` (2-year HSTS with `includeSubDomains; preload`), `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, and restrictive `Permissions-Policy`.
3. **Database Security Rules (`firestore.rules`)**
   - Strict owner-only read/write isolation (`request.auth.uid == uid` and `resource.data.userId == request.auth.uid`).
   - Exact-key schema validation (`hasOnly` + `hasAll`), strict string/integer bounds, immutable identity and creation timestamps, denied `list`/`delete` on PII collections, and a default-deny catch-all rule.
4. **Input Hygiene & Abuse Protection (`src/lib/security.ts`)**
   - Strips HTML tags, control characters, and zero-width spoofing characters; normalizes phone numbers to E.164; enforces city allowlists and sliding-window client rate limits.
   - Disables `X-Powered-By` and production browser source maps in `next.config.ts`.

## Reporting a Vulnerability

If you discover a security vulnerability, please do **not** open a public GitHub issue with exploit details. Instead, enable **GitHub Private Vulnerability Reporting** in repository settings or contact the repository owner directly with reproduction steps.
