# MyDreamWedding — V1 Implementation Plan

This plan translates [PRD.md](PRD.md), [SYSTEM_DESIGN.md](SYSTEM_DESIGN.md), [DATABASE_DESIGN.md](DATABASE_DESIGN.md), [API_DESIGN.md](API_DESIGN.md), and the Google Stitch design system (`projects/10709260713851095565`) into incremental, verifiable implementation phases.

> **Working Rule:** Implement and verify one phase at a time. Each phase must pass TypeScript typechecking, linting, and its unit/integration tests before moving to the next phase.

---

## Phase 0: Project Scaffolding, Core Infrastructure & Design System

**Goal:** Establish the Next.js modular monolith skeleton, shared server infrastructure, test harness, and Stitch design system primitives.

### Deliverables
1. **Repository & Tooling Setup**
   - Initialize Next.js (App Router, TypeScript, Tailwind CSS), ESLint, and Vitest (with React Testing Library).
   - Configure `.env.example` and strict runtime env validation (`MONGODB_URI`, `APP_URL`, `SESSION_SECRET`, `TOKEN_HMAC_SECRET`, `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET_NAME`, `RESEND_API_KEY`, `EMAIL_FROM`, `GOOGLE_PLACES_API_KEY`, `CRON_SECRET`).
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

## Phase 1: Foundation — Authentication, Wedding Setup, Members & Dashboard Shell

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

## Phase 2: Planning — Events & Tasks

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

## Phase 3: Guests, Digital Invitations, RSVP & Background Email Jobs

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

## Phase 4: Financial & Vendors — Expense Tracker, My Vendors & Vendor Discovery

**Goal:** Wedding Members can record expenses in INR (paise), maintain booked vendors, and discover local vendors via Google Places.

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
  - `POST /api/vendors/from-discovery` (saves a discovered Google Places vendor into `vendors`)
- **Vendor Discovery (`src/server/places/google-places.ts`):**
  - `GET /api/vendors/discover` (category + location/query; uses wedding `location` by default; server-proxied Google Places API with rate limiting & graceful error mapping)

### Frontend Pages
- `/app/expenses` (Total Wedding Expense header, category breakdown, filterable expense table, Add/Edit Expense)
- `/app/vendors` (My Vendors list + Discover Vendors tab powered by Google Places with one-click *Add to My Vendors*)

### Verification
- Integer paise rounding/aggregation tests, cross-wedding event/vendor reference validation on expenses, and mocked Google Places provider failure handling.

---

## Phase 5: Wedding Experience — Public Wedding Website, Themes, Cover Uploads & Livestream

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

## Phase 6: Memories — Private Photo Gallery, Guest Uploads & QR Code

**Goal:** Wedding Members and Guests can privately view and upload wedding photos directly to Cloudflare R2, organized by event, and share via a stable QR code.

### Database Collections & Indexes
- `photos` (`unique(objectKey)`, `unique(uploadKey)`, `(weddingId, status, createdAt DESC, _id DESC)`, `(weddingId, status, eventId, createdAt DESC, _id DESC)`)

### Backend Modules & APIs
- **R2 Storage Adapter (`src/server/storage/r2.ts`):**
  - AWS S3 SDK presigner for R2 (`R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET_NAME`).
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

## Phase 7: Production Readiness — Security, Performance, Testing & Deployment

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
