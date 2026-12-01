# Paper-Closure Detector (`devhackprompt`)

Resolution quality intelligence platform for municipal wards across **Bhopal, Indore, Ujjain, and Mandideep** — detecting when civic complaints are *"closed on paper, not on ground"* via automated 30-day repeat comparison and 10-day SLA auto-escalation.

## Pages
1. **Home (`/`)** — 25-second interactive walkthrough video, 5-step Story Mode demonstration, and Madhya Pradesh Ward Complaint Dashboard.
2. **Solved Archive (`/archive`)** — 24 historical resolved evidence records (2021–2026) across Bhopal, Indore, Ujjain, and Mandideep with City/Year/Media filters, Before/After drag sliders, and playable Proof Video modals.
3. **MP Cities Tracker (`/cities`)** — Regional ward-level quality metrics and 30-day scan triggers for Bhopal, Indore, Ujjain, and Mandideep.
4. **Citizen Portal (`/portal`)** — Gmail + Mobile Number citizen login, complaint filing, and personal 30-day paper-closure tracking.
5. **Online Complaint Filing (`/complaint`)** — Citizen complaint intake with Ward 1–85 autocomplete, live 30-day repeat warning, photo upload validation, and public status tracker.
6. **Officer Command Dashboard (`/officer`)** — Restricted verified-officer dashboard for resolving complaints, broadcasting local ward updates, and triggering 10-day SLA escalations.

## Backend API Endpoints (`src/app/api/`)
- `GET /api/health` — Readiness probe verifying SQLite database health (non-leaking, `no-store`).
- `GET /api/wards` — Filterable Ward 1–85 municipal directory.
- `GET /api/complaints?ward=...&category=...` — Non-PII 30-day closed repeat check.
- `POST /api/complaints` — Validated complaint intake (JSON or multipart photo upload) with CSRF protection, rate limiting, 24-hour duplicate guard, 30-day repeat linking, and AES-256-GCM mobile encryption.
- `GET /api/complaints/[trackingId]` — Public non-PII complaint tracker with automatic 10-day SLA evaluation.
- `PATCH /api/complaints/[trackingId]` — Officer-authenticated status update endpoint (`Received` | `In progress` | `Closed`).
- `GET / POST /api/complaints/escalate` — Overdue 10-day SLA monitoring and Officer-authenticated CM Helpline 181 escalation sweep.
- `GET /api/analytics/wards` — Aggregated non-PII resolution quality & 30-day paper-closure metrics.
- `GET /api/uploads/[filename]` — Sandboxed, path-traversal-protected evidence image retrieval.

## Local Development

```bash
cp .env.example .env.local
# Add your project values to .env.local (never commit .env.local)
npm install
npm run dev
```

## Testing, Verification & Deployment

```bash
npm test              # Run unit, API integration, security & UI accessibility tests
npm run test:security # Run dedicated security & attack-defense test suites
npm run test:coverage # Run full test suite with Node.js coverage report
npm run typecheck     # TypeScript strict type checking
npm run lint          # ESLint verification
npm run build         # Production Next.js build
```

See [SECURITY.md](./SECURITY.md) for security controls, headers, and vulnerability reporting.
