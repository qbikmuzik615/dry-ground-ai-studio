# Dry Ground Recovery — Working Full-Stack Demonstration

A **runnable, persistent, local** multi-role PWA demo of a recovery housing community and operations platform. It is **not** a public hosted application and must **not** receive real resident or identity information.

### Run it

```bash
python -m venv .venv
source .venv/bin/activate   # Windows: .venv\Scripts\Activate.ps1
pip install -r requirements.txt
python -m uvicorn app:app --host 127.0.0.1 --port 8000
```

Open http://127.0.0.1:8000 and sign in with the fictional demo users shown on the login screen.

| Account | Email | Password |
|---|---|---|
| Admin | `admin@dryground.demo` | `DemoAdmin!2026` |
| Resident | `jordan@dryground.demo` | `DemoResident!2026` |
| House manager | `sam@dryground.demo` | `DemoStaff!2026` |
| Finance | `finance@dryground.demo` | `DemoStaff!2026` |

Alternative: `docker compose up --build` then open http://127.0.0.1:8000.

### Features

- Role-based admin/resident/house-manager/finance portals with persistent **SQLite** database
- All-house chat, house-only channels, private DMs and active-session WebSocket realtime
- House bulletin notices, rides and carpools, notifications stored in database
- Multi-house residents and analytics, admin audit trail, chore assignment, meeting verification
- Intake submission and staff review; private ID uploads, versioned documents and admin publication
- Browser signature pad, version-aware acknowledgement, signed PDF with optional consented ID appendix
- Confidential grievance routing, resident requests, private weekly check-in with 16 source-derived questions
- Rent ledger, payment reporting and staff reconciliation (never actually charges via Venmo)
- Recovery chip collection, house contacts/Wi-Fi placeholders, reentry resource links
- Three visual families (Haven, Waypoint, Solace), dark/light display, scalable typography, responsive PWA shell

### Test

```bash
python tests/test_integration.py
node --check static/app.js
```

### Supabase draft migration

`supabase/migrations/202611210001_recovery_hub_foundation.sql` is a **proposed** Postgres schema and RLS/storage policy foundation. It has **not** been applied or tested against a live Supabase project. It is not a drop-in conversion of the currently running SQLite API. Use a disposable development database, perform negative RLS tests, and implement Supabase Auth / API / storage integrations before resident onboarding.

### Detailed docs

- [Product Requirements Document](docs/PRODUCT_REQUIREMENTS_DOCUMENT.md)
- [Design System](docs/DESIGN_SYSTEM.md)
- [Lovable / Supabase / Vercel Master Build Prompt](docs/MASTER_BUILD_PROMPT_LOVABLE_SUPABASE.md)
- [Production, Security & Deployment Runbook](docs/DEPLOYMENT_AND_SECURITY.md)

### Important limitations

This is not a production healthcare system, compliance determination, real-world meeting API, electronic-payment processor, legal e-sign service, or secure resident production deployment. It uses public demonstration credentials and synthetic data. The Supabase production migration and Vercel deployment require a connected Supabase project, credential provisioning, and backend modernization. Before onboarding real people, obtain qualified legal, privacy, security and operator approval.
