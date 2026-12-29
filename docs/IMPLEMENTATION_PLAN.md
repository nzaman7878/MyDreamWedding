# MyDreamWedding V1 implementation plan

Use **Phase 01** through **Phase 41** for day-to-day work. The original PRD stages 0–7 are called milestones here. Their detailed requirements follow the checklist. Checked phases have passed their verification steps.

## How to run one phase

1. Pick the first unchecked phase. Read its milestone below, [PRD](PRD.md), [architecture](SYSTEM_DESIGN.md), [database](DATABASE_DESIGN.md), [API](API_DESIGN.md) and [project rules](../AGENTS.md). Compare UI work with Stitch project `10709260713851095565`.
2. Implement only that row, including related indexes, validation, services, thin handlers, UI states and automated tests. Each phase depends on all earlier rows. Keep unfinished actions out of navigation.
3. Run `npm run typecheck`, `npm run lint` and `npm test` plus the listed checks. Run `npm run build` at milestone boundaries. Use an isolated MongoDB replica set for transaction tests and mocked providers until preview verification.
4. If anything fails, leave the box open and fix it before advancing. Otherwise tick the box, review the staged diff and use the suggested Git subject. Record commands, results and relevant screenshots in the commit body or GitHub PR. Never include credentials or live invitation links.

## Decisions to settle before implementation

- **Before Phase 22** — The API lists `POST /api/internal/jobs/email`. Project rules specify `/api/internal/cron/process-emails`. Use the project path, verify the scheduler HTTP method, align the API and deployment configuration and test the authenticated trigger. Avoid duplicate worker endpoints.
- **Before Phase 30** — API section 83 proposes cover endpoints. Define confirmation and ownership checks before wiring PATCH. Accept only a server-verified final object for the current wedding and target.
- **Before Phase 35** — A hash alone cannot reconstruct a QR link. Specify a reproducible high-entropy gallery token (for example, a dedicated server-keyed HMAC over a random per-gallery seed), store only its lookup hash and non-secret derivation metadata, and test link stability across restarts and key changes. Keep guest invitation tokens separate.
- Apply the dated organiser photo clarifications at the end of the API, database and architecture documents to phases 32–34. Preserve the documented photo deletion response exception.

## Execution checklist

### Milestone 0 — Foundation

- [x] **Phase 01 — Bootstrap**<br>
  Set up Next.js App Router, strict TypeScript, Tailwind, ESLint, Vitest, React Testing Library and npm scripts. Add a CI check and lockfile.<br>
  **Verify** — Clean install, render a test page and run a production build.<br>
  **Commit** — `chore(repo): scaffold Next.js and automated checks`

- [x] **Phase 02 — Runtime configuration**<br>
  Add the environment template, server-only Zod configuration, cached Mongoose connection and isolated replica-set test fixtures.<br>
  **Verify** — Reject missing configuration without printing secrets. Reuse connections and roll back a fixture transaction.<br>
  **Commit** — `feat(server): validate configuration and connect to MongoDB`

- [x] **Phase 03 — HTTP contracts**<br>
  Implement typed envelopes, domain errors, body and query parsing, ObjectId checks and pagination helpers.<br>
  **Verify** — Assert exact status, headers and JSON for malformed, missing and valid inputs.<br>
  **Commit** — `feat(api): standardize validation and response envelopes`

- [x] **Phase 04 — Request protection**<br>
  Implement password hashing, random tokens, HMAC, redacted logs, MongoDB rate counters and mutation origin checks.<br>
  **Verify** — Exercise counter races, expiry, forbidden origins and redaction of cookies, paths and signed URLs.<br>
  **Commit** — `feat(server): add request safeguards and token utilities`

- [x] **Phase 05 — Visual foundation**<br>
  Create Stitch typography, colour and spacing tokens, accessible controls, tables, error and empty states.<br>
  **Verify** — Test labels, focus, disabled controls and Indian currency and date formatting.<br>
  **Commit** — `feat(ui): build shared editorial design components`

- [x] **Phase 06 — Landing page**<br>
  Build responsive marketing content and navigation to sign-up and login. Use the approved Stitch screen.<br>
  **Verify** — Check CTA destinations and keyboard order at mobile and desktop widths.<br>
  **Commit** — `feat(marketing): build the wedding planning landing page`

### Milestone 1 — Accounts and collaboration

- [x] **Phase 07 — Accounts and sessions**<br>
  Add users and sessions, signup, login, logout and current-user routes with forms and server-side session lookup.<br>
  **Verify** — Test duplicate normalized emails, invalid credentials, cookie flags, expiry and logout replay.<br>
  **Commit** — `feat(auth): implement account and session lifecycle`

- [x] **Phase 08 — Password recovery**<br>
  Add Resend adapter, reset records, forgot and reset pages, hashed single-use links and session revocation.<br>
  **Verify** — Compare known and unknown email responses. Test expiry, concurrent reuse and provider failure.<br>
  **Commit** — `feat(auth): deliver single-use password reset links`

- [x] **Phase 09 — Wedding creation**<br>
  Create wedding and first ADMIN membership transactionally. Build onboarding and enforce unique membership per user.<br>
  **Verify** — Race two creates and simulate a failed membership insert. Require one complete wedding or full rollback.<br>
  **Commit** — `feat(wedding): create wedding and owner membership atomically`

- [x] **Phase 10 — Workspace access**<br>
  Resolve session to membership for private routes. Add wedding read and edit services, settings and role checks.<br>
  **Verify** — Test missing membership, foreign IDs, forged tenant fields and both authorised roles.<br>
  **Commit** — `feat(wedding): scope workspace settings to membership`

- [x] **Phase 11 — Dashboard shell**<br>
  Build protected layout, drawer, navigation and dashboard contract. Show only available data and extend it as each module lands.<br>
  **Verify** — Verify redirects, wedding identity, empty states and mobile focus restoration.<br>
  **Commit** — `feat(dashboard): add protected workspace navigation and overview`

- [x] **Phase 12 — Member invitations**<br>
  Add Admin invitation creation, pending list, cancellation, transactional delivery and minimal public preview.<br>
  **Verify** — Deny Manager writes. Test duplicates, cancellation, expiry and token redaction.<br>
  **Commit** — `feat(members): invite family organisers by email`

- [x] **Phase 13 — Invitation acceptance**<br>
  Preserve invite across login or signup. Match email and atomically consume invitation and create membership.<br>
  **Verify** — Race two accepts. Reject wrong email, revoked links and existing memberships without partial writes.<br>
  **Commit** — `feat(members): accept invitations transactionally`

- [x] **Phase 14 — Member administration**<br>
  Build roster, role editing and removal with concurrency-safe last-Admin enforcement and fresh permissions.<br>
  **Verify** — Race two Admin removals or demotions. Verify one remains and removed sessions lose access.<br>
  **Commit** — `feat(members): manage roles and protect the final admin`

### Milestone 2 — Planning

- [x] **Phase 15 — Wedding events**<br>
  Add ceremony CRUD, venue and timezone fields, chronological event view, archive flow and upcoming dashboard items.<br>
  **Verify** — Reject inverted times and foreign edits. Verify local dates, archive visibility and ordering.<br>
  **Commit** — `feat(events): manage wedding ceremonies and schedules`

- [x] **Phase 16 — Task management**<br>
  Add task CRUD, priority, dates, event links, assignments and status updates. Connect member removal to assignment handling.<br>
  **Verify** — Reject foreign references. Test removed assignees, archived events and status transitions.<br>
  **Commit** — `feat(tasks): assign and update wedding tasks`

- [x] **Phase 17 — Task views**<br>
  Add All, My and Completed views, filters, inline changes and dashboard task counts.<br>
  **Verify** — Compare two members' results, overdue date boundaries and failed update recovery.<br>
  **Commit** — `feat(tasks): add filtered task views and dashboard counts`

### Milestone 3 — Guests and communication

- [x] **Phase 18 — Guest directory**<br>
  Add guest CRUD, capacity, event checkboxes, search and pagination. Wire event archive warnings and stable guest tokens.<br>
  **Verify** — Test invalid event references, deleted guests, archive warnings and token exclusion from CRUD.<br>
  **Commit** — `feat(guests): manage guests and event invitations`

- [x] **Phase 19 — Invitation sharing**<br>
  Add dedicated link retrieval, copy and manual WhatsApp sharing. Build accountless invitation view with invited events only.<br>
  **Verify** — Verify stable links, invalid tokens, archived event exclusion and privacy headers.<br>
  **Commit** — `feat(invitations): share private guest invitation pages`

- [x] **Phase 20 — RSVP collection**<br>
  Build attendance form and version-conditional updates with capacity checks. Add summaries to guest list and dashboard.<br>
  **Verify** — Race edits, lower capacity mid-request and verify conflict recovery, counts and rate-check order.<br>
  **Commit** — `feat(rsvp): collect attendance and summarize responses`

- [x] **Phase 21 — Email queue**<br>
  Add indexed email jobs, idempotent single and bulk enqueue operations, invitation and reminder eligibility and templates.<br>
  **Verify** — Test repeat requests, missing addresses, foreign IDs and reminder exclusions using fixtures.<br>
  **Commit** — `feat(email): queue invitation and reminder batches`

- [x] **Phase 22 — Email delivery**<br>
  Resolve scheduler contract below. Implement authenticated worker, atomic leases, bounded sends, stale recovery and retry backoff.<br>
  **Verify** — Run overlapping workers against mocked Resend. Simulate timeouts, expired leases and exhausted retries.<br>
  **Commit** — `feat(email): process scheduled batches with retry recovery`

- [x] **Phase 23 — Campaign controls**<br>
  Connect send and reminder controls to batch progress and retry-failed APIs with explicit feedback.<br>
  **Verify** — Verify mixed outcomes, foreign batch denial and retries that skip successful recipients.<br>
  **Commit** — `feat(guests): track delivery and retry failed emails`

### Milestone 4 — Vendors and expenses

- [x] **Phase 24 — My Vendors**<br>
  Build manual vendor directory, category filters, contacts, editing and archive actions before linking expenses.<br>
  **Verify** — Test archived visibility, pagination and cross-wedding updates.<br>
  **Commit** — `feat(vendors): manage booked wedding vendors`

- [x] **Phase 25 — Expense records**<br>
  Add expense CRUD, rupee input converted to integer paise, event and vendor selection and filterable table.<br>
  **Verify** — Test fractional rupees, invalid precision, foreign references and retained history after vendor archive.<br>
  **Commit** — `feat(expenses): record expenses against events and vendors`

- [x] **Phase 26 — Expense reporting**<br>
  Implement summary aggregation, category breakdown and dashboard totals with Indian number grouping.<br>
  **Verify** — Reconcile totals with fixtures after edits, deletion and filters across two weddings.<br>
  **Commit** — `feat(expenses): summarize spending by category`

- [x] **Phase 27 — Vendor discovery**<br>
  Add backend OpenStreetMap (Nominatim / Overpass API) proxy, search limits, discovery tab and save-from-place flow (no API key required).<br>
  **Verify** — Mock empty results, duplicate saves, throttling and outages. Verify compliant `User-Agent` and server-only calls.<br>
  **Commit** — `feat(vendors): discover and save OpenStreetMap vendors`

### Milestone 5 — Website and livestream

- [x] **Phase 28 — Website publishing**<br>
  Add website settings, slug uniqueness, publish controls, preview and public page with Classic, Minimal and Modern renderers.<br>
  **Verify** — Test slug collision, all themes, unpublish, public field allowlist and archived event exclusion.<br>
  **Commit** — `feat(website): publish themed wedding pages`

- [x] **Phase 29 — Private storage**<br>
  Build reusable ImageKit adapter for private staging upload auth, expiring signed view/download URLs, server-side metadata and format verification, promotion to final private paths, and deletion.<br>
  **Verify** — Mock expiry, size and MIME mismatches, invalid files, and failed moves. Verify independent final keys and private-only URLs.<br>
  **Commit** — `feat(storage): verify staged ImageKit uploads before promotion`

- [x] **Phase 30 — Cover images**<br>
  Finalize the cover contract below. Add wedding and event cover selection, confirmation, replacement and rendering.<br>
  **Verify** — Reject foreign or unverified keys. Preserve old cover on failure and refresh expired reads.<br>
  **Commit** — `feat(website): manage verified wedding and event covers`

- [x] **Phase 31 — Livestream**<br>
  Add YouTube settings, URL parsing, enabled state and safe embedded player on published pages.<br>
  **Verify** — Test supported links, lookalike hosts, disabled streams and unpublished weddings.<br>
  **Commit** — `feat(livestream): embed validated YouTube streams`

### Milestone 6 — Photos and sharing

- [x] **Phase 32 — Photo ingestion**<br>
  Add photo indexes and organiser issuance and confirmation with event validation, quotas and atomic READY transition.<br>
  **Verify** — Verify member and wedding limits, invalid requests, duplicate confirmations and deletion races.<br>
  **Commit** — `feat(photos): confirm organiser uploads idempotently`

- [x] **Phase 33 — Private albums**<br>
  Build READY-only cursor listing, event and Other filters, grid, lightbox, sequential upload of up to 20 files and signed downloads.<br>
  **Verify** — Test equal timestamps, changed filters, archived albums, file failures and download disposition.<br>
  **Commit** — `feat(photos): browse upload and download private albums`

- [x] **Phase 34 — Photo removal**<br>
  Add removal confirmation, R2 deletion, retryable errors and metadata tombstones.<br>
  **Verify** — Check storage failure preserves metadata, foreign deletes fail and late confirmation cannot restore a photo.<br>
  **Commit** — `feat(photos): delete stored photos and retain tombstones`

- [x] **Phase 35 — Gallery access and QR**<br>
  Resolve token recovery below. Build gallery settings, stable link, printable QR download and accountless gallery metadata.<br>
  **Verify** — Scan repeated QR exports. Check disabled and invalid links, access flags and absence of raw tokens in storage.<br>
  **Commit** — `feat(gallery): manage private sharing and printable QR codes`

- [x] **Phase 36 — Guest gallery**<br>
  Add mobile accountless browsing and event filtering with short-lived reads and minimal metadata.<br>
  **Verify** — Check disabled viewing, pending and deleted exclusion, token isolation and pagination.<br>
  **Commit** — `feat(gallery): display permitted guest albums`

- [x] **Phase 37 — Guest contributions**<br>
  Add token-authorised upload issuance and confirmation using shared R2 verification. Apply guest limits and upload settings.<br>
  **Verify** — Test disabled uploads between steps, wrong gallery, quota exhaustion and organiser visibility after confirmation.<br>
  **Commit** — `feat(gallery): accept verified guest photo uploads`

### Milestone 7 — Release readiness

- [x] **Phase 38 — Access regression suite**<br>
  Inventory all routes and run two-wedding role, session, public projection, CSRF, cache and logging checks.<br>
  **Verify** — Require a passing case for each allowed role and a denial case per restricted operation. Check worker authentication.<br>
  **Commit** — `test(security): enforce tenant and guest access boundaries`

- [ ] **Phase 39 — Responsive and accessibility QA**<br>
  Exercise all screens at 390, 768 and 1280 px. Check keyboard flow, reduced motion, labels, 44 px targets and long names.<br>
  **Verify** — Run browser regressions and record manual Stitch comparisons. Resolve clipping and focus defects.<br>
  **Commit** — `test(ui): cover responsive and accessible wedding workflows`

- [ ] **Phase 40 — End-to-end rehearsal**<br>
  Run two organisers and a guest through onboarding, planning, invitations, RSVP, spending, discovery, publishing, stream and QR upload.<br>
  **Verify** — Verify dashboard against persisted data, email recovery, index usage and bounded list queries with realistic fixtures.<br>
  **Commit** — `test(e2e): verify complete wedding workflows`

- [ ] **Phase 41 — Release preparation**<br>
  Configure isolated Vercel environments, Atlas indexes, R2 CORS and lifecycle, provider credentials and cron. Document rollback and smoke checks.<br>
  **Verify** — Run clean CI and preview smoke tests with controlled recipients. Verify scheduled delivery and direct R2 transfers. Record deployment separately.<br>
  **Commit** — `chore(release): prepare Vercel deployment and rollback runbook`

## Milestone requirements and reference details

The following checkpoints apply across the corresponding rows above. The phase checklist controls execution order.

## Milestone 0: Project Scaffolding, Core Infrastructure & Design System

**Goal:** Establish the Next.js modular monolith skeleton, shared server infrastructure, test harness, and Stitch design system primitives.

### Deliverables
1. **Repository & Tooling Setup**
   - Initialize Next.js (App Router, TypeScript, Tailwind CSS), ESLint, and Vitest (with React Testing Library).
   - Configure `.env.example` and strict runtime env validation (`MONGODB_URI`, `APP_URL`, `SESSION_SECRET`, `TOKEN_HMAC_SECRET`, `IMAGEKIT_PUBLIC_KEY`, `IMAGEKIT_PRIVATE_KEY`, `IMAGEKIT_URL_ENDPOINT`, `RESEND_API_KEY`, `EMAIL_FROM`, `CRON_SECRET`).
2. **Core Server Infrastructure (`src/server/`)**
   - `db/mongoose.ts`: Cached MongoDB Atlas connection singleton.
   - `http/response.ts` & `http/errors.ts`: Standard `{ data }`, `{ data, pagination }`, `{ success: true }`, and `{ error: { code, message, details } }` helpers + standard error codes (`VALIDATION_ERROR`, `UNAUTHENTICATED`, `FORBIDDEN`, `NOT_FOUND`, `CONFLICT`, `INVALID_TOKEN`, `TOKEN_EXPIRED`, `RATE_LIMITED`, `EXTERNAL_PROVIDER_ERROR`).
   - `validation/zod.ts`: Request body/query parsing + `ObjectId` validator.
   - `crypto/tokens.ts`: CSPRNG token generation + HMAC-SHA256 hashing helpers + password hashing (`argon2` or `bcryptjs`).
   - `rate-limit/`: MongoDB-backed rate limiter with HMAC counter keys.
   - `logging/logger.ts`: Structured logger that redacts cookies, credentials, signed URLs, and token-bearing paths.
3. **Design System & Marketing Landing Page (`src/components/ui/`, `src/app/page.tsx`)**
   - Configure `Cormorant Garamond` and `Manrope` (`tabular-nums`) and Warm Ivory (`#F8F7F2`) / Deep Forest Green (`#243D32`) / Champagne Gold (`#B39A68`) theme tokens.
   - Implement canonical UI primitives from Stitch: `Badge`, `Button`, `Card`, `InputField`, `Table`.
   - Build the Marketing Landing Page (`/`) matching the Stitch design.

### Verification
- `npm run typecheck`, `npm run lint`, and `npm test` pass for core helpers (token hashing, error envelopes, rate limiter, UI primitives).

---

## Milestone 1: Foundation — Authentication, Wedding Setup, Members & Dashboard Shell

**Goal:** Users can sign up, log in, reset passwords, create a wedding, invite family members as Admins/Managers, and access the authenticated dashboard shell.

### Database Collections & Indexes
- `users` (`unique(emailNormalized)`)
- `sessions` (`unique(tokenHash)`, TTL/expiry index on `expiresAt`)
- `password_reset_tokens` (`unique(tokenHash)`, `expiresAt`)
- `weddings` (`unique(website.slug)`, `isDeleted`)
- `wedding_memberships` (`unique(userId)` enforcing 1 wedding per user in V1, `(weddingId, role)`)
- `wedding_member_invitations` (`unique(tokenHash)`, `(weddingId, emailNormalized, status)`)

### Backend Modules & APIs
- **Auth (`src/modules/auth`):**
  - `POST /api/auth/signup`, `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me`
  - `POST /api/auth/forgot-password`, `POST /api/auth/reset-password`
  - Session middleware & cookie management (`HttpOnly`, `Secure`, `SameSite=Lax`).
- **Email Provider (`src/server/email/resend.ts`):**
  - Resend adapter for immediate transactional emails (password reset, member invitations).
- **Wedding (`src/modules/wedding`):**
  - `POST /api/weddings` (transactional: creates `Wedding` + `ADMIN` `WeddingMembership` + unique stable slug `bride-groom-ddmmyyyy`).
  - `GET /api/wedding`, `PATCH /api/wedding`
  - `GET /api/wedding/dashboard` (aggregates countdown, event count, task completion, guest/RSVP counts, total expenses, vendor count, upcoming events & tasks).
- **Members (`src/modules/members`):**
  - `GET /api/wedding/members`, `POST /api/wedding/members/invite` (`ADMIN` only)
  - `GET /api/wedding/members/invitations`, `DELETE /api/wedding/members/invitations/:invitationId` (`ADMIN` only)
  - `GET /api/public/member-invitations/:token`, `POST /api/public/member-invitations/:token/accept` (transactional, rejects users already in another wedding)
  - `PATCH /api/wedding/members/:membershipId/role`, `DELETE /api/wedding/members/:membershipId` (`ADMIN` only; prevents zero-Admin weddings).

### Frontend Pages
- `/login` (Sign In), `/signup` (Sign Up), `/forgot-password`, `/reset-password`, `/member-invite/[token]`
- `/onboarding/create-wedding`
- `/app` layout (248px desktop sidebar, mobile drawer, wedding identity header)
- `/app` (Wedding Dashboard matching Stitch)
- `/app/settings/wedding` & `/app/settings/members`

### Verification
- Auth session lifecycle tests, RBAC (`ADMIN` vs `MANAGER`) tests, last-Admin protection test, 1-wedding-per-user test, and cross-wedding isolation tests.

---

## Milestone 2: Planning — Events & Tasks

**Goal:** Wedding Members can plan multiple wedding ceremonies/events and assign and track tasks.

### Database Collections & Indexes
- `events` (`(weddingId, isArchived, startsAt)`, `(weddingId, type)`)
- `tasks` (`(weddingId, status, dueDate)`, `(weddingId, assignedMembershipId, status)`, `(weddingId, eventId)`)

### Backend Modules & APIs
- **Events (`src/modules/events`):**
  - `GET /api/events`, `POST /api/events`, `GET /api/events/:eventId`, `PATCH /api/events/:eventId`, `DELETE /api/events/:eventId` (soft-archive `isArchived: true`; supports preset types `ROKA`, `ENGAGEMENT`, `MEHENDI`, `HALDI`, `SANGEET`, `COCKTAIL`, `WEDDING`, `RECEPTION`, `CUSTOM`).
- **Tasks (`src/modules/tasks`):**
  - `GET /api/tasks` (filters: `view=all|mine|completed`, `status`, `eventId`, `assignedMembershipId`, `priority`; paginated)
  - `POST /api/tasks`, `GET /api/tasks/:taskId`, `PATCH /api/tasks/:taskId`, `DELETE /api/tasks/:taskId` (validates `eventId` and `assignedMembershipId` belong to `currentWeddingId`).

### Frontend Pages
- `/app/events` (list, create/edit modal or drawer, archive confirmation warning if guests are invited)
- `/app/tasks` (All Tasks / My Tasks / Completed tabs, filters, inline status updates, assignment to Wedding Members)

### Verification
- Event archiving, cross-wedding task/event reference rejection, and task filtering tests.

---

## Milestone 3: Guests, Digital Invitations, RSVP & Background Email Jobs

**Goal:** Wedding Members can manage guests with event-level invitations, share links via Email or WhatsApp, and collect accountless RSVPs.

### Database Collections & Indexes
- `guests` (`(weddingId, rsvpStatus)`, `(weddingId, name)`, `unique(invitationToken)` sparse/required)
- `email_jobs` (`(status, nextRunAt)`, `(weddingId, batchId, status)`, `unique(idempotencyKey)`)

### Backend Modules & APIs
- **Guests (`src/modules/guests`):**
  - `GET /api/guests` (search, `rsvpStatus`, `eventId`, pagination)
  - `POST /api/guests`, `GET /api/guests/:guestId`, `PATCH /api/guests/:guestId`, `DELETE /api/guests/:guestId`
  - `GET /api/guests/:guestId/invitation-link` (returns stable sharing URL + prefilled WhatsApp share text; excluded from standard CRUD responses)
  - `GET /api/guests/rsvp-summary`
- **Public Invitations & RSVP (`src/modules/invitations`):**
  - `GET /api/public/invitations/:token` (returns couple info, guest name, maxGuestsAllowed, active invited events, current RSVP; `Cache-Control: no-store`, `noindex`)
  - `POST /api/public/invitations/:token/rsvp` (atomic capacity & version check, idempotent repeat submissions, MongoDB rate-limited: 300/min global, 20/15min per token)
- **Email Campaigns & Cron (`src/modules/email-jobs`):**
  - `POST /api/guests/:guestId/send-invitation`, `POST /api/guests/send-invitations`
  - `POST /api/guests/:guestId/send-reminder`, `POST /api/guests/send-reminders`
  - `GET /api/email-batches/:batchId`, `POST /api/email-batches/:batchId/retry`
  - `POST /api/internal/cron/process-emails` (authenticated via `CRON_SECRET`, atomic job claiming, small batch processing, stuck-job recovery, retry backoff)

### Frontend Pages
- `/app/guests` (Guest List, RSVP summary bar, Add/Edit Guest with event checkboxes, Send Invite / Remind, Share on WhatsApp button)
- `/invite/[token]` (Mobile-first Guest Digital Invitation & RSVP page matching Stitch)

### Verification
- Capacity overflow rejection (`attendingCount > maxGuestsAllowed`), atomic concurrent RSVP test, rate-limit order-of-checks test, token non-leakage in CRUD/logs, and email job batching/retry tests.

---

## Milestone 4: Financial & Vendors — Expense Tracker, My Vendors & Vendor Discovery

**Goal:** Wedding Members can record expenses in INR (paise), maintain booked vendors, and discover local vendors via OpenStreetMap (Nominatim / Overpass API).

### Database Collections & Indexes
- `expenses` (`(weddingId, category, expenseDate)`, `(weddingId, eventId)`, `(weddingId, vendorId)`)
- `vendors` (`(weddingId, isArchived, category)`, `(weddingId, googlePlaceId)`)

### Backend Modules & APIs
- **Expenses (`src/modules/expenses`):**
  - `GET /api/expenses` (filters: `category`, `eventId`, `vendorId`, date range; paginated)
  - `POST /api/expenses`, `GET /api/expenses/:expenseId`, `PATCH /api/expenses/:expenseId`, `DELETE /api/expenses/:expenseId` (amounts stored in integer paise)
  - `GET /api/expenses/summary` (total + category breakdown)
- **Vendors (`src/modules/vendors`):**
  - `GET /api/vendors`, `POST /api/vendors`, `GET /api/vendors/:vendorId`, `PATCH /api/vendors/:vendorId`, `DELETE /api/vendors/:vendorId` (soft-archive)
  - `POST /api/vendors/from-discovery` (saves a discovered OpenStreetMap vendor into `vendors`)
- **Vendor Discovery (`src/server/places/osm.ts`):**
  - `GET /api/vendors/discover` (category + location/query; uses wedding `location` by default; server-proxied OpenStreetMap Nominatim / Overpass API with rate limiting, compliant `User-Agent`, & graceful error mapping)

### Frontend Pages
- `/app/expenses` (Total Wedding Expense header, category breakdown, filterable expense table, Add/Edit Expense)
- `/app/vendors` (My Vendors list + Discover Vendors tab powered by OpenStreetMap with one-click *Add to My Vendors*)

### Verification
- Integer paise rounding/aggregation tests, cross-wedding event/vendor reference validation on expenses, and mocked OpenStreetMap provider failure handling.

---

## Milestone 5: Wedding Experience — Public Wedding Website, Themes, Cover Uploads & Livestream

**Goal:** Families can customize and publish a themed public wedding website with cover photos and an embedded YouTube livestream.

### Backend Modules & APIs
- **Website (`src/modules/website`):**
  - `GET /api/wedding/website`, `PATCH /api/wedding/website` (theme: `CLASSIC` | `MINIMAL` | `MODERN`, `welcomeMessage`, `isPublished`; slug remains immutable)
  - `GET /api/public/weddings/:slug` (public projection when `isPublished === true`: couple details, active events, gallery enabled flag, livestream config)
- **Livestream (`src/modules/livestream`):**
  - `GET /api/wedding/livestream`, `PATCH /api/wedding/livestream`, `DELETE /api/wedding/livestream` (YouTube URL parsing & validation)
- **Cover Images:**
  - Signed R2 upload & confirmation endpoints for Wedding and Event cover images.

### Frontend Pages
- `/app/website` (Theme selector, welcome message, publish toggle, live preview link)
- `/app/livestream` (YouTube Live URL management)
- `/w/[slug]` (Public Wedding Website with `CLASSIC`, `MINIMAL`, and `MODERN` theme renderers + embedded YouTube player)

### Verification
- Unpublished website 404/unavailable check, YouTube URL sanitization/embed ID extraction tests, and theme rendering checks.

---

## Milestone 6: Memories — Private Photo Gallery, Guest Uploads & QR Code

**Goal:** Wedding Members and Guests can privately view and upload wedding photos directly to ImageKit, organized by event, and share via a stable QR code.

### Database Collections & Indexes
- `photos` (`unique(objectKey)`, `unique(uploadKey)`, `(weddingId, status, createdAt DESC, _id DESC)`, `(weddingId, status, eventId, createdAt DESC, _id DESC)`)

### Backend Modules & APIs
- **ImageKit Storage Adapter (`src/server/storage/imagekit.ts`):**
  - Signed client upload auth, private file verification, promotion, expiring signed URLs, and deletion (`IMAGEKIT_PUBLIC_KEY`, `IMAGEKIT_PRIVATE_KEY`, `IMAGEKIT_URL_ENDPOINT`).
- **Organiser Photos (`src/modules/photos`):**
  - `GET /api/photos` (cursor pagination, `limit` default 24 / max 48, `eventId=other` for Wedding Memories, `READY` only)
  - `POST /api/photos/upload-url` (JPEG/PNG/WebP, 1B–10MiB, 10-min signed PUT to staging key, rate-limited 120/member/15m & 600/wedding/15m)
  - `POST /api/photos/confirm` (verifies R2 size/MIME/16-byte format signature, ETag-conditional copy to final key, idempotent, 24h post-expiry grace window)
  - `GET /api/photos/:photoId/download` (15-min signed GET with `attachment` Content-Disposition)
  - `DELETE /api/photos/:photoId` (deletes R2 object first, then marks `Photo.status = "DELETED"` tombstone)
- **Gallery Settings, Guest Gallery & QR:**
  - `GET /api/wedding/gallery`, `PATCH /api/wedding/gallery` (toggle `isEnabled`, `guestUploadsEnabled`, rotate gallery token)
  - `GET /api/wedding/gallery/qr` (generates QR code for stable `/gallery/:token` URL)
  - `GET /api/public/gallery/:token`, `POST /api/public/gallery/:token/upload-url`, `POST /api/public/gallery/:token/confirm` (rate-limited guest uploads)

### Frontend Pages
- `/app/photos` (Event album filter, lazy-loaded photo grid, lightbox, sequential multi-file upload up to 20 files, download & delete)
- `/app/photos/qr` (Print-ready ivory QR card + download QR + gallery visibility settings)
- `/gallery/[token]` (Mobile-first Guest Gallery & Upload experience)

### Verification
- R2 upload/confirm idempotency, magic-byte signature verification, tombstone resurrection prevention, cursor pagination stability, and guest upload rate-limit tests.

---

## Milestone 7: Production Readiness — Security, Performance, Testing & Deployment

**Goal:** Harden security, responsive UX, indexing, and Vercel production deployment.

### Deliverables
1. **Security & Isolation Audit**
   - Automated test suite verifying cross-wedding isolation across every `/api/*` endpoint.
   - Verify `Cache-Control: no-store` on all private/token responses, CSRF/cookie flags, and zero secret/token logging.
2. **Responsive & Accessibility QA**
   - Verify all screens at `1280px` (desktop), `768px` (tablet), and `390px` (mobile), `44px` minimum touch targets, keyboard navigation, and `prefers-reduced-motion`.
3. **Database & Deployment**
   - Verify all MongoDB Atlas indexes and `vercel.json` Cron schedule for `/api/internal/cron/process-emails`.
   - Separate dev/preview/prod environment variables and R2 bucket CORS/credentials.
   - Final end-to-end smoke test across signup → wedding → events → tasks → guests → RSVP → expenses → vendors → website → gallery.
