# MyDreamWedding — Release & Rollback Runbook (V1)

This runbook covers deploying **MyDreamWedding** to Vercel with MongoDB Atlas, ImageKit (private storage), Resend, GitHub Actions, Vercel Cron, and OpenStreetMap (Nominatim).

> **Stack note:** V1 uses **ImageKit** (instead of Cloudflare R2) and **OpenStreetMap Nominatim** (instead of Google Places) so preview and production can run with zero credit-card-gated storage or maps APIs.

---

## 1. Environment Isolation & Variables (Vercel)

Configure **separate** databases, storage prefixes/accounts, and secrets for **Development**, **Preview**, and **Production** in Vercel (`Project Settings → Environment Variables`). Never reuse production secrets or databases in Preview.

| Variable | Required | Scope / Notes |
| --- | --- | --- |
| `MONGODB_URI` | Yes | Separate Atlas DB per env; **URL-encode** special characters in password (`@`, `#`, `:`, `/`, `%`). |
| `APP_URL` | Yes | Exact canonical origin (e.g. `https://app.mydreamwedding.com`, no trailing slash). |
| `SESSION_SECRET` | Yes | Independent random secret, `≥ 32` chars (`openssl rand -base64 36`). |
| `TOKEN_HMAC_SECRET` | Yes | Independent random secret, `≥ 32` chars. **Changing this invalidates all derived guest gallery QR links and token hashes.** |
| `CRON_SECRET` | Yes | Independent random secret, `≥ 32` chars. Vercel Cron sends `Authorization: Bearer <CRON_SECRET>`. |
| `IMAGEKIT_PUBLIC_KEY` | Yes | Public key for client-side direct uploads (server-signed params only). |
| `IMAGEKIT_PRIVATE_KEY` | Yes | **Server-only.** Never prefix with `NEXT_PUBLIC_` or expose to clients. |
| `IMAGEKIT_URL_ENDPOINT` | Yes | Strict `https://` ImageKit URL endpoint (no credentials, query, or hash). |
| `RESEND_API_KEY` | Yes | Resend API key scoped to the environment's sender domain. |
| `EMAIL_FROM` | Yes | Plain verified email address (e.g. `noreply@mydreamwedding.com`). |

Vendor discovery calls OpenStreetMap Nominatim from the backend and requires **no API key**.

---

## 2. MongoDB Atlas Setup & Indexes

1. Create isolated databases/clusters for Preview and Production with automated daily snapshots (if on M10+; or scheduled export on M0).
2. Configure Network Access appropriate for Vercel serverless egress.
3. Production disables automatic indexing. Before routing traffic, inject the target MONGODB_URI in a trusted release shell after npm ci. Run `npm run db:indexes` to create and verify declared indexes without dropping extra indexes. Run `npm run db:check` for a read-only gate. Stop the release on failures and review duplicate data or conflicting definitions manually. Repeat for every environment and schema change. Alternatively dispatch the Verify production indexes workflow on the default branch with a protected production MONGODB_URI secret and approved database network access. It defaults to verification only.
   - `users`: `unique(emailNormalized)`
   - `sessions`: `unique(tokenHash)`, TTL on `expiresAt`
   - `password_reset_tokens`: `unique(tokenHash)`, `expiresAt`
   - `weddings`: `unique(website.slug)`, `unique(gallery.tokenHash)`, `createdAt`
   - `wedding_memberships`: `unique(userId)`, `unique(weddingId, userId)`, `(weddingId, role)`
   - `wedding_member_invitations`: `unique(tokenHash)`, `(weddingId, emailNormalized, status)`
   - `events`: `(weddingId, isArchived, startsAt)`, `(weddingId, type)`
   - `tasks`: `(weddingId, status, dueDate)`, `(weddingId, assignedMembershipId, status)`, `(weddingId, eventId)`
   - `guests`: wedding/event/RSVP lookup indexes
   - `vendors`: wedding/category/archive + partial unique `externalPlaceId`
   - `expenses`: wedding/date/category indexes
   - `email_jobs`: `unique(idempotencyKey)`, `(status, nextAttemptAt, createdAt)`, `(weddingId, batchId, status)`
   - `photos`: `unique(uploadKey)`, `unique(objectKey)`, `(weddingId, status, createdAt DESC, _id DESC)`, `(weddingId, status, eventId, createdAt DESC, _id DESC)`
   - `cover_uploads`: TTL cleanup index
   - `rate_limit_counters`: TTL on `expiresAt`
4. Confirm hot queries use `IXSCAN` (covered by `tests/server/e2e-rehearsal.test.ts`).

---

## 3. ImageKit Private Storage Setup

1. Ensure ImageKit is configured to **restrict unsigned/public access** to wedding folders (`/weddings/*`). All app uploads set `isPrivateFile: true` and all reads use short-lived signed `ik-t` / `ik-s` URLs (`900s` organiser reads/downloads, `300s` guest gallery reads).
2. Verify direct browser uploads succeed from your Preview and Production `APP_URL` origins to `https://upload.imagekit.io/api/v1/files/upload`.
3. Staging objects live under `/weddings/<weddingId>/staging/{covers,photos}` and are moved to `/weddings/<weddingId>/final/{covers,photos}` on confirmation. Storage and database updates are separate operations. Periodically purge orphaned staging files older than 48 hours if needed (member photo confirmation has a 24-hour grace window, while cover tickets must be confirmed before expiry).
4. Never commit `IMAGEKIT_PRIVATE_KEY` or log signed URLs (`logger.ts` automatically redacts `ik-s=`/`ik-t=`, `imagekitprivatekey`, and `uploadurl`/`downloadurl`).

---

## 4. Resend and scheduled delivery

1. Verify your sending domain (SPF + DKIM DNS records) in Resend and set `EMAIL_FROM` to a plain email on that domain.
2. Keep Vercel Cron at 03:00 UTC as a daily fallback. Enable the five-minute GitHub Actions schedule in `.github/workflows/email.yml` on the default branch. Configure the production environment variable `APP_URL` (canonical HTTPS origin) and secret `CRON_SECRET` matching Vercel. Restrict environment access to trusted branches and allow unattended runs. Verify a manual dispatch and scheduled runs before launch. Each run processes up to 20 shared jobs within a claim budget of 40 seconds. Budget for up to 8,640 scheduled invocations per 30 days. Monitor backlog, provider quotas, Actions usage and delayed or failed runs. Never rely on the daily fallback alone.
3. Monitor the email_jobs.run log for claim, delivery, retry and failure counts and lagSeconds (age of the oldest due pending job). The scheduled workflow fails on a terminal failure, an expired final lease, a malformed response or a backlog at least 30 minutes overdue. Enable workflow failure notifications and a missing-run alert in deployment monitoring. Check provider limits before retrying failed jobs in Guests → View campaign history.
4. Verify the worker rejects missing/invalid Bearer tokens (`401`) and processes queued jobs on a valid Bearer call (`200`, `Cache-Control: no-store`).

---

## 5. Pre-Release CI Checklist

Matches `.github/workflows/ci.yml`:

```bash
npm ci
npm run typecheck
npm run lint
npm test
npm run build
npm run test:browser
```

Use an installed Chrome browser for the isolated smoke test. All checks must exit `0` with zero ESLint warnings (`--max-warnings=0`).

---

## 6. Preview & Production Smoke Tests

Run against Preview with controlled test email addresses before promoting to Production:

1. **Auth & onboarding:** Sign up, log out, log back in, verify password reset email arrives from `EMAIL_FROM`, create a test wedding.
2. **Collaboration:** Invite a second organiser as `MANAGER`; verify they can plan events/tasks/guests/expenses/vendors but receive `403` on member administration.
3. **Events & tasks:** Create a ceremony and task, mark task complete, verify countdown and counts on `/app`.
4. **Invitations & cron delivery:** Create a test guest (using a controlled inbox), enqueue bulk invitations, confirm cron delivery marks job `SENT`, open `/invite/<token>`, submit RSVP, verify `/app` RSVP counts update.
5. **Vendors & expenses:** Search OpenStreetMap on `/app/vendors`, add a vendor, add an INR expense, verify dashboard total matches.
6. **Website & livestream:** Publish a theme, attach a valid YouTube link, open `/w/<slug>` while logged out, confirm schedule + sandboxed `youtube-nocookie.com` embed render.
7. **Cover & photo uploads (direct ImageKit):** Upload a wedding cover image, upload a ceremony photo on `/app/photos`, confirm it renders via signed URL, download with attachment disposition, delete it (confirm removal from ImageKit and exclusion from listings).
8. **QR & guest uploads:** Enable guest gallery + uploads on `/app/photos/qr`, download SVG/PNG QR, scan with a phone camera, verify `/gallery/<token>` loads without login, upload a guest photo, confirm it appears on `/app/photos`.
9. **Security headers:** Confirm `/invite/<token>`, `/gallery/<token>`, `/api/public/invitations/*`, and `/api/public/gallery/*` return `Cache-Control: no-store`, `Referrer-Policy: no-referrer`, and `X-Robots-Tag: noindex, nofollow`.

---

## 7. Rollback Procedure

1. **Application rollback (fastest):** In Vercel (`Deployments`), promote the previous known-good deployment to Production (`Instant Rollback`). Zero database teardown required for additive schema changes.
2. **Environment/secret rollback:**
   - Revoke active sessions through the MongoDB sessions collection when required. Rotating `SESSION_SECRET` alone does not revoke sessions.
   - Rotate `CRON_SECRET` in Vercel and the GitHub production environment together. Verify both schedulers.
   - **Avoid rotating `TOKEN_HMAC_SECRET`** unless responding to a suspected key compromise — doing so invalidates existing HMAC hashes and previously printed gallery QR links.
3. **Database rollback:** Schema changes in V1 are incremental and non-destructive. If data corruption ever occurs, restore the Atlas snapshot to a **new cluster/database** first, verify record integrity, then swap `MONGODB_URI` in Vercel.
4. **Email / storage incident mitigation:** Pause guest uploads via `PATCH /api/wedding/gallery` (`guestUploadsEnabled: false`) or disable viewing (`isEnabled: false`), and disable the Process queued invitations workflow and pause Vercel Cron while investigating provider outages. Failed email jobs remain safely recoverable via `POST /api/email-batches/[batchId]/retry-failed`.
