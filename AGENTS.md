# AGENTS.md — MyDreamWedding Project Context

This file defines the authoritative engineering context, architectural constraints, design system, and working rules for AI agents and contributors working in **MyDreamWedding**.

---

## 1. Product Overview

**MyDreamWedding** is a collaborative Indian wedding-management SaaS web application (V1).
It provides one central workspace for couples, parents, and trusted family organisers to plan events, manage tasks, maintain guests, send digital invitations, collect RSVPs, track expenses, manage/discover vendors, publish a themed wedding website, embed a YouTube livestream, and collect wedding photos via private links and QR codes.

### User Types (V1)
- **Admin:** Full access to the wedding workspace, including managing other Wedding Members. Multiple Admins are supported; a wedding must never have zero Admins.
- **Manager:** Full operational access (events, tasks, guests, invitations, expenses, vendors, website, gallery, livestream), **except** inviting, removing, or changing roles of Wedding Members.
- **Guest:** No account, no password, no login. Interacts solely via high-entropy, unpredictable URLs (`/invite/:token` and `/gallery/:token`).

### Core Product Rules
1. One authenticated user can belong to **only one wedding** in V1.
2. `Wedding` is the strict multi-tenant isolation boundary.
3. All Admins and Managers within a wedding share the same wedding data (no private sub-departments).
4. Guests never require accounts.

---

## 2. Authoritative Documentation

Always consult these documents before designing or modifying features:

- [docs/PRD.md](docs/PRD.md) — Product requirements, user journeys, edge cases, V1 scope & non-goals.
- [docs/SYSTEM_DESIGN.md](docs/SYSTEM_DESIGN.md) — Modular monolith architecture, auth/session model, R2 upload flow, Resend + MongoDB email jobs, Vercel Cron, Google Places proxy.
- [docs/DATABASE_DESIGN.md](docs/DATABASE_DESIGN.md) — 13 MongoDB collections, embedded vs referenced rules, indexes, transactions, token hashing, soft-delete rules.
- [docs/API_DESIGN.md](docs/API_DESIGN.md) — REST endpoints (`/api/auth/*`, `/api/*`, `/api/public/*`, `/api/internal/*`), request/response envelopes, error codes, rate limits, pagination.
- [docs/IMPLEMENTATION_PLAN.md](docs/IMPLEMENTATION_PLAN.md) — Phase-by-phase build roadmap (Phases 01-41, grouped into milestones 0-7).

---

## 3. Technology Stack & Architecture

- **Framework:** Next.js (App Router, TypeScript, Node.js runtime)
- **Architecture Style:** **Modular Monolith** (UI + REST Route Handlers + Domain Services + Persistence Layer in one deployable Next.js app on Vercel).
- **Database & ODM:** MongoDB Atlas + Mongoose + Zod validation.
- **Auth & Sessions:** Custom email/password authentication with server-side `sessions` in MongoDB and `HttpOnly`, `Secure`, `SameSite` session cookies (no Clerk/Auth0/Better Auth).
- **File Storage:** ImageKit (private files, forever-free compatible without requiring a credit card) with backend-signed direct browser uploads and expiring signed private URLs; app never proxies photo binaries.
- **Email:** Resend, with immediate transactional emails and MongoDB-backed `email_jobs` processed in small batches via Vercel Cron (`/api/internal/cron/process-emails`).
- **Vendor Discovery:** OpenStreetMap (Nominatim / Overpass API — free, no credit card or API key required), called exclusively from the backend with a compliant `User-Agent` and rate limiting.
- **Livestream:** Embedded YouTube player (no native streaming infrastructure).
- **Explicitly Excluded in V1:** Redis, BullMQ, WebSockets, SSE, Docker/K8s, microservices, WhatsApp/SMS APIs, native payments/budgeting, AI chatbots.

---

## 4. UI/UX & Design System (Google Stitch)

The UI/UX source of truth lives in Google Stitch project **`projects/10709260713851095565`** (*MyDreamWedding SaaS Platform*), using the **Modern Editorial Luxury** design system:

- **Palette:**
  - Surface / Canvas: Warm Ivory `#F8F7F2`
  - Elevated Surface: Soft White `#FFFFFF`
  - Muted Surface: `#E8E4DC`
  - Primary Action / Active State: Deep Forest Green `#243D32` (hover `#1C352B`, subtle `#ECF2ED`)
  - Accent (sparingly, hairlines/editorial): Champagne Gold `#B39A68`
  - Borders: 1px hairline `#E3E2DA` (strong `#C7C7C2`)
  - Semantic: Success `#427457`, Warning `#B58A42`, Error `#B64D45`, Info `#52758A`
- **Typography:**
  - Editorial headings (couple names, public website, invitations, countdowns): `Cormorant Garamond`
  - Operational UI (dashboard, nav, tables, forms, buttons, settings): `Manrope` with `tabular-nums` for currency (`₹12,45,000`), counts, and dates (`14 February 2027`).
- **Layout & Shape:**
  - 4px/8px spacing scale; `6px`–`8px` radius on inputs/buttons, `8px`–`12px` on cards/dialogs.
  - Workspace shell: `248px` persistent desktop sidebar -> mobile drawer (`44px` minimum touch targets).
  - Hierarchy via tonal contrast and `1px` borders—avoid drop shadows on cards.
- **Strict Negative Constraints:**
  - **Never** use pink-dominated palettes, purple/blue/neon gradients, or gradient text.
  - **Never** use glassmorphism (`backdrop-blur`), glowing buttons, floating blobs, emoji icons in UI chrome, fake testimonials, or floating AI chatbots.
  - **Never** use vague button labels like *Submit* or *OK*; use action verbs (*Plan Your Wedding*, *Add Guest*, *Confirm RSVP*).

---

## 5. Non-Negotiable Backend & Security Rules

1. **Tenant Isolation:** Never accept `weddingId` from client request bodies or query params for private APIs. Always resolve `Session → User → WeddingMembership → weddingId` on the server, and include `weddingId` in every private database query.
2. **Thin Route Handlers:** Route handlers parse input, authenticate/authorize, validate with Zod, call a domain service (`src/modules/<domain>`), and return standard JSON envelopes:
   - Single resource: `{ "data": ... }`
   - Collection: `{ "data": [...], "pagination": { ... } }`
   - Action: `{ "success": true }`
   - Error: `{ "error": { "code": "...", "message": "...", "details": ... } }`
3. **Token & Secret Hygiene:**
   - Hash session tokens, member invitation tokens, password reset tokens, and gallery tokens with HMAC before storing; never persist or log raw tokens.
   - Guest invitation tokens are stored in `guests` for stable URL retrieval (`GET /api/guests/:guestId/invitation-link`) but must be excluded from normal guest list/CRUD responses and never logged.
   - Public endpoints (`/api/public/*`) must return minimal data and set `Cache-Control: no-store` (plus `no-referrer` / `noindex` where specified).
4. **Money & Dates:**
   - Store monetary amounts as integer **paise** (`Number`); format as INR (`₹`) in the UI.
   - Store timestamps in UTC ISO-8601; store wedding timezone (default `Asia/Kolkata`).
5. **Transactions & Integrity:**
   - Use MongoDB transactions for `Create Wedding` (wedding + `ADMIN` membership) and `Accept Member Invitation` (membership + invitation update, enforcing 1 wedding per user).
   - Never allow removing or demoting the last `ADMIN` of a wedding.
6. **ImageKit Photo Uploads:**
   - Server issues short-lived upload authentication parameters (`token`, `expire`, `signature`) scoped to a private staging folder (`isPrivateFile: true`).
   - Confirmation verifies actual ImageKit file metadata (size, MIME type, and file format), then moves/promotes the object to an independent final private path before atomically setting `Photo.status = "READY"`.
   - Never expose `IMAGEKIT_PRIVATE_KEY` or deliver wedding photos as public URLs.

---

## 6. Execution & Verification Workflow

- Implement **one phase at a time** following [docs/IMPLEMENTATION_PLAN.md](docs/IMPLEMENTATION_PLAN.md).
- Do not start the next phase until the current phase is implemented, TypeScript/lint clean, and verified with automated tests.
- Keep refactors local to the current phase; do not introduce unrequested features outside V1 scope.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
