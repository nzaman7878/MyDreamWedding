// @vitest-environment node
import { existsSync } from "node:fs";
import mongoose, { Types } from "mongoose";
import { MongoMemoryReplSet } from "mongodb-memory-server-core";
import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import { POST as signupHandler } from "../../src/app/api/auth/signup/route";
import { GET as dashboardHandler } from "../../src/app/api/dashboard/route";
import { DELETE as archiveEventHandler } from "../../src/app/api/events/[eventId]/route";
import {
  GET as listEventsHandler,
  POST as createEventHandler,
} from "../../src/app/api/events/route";
import {
  DELETE as deleteGuestHandler,
  GET as getGuestHandler,
  PATCH as patchGuestHandler,
} from "../../src/app/api/guests/[guestId]/route";
import {
  GET as listGuestsHandler,
  POST as createGuestHandler,
} from "../../src/app/api/guests/route";
import { POST as createWeddingHandler } from "../../src/app/api/wedding/route";
import { getGuestModel } from "../../src/modules/guests/models";
import { getWeddingMembershipModel } from "../../src/modules/wedding/models";

vi.mock("server-only", () => ({}));
vi.mock("../../src/server/env", () => ({
  getServerEnv: () => ({
    MONGODB_URI: replica.getUri("wedding_guests_test"),
    APP_URL: "http://localhost:3000",
    TOKEN_HMAC_SECRET: "guests-test-hmac-secret-at-least-32-chars",
  }),
}));

const ORIGIN = "http://localhost:3000";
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

function makeJson(url: string, method: string, body?: unknown, cookie?: string) {
  const headers = new Headers({ origin: ORIGIN });
  if (body !== undefined) headers.set("content-type", "application/json");
  if (cookie) headers.set("cookie", cookie);
  return new Request(`${ORIGIN}${url}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

async function signup(email: string, name: string) {
  const res = await signupHandler(
    makeJson("/api/auth/signup", "POST", { name, email, password: "StrongPassword123" }),
  );
  const json = await res.json();
  const cookie = res.headers.get("set-cookie")!.split(";", 1)[0]!;
  return { userId: json.data.user.id as string, cookie, name };
}

async function setupWeddingWithMember(prefix: string) {
  const admin = await signup(`${prefix}-admin@example.com`, "Meera Kapoor");
  const manager = await signup(`${prefix}-mgr@example.com`, "Rohan Kapoor");
  const wedRes = await createWeddingHandler(
    makeJson(
      "/api/wedding",
      "POST",
      {
        brideName: "Meera",
        groomName: "Aarav",
        weddingDate: "2027-02-14",
        timeZone: "Asia/Kolkata",
        location: { city: "Udaipur" },
      },
      admin.cookie,
    ),
  );
  const wedding = (await wedRes.json()).data;
  const adminMembership = await getWeddingMembershipModel()
    .findOne({ userId: admin.userId })
    .lean();
  const managerMembership = await getWeddingMembershipModel().create({
    userId: new Types.ObjectId(manager.userId),
    weddingId: new Types.ObjectId(wedding.id),
    role: "MANAGER",
    joinedAt: new Date(),
  });
  const mehendiRes = await createEventHandler(
    makeJson(
      "/api/events",
      "POST",
      { name: "Mehendi", type: "MEHENDI", startsAt: "2027-02-12T08:30:00.000Z" },
      admin.cookie,
    ),
  );
  const sangeetRes = await createEventHandler(
    makeJson(
      "/api/events",
      "POST",
      { name: "Sangeet", type: "SANGEET", startsAt: "2027-02-13T13:30:00.000Z" },
      admin.cookie,
    ),
  );

  return {
    wedding,
    mehendi: (await mehendiRes.json()).data,
    sangeet: (await sangeetRes.json()).data,
    admin: { ...admin, membershipId: adminMembership!._id.toString() },
    manager: { ...manager, membershipId: managerMembership._id.toString() },
  };
}

describe("guest directory management", () => {
  test("creates guests for ADMIN and MANAGER, allows shared family emails, and excludes secret token from CRUD", async () => {
    const wed = await setupWeddingWithMember("crud");
    await getGuestModel().init();

    const createRes = await createGuestHandler(
      makeJson(
        "/api/guests",
        "POST",
        {
          name: "Vikram Patel",
          email: "Patel.Family@Example.com",
          phone: "+91 98765 43210",
          maxGuests: 4,
          invitedEventIds: [wed.mehendi.id, wed.sangeet.id],
          notes: "Arriving from Ahmedabad",
        },
        wed.admin.cookie,
      ),
    );
    expect(createRes.status).toBe(201);
    expect(createRes.headers.get("cache-control")).toBe("no-store");
    const created = (await createRes.json()).data;

    expect(created).toMatchObject({
      name: "Vikram Patel",
      email: "Patel.Family@Example.com",
      phone: "+91 98765 43210",
      maxGuests: 4,
      rsvpStatus: "PENDING",
      attendingCount: null,
      version: 0,
    });
    expect(created).not.toHaveProperty("invitationToken");
    expect(created).not.toHaveProperty("emailNormalized");
    expect(created.invitedEvents.map((e: { name: string }) => e.name)).toEqual([
      "Mehendi",
      "Sangeet",
    ]);

    // Verify stable high-entropy token is persisted and uniquely indexed in MongoDB
    const stored = await getGuestModel()
      .findById(created.id)
      .select("+invitationToken +emailNormalized")
      .lean();
    expect(stored?.invitationToken).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(stored?.emailNormalized).toBe("patel.family@example.com");

    const indexes = await getGuestModel().collection.indexes();
    const tokenIndex = indexes.find((idx) => idx.key?.invitationToken === 1);
    expect(tokenIndex?.unique).toBe(true);

    // MANAGER can add another guest sharing the exact same family email
    const sharedRes = await createGuestHandler(
      makeJson(
        "/api/guests",
        "POST",
        {
          name: "Ananya Patel",
          email: "patel.family@example.com",
          maxGuests: 2,
          invitedEventIds: [wed.mehendi.id],
        },
        wed.manager.cookie,
      ),
    );
    expect(sharedRes.status).toBe(201);
    const sharedGuest = (await sharedRes.json()).data;
    expect(sharedGuest).not.toHaveProperty("invitationToken");
    expect(sharedGuest).not.toHaveProperty("emailNormalized");

    // List, get, and update all exclude invitationToken and emailNormalized
    const listRes = await listGuestsHandler(
      makeJson("/api/guests", "GET", undefined, wed.manager.cookie),
    );
    expect(listRes.status).toBe(200);
    expect(listRes.headers.get("cache-control")).toBe("no-store");
    const listBody = await listRes.json();
    expect(listBody.data).toHaveLength(2);
    expect(listBody.data.map((g: { name: string }) => g.name)).toEqual([
      "Ananya Patel",
      "Vikram Patel",
    ]);
    for (const guest of listBody.data) {
      expect(guest).not.toHaveProperty("invitationToken");
      expect(guest).not.toHaveProperty("emailNormalized");
    }

    const getRes = await getGuestHandler(
      makeJson(`/api/guests/${created.id}`, "GET", undefined, wed.manager.cookie),
      { params: Promise.resolve({ guestId: created.id }) },
    );
    expect(getRes.status).toBe(200);
    const fetched = (await getRes.json()).data;
    expect(fetched).not.toHaveProperty("invitationToken");
    expect(fetched).not.toHaveProperty("emailNormalized");

    const patchRes = await patchGuestHandler(
      makeJson(
        `/api/guests/${created.id}`,
        "PATCH",
        { notes: "Needs ground floor room", expectedVersion: 0 },
        wed.manager.cookie,
      ),
      { params: Promise.resolve({ guestId: created.id }) },
    );
    expect(patchRes.status).toBe(200);
    const updated = (await patchRes.json()).data;
    expect(updated.version).toBe(1);
    expect(updated).not.toHaveProperty("invitationToken");
    expect(updated).not.toHaveProperty("emailNormalized");

    // Token remains stable across edits
    const storedAfter = await getGuestModel()
      .findById(created.id)
      .select("+invitationToken")
      .lean();
    expect(storedAfter?.invitationToken).toBe(stored?.invitationToken);

    // Events endpoint reports invitedGuestCount and dashboard reports live guests count
    const eventsRes = await listEventsHandler(
      makeJson("/api/events", "GET", undefined, wed.admin.cookie),
    );
    const eventsData = (await eventsRes.json()).data as Array<{
      id: string;
      invitedGuestCount: number;
    }>;
    expect(eventsData.find((e) => e.id === wed.mehendi.id)?.invitedGuestCount).toBe(2);
    expect(eventsData.find((e) => e.id === wed.sangeet.id)?.invitedGuestCount).toBe(1);

    const dashRes = await dashboardHandler(
      makeJson("/api/dashboard", "GET", undefined, wed.admin.cookie),
    );
    const dashBody = await dashRes.json();
    expect(dashBody.data.summary.guests).toBe(2);
  }, 25_000);

  test("rejects invalid/foreign/archived event references and forged fields while retaining archived links on edit", async () => {
    const wedA = await setupWeddingWithMember("ev-a");
    const wedB = await setupWeddingWithMember("ev-b");

    // Foreign event rejected on create
    expect(
      (
        await createGuestHandler(
          makeJson(
            "/api/guests",
            "POST",
            { name: "Bad Event Guest", invitedEventIds: [wedB.mehendi.id] },
            wedA.admin.cookie,
          ),
        )
      ).status,
    ).toBe(400);

    // Nonexistent event ObjectId rejected on create
    expect(
      (
        await createGuestHandler(
          makeJson(
            "/api/guests",
            "POST",
            { name: "Missing Event Guest", invitedEventIds: [new Types.ObjectId().toString()] },
            wedA.admin.cookie,
          ),
        )
      ).status,
    ).toBe(400);

    // Forged RSVP, token, delivery, and weddingId fields rejected
    for (const forged of [
      { rsvpStatus: "ATTENDING" },
      { attendingCount: 2 },
      { invitationToken: "forged-token" },
      { invitationSentAt: "2027-01-01T00:00:00.000Z" },
      { weddingId: wedB.wedding.id },
    ]) {
      expect(
        (
          await createGuestHandler(
            makeJson("/api/guests", "POST", { name: "Forged", ...forged }, wedA.admin.cookie),
          )
        ).status,
      ).toBe(400);
    }

    // Create guest invited to Mehendi, then archive Mehendi
    const guestRes = await createGuestHandler(
      makeJson(
        "/api/guests",
        "POST",
        { name: "Neha Desai", invitedEventIds: [wedA.mehendi.id] },
        wedA.admin.cookie,
      ),
    );
    const guest = (await guestRes.json()).data;

    expect(
      (
        await archiveEventHandler(
          makeJson(`/api/events/${wedA.mehendi.id}`, "DELETE", undefined, wedA.admin.cookie),
          { params: Promise.resolve({ eventId: wedA.mehendi.id }) },
        )
      ).status,
    ).toBe(200);

    // New guest referencing archived event must fail
    expect(
      (
        await createGuestHandler(
          makeJson(
            "/api/guests",
            "POST",
            { name: "Late Invite", invitedEventIds: [wedA.mehendi.id] },
            wedA.admin.cookie,
          ),
        )
      ).status,
    ).toBe(400);

    // Another guest trying to newly add the archived event on PATCH must fail
    const secondGuest = (
      await (
        await createGuestHandler(
          makeJson("/api/guests", "POST", { name: "Kabir Mehta" }, wedA.admin.cookie),
        )
      ).json()
    ).data;
    expect(
      (
        await patchGuestHandler(
          makeJson(
            `/api/guests/${secondGuest.id}`,
            "PATCH",
            { invitedEventIds: [wedA.mehendi.id] },
            wedA.admin.cookie,
          ),
          { params: Promise.resolve({ guestId: secondGuest.id }) },
        )
      ).status,
    ).toBe(400);

    // Editing Neha while retaining the already-linked archived event + adding active Sangeet succeeds
    const retainRes = await patchGuestHandler(
      makeJson(
        `/api/guests/${guest.id}`,
        "PATCH",
        { invitedEventIds: [wedA.mehendi.id, wedA.sangeet.id] },
        wedA.admin.cookie,
      ),
      { params: Promise.resolve({ guestId: guest.id }) },
    );
    expect(retainRes.status).toBe(200);
    const retained = (await retainRes.json()).data;
    const archivedEntry = retained.invitedEvents.find(
      (e: { id: string }) => e.id === wedA.mehendi.id,
    );
    expect(archivedEntry?.archivedAt).toBeTruthy();

    // Removing the archived event on PATCH succeeds
    const clearRes = await patchGuestHandler(
      makeJson(
        `/api/guests/${guest.id}`,
        "PATCH",
        { invitedEventIds: [wedA.sangeet.id] },
        wedA.admin.cookie,
      ),
      { params: Promise.resolve({ guestId: guest.id }) },
    );
    expect(clearRes.status).toBe(200);
    expect((await clearRes.json()).data.invitedEventIds).toEqual([wedA.sangeet.id]);
  }, 25_000);

  test("enforces maxGuests >= attendingCount, literal search, filters, tenant isolation, and hard delete", async () => {
    const wed = await setupWeddingWithMember("rules");
    const other = await setupWeddingWithMember("rules-other");

    const g1 = (
      await (
        await createGuestHandler(
          makeJson(
            "/api/guests",
            "POST",
            {
              name: "Dr. R. K. Verma (VIP+1)",
              email: "verma+vip@example.com",
              phone: "+91 90000 11111",
              maxGuests: 5,
              invitedEventIds: [wed.mehendi.id],
            },
            wed.admin.cookie,
          ),
        )
      ).json()
    ).data;

    await createGuestHandler(
      makeJson(
        "/api/guests",
        "POST",
        {
          name: "Priya Joshi",
          email: "priya@example.com",
          maxGuests: 2,
          invitedEventIds: [wed.sangeet.id],
        },
        wed.admin.cookie,
      ),
    );

    // Seed saved RSVP state directly since RSVP endpoints ship in Phase 20
    await getGuestModel().updateOne(
      { _id: new Types.ObjectId(g1.id) },
      { $set: { rsvpStatus: "ATTENDING", attendingCount: 4, invitationSentAt: new Date() } },
    );

    // Reducing maxGuests below saved attendingCount fails with 409 GUEST_LIMIT_EXCEEDED
    const limitRes = await patchGuestHandler(
      makeJson(`/api/guests/${g1.id}`, "PATCH", { maxGuests: 3 }, wed.admin.cookie),
      { params: Promise.resolve({ guestId: g1.id }) },
    );
    expect(limitRes.status).toBe(409);
    expect((await limitRes.json()).error.code).toBe("GUEST_LIMIT_EXCEEDED");

    // Stale expectedVersion returns 409 CONFLICT
    expect(
      (
        await patchGuestHandler(
          makeJson(
            `/api/guests/${g1.id}`,
            "PATCH",
            { notes: "Stale edit", expectedVersion: 99 },
            wed.admin.cookie,
          ),
          { params: Promise.resolve({ guestId: g1.id }) },
        )
      ).status,
    ).toBe(409);

    // Setting maxGuests equal to attendingCount succeeds
    expect(
      (
        await patchGuestHandler(
          makeJson(`/api/guests/${g1.id}`, "PATCH", { maxGuests: 4 }, wed.admin.cookie),
          { params: Promise.resolve({ guestId: g1.id }) },
        )
      ).status,
    ).toBe(200);

    // Literal search safely escapes regex metacharacters like "(VIP+1)" and "verma+vip"
    const parenSearch = await (
      await listGuestsHandler(
        makeJson(
          `/api/guests?search=${encodeURIComponent("(VIP+1)")}`,
          "GET",
          undefined,
          wed.admin.cookie,
        ),
      )
    ).json();
    expect(parenSearch.data).toHaveLength(1);
    expect(parenSearch.data[0].id).toBe(g1.id);

    const emailSearch = await (
      await listGuestsHandler(
        makeJson(
          `/api/guests?search=${encodeURIComponent("verma+vip")}&rsvpStatus=ATTENDING&eventId=${wed.mehendi.id}&invitationSent=true`,
          "GET",
          undefined,
          wed.admin.cookie,
        ),
      )
    ).json();
    expect(emailSearch.data).toHaveLength(1);
    expect(emailSearch.data[0].id).toBe(g1.id);

    const unsentList = await (
      await listGuestsHandler(
        makeJson("/api/guests?invitationSent=false", "GET", undefined, wed.admin.cookie),
      )
    ).json();
    expect(unsentList.data).toHaveLength(1);
    expect(unsentList.data[0].name).toBe("Priya Joshi");

    // Cross-wedding read/update/delete denied with 404
    expect(
      (
        await getGuestHandler(
          makeJson(`/api/guests/${g1.id}`, "GET", undefined, other.admin.cookie),
          { params: Promise.resolve({ guestId: g1.id }) },
        )
      ).status,
    ).toBe(404);
    expect(
      (
        await patchGuestHandler(
          makeJson(`/api/guests/${g1.id}`, "PATCH", { name: "Hijack" }, other.admin.cookie),
          { params: Promise.resolve({ guestId: g1.id }) },
        )
      ).status,
    ).toBe(404);
    expect(
      (
        await deleteGuestHandler(
          makeJson(`/api/guests/${g1.id}`, "DELETE", undefined, other.admin.cookie),
          { params: Promise.resolve({ guestId: g1.id }) },
        )
      ).status,
    ).toBe(404);

    // Hard delete removes guest permanently
    const delRes = await deleteGuestHandler(
      makeJson(`/api/guests/${g1.id}`, "DELETE", undefined, wed.admin.cookie),
      { params: Promise.resolve({ guestId: g1.id }) },
    );
    expect(delRes.status).toBe(200);
    expect(await delRes.json()).toEqual({ success: true });
    expect(
      (
        await getGuestHandler(
          makeJson(`/api/guests/${g1.id}`, "GET", undefined, wed.admin.cookie),
          { params: Promise.resolve({ guestId: g1.id }) },
        )
      ).status,
    ).toBe(404);
    expect(await getGuestModel().findById(g1.id).lean()).toBeNull();
  }, 25_000);
});
