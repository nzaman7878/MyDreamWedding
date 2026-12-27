// @vitest-environment node
import { existsSync } from "node:fs";
import mongoose, { Types } from "mongoose";
import { MongoMemoryReplSet } from "mongodb-memory-server-core";
import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import { POST as signupHandler } from "../../src/app/api/auth/signup/route";
import { DELETE as archiveEventHandler } from "../../src/app/api/events/[eventId]/route";
import { POST as createEventHandler } from "../../src/app/api/events/route";
import { GET as getInvitationLinkHandler } from "../../src/app/api/guests/[guestId]/invitation-link/route";
import {
  DELETE as deleteGuestHandler,
  GET as getGuestHandler,
} from "../../src/app/api/guests/[guestId]/route";
import { POST as createGuestHandler } from "../../src/app/api/guests/route";
import { GET as getPublicInvitationHandler } from "../../src/app/api/public/invitations/[token]/route";
import { POST as createWeddingHandler } from "../../src/app/api/wedding/route";
import { getWeddingMembershipModel, getWeddingModel } from "../../src/modules/wedding/models";
import { getGuestModel } from "../../src/modules/guests/models";

vi.mock("server-only", () => ({}));
vi.mock("../../src/server/env", () => ({
  getServerEnv: () => ({
    MONGODB_URI: replica.getUri("wedding_invitations_test"),
    APP_URL: "https://mydreamwedding.example",
    TOKEN_HMAC_SECRET: "invitations-test-hmac-secret-at-least-32-chars",
  }),
}));

const ORIGIN = "https://mydreamwedding.example";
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
    await Promise.all([
      db.collection("users").deleteMany({}),
      db.collection("sessions").deleteMany({}),
      db.collection("weddings").deleteMany({}),
      db.collection("wedding_memberships").deleteMany({}),
      db.collection("events").deleteMany({}),
      db.collection("guests").deleteMany({}),
      db.collection("rate_limit_counters").deleteMany({}),
    ]);
  }
});

function makeJson(
  url: string,
  method: string,
  body?: unknown,
  cookie?: string,
  extraHeaders?: Record<string, string>,
) {
  const headers = new Headers({ origin: ORIGIN, ...extraHeaders });
  if (body !== undefined) headers.set("content-type", "application/json");
  if (cookie) headers.set("cookie", cookie);
  return new Request(`${ORIGIN}${url}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

function assertPrivacyHeaders(res: Response) {
  expect(res.headers.get("cache-control")).toBe("no-store");
  expect(res.headers.get("referrer-policy")).toBe("no-referrer");
  expect(res.headers.get("x-robots-tag")).toBe("noindex, nofollow");
}

async function signup(email: string, name: string) {
  const res = await signupHandler(
    makeJson("/api/auth/signup", "POST", { name, email, password: "StrongPassword123" }),
  );
  const json = await res.json();
  const cookie = res.headers.get("set-cookie")!.split(";", 1)[0]!;
  return { userId: json.data.user.id as string, cookie, name };
}

async function setupWedding(prefix: string) {
  const admin = await signup(`${prefix}-admin@example.com`, "Meera Kapoor");
  const manager = await signup(`${prefix}-mgr@example.com`, "Rohan Kapoor");
  const wedRes = await createWeddingHandler(
    makeJson(
      "/api/wedding",
      "POST",
      {
        brideName: "Meera",
        groomName: "Aarav",
        title: "Our celebration in Udaipur",
        weddingDate: "2027-02-14",
        timeZone: "Asia/Kolkata",
        location: {
          formattedAddress: "City Palace, Udaipur, Rajasthan, India",
          city: "Udaipur",
          state: "Rajasthan",
          country: "India",
          latitude: 24.5854,
          longitude: 73.7125,
          googlePlaceId: "place_secret_123",
        },
      },
      admin.cookie,
    ),
  );
  const wedding = (await wedRes.json()).data;

  await getWeddingMembershipModel().create({
    userId: new Types.ObjectId(manager.userId),
    weddingId: new Types.ObjectId(wedding.id),
    role: "MANAGER",
    joinedAt: new Date(),
  });

  const mehendi = (
    await (
      await createEventHandler(
        makeJson(
          "/api/events",
          "POST",
          {
            name: "Mehendi",
            type: "MEHENDI",
            startsAt: "2027-02-12T08:30:00.000Z",
            venueName: "Zenana Mahal",
            dressCode: "Green / Traditional",
          },
          admin.cookie,
        ),
      )
    ).json()
  ).data;

  const sangeet = (
    await (
      await createEventHandler(
        makeJson(
          "/api/events",
          "POST",
          {
            name: "Sangeet",
            type: "SANGEET",
            startsAt: "2027-02-13T13:30:00.000Z",
            venueName: "Mor Chowk",
          },
          admin.cookie,
        ),
      )
    ).json()
  ).data;

  const reception = (
    await (
      await createEventHandler(
        makeJson(
          "/api/events",
          "POST",
          {
            name: "Reception",
            type: "RECEPTION",
            startsAt: "2027-02-15T14:00:00.000Z",
          },
          admin.cookie,
        ),
      )
    ).json()
  ).data;

  return { wedding, admin, manager, mehendi, sangeet, reception };
}

describe("guest invitation sharing and public view", () => {
  test("returns stable APP_URL link with WhatsApp share text, enforces auth/tenant isolation, and keeps CRUD clean", async () => {
    const wed = await setupWedding("share");
    const other = await setupWedding("share-other");

    const guest = (
      await (
        await createGuestHandler(
          makeJson(
            "/api/guests",
            "POST",
            {
              name: "Vikram Patel",
              email: "vikram@example.com",
              phone: "+91 98765 43210",
              maxGuests: 4,
              invitedEventIds: [wed.mehendi.id, wed.sangeet.id],
              notes: "Internal family note: needs wheelchair access",
            },
            wed.admin.cookie,
          ),
        )
      ).json()
    ).data;

    // Unauthenticated rejected
    const unauthRes = await getInvitationLinkHandler(
      makeJson(`/api/guests/${guest.id}/invitation-link`, "GET"),
      { params: Promise.resolve({ guestId: guest.id }) },
    );
    expect(unauthRes.status).toBe(401);
    assertPrivacyHeaders(unauthRes);

    // Cross-wedding rejected with 404
    const foreignRes = await getInvitationLinkHandler(
      makeJson(`/api/guests/${guest.id}/invitation-link`, "GET", undefined, other.admin.cookie),
      { params: Promise.resolve({ guestId: guest.id }) },
    );
    expect(foreignRes.status).toBe(404);
    assertPrivacyHeaders(foreignRes);

    // Forged Host header must never influence link origin
    const adminLinkRes = await getInvitationLinkHandler(
      makeJson(`/api/guests/${guest.id}/invitation-link`, "GET", undefined, wed.admin.cookie, {
        host: "evil.attacker.example",
      }),
      { params: Promise.resolve({ guestId: guest.id }) },
    );
    expect(adminLinkRes.status).toBe(200);
    assertPrivacyHeaders(adminLinkRes);
    const adminLink = (await adminLinkRes.json()).data;
    expect(adminLink.url).toMatch(/^https:\/\/mydreamwedding\.example\/invite\/[A-Za-z0-9_-]{43}$/);
    expect(adminLink.url).not.toContain("evil.attacker.example");
    expect(adminLink.whatsappUrl).toMatch(/^https:\/\/wa\.me\/\?text=/);
    expect(adminLink.whatsappText).toContain("Vikram Patel");
    expect(adminLink.whatsappText).toContain("Aarav & Meera");
    expect(adminLink.whatsappText).toContain(adminLink.url);

    // MANAGER retrieves the exact same stable link
    const managerLinkRes = await getInvitationLinkHandler(
      makeJson(`/api/guests/${guest.id}/invitation-link`, "GET", undefined, wed.manager.cookie),
      { params: Promise.resolve({ guestId: guest.id }) },
    );
    expect(managerLinkRes.status).toBe(200);
    expect((await managerLinkRes.json()).data.url).toBe(adminLink.url);

    // Normal guest CRUD still excludes invitationToken and URL
    const crudRes = await getGuestHandler(
      makeJson(`/api/guests/${guest.id}`, "GET", undefined, wed.admin.cookie),
      { params: Promise.resolve({ guestId: guest.id }) },
    );
    const crudBody = (await crudRes.json()).data;
    expect(crudBody).not.toHaveProperty("invitationToken");
    expect(crudBody).not.toHaveProperty("invitationUrl");
  }, 25_000);

  test("public invitation returns strictly allowlisted fields, only active invited events, and privacy headers", async () => {
    const wed = await setupWedding("pub");

    const guest = (
      await (
        await createGuestHandler(
          makeJson(
            "/api/guests",
            "POST",
            {
              name: "Vikram Patel",
              email: "vikram@example.com",
              phone: "+91 98765 43210",
              maxGuests: 4,
              invitedEventIds: [wed.mehendi.id, wed.sangeet.id],
              notes: "Private organiser note",
            },
            wed.admin.cookie,
          ),
        )
      ).json()
    ).data;

    // Archive Mehendi; Reception was never invited
    expect(
      (
        await archiveEventHandler(
          makeJson(`/api/events/${wed.mehendi.id}`, "DELETE", undefined, wed.admin.cookie),
          { params: Promise.resolve({ eventId: wed.mehendi.id }) },
        )
      ).status,
    ).toBe(200);

    const linkData = (
      await (
        await getInvitationLinkHandler(
          makeJson(`/api/guests/${guest.id}/invitation-link`, "GET", undefined, wed.admin.cookie),
          { params: Promise.resolve({ guestId: guest.id }) },
        )
      ).json()
    ).data;
    const token = linkData.url.split("/invite/")[1] as string;

    const pubRes = await getPublicInvitationHandler(
      makeJson(`/api/public/invitations/${token}`, "GET", undefined, undefined, {
        "x-forwarded-for": "203.0.113.10",
      }),
      { params: Promise.resolve({ token }) },
    );
    expect(pubRes.status).toBe(200);
    assertPrivacyHeaders(pubRes);

    const body = (await pubRes.json()).data;
    expect(Object.keys(body).sort()).toEqual(["events", "guest", "wedding"]);
    expect(Object.keys(body.guest).sort()).toEqual([
      "attendingCount",
      "maxGuests",
      "name",
      "rsvpStatus",
      "version",
    ]);
    expect(Object.keys(body.wedding).sort()).toEqual([
      "brideName",
      "groomName",
      "location",
      "timeZone",
      "title",
      "weddingDate",
    ]);
    expect(body.guest).toEqual({
      name: "Vikram Patel",
      maxGuests: 4,
      rsvpStatus: "PENDING",
      attendingCount: null,
      version: 0,
    });
    expect(body.wedding).toEqual({
      brideName: "Meera",
      groomName: "Aarav",
      title: "Our celebration in Udaipur",
      weddingDate: "2027-02-14",
      timeZone: "Asia/Kolkata",
      location: "City Palace, Udaipur, Rajasthan, India",
    });

    // Only active invited event (Sangeet) returned; archived Mehendi & uninvited Reception excluded
    expect(body.events).toHaveLength(1);
    expect(Object.keys(body.events[0]).sort()).toEqual([
      "address",
      "description",
      "dressCode",
      "endsAt",
      "name",
      "startsAt",
      "venueName",
    ]);
    expect(body.events[0].name).toBe("Sangeet");

    // Ensure no internal identifiers, contacts, notes, tokens, or place IDs leaked anywhere
    const serialized = JSON.stringify(body);
    expect(serialized).not.toContain(guest.id);
    expect(serialized).not.toContain(wed.wedding.id);
    expect(serialized).not.toContain(wed.sangeet.id);
    expect(serialized).not.toContain("vikram@example.com");
    expect(serialized).not.toContain("+91 98765 43210");
    expect(serialized).not.toContain("Private organiser note");
    expect(serialized).not.toContain("place_secret_123");
    expect(serialized).not.toContain(token);
  }, 25_000);

  test("returns generic 404 for malformed, missing, deleted guest, and deleted wedding, and hashes rate-limit keys", async () => {
    const wed = await setupWedding("invalid");

    // 1. Malformed tokens
    for (const badToken of ["short", "invalid!token@chars", "a".repeat(257)]) {
      const res = await getPublicInvitationHandler(
        makeJson(`/api/public/invitations/${encodeURIComponent(badToken)}`, "GET", undefined, undefined, {
          "x-forwarded-for": "203.0.113.20",
        }),
        { params: Promise.resolve({ token: badToken }) },
      );
      expect(res.status).toBe(404);
      assertPrivacyHeaders(res);
      expect((await res.json()).error.message).toBe(
        "This invitation link is invalid or unavailable.",
      );
    }

    // 2. Unknown well-formed token
    const missingToken = "A".repeat(43);
    const missingRes = await getPublicInvitationHandler(
      makeJson(`/api/public/invitations/${missingToken}`, "GET", undefined, undefined, {
        "x-forwarded-for": "203.0.113.20",
      }),
      { params: Promise.resolve({ token: missingToken }) },
    );
    expect(missingRes.status).toBe(404);
    assertPrivacyHeaders(missingRes);

    // Rate-limit counter IDs must never contain the raw token
    const counters = await mongoose.connection.db!
      .collection("rate_limit_counters")
      .find({})
      .toArray();
    expect(counters.length).toBeGreaterThan(0);
    for (const counter of counters) {
      expect(String(counter._id)).not.toContain(missingToken);
    }

    // 3. Deleted guest
    const g1 = (
      await (
        await createGuestHandler(
          makeJson("/api/guests", "POST", { name: "Deleted Guest" }, wed.admin.cookie),
        )
      ).json()
    ).data;
    const g1Stored = await getGuestModel()
      .findById(g1.id)
      .select("+invitationToken")
      .lean();
    await deleteGuestHandler(
      makeJson(`/api/guests/${g1.id}`, "DELETE", undefined, wed.admin.cookie),
      { params: Promise.resolve({ guestId: g1.id }) },
    );
    const deletedGuestRes = await getPublicInvitationHandler(
      makeJson(`/api/public/invitations/${g1Stored!.invitationToken}`, "GET", undefined, undefined, {
        "x-forwarded-for": "203.0.113.21",
      }),
      { params: Promise.resolve({ token: g1Stored!.invitationToken }) },
    );
    expect(deletedGuestRes.status).toBe(404);
    assertPrivacyHeaders(deletedGuestRes);

    // 4. Deleted wedding
    const g2 = (
      await (
        await createGuestHandler(
          makeJson("/api/guests", "POST", { name: "Orphan Guest" }, wed.admin.cookie),
        )
      ).json()
    ).data;
    const g2Stored = await getGuestModel()
      .findById(g2.id)
      .select("+invitationToken")
      .lean();
    await getWeddingModel().updateOne(
      { _id: new Types.ObjectId(wed.wedding.id) },
      { $set: { deletedAt: new Date() } },
    );
    const deletedWedRes = await getPublicInvitationHandler(
      makeJson(`/api/public/invitations/${g2Stored!.invitationToken}`, "GET", undefined, undefined, {
        "x-forwarded-for": "203.0.113.22",
      }),
      { params: Promise.resolve({ token: g2Stored!.invitationToken }) },
    );
    expect(deletedWedRes.status).toBe(404);
    assertPrivacyHeaders(deletedWedRes);
  }, 25_000);
});
