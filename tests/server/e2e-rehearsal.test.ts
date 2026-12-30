// @vitest-environment node
import { existsSync } from "node:fs";
import mongoose, { Types } from "mongoose";
import { MongoMemoryReplSet } from "mongodb-memory-server-core";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import { POST as signupHandler } from "../../src/app/api/auth/signup/route";
import { GET as dashboardHandler } from "../../src/app/api/dashboard/route";
import { POST as retryBatchHandler } from "../../src/app/api/email-batches/[batchId]/retry-failed/route";
import { GET as getBatchHandler } from "../../src/app/api/email-batches/[batchId]/route";
import { POST as createEventHandler } from "../../src/app/api/events/route";
import { POST as createExpenseHandler } from "../../src/app/api/expenses/route";
import { GET as expenseSummaryHandler } from "../../src/app/api/expenses/summary/route";
import { GET as guestInviteLinkHandler } from "../../src/app/api/guests/[guestId]/invitation-link/route";
import { POST as sendInvitationsHandler } from "../../src/app/api/guests/actions/send-invitations/route";
import { GET as listGuestsHandler, POST as createGuestHandler } from "../../src/app/api/guests/route";
import { GET as rsvpSummaryHandler } from "../../src/app/api/guests/rsvp-summary/route";
import { GET as cronProcessEmailsHandler } from "../../src/app/api/internal/cron/process-emails/route";
import { POST as acceptMemberInviteHandler } from "../../src/app/api/member-invitations/[token]/accept/route";
import { POST as createMemberInviteHandler } from "../../src/app/api/members/invitations/route";
import { GET as listPhotosHandler } from "../../src/app/api/photos/route";
import { POST as confirmGuestUploadHandler } from "../../src/app/api/public/gallery/[token]/confirm/route";
import { GET as publicGalleryMetaHandler } from "../../src/app/api/public/gallery/[token]/route";
import { POST as issueGuestUploadHandler } from "../../src/app/api/public/gallery/[token]/upload-url/route";
import { GET as publicInviteHandler } from "../../src/app/api/public/invitations/[token]/route";
import { POST as submitRsvpHandler } from "../../src/app/api/public/invitations/[token]/rsvp/route";
import { GET as publicWebsiteHandler } from "../../src/app/api/public/weddings/[slug]/route";
import { PATCH as patchTaskHandler } from "../../src/app/api/tasks/[taskId]/route";
import { POST as createTaskHandler } from "../../src/app/api/tasks/route";
import { GET as discoverVendorsHandler } from "../../src/app/api/vendors/discover/route";
import { POST as savePlaceVendorHandler } from "../../src/app/api/vendors/from-place/route";
import { GET as galleryQrHandler } from "../../src/app/api/wedding/gallery/qr/route";
import {
  GET as getGalleryHandler,
  PATCH as patchGalleryHandler,
} from "../../src/app/api/wedding/gallery/route";
import { PATCH as patchLivestreamHandler } from "../../src/app/api/wedding/livestream/route";
import { POST as createWeddingHandler } from "../../src/app/api/wedding/route";
import { PATCH as patchWebsiteHandler } from "../../src/app/api/wedding/website/route";
import { enqueueBulkGuestInvitations } from "../../src/modules/email-jobs/service";
import { getDashboardOverview } from "../../src/modules/wedding/dashboard";
import { listGuests } from "../../src/modules/guests/service";
import { listReadyPhotos } from "../../src/modules/photos/service";
import { getEmailJobModel } from "../../src/modules/email-jobs/models";
import { getEventModel } from "../../src/modules/events/models";
import { getExpenseModel } from "../../src/modules/expenses/models";
import { getGuestModel } from "../../src/modules/guests/models";
import { getPhotoModel } from "../../src/modules/photos/models";
import { getTaskModel } from "../../src/modules/tasks/models";
import { getVendorModel } from "../../src/modules/vendors/models";
import { getWeddingMembershipModel, getWeddingModel } from "../../src/modules/wedding/models";

vi.mock("server-only", () => ({}));
vi.mock("../../src/server/env", () => ({
  getServerEnv: () => ({
    MONGODB_URI: replica.getUri("wedding_e2e_rehearsal_test"),
    APP_URL: "https://mydreamwedding.example",
    SESSION_SECRET: "e2e-session-secret-at-least-32-chars",
    TOKEN_HMAC_SECRET: "e2e-hmac-secret-at-least-32-chars",
    CRON_SECRET: "e2e-cron-secret-at-least-32-chars",
    IMAGEKIT_PUBLIC_KEY: "public_test_key",
    IMAGEKIT_PRIVATE_KEY: "private_test_key",
    IMAGEKIT_URL_ENDPOINT: "https://ik.imagekit.io/teste2e",
    RESEND_API_KEY: "re_test_key",
    EMAIL_FROM: "noreply@mydreamwedding.example",
  }),
}));

const ORIGIN = "https://mydreamwedding.example";
const CRON_SECRET = "e2e-cron-secret-at-least-32-chars";
let replica: MongoMemoryReplSet;

beforeAll(async () => {
  const localBinary = "C:/Program Files/MongoDB/Server/6.0/bin/mongod.exe";
  const systemBinary =
    process.env.MONGOMS_SYSTEM_BINARY ||
    (process.platform === "win32" && existsSync(localBinary) ? localBinary : undefined);
  replica = await MongoMemoryReplSet.create({
    binary: { systemBinary },
    replSet: { count: 1, storageEngine: "wiredTiger" },
  });
}, 180_000);

afterAll(async () => {
  await mongoose.disconnect();
  await replica?.stop();
}, 30_000);

beforeEach(async () => {
  if (mongoose.connection.readyState === 1) {
    const db = mongoose.connection.db!;
    const collections = await db.listCollections().toArray();
    await Promise.all(collections.map((c) => db.collection(c.name).deleteMany({})));
  }
});

afterEach(() => {
  vi.restoreAllMocks();
});

function makeReq(
  url: string,
  method: string,
  options: { body?: unknown; cookie?: string; headers?: Record<string, string> } = {},
) {
  const headers = new Headers({
    origin: ORIGIN,
    ...(options.headers ?? {}),
  });
  if (options.body !== undefined) headers.set("content-type", "application/json");
  if (options.cookie) headers.set("cookie", options.cookie);
  return new Request(`${ORIGIN}${url}`, {
    method,
    headers,
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  });
}

function getWinningPlanStage(plan: unknown): string {
  const p = plan as { stage?: string; inputStage?: unknown; inputStages?: unknown[] } | undefined;
  if (!p) return "";
  if (p.stage === "IXSCAN") return "IXSCAN";
  if (p.stage === "COLLSCAN") return "COLLSCAN";
  if (p.inputStage) return getWinningPlanStage(p.inputStage);
  if (Array.isArray(p.inputStages) && p.inputStages.length > 0) {
    return p.inputStages.map(getWinningPlanStage).join(",");
  }
  return p.stage ?? "";
}

describe("Phase 40 — End-to-end wedding rehearsal", () => {
  test("serves concurrent large weddings and deduplicates bulk campaigns", async () => {
    const signup = async (tag: string, count: number) => {
      const account = await signupHandler(makeReq("/api/auth/signup", "POST", {
        body: { name: tag, email: tag + "@example.com", password: "StrongPassword123" },
      }));
      const cookie = account.headers.get("set-cookie")!.split(";", 1)[0]!;
      const wedding = await createWeddingHandler(makeReq("/api/wedding", "POST", {
        cookie, body: { brideName: tag, groomName: "Arun", weddingDate: "2031-11-20",
          location: { city: "Pune" } },
      }));
      const id = (await wedding.json()).data.id;
      const weddingId = new Types.ObjectId(id);
      const now = new Date();
      await getGuestModel().collection.insertMany(Array.from({ length: count }, (_, i) => ({
        weddingId, name: tag + i, invitationToken: new Types.ObjectId().toString(),
        email: tag + i + "@example.com", rsvpStatus: "PENDING" as const,
        invitationSentAt: null, invitedEventIds: [], maxGuests: 1, createdAt: now, updatedAt: now,
      })));
      await getPhotoModel().collection.insertMany(Array.from({ length: 2000 }, (_, i) => ({
        weddingId, originalFilename: tag + i + ".jpg", status: "READY" as const,
        objectKey: "/weddings/" + id + "/final/photos/" + i + ".jpg", uploadKey: tag + i,
        contentType: "image/jpeg" as const, sizeBytes: 1024, createdAt: now, updatedAt: now,
      })));
      return { id, tag, count };
    };
    const weddings = [await signup("Megha", 5000), await signup("Diya", 1000)];
    await getEmailJobModel().init();
    const start = performance.now();
    await Promise.all(weddings.map(async ({ id, tag, count }) => {
      const [dashboard, guests, photos, queue] = await Promise.all([
        getDashboardOverview(id), listGuests(id, { page: count / 20, limit: 20 }),
        listReadyPhotos(id, { limit: 24 }), enqueueBulkGuestInvitations(id, { scope: "ALL_UNSENT" }),
      ]);
      expect(dashboard.summary.guests).toBe(count);
      expect(guests.data).toHaveLength(20);
      expect(guests.data.every(g => g.name.startsWith(tag))).toBe(true);
      expect(photos.data).toHaveLength(24);
      expect(photos.data.every(p => p.originalFilename.startsWith(tag))).toBe(true);
      expect(photos.pagination.nextCursor).toBeTruthy();
      expect(queue.jobsCreated).toBe(count);
      const repeat = await enqueueBulkGuestInvitations(id, { scope: "ALL_UNSENT" });
      expect(repeat).toMatchObject({ jobsCreated: 0, skippedDuplicate: count, batchId: null });
      const submissions = await Promise.all([1, 2].map(() => enqueueBulkGuestInvitations(id, {
        scope: "SELECTED", guestIds: guests.data.map(g => g.id), campaignKey: "race",
      })));
      expect(submissions[0]!.jobsCreated + submissions[1]!.jobsCreated).toBe(20);
      expect(submissions[0]!.skippedDuplicate + submissions[1]!.skippedDuplicate).toBe(20);
    }));
    console.info("Concurrent reads and campaign submissions (ms)", Math.round(performance.now() - start));
  }, 60000);

  test("two organisers and a guest complete the full lifecycle with email recovery, dashboard reconciliation, index usage, and bounded queries", async () => {
    // 1. Organiser 1 (ADMIN) signs up & creates wedding
    const meeraSignup = await signupHandler(
      makeReq("/api/auth/signup", "POST", {
        body: { name: "Meera Kapoor", email: "meera@example.com", password: "StrongPassword123" },
      }),
    );
    expect(meeraSignup.status).toBe(201);
    const adminCookie = meeraSignup.headers.get("set-cookie")!.split(";", 1)[0]!;

    const weddingRes = await createWeddingHandler(
      makeReq("/api/wedding", "POST", {
        cookie: adminCookie,
        body: {
          brideName: "Meera",
          groomName: "Aarav",
          weddingDate: "2027-02-14",
          timeZone: "Asia/Kolkata",
          location: { city: "Udaipur" },
        },
      }),
    );
    expect(weddingRes.status).toBe(201);
    const wedding = (await weddingRes.json()).data;
    const weddingObjectId = new Types.ObjectId(wedding.id);

    // Ensure schema indexes are initialized for explain() checks
    await Promise.all([
      getWeddingModel().init(),
      getWeddingMembershipModel().init(),
      getEventModel().init(),
      getTaskModel().init(),
      getGuestModel().init(),
      getVendorModel().init(),
      getExpenseModel().init(),
      getEmailJobModel().init(),
      getPhotoModel().init(),
    ]);

    // 2. ADMIN invites Organiser 2 (MANAGER), extract token from mocked Resend payload
    let capturedInviteToken = "";
    const inviteFetch = vi.spyOn(globalThis, "fetch").mockImplementationOnce(async (_url, init) => {
      const payload = JSON.parse(String(init?.body)) as { html?: string; text?: string };
      const content = `${payload.html ?? ""} ${payload.text ?? ""}`;
      const match = /token=([A-Za-z0-9_-]+)|\/member-invite\/([A-Za-z0-9_-]+)/.exec(content);
      capturedInviteToken = match?.[1] ?? match?.[2] ?? "";
      return new Response(JSON.stringify({ id: "email_member_1" }), { status: 200 });
    });

    const inviteRes = await createMemberInviteHandler(
      makeReq("/api/members/invitations", "POST", {
        cookie: adminCookie,
        body: { email: "aarav@example.com", role: "MANAGER" },
      }),
    );
    expect(inviteRes.status).toBe(201);
    expect(inviteFetch).toHaveBeenCalledTimes(1);
    expect(capturedInviteToken.length).toBeGreaterThanOrEqual(20);

    const aaravSignup = await signupHandler(
      makeReq("/api/auth/signup", "POST", {
        body: { name: "Aarav Mehta", email: "aarav@example.com", password: "StrongPassword123" },
      }),
    );
    const managerCookie = aaravSignup.headers.get("set-cookie")!.split(";", 1)[0]!;

    const acceptRes = await acceptMemberInviteHandler(
      makeReq(`/api/member-invitations/${capturedInviteToken}/accept`, "POST", {
        cookie: managerCookie,
      }),
      { params: Promise.resolve({ token: capturedInviteToken }) },
    );
    expect(acceptRes.status).toBe(200);

    // 3. Planning: 2 events (ADMIN) & 2 tasks (MANAGER, completes 1)
    const mehendi = (
      await (
        await createEventHandler(
          makeReq("/api/events", "POST", {
            cookie: adminCookie,
            body: { name: "Mehendi", type: "MEHENDI", startsAt: "2027-02-12T08:30:00.000Z" },
          }),
        )
      ).json()
    ).data;
    const sangeet = (
      await (
        await createEventHandler(
          makeReq("/api/events", "POST", {
            cookie: adminCookie,
            body: { name: "Sangeet", type: "SANGEET", startsAt: "2027-02-13T14:00:00.000Z" },
          }),
        )
      ).json()
    ).data;

    const task1 = (
      await (
        await createTaskHandler(
          makeReq("/api/tasks", "POST", {
            cookie: managerCookie,
            body: { title: "Book marigold arch", eventId: mehendi.id, priority: "HIGH" },
          }),
        )
      ).json()
    ).data;
    await createTaskHandler(
      makeReq("/api/tasks", "POST", {
        cookie: managerCookie,
        body: { title: "Confirm sound check", eventId: sangeet.id, priority: "MEDIUM" },
      }),
    );

    expect(
      (
        await patchTaskHandler(
          makeReq(`/api/tasks/${task1.id}`, "PATCH", {
            cookie: managerCookie,
            body: { status: "COMPLETED" },
          }),
          { params: Promise.resolve({ taskId: task1.id }) },
        )
      ).status,
    ).toBe(200);

    // 4. Guests, bulk email queue, failure recovery, and guest RSVP
    const rohan = (
      await (
        await createGuestHandler(
          makeReq("/api/guests", "POST", {
            cookie: managerCookie,
            body: {
              name: "Rohan Sharma",
              email: "rohan@example.com",
              invitedEventIds: [mehendi.id, sangeet.id],
              maxGuests: 2,
            },
          }),
        )
      ).json()
    ).data;
    await createGuestHandler(
      makeReq("/api/guests", "POST", {
        cookie: managerCookie,
        body: {
          name: "Priya Verma",
          email: "priya@example.com",
          invitedEventIds: [sangeet.id],
          maxGuests: 3,
        },
      }),
    );

    const enqueueRes = await sendInvitationsHandler(
      makeReq("/api/guests/actions/send-invitations", "POST", {
        cookie: managerCookie,
        body: { scope: "ALL_UNSENT" },
      }),
    );
    expect(enqueueRes.status).toBe(202);
    const batchId = (await enqueueRes.json()).data.batchId as string;

    // First cron pass: 1st succeeds, 2nd encounters permanent provider failure (400)
    vi.restoreAllMocks();
    vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(new Response(JSON.stringify({ id: "msg_rohan" }), { status: 200 }))
      .mockResolvedValueOnce(new Response("Permanent bounce", { status: 400 }));

    const cron1 = await cronProcessEmailsHandler(
      makeReq("/api/internal/cron/process-emails", "GET", {
        headers: { authorization: `Bearer ${CRON_SECRET}` },
      }),
    );
    expect(cron1.status).toBe(200);
    const cron1Body = (await cron1.json()).data;
    expect(cron1Body.sent).toBe(1);
    expect(cron1Body.retried).toBe(1);

    // Exhaust retries on the 2nd job to exercise manual batch retry-failed recovery
    await getEmailJobModel().updateOne(
      { batchId, status: "PENDING" as const },
      { $set: { status: "FAILED" as const, attempts: 3, lastError: "Provider outage" } },
    );

    const batchMid = (
      await (
        await getBatchHandler(
          makeReq(`/api/email-batches/${batchId}`, "GET", { cookie: managerCookie }),
          { params: Promise.resolve({ batchId }) },
        )
      ).json()
    ).data;
    expect(batchMid.sent).toBe(1);
    expect(batchMid.failed).toBe(1);

    // Retry failed job and run cron pass 2 -> full recovery
    const retryRes = await retryBatchHandler(
      makeReq(`/api/email-batches/${batchId}/retry-failed`, "POST", { cookie: managerCookie }),
      { params: Promise.resolve({ batchId }) },
    );
    expect(retryRes.status).toBe(200);

    vi.restoreAllMocks();
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(JSON.stringify({ id: "msg_priya_retry" }), { status: 200 }),
    );
    await cronProcessEmailsHandler(
      makeReq("/api/internal/cron/process-emails", "GET", {
        headers: { authorization: `Bearer ${CRON_SECRET}` },
      }),
    );

    const batchDone = (
      await (
        await getBatchHandler(
          makeReq(`/api/email-batches/${batchId}`, "GET", { cookie: managerCookie }),
          { params: Promise.resolve({ batchId }) },
        )
      ).json()
    ).data;
    expect(batchDone.sent).toBe(2);
    expect(batchDone.failed).toBe(0);

    // Guest Rohan opens invite and RSVPs ATTENDING (2 guests)
    const rohanLink = (
      await (
        await guestInviteLinkHandler(
          makeReq(`/api/guests/${rohan.id}/invitation-link`, "GET", { cookie: managerCookie }),
          { params: Promise.resolve({ guestId: rohan.id }) },
        )
      ).json()
    ).data.url as string;
    const rohanToken = decodeURIComponent(rohanLink.split("/invite/")[1]!);

    expect(
      (
        await publicInviteHandler(makeReq(`/api/public/invitations/${rohanToken}`, "GET"), {
          params: Promise.resolve({ token: rohanToken }),
        })
      ).status,
    ).toBe(200);

    const rsvpRes = await submitRsvpHandler(
      makeReq(`/api/public/invitations/${rohanToken}/rsvp`, "POST", {
        body: { status: "ATTENDING", attendingCount: 2, expectedVersion: 0 },
      }),
      { params: Promise.resolve({ token: rohanToken }) },
    );
    expect(rsvpRes.status).toBe(200);

    const rsvpSummary = (
      await (
        await rsvpSummaryHandler(
          makeReq("/api/guests/rsvp-summary", "GET", { cookie: managerCookie }),
        )
      ).json()
    ).data;
    expect(rsvpSummary).toMatchObject({
      totalGuests: 2,
      pendingInvitations: 1,
      attendingInvitations: 1,
      notAttendingInvitations: 0,
      totalPeopleAttending: 2,
    });

    // 5. Vendor discovery (mocked OpenStreetMap Nominatim) + save + expenses
    vi.restoreAllMocks();
    vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify([
            {
              osm_type: "way",
              osm_id: 987654,
              display_name: "City Palace Banquet, Udaipur, Rajasthan, India",
              name: "City Palace Banquet",
              lat: "24.5764",
              lon: "73.6835",
              type: "venue",
            },
          ]),
          { status: 200 },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify([
            {
              osm_type: "way",
              osm_id: 987654,
              display_name: "City Palace Banquet, Udaipur, Rajasthan, India",
              name: "City Palace Banquet",
              lat: "24.5764",
              lon: "73.6835",
              type: "venue",
              address: { city: "Udaipur", state: "Rajasthan", country: "India" },
            },
          ]),
          { status: 200 },
        ),
      );

    const discoverRes = await discoverVendorsHandler(
      makeReq("/api/vendors/discover?category=VENUE&location=Udaipur", "GET", {
        cookie: managerCookie,
      }),
    );
    expect(discoverRes.status).toBe(200);

    const savedVendorRes = await savePlaceVendorHandler(
      makeReq("/api/vendors/from-place", "POST", {
        cookie: managerCookie,
        body: { externalPlaceId: "osm:way:987654", category: "VENUE" },
      }),
    );
    expect(savedVendorRes.status).toBe(201);
    const savedVendor = (await savedVendorRes.json()).data;

    await createExpenseHandler(
      makeReq("/api/expenses", "POST", {
        cookie: managerCookie,
        body: {
          title: "Palace venue booking",
          category: "VENUE",
          amountPaise: 15_000_000,
          expenseDate: "2027-01-10",
          eventId: sangeet.id,
          vendorId: savedVendor.id,
        },
      }),
    );
    await createExpenseHandler(
      makeReq("/api/expenses", "POST", {
        cookie: managerCookie,
        body: {
          title: "Marigold floral decor",
          category: "DECORATION",
          amountPaise: 4_500_000,
          expenseDate: "2027-01-15",
          eventId: mehendi.id,
        },
      }),
    );
    const expSummary = (
      await (
        await expenseSummaryHandler(
          makeReq("/api/expenses/summary", "GET", { cookie: managerCookie }),
        )
      ).json()
    ).data;
    expect(expSummary.totalExpensePaise).toBe(19_500_000);

    // 6. Website publishing & livestream embed
    expect(
      (
        await patchWebsiteHandler(
          makeReq("/api/wedding/website", "PATCH", {
            cookie: adminCookie,
            body: {
              theme: "MODERN",
              isPublished: true,
              welcomeMessage: "Welcome to our celebration in Udaipur.",
            },
          }),
        )
      ).status,
    ).toBe(200);
    expect(
      (
        await patchLivestreamHandler(
          makeReq("/api/wedding/livestream", "PATCH", {
            cookie: adminCookie,
            body: {
              youtubeUrl: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
              isEnabled: true,
            },
          }),
        )
      ).status,
    ).toBe(200);

    const pubSite = (
      await (
        await publicWebsiteHandler(
          makeReq(`/api/public/weddings/${wedding.website.slug}`, "GET"),
          { params: Promise.resolve({ slug: wedding.website.slug }) },
        )
      ).json()
    ).data;
    expect(pubSite.theme).toBe("MODERN");
    expect(pubSite.events).toHaveLength(2);
    expect(pubSite.livestream?.embedUrl).toContain("youtube-nocookie.com/embed/dQw4w9WgXcQ");

    // 7. QR gallery enable + guest upload + organiser visibility
    await patchGalleryHandler(
      makeReq("/api/wedding/gallery", "PATCH", {
        cookie: adminCookie,
        body: { isEnabled: true, guestUploadsEnabled: true },
      }),
    );
    const qrRes = await galleryQrHandler(
      makeReq("/api/wedding/gallery/qr?format=svg", "GET", { cookie: adminCookie }),
    );
    expect(qrRes.status).toBe(200);
    expect(await qrRes.text()).toContain("<svg");

    const gallerySettings = (
      await (
        await getGalleryHandler(makeReq("/api/wedding/gallery", "GET", { cookie: adminCookie }))
      ).json()
    ).data;
    const galleryToken = decodeURIComponent(gallerySettings.sharePath.split("/").pop()!);

    expect(
      (
        await publicGalleryMetaHandler(makeReq(`/api/public/gallery/${galleryToken}`, "GET"), {
          params: Promise.resolve({ token: galleryToken }),
        })
      ).status,
    ).toBe(200);

    const issuedUpload = (
      await (
        await issueGuestUploadHandler(
          makeReq(`/api/public/gallery/${galleryToken}/upload-url`, "POST", {
            body: {
              eventId: sangeet.id,
              originalFilename: "guest-dance.jpg",
              contentType: "image/jpeg",
              sizeBytes: 22_000,
              uploadedByName: "Rohan Sharma",
            },
          }),
          { params: Promise.resolve({ token: galleryToken }) },
        )
      ).json()
    ).data;

    vi.restoreAllMocks();
    vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            fileId: "ik_e2e_1",
            filePath: `${issuedUpload.folder}/${issuedUpload.fileName}`,
            name: issuedUpload.fileName,
            size: 22_000,
            fileType: "image",
            mime: "image/jpeg",
            isPrivateFile: true,
            width: 1280,
            height: 853,
          }),
          { status: 200 },
        ),
      )
      .mockResolvedValueOnce(new Response("{}", { status: 200 }));

    expect(
      (
        await confirmGuestUploadHandler(
          makeReq(`/api/public/gallery/${galleryToken}/confirm`, "POST", {
            body: { photoId: issuedUpload.photoId, fileId: "ik_e2e_1" },
          }),
          { params: Promise.resolve({ token: galleryToken }) },
        )
      ).status,
    ).toBe(200);

    const orgPhotos = (
      await (
        await listPhotosHandler(makeReq("/api/photos", "GET", { cookie: managerCookie }))
      ).json()
    ).data;
    expect(orgPhotos).toHaveLength(1);
    expect(orgPhotos[0].uploadedByType).toBe("GUEST");
    expect(orgPhotos[0].uploadedByName).toBe("Rohan Sharma");

    // 8. Reconcile dashboard strictly against persisted MongoDB state
    const dash = (
      await (await dashboardHandler(makeReq("/api/dashboard", "GET", { cookie: adminCookie }))).json()
    ).data;
    expect(dash.summary).toEqual({
      events: 2,
      tasks: { total: 2, completed: 1 },
      guests: 2,
      rsvps: {
        pending: 1,
        attending: 1,
        notAttending: 0,
        totalPeopleAttending: 2,
      },
      totalExpensePaise: 19_500_000,
      vendors: 1,
    });
    expect(dash.upcomingEvents).toHaveLength(2);
    expect(dash.upcomingTasks).toHaveLength(1);

    // 9. Bounded list query enforcement (unbounded limit rejected with 400)
    expect(
      (
        await listGuestsHandler(
          makeReq("/api/guests?limit=999", "GET", { cookie: managerCookie }),
        )
      ).status,
    ).toBe(400);
    expect(
      (
        await listPhotosHandler(
          makeReq("/api/photos?limit=999", "GET", { cookie: managerCookie }),
        )
      ).status,
    ).toBe(400);

    // 10. Verify IXSCAN (never COLLSCAN) on primary hot queries
    type ExplainOutput = { queryPlanner?: { winningPlan?: unknown } };
    const photosExplain = (await getPhotoModel()
      .find({ weddingId: weddingObjectId, status: "READY" })
      .sort({ createdAt: -1, _id: -1 })
      .limit(24)
      .explain("executionStats")) as unknown as ExplainOutput;
    expect(getWinningPlanStage(photosExplain.queryPlanner?.winningPlan)).toContain("IXSCAN");

    const eventsExplain = (await getEventModel()
      .find({ weddingId: weddingObjectId, archivedAt: null })
      .sort({ startsAt: 1 })
      .explain("executionStats")) as unknown as ExplainOutput;
    expect(getWinningPlanStage(eventsExplain.queryPlanner?.winningPlan)).toContain("IXSCAN");

    const guestsExplain = (await getGuestModel()
      .find({ weddingId: weddingObjectId })
      .limit(20)
      .explain("executionStats")) as unknown as ExplainOutput;
    expect(getWinningPlanStage(guestsExplain.queryPlanner?.winningPlan)).toContain("IXSCAN");
  }, 45_000);
});
