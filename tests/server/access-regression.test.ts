// @vitest-environment node
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import mongoose, { Types } from "mongoose";
import { MongoMemoryReplSet } from "mongodb-memory-server-core";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import { POST as logoutHandler } from "../../src/app/api/auth/logout/route";
import { GET as meHandler } from "../../src/app/api/auth/me/route";
import { POST as signupHandler } from "../../src/app/api/auth/signup/route";
import { GET as dashboardHandler } from "../../src/app/api/dashboard/route";
import { POST as retryBatchHandler } from "../../src/app/api/email-batches/[batchId]/retry-failed/route";
import { GET as getBatchHandler } from "../../src/app/api/email-batches/[batchId]/route";
import {
  DELETE as deleteEventHandler,
  GET as getEventHandler,
  PATCH as patchEventHandler,
} from "../../src/app/api/events/[eventId]/route";
import {
  GET as listEventsHandler,
  POST as createEventHandler,
} from "../../src/app/api/events/route";
import {
  DELETE as deleteExpenseHandler,
  GET as getExpenseHandler,
  PATCH as patchExpenseHandler,
} from "../../src/app/api/expenses/[expenseId]/route";
import {
  GET as listExpensesHandler,
  POST as createExpenseHandler,
} from "../../src/app/api/expenses/route";
import { GET as guestInviteLinkHandler } from "../../src/app/api/guests/[guestId]/invitation-link/route";
import {
  DELETE as deleteGuestHandler,
  GET as getGuestHandler,
  PATCH as patchGuestHandler,
} from "../../src/app/api/guests/[guestId]/route";
import {
  GET as listGuestsHandler,
  POST as createGuestHandler,
} from "../../src/app/api/guests/route";
import { GET as cronProcessEmailsHandler } from "../../src/app/api/internal/cron/process-emails/route";
import {
  DELETE as deleteMemberHandler,
  PATCH as patchMemberHandler,
} from "../../src/app/api/members/[membershipId]/route";
import { DELETE as revokeInviteHandler } from "../../src/app/api/members/invitations/[invitationId]/route";
import {
  GET as listMemberInvitesHandler,
  POST as createMemberInviteHandler,
} from "../../src/app/api/members/invitations/route";
import { GET as listMembersHandler } from "../../src/app/api/members/route";
import { GET as downloadPhotoHandler } from "../../src/app/api/photos/[photoId]/download/route";
import { DELETE as deletePhotoHandler } from "../../src/app/api/photos/[photoId]/route";
import { GET as listPhotosHandler } from "../../src/app/api/photos/route";
import { GET as publicGalleryPhotosHandler } from "../../src/app/api/public/gallery/[token]/photos/route";
import { GET as publicGalleryMetaHandler } from "../../src/app/api/public/gallery/[token]/route";
import { POST as publicGalleryUploadUrlHandler } from "../../src/app/api/public/gallery/[token]/upload-url/route";
import { GET as publicInviteHandler } from "../../src/app/api/public/invitations/[token]/route";
import { GET as publicWebsiteHandler } from "../../src/app/api/public/weddings/[slug]/route";
import {
  DELETE as deleteTaskHandler,
  GET as getTaskHandler,
  PATCH as patchTaskHandler,
} from "../../src/app/api/tasks/[taskId]/route";
import {
  GET as listTasksHandler,
  POST as createTaskHandler,
} from "../../src/app/api/tasks/route";
import {
  DELETE as deleteVendorHandler,
  GET as getVendorHandler,
  PATCH as patchVendorHandler,
} from "../../src/app/api/vendors/[vendorId]/route";
import {
  GET as listVendorsHandler,
  POST as createVendorHandler,
} from "../../src/app/api/vendors/route";
import { GET as galleryQrHandler } from "../../src/app/api/wedding/gallery/qr/route";
import {
  GET as getGalleryHandler,
  PATCH as patchGalleryHandler,
} from "../../src/app/api/wedding/gallery/route";
import {
  GET as getLivestreamHandler,
  PATCH as patchLivestreamHandler,
} from "../../src/app/api/wedding/livestream/route";
import {
  GET as getWeddingHandler,
  POST as createWeddingHandler,
} from "../../src/app/api/wedding/route";
import {
  GET as getWebsiteHandler,
  PATCH as patchWebsiteHandler,
} from "../../src/app/api/wedding/website/route";
import { getEmailJobModel } from "../../src/modules/email-jobs/models";
import { getPhotoModel } from "../../src/modules/photos/models";
import { getWeddingMembershipModel } from "../../src/modules/wedding/models";
import { redactString, redactValue } from "../../src/server/logging/logger";

vi.mock("server-only", () => ({}));
vi.mock("../../src/server/env", () => ({
  getServerEnv: () => ({
    MONGODB_URI: replica.getUri("wedding_access_regression_test"),
    APP_URL: "https://mydreamwedding.example",
    SESSION_SECRET: "regression-session-secret-at-least-32-chars",
    TOKEN_HMAC_SECRET: "regression-hmac-secret-at-least-32-chars",
    CRON_SECRET: "regression-cron-secret-at-least-32-chars",
    IMAGEKIT_PUBLIC_KEY: "public_test_key",
    IMAGEKIT_PRIVATE_KEY: "private_test_key",
    IMAGEKIT_URL_ENDPOINT: "https://ik.imagekit.io/testregression",
    RESEND_API_KEY: "re_test_key",
    EMAIL_FROM: "noreply@mydreamwedding.example",
  }),
}));

const ORIGIN = "https://mydreamwedding.example";
const CRON_SECRET = "regression-cron-secret-at-least-32-chars";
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

function walkRouteFiles(dir: string): string[] {
  const results: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = path.join(dir, entry);
    if (statSync(full).isDirectory()) {
      results.push(...walkRouteFiles(full));
    } else if (entry === "route.ts") {
      results.push(full);
    }
  }
  return results.sort();
}

function makeReq(
  url: string,
  method: string,
  options: { body?: unknown; cookie?: string; origin?: string; headers?: Record<string, string> } = {},
) {
  const headers = new Headers({
    origin: options.origin ?? ORIGIN,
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

async function signup(email: string, name: string) {
  const res = await signupHandler(
    makeReq("/api/auth/signup", "POST", {
      body: { name, email, password: "StrongPassword123" },
    }),
  );
  const body = await res.json();
  const cookie = res.headers.get("set-cookie")!.split(";", 1)[0]!;
  return { userId: body.data.user.id as string, cookie };
}

async function createWeddingWorkspace(email: string, name: string) {
  const user = await signup(email, name);
  const wedRes = await createWeddingHandler(
    makeReq("/api/wedding", "POST", {
      cookie: user.cookie,
      body: {
        brideName: "Meera",
        groomName: "Aarav",
        weddingDate: "2027-02-14",
        timeZone: "Asia/Kolkata",
        location: { city: "Udaipur" },
      },
    }),
  );
  const wedding = (await wedRes.json()).data;
  const membership = await getWeddingMembershipModel()
    .findOne({ userId: new Types.ObjectId(user.userId) })
    .lean();
  return {
    ...user,
    wedding,
    membershipId: membership!._id.toString(),
  };
}

describe("Phase 38 — Access regression suite", () => {
  test("static route inventory enforces CSRF, no-store, and explicit auth boundary on every API route", () => {
    const apiRoot = path.join(process.cwd(), "src", "app", "api");
    const routeFiles = walkRouteFiles(apiRoot);
    expect(routeFiles.length).toBeGreaterThanOrEqual(50);

    const publicAllowlist = new Set([
      "src/app/api/auth/forgot-password/route.ts",
      "src/app/api/auth/login/route.ts",
      "src/app/api/auth/reset-password/route.ts",
      "src/app/api/auth/signup/route.ts",
      "src/app/api/public/gallery/[token]/confirm/route.ts",
      "src/app/api/public/gallery/[token]/photos/route.ts",
      "src/app/api/public/gallery/[token]/route.ts",
      "src/app/api/public/gallery/[token]/upload-url/route.ts",
      "src/app/api/public/invitations/[token]/route.ts",
      "src/app/api/public/invitations/[token]/rsvp/route.ts",
      "src/app/api/public/member-invitations/[token]/route.ts",
      "src/app/api/public/weddings/[slug]/route.ts",
    ]);

    const adminOnlyRoutes = new Set([
      "src/app/api/members/[membershipId]/route.ts",
      "src/app/api/members/invitations/route.ts",
      "src/app/api/members/invitations/[invitationId]/route.ts",
    ]);

    for (const file of routeFiles) {
      const rel = path.relative(process.cwd(), file).replace(/\\/g, "/");
      const content = readFileSync(file, "utf8");
      const mutating = /^export async function (POST|PUT|PATCH|DELETE)/m.test(content);

      // Every route must disable HTTP caching
      expect(
        /noStore|no-store|PRIVATE_TOKEN_HEADERS/.test(content),
        `${rel} must set Cache-Control: no-store`,
      ).toBe(true);

      // Every mutating route must check same-origin CSRF
      if (mutating) {
        expect(
          content.includes("assertSameOrigin"),
          `${rel} must enforce assertSameOrigin`,
        ).toBe(true);
      }

      if (adminOnlyRoutes.has(rel)) {
        expect(content.includes("requireWeddingAdmin"), `${rel} must require ADMIN`).toBe(true);
      } else if (rel === "src/app/api/internal/cron/process-emails/route.ts") {
        expect(content.includes("CRON_SECRET"), `${rel} must verify CRON_SECRET`).toBe(true);
      } else if (!publicAllowlist.has(rel)) {
        expect(
          /requireWeddingMember|requireAuthenticatedUser|requireSession/.test(content),
          `${rel} must enforce authentication`,
        ).toBe(true);
      }
    }
  });

  test("enforces two-wedding tenant isolation, ADMIN vs MANAGER boundaries, sessions, public projections, CSRF, cache, cron auth, and log redaction", async () => {
    const wedA = await createWeddingWorkspace("admin-a@example.com", "Admin A");
    const wedB = await createWeddingWorkspace("admin-b@example.com", "Admin B");
    const orphan = await signup("orphan@example.com", "No Wedding User");
    const managerUser = await signup("manager-a@example.com", "Manager A");

    const managerMembership = await getWeddingMembershipModel().create({
      userId: new Types.ObjectId(managerUser.userId),
      weddingId: new Types.ObjectId(wedA.wedding.id),
      role: "MANAGER",
      joinedAt: new Date(),
    });
    const managerA = { ...managerUser, membershipId: managerMembership._id.toString() };

    // 1. Unauthenticated requests -> 401 on private routes
    const unauthChecks = await Promise.all([
      meHandler(makeReq("/api/auth/me", "GET")),
      dashboardHandler(makeReq("/api/dashboard", "GET")),
      getWeddingHandler(makeReq("/api/wedding", "GET")),
      listEventsHandler(makeReq("/api/events", "GET")),
      listTasksHandler(makeReq("/api/tasks", "GET")),
      listGuestsHandler(makeReq("/api/guests", "GET")),
      listVendorsHandler(makeReq("/api/vendors", "GET")),
      listExpensesHandler(makeReq("/api/expenses", "GET")),
      listMembersHandler(makeReq("/api/members", "GET")),
      listPhotosHandler(makeReq("/api/photos", "GET")),
      getGalleryHandler(makeReq("/api/wedding/gallery", "GET")),
      galleryQrHandler(makeReq("/api/wedding/gallery/qr", "GET")),
      getWebsiteHandler(makeReq("/api/wedding/website", "GET")),
      getLivestreamHandler(makeReq("/api/wedding/livestream", "GET")),
    ]);
    for (const res of unauthChecks) {
      expect(res.status).toBe(401);
      expect(res.headers.get("cache-control")).toBe("no-store");
    }

    // 2. Authenticated user without a wedding cannot access workspace APIs
    const orphanDash = await dashboardHandler(makeReq("/api/dashboard", "GET", { cookie: orphan.cookie }));
    expect([403, 404]).toContain(orphanDash.status);

    // 3. Seed Wedding A resources using MANAGER (verifies MANAGER allowed on operational routes!)
    const eventA = (
      await (
        await createEventHandler(
          makeReq("/api/events", "POST", {
            cookie: managerA.cookie,
            body: { name: "Mehendi", type: "MEHENDI", startsAt: "2027-02-12T08:30:00.000Z" },
          }),
        )
      ).json()
    ).data;
    const taskA = (
      await (
        await createTaskHandler(
          makeReq("/api/tasks", "POST", {
            cookie: managerA.cookie,
            body: { title: "Book floral arch", eventId: eventA.id },
          }),
        )
      ).json()
    ).data;
    const guestA = (
      await (
        await createGuestHandler(
          makeReq("/api/guests", "POST", {
            cookie: managerA.cookie,
            body: {
              name: "Rohan Sharma",
              email: "rohan@example.com",
              invitedEventIds: [eventA.id],
              maxGuests: 2,
            },
          }),
        )
      ).json()
    ).data;
    const vendorA = (
      await (
        await createVendorHandler(
          makeReq("/api/vendors", "POST", {
            cookie: managerA.cookie,
            body: { name: "Lotus Decor", category: "DECORATOR" },
          }),
        )
      ).json()
    ).data;
    const expenseA = (
      await (
        await createExpenseHandler(
          makeReq("/api/expenses", "POST", {
            cookie: managerA.cookie,
            body: {
              title: "Advance deposit",
              category: "VENUE",
              amountPaise: 100_000,
              expenseDate: "2027-02-10",
            },
          }),
        )
      ).json()
    ).data;

    expect((await dashboardHandler(makeReq("/api/dashboard", "GET", { cookie: managerA.cookie }))).status).toBe(200);
    expect((await listMembersHandler(makeReq("/api/members", "GET", { cookie: managerA.cookie }))).status).toBe(200);
    expect((await patchWebsiteHandler(makeReq("/api/wedding/website", "PATCH", { cookie: managerA.cookie, body: { theme: "MINIMAL" } }))).status).toBe(200);
    expect((await patchLivestreamHandler(makeReq("/api/wedding/livestream", "PATCH", { cookie: managerA.cookie, body: { youtubeUrl: null, isEnabled: false } }))).status).toBe(200);
    expect((await patchGalleryHandler(makeReq("/api/wedding/gallery", "PATCH", { cookie: managerA.cookie, body: { isEnabled: true, guestUploadsEnabled: true } }))).status).toBe(200);
    expect((await galleryQrHandler(makeReq("/api/wedding/gallery/qr", "GET", { cookie: managerA.cookie }))).status).toBe(200);

    const photoA = await getPhotoModel().create({
      weddingId: new Types.ObjectId(wedA.wedding.id),
      eventId: new Types.ObjectId(eventA.id),
      uploadedByType: "MEMBER",
      uploadedByMembershipId: new Types.ObjectId(managerA.membershipId),
      originalFilename: "reg.jpg",
      contentType: "image/jpeg",
      sizeBytes: 10_000,
      uploadKey: "/w/a/s/reg.jpg",
      objectKey: "/w/a/f/reg.jpg",
      imagekitFileId: "ik_reg_1",
      status: "READY",
      uploadExpiresAt: new Date(),
      confirmedAt: new Date(),
      deletedAt: null,
    });
    const batchAId = `batch-${new Types.ObjectId().toString()}`;
    await getEmailJobModel().create({
      weddingId: new Types.ObjectId(wedA.wedding.id),
      type: "GUEST_INVITATION",
      guestId: new Types.ObjectId(guestA.id),
      recipientEmail: "rohan@example.com",
      status: "SENT",
      batchId: batchAId,
      idempotencyKey: `reg-idem-${new Types.ObjectId().toString()}`,
      attempts: 1,
      nextAttemptAt: new Date(),
      lockedAt: null,
      lockId: null,
      sentAt: new Date(),
      providerMessageId: "msg_reg_1",
      lastError: null,
    });

    // 4. MANAGER is DENIED (403) on ALL ADMIN-only member administration routes
    const adminFakeInviteId = new Types.ObjectId().toString();
    expect((await listMemberInvitesHandler(makeReq("/api/members/invitations", "GET", { cookie: managerA.cookie }))).status).toBe(403);
    expect((await createMemberInviteHandler(makeReq("/api/members/invitations", "POST", { cookie: managerA.cookie, body: { email: "new@example.com", role: "MANAGER" } }))).status).toBe(403);
    expect((await revokeInviteHandler(makeReq(`/api/members/invitations/${adminFakeInviteId}`, "DELETE", { cookie: managerA.cookie }), { params: Promise.resolve({ invitationId: adminFakeInviteId }) })).status).toBe(403);
    expect((await patchMemberHandler(makeReq(`/api/members/${managerA.membershipId}`, "PATCH", { cookie: managerA.cookie, body: { role: "ADMIN" } }), { params: Promise.resolve({ membershipId: managerA.membershipId }) })).status).toBe(403);
    expect((await deleteMemberHandler(makeReq(`/api/members/${managerA.membershipId}`, "DELETE", { cookie: managerA.cookie }), { params: Promise.resolve({ membershipId: managerA.membershipId }) })).status).toBe(403);

    // ADMIN is ALLOWED on member invitation routes (mock Resend email provider)
    const emailFetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ id: "email_reg_1" }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      );
    const invCreateRes = await createMemberInviteHandler(
      makeReq("/api/members/invitations", "POST", {
        cookie: wedA.cookie,
        body: { email: "uncle@example.com", role: "MANAGER" },
      }),
    );
    expect(emailFetchSpy).toHaveBeenCalledTimes(1);
    expect(invCreateRes.status).toBe(201);
    const invId = (await invCreateRes.json()).data.id as string;
    expect((await listMemberInvitesHandler(makeReq("/api/members/invitations", "GET", { cookie: wedA.cookie }))).status).toBe(200);
    expect((await revokeInviteHandler(makeReq(`/api/members/invitations/${invId}`, "DELETE", { cookie: wedA.cookie }), { params: Promise.resolve({ invitationId: invId }) })).status).toBe(200);

    // 5. Two-wedding tenant isolation: Wedding B gets 404 on every Wedding A resource
    const photoAId = photoA._id.toString();
    const tenantDenials = await Promise.all([
      getEventHandler(makeReq(`/api/events/${eventA.id}`, "GET", { cookie: wedB.cookie }), { params: Promise.resolve({ eventId: eventA.id }) }),
      patchEventHandler(makeReq(`/api/events/${eventA.id}`, "PATCH", { cookie: wedB.cookie, body: { name: "Hijack" } }), { params: Promise.resolve({ eventId: eventA.id }) }),
      deleteEventHandler(makeReq(`/api/events/${eventA.id}`, "DELETE", { cookie: wedB.cookie }), { params: Promise.resolve({ eventId: eventA.id }) }),
      getTaskHandler(makeReq(`/api/tasks/${taskA.id}`, "GET", { cookie: wedB.cookie }), { params: Promise.resolve({ taskId: taskA.id }) }),
      patchTaskHandler(makeReq(`/api/tasks/${taskA.id}`, "PATCH", { cookie: wedB.cookie, body: { title: "Hijack" } }), { params: Promise.resolve({ taskId: taskA.id }) }),
      deleteTaskHandler(makeReq(`/api/tasks/${taskA.id}`, "DELETE", { cookie: wedB.cookie }), { params: Promise.resolve({ taskId: taskA.id }) }),
      getGuestHandler(makeReq(`/api/guests/${guestA.id}`, "GET", { cookie: wedB.cookie }), { params: Promise.resolve({ guestId: guestA.id }) }),
      patchGuestHandler(makeReq(`/api/guests/${guestA.id}`, "PATCH", { cookie: wedB.cookie, body: { name: "Hijack" } }), { params: Promise.resolve({ guestId: guestA.id }) }),
      deleteGuestHandler(makeReq(`/api/guests/${guestA.id}`, "DELETE", { cookie: wedB.cookie }), { params: Promise.resolve({ guestId: guestA.id }) }),
      guestInviteLinkHandler(makeReq(`/api/guests/${guestA.id}/invitation-link`, "GET", { cookie: wedB.cookie }), { params: Promise.resolve({ guestId: guestA.id }) }),
      getVendorHandler(makeReq(`/api/vendors/${vendorA.id}`, "GET", { cookie: wedB.cookie }), { params: Promise.resolve({ vendorId: vendorA.id }) }),
      patchVendorHandler(makeReq(`/api/vendors/${vendorA.id}`, "PATCH", { cookie: wedB.cookie, body: { name: "Hijack" } }), { params: Promise.resolve({ vendorId: vendorA.id }) }),
      deleteVendorHandler(makeReq(`/api/vendors/${vendorA.id}`, "DELETE", { cookie: wedB.cookie }), { params: Promise.resolve({ vendorId: vendorA.id }) }),
      getExpenseHandler(makeReq(`/api/expenses/${expenseA.id}`, "GET", { cookie: wedB.cookie }), { params: Promise.resolve({ expenseId: expenseA.id }) }),
      patchExpenseHandler(makeReq(`/api/expenses/${expenseA.id}`, "PATCH", { cookie: wedB.cookie, body: { title: "Hijack" } }), { params: Promise.resolve({ expenseId: expenseA.id }) }),
      deleteExpenseHandler(makeReq(`/api/expenses/${expenseA.id}`, "DELETE", { cookie: wedB.cookie }), { params: Promise.resolve({ expenseId: expenseA.id }) }),
      getBatchHandler(makeReq(`/api/email-batches/${batchAId}`, "GET", { cookie: wedB.cookie }), { params: Promise.resolve({ batchId: batchAId }) }),
      retryBatchHandler(makeReq(`/api/email-batches/${batchAId}/retry-failed`, "POST", { cookie: wedB.cookie }), { params: Promise.resolve({ batchId: batchAId }) }),
      patchMemberHandler(makeReq(`/api/members/${managerA.membershipId}`, "PATCH", { cookie: wedB.cookie, body: { role: "ADMIN" } }), { params: Promise.resolve({ membershipId: managerA.membershipId }) }),
      deleteMemberHandler(makeReq(`/api/members/${managerA.membershipId}`, "DELETE", { cookie: wedB.cookie }), { params: Promise.resolve({ membershipId: managerA.membershipId }) }),
      downloadPhotoHandler(makeReq(`/api/photos/${photoAId}/download`, "GET", { cookie: wedB.cookie }), { params: Promise.resolve({ photoId: photoAId }) }),
      deletePhotoHandler(makeReq(`/api/photos/${photoAId}`, "DELETE", { cookie: wedB.cookie }), { params: Promise.resolve({ photoId: photoAId }) }),
    ]);
    for (const res of tenantDenials) {
      expect(res.status).toBe(404);
      expect(res.headers.get("cache-control")).toBe("no-store");
    }

    // Client-supplied weddingId rejected by strict Zod schema
    const spoofedWeddingIdRes = await createEventHandler(
      makeReq("/api/events", "POST", {
        cookie: wedB.cookie,
        body: {
          weddingId: wedA.wedding.id,
          name: "Spoof",
          type: "CUSTOM",
          startsAt: "2027-02-12T08:30:00.000Z",
        },
      }),
    );
    expect(spoofedWeddingIdRes.status).toBe(400);

    // 6. Public projections & secret hygiene
    const weddingBody = await (await getWeddingHandler(makeReq("/api/wedding", "GET", { cookie: wedA.cookie }))).json();
    const weddingSerialized = JSON.stringify(weddingBody);
    expect(weddingSerialized).not.toContain("tokenHash");
    expect(weddingSerialized).not.toContain("tokenSeed");
    expect(weddingSerialized).not.toContain("passwordHash");
    expect(weddingSerialized).not.toContain("membershipVersion");

    const guestsBody = await (await listGuestsHandler(makeReq("/api/guests", "GET", { cookie: wedA.cookie }))).json();
    expect(JSON.stringify(guestsBody)).not.toContain("invitationToken");

    // Unpublished website returns 404; published returns minimal projection
    expect((await publicWebsiteHandler(makeReq(`/api/public/weddings/${wedA.wedding.website.slug}`, "GET"), { params: Promise.resolve({ slug: wedA.wedding.website.slug }) })).status).toBe(404);
    await patchWebsiteHandler(makeReq("/api/wedding/website", "PATCH", { cookie: wedA.cookie, body: { isPublished: true } }));
    const pubSiteRes = await publicWebsiteHandler(makeReq(`/api/public/weddings/${wedA.wedding.website.slug}`, "GET"), { params: Promise.resolve({ slug: wedA.wedding.website.slug }) });
    expect(pubSiteRes.status).toBe(200);
    expect(pubSiteRes.headers.get("cache-control")).toBe("no-store");
    const pubSiteSerialized = JSON.stringify(await pubSiteRes.json());
    expect(pubSiteSerialized).not.toContain("admin-a@example.com");
    expect(pubSiteSerialized).not.toContain("tokenHash");
    expect(pubSiteSerialized).not.toContain("tokenSeed");

    const galleryA = (await (await getGalleryHandler(makeReq("/api/wedding/gallery", "GET", { cookie: wedA.cookie }))).json()).data;
    const tokenA = decodeURIComponent(galleryA.sharePath.split("/").pop()!);
    const pubGalRes = await publicGalleryMetaHandler(makeReq(`/api/public/gallery/${tokenA}`, "GET"), { params: Promise.resolve({ token: tokenA }) });
    expect(pubGalRes.headers.get("cache-control")).toBe("no-store");
    expect(pubGalRes.headers.get("referrer-policy")).toBe("no-referrer");
    expect(pubGalRes.headers.get("x-robots-tag")).toContain("noindex");
    const pubPhotosRes = await publicGalleryPhotosHandler(makeReq(`/api/public/gallery/${tokenA}/photos`, "GET"), { params: Promise.resolve({ token: tokenA }) });
    expect(pubPhotosRes.headers.get("cache-control")).toBe("no-store");
    expect(pubPhotosRes.headers.get("referrer-policy")).toBe("no-referrer");
    const pubPhotosText = await pubPhotosRes.text();
    expect(pubPhotosText).not.toContain("ik_reg_1");
    expect(pubPhotosText).not.toContain("objectKey");
    expect(pubPhotosText).not.toContain("uploadKey");
    expect(pubPhotosText).not.toContain("originalFilename");
    expect(pubPhotosText).not.toContain("uploadedByMembershipId");
    const pubPhotosJson = JSON.parse(pubPhotosText) as {
      data: Array<Record<string, unknown>>;
    };
    expect(Object.keys(pubPhotosJson.data[0]!).sort()).toEqual([
      "createdAt",
      "eventId",
      "eventName",
      "height",
      "id",
      "thumbnailUrl",
      "viewUrl",
      "width",
    ]);
    expect(String(pubPhotosJson.data[0]!.thumbnailUrl)).toContain("ik-t=");
    expect(String(pubPhotosJson.data[0]!.thumbnailUrl)).toContain("ik-s=");

    const inviteLink = (await (await guestInviteLinkHandler(makeReq(`/api/guests/${guestA.id}/invitation-link`, "GET", { cookie: wedA.cookie }), { params: Promise.resolve({ guestId: guestA.id }) })).json()).data;
    const guestToken = decodeURIComponent(inviteLink.url.split("/invite/")[1]!);
    const pubInvRes = await publicInviteHandler(makeReq(`/api/public/invitations/${guestToken}`, "GET"), { params: Promise.resolve({ token: guestToken }) });
    expect(pubInvRes.status).toBe(200);
    expect(pubInvRes.headers.get("cache-control")).toBe("no-store");
    expect(pubInvRes.headers.get("referrer-policy")).toBe("no-referrer");
    expect(await pubInvRes.text()).not.toContain("rohan@example.com");

    // 7. CSRF cross-origin protection across private & public mutating routes
    const csrfChecks = await Promise.all([
      createEventHandler(makeReq("/api/events", "POST", { cookie: wedA.cookie, origin: "https://evil.example", body: { name: "X", type: "CUSTOM", startsAt: "2027-02-12T08:30:00.000Z" } })),
      patchGalleryHandler(makeReq("/api/wedding/gallery", "PATCH", { cookie: wedA.cookie, origin: "https://evil.example", body: { isEnabled: false } })),
      deletePhotoHandler(makeReq(`/api/photos/${photoAId}`, "DELETE", { cookie: wedA.cookie, origin: "https://evil.example" }), { params: Promise.resolve({ photoId: photoAId }) }),
      publicGalleryUploadUrlHandler(makeReq(`/api/public/gallery/${tokenA}/upload-url`, "POST", { origin: "https://evil.example", body: { eventId: null, originalFilename: "a.jpg", contentType: "image/jpeg", sizeBytes: 1000 } }), { params: Promise.resolve({ token: tokenA }) }),
      logoutHandler(makeReq("/api/auth/logout", "POST", { cookie: wedA.cookie, origin: "https://evil.example" })),
    ]);
    for (const res of csrfChecks) {
      expect(res.status).toBe(403);
    }

    // 8. Worker authentication (/api/internal/cron/process-emails)
    expect((await cronProcessEmailsHandler(makeReq("/api/internal/cron/process-emails", "GET"))).status).toBe(401);
    expect((await cronProcessEmailsHandler(makeReq("/api/internal/cron/process-emails", "GET", { headers: { authorization: "Basic dXNlcjpwYXNz" } }))).status).toBe(401);
    expect((await cronProcessEmailsHandler(makeReq("/api/internal/cron/process-emails", "GET", { headers: { authorization: "Bearer wrong-secret-value" } }))).status).toBe(401);
    const cronOk = await cronProcessEmailsHandler(
      makeReq("/api/internal/cron/process-emails", "GET", {
        headers: { authorization: `Bearer ${CRON_SECRET}` },
      }),
    );
    expect(cronOk.status).toBe(200);
    expect(cronOk.headers.get("cache-control")).toBe("no-store");

    // 9. Session revocation on logout
    expect((await logoutHandler(makeReq("/api/auth/logout", "POST", { cookie: orphan.cookie }))).status).toBe(200);
    expect((await meHandler(makeReq("/api/auth/me", "GET", { cookie: orphan.cookie }))).status).toBe(401);

    // 10. Logging redaction checks
    expect(
      redactValue({
        cookie: "mdw_session=secret",
        authorization: "Bearer abc",
        password: "pw",
        token: "tok",
        galleryToken: "gt",
        tokenHash: "th",
        tokenSeed: "ts",
        imagekitPrivateKey: "ik",
        cronSecret: "cs",
      }),
    ).toEqual({
      cookie: "[REDACTED]",
      authorization: "[REDACTED]",
      password: "[REDACTED]",
      token: "[REDACTED]",
      galleryToken: "[REDACTED]",
      tokenHash: "[REDACTED]",
      tokenSeed: "[REDACTED]",
      imagekitPrivateKey: "[REDACTED]",
      cronSecret: "[REDACTED]",
    });
    expect(redactString("GET /gallery/secret-tok-123")).toBe("GET /gallery/[REDACTED]");
    expect(redactString("https://ik.imagekit.io/x/y.jpg?ik-t=1&ik-s=abc")).toBe(
      "[REDACTED_SIGNED_URL]",
    );
    expect(redactString("mongodb+srv://user:pass@cluster.example/db")).toBe("[REDACTED_URI]");
  }, 30_000);
});
