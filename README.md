# Paper-Closure Detector (`devhackprompt`)

Resolution quality intelligence platform for municipal wards across **Bhopal, Indore, Ujjain, and Mandideep** — detecting when civic complaints are *"closed on paper, not on ground"* via automated 30-day repeat comparison.

## Pages
1. **Home (`/`)** — 25-second interactive walkthrough video, 5-step Story Mode demonstration, and Madhya Pradesh Ward Complaint Dashboard.
2. **Solved Archive (`/archive`)** — 24 historical resolved evidence records (2021–2026) across Bhopal, Indore, Ujjain, and Mandideep with City/Year/Media filters, Before/After drag sliders, and playable Proof Video modals.
3. **MP Cities Tracker (`/cities`)** — Regional ward-level quality metrics and 30-day scan triggers for Bhopal, Indore, Ujjain, and Mandideep.
4. **Citizen Portal (`/portal`)** — Gmail + Mobile Number citizen login, complaint filing, and personal 30-day paper-closure tracking.

## Local Development

```bash
cp .env.example .env.local
# Add your project values to .env.local (never commit .env.local)
npm install
npm run dev
```

## Verification & Deployment

```bash
npm run typecheck
npm run lint
npm run build
```

See [SECURITY.md](./SECURITY.md) for security controls, headers, and vulnerability reporting.
