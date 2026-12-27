// @vitest-environment node
import { existsSync } from "node:fs";
import mongoose, { Types } from "mongoose";
import { MongoMemoryReplSet } from "mongodb-memory-server-core";
import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import { POST as signupHandler } from "../../src/app/api/auth/signup/route";
import { GET as dashboardHandler } from "../../src/app/api/dashboard/route";
import {
  DELETE as archiveEventHandler,
  GET as getEventHandler,
  PATCH as patchEventHandler,
} from "../../src/app/api/events/[eventId]/route";
import {
  GET as listEventsHandler,
  POST as createEventHandler,
} from "../../src/app/api/events/route";
import { POST as createWeddingHandler } from "../../src/app/api/wedding/route";
import { isoToZonedDateAndTime, zonedDateTimeToIso } from "../../src/lib/timezone";
import { getWeddingMembershipModel } from "../../src/modules/wedding/models";

vi.mock("server-only", () => ({}));
vi.mock("../../src/server/env", () => ({
  getServerEnv: () => ({
    MONGODB_URI: replica.getUri("wedding_events_test"),
    APP_URL: "http://localhost:3000",
    TOKEN_HMAC_SECRET: "events-test-hmac-secret-at-least-32-chars",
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
  return { userId: json.data.user.id as string, cookie };
}

async function setupWedding(email: string) {
  const admin = await signup(email, "Organiser");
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
  return { admin, wedding };
}

describe("timezone helpers", () => {
  test("converts local Asia/Kolkata date/time to UTC ISO and back accurately", () => {
    // 2027-02-14 01:30 IST is 2027-02-13T20:00:00.000Z
    const iso = zonedDateTimeToIso("2027-02-14", "01:30", "Asia/Kolkata");
    expect(iso).toBe("2027-02-13T20:00:00.000Z");
    expect(isoToZonedDateAndTime(iso, "Asia/Kolkata")).toEqual({
      date: "2027-02-14",
      time: "01:30",
    });
  });
});

describe("wedding events lifecycle", () => {
  test("orders events chronologically, rejects inverted times & naive timestamps, and wires dashboard", async () => {
    const { admin, wedding } = await setupWedding("events-admin@example.com");
    const manager = await signup("events-mgr@example.com", "Manager");
    await getWeddingMembershipModel().create({
      userId: new Types.ObjectId(manager.userId),
      weddingId: new Types.ObjectId(wedding.id),
      role: "MANAGER",
      joinedAt: new Date(),
    });

    // Reject naive timestamp without offset
    expect(
      (
        await createEventHandler(
          makeJson(
            "/api/events",
            "POST",
            { name: "Naive", startsAt: "2027-02-12T10:30:00" },
            admin.cookie,
          ),
        )
      ).status,
    ).toBe(400);

    // Reject inverted times on create
    expect(
      (
        await createEventHandler(
          makeJson(
            "/api/events",
            "POST",
            {
              name: "Bad Times",
              startsAt: "2027-02-12T14:30:00.000Z",
              endsAt: "2027-02-12T10:30:00.000Z",
            },
            admin.cookie,
          ),
        )
      ).status,
    ).toBe(400);

    // Reject forged weddingId
    expect(
      (
        await createEventHandler(
          makeJson(
            "/api/events",
            "POST",
            {
              weddingId: wedding.id,
              name: "Forged",
              startsAt: "2027-02-12T10:30:00.000Z",
            },
            admin.cookie,
          ),
        )
      ).status,
    ).toBe(400);

    // Create out of order (Wedding first, Mehendi second)
    const weddingRes = await createEventHandler(
      makeJson(
        "/api/events",
        "POST",
        {
          name: "Wedding Ceremony",
          type: "WEDDING",
          startsAt: "2027-02-14T14:30:00.000Z",
          endsAt: "2027-02-14T18:00:00.000Z",
          venueName: "City Palace Terrace",
        },
        admin.cookie,
      ),
    );
    expect(weddingRes.status).toBe(201);

    const mehendiRes = await createEventHandler(
      makeJson(
        "/api/events",
        "POST",
        {
          name: "Mehendi",
          type: "MEHENDI",
          startsAt: "2027-02-12T08:30:00.000Z",
          endsAt: "2027-02-12T12:30:00.000Z",
          venueName: "Zenana Mahal",
          dressCode: "Green / Traditional",
        },
        manager.cookie,
      ),
    );
    expect(mehendiRes.status).toBe(201);
    const mehendi = (await mehendiRes.json()).data;

    // Chronological order: Mehendi before Wedding
    const listRes = await listEventsHandler(
      makeJson("/api/events", "GET", undefined, manager.cookie),
    );
    expect(listRes.status).toBe(200);
    const listed = (await listRes.json()).data;
    expect(listed.map((e: { name: string }) => e.name)).toEqual(["Mehendi", "Wedding Ceremony"]);

    // Reject inverted times on partial update (moving startsAt past existing endsAt)
    const invertedPatch = await patchEventHandler(
      makeJson(
        `/api/events/${mehendi.id}`,
        "PATCH",
        { startsAt: "2027-02-12T15:00:00.000Z" },
        manager.cookie,
      ),
      { params: Promise.resolve({ eventId: mehendi.id }) },
    );
    expect(invertedPatch.status).toBe(400);

    // Valid partial update & clear optional field
    const validPatch = await patchEventHandler(
      makeJson(
        `/api/events/${mehendi.id}`,
        "PATCH",
        { venueName: "Royal Courtyard", dressCode: "", expectedUpdatedAt: mehendi.updatedAt },
        manager.cookie,
      ),
      { params: Promise.resolve({ eventId: mehendi.id }) },
    );
    expect(validPatch.status).toBe(200);
    const updatedMehendi = (await validPatch.json()).data;
    expect(updatedMehendi.venueName).toBe("Royal Courtyard");
    expect(updatedMehendi.dressCode).toBeNull();

    // Stale expectedUpdatedAt rejected with 409 CONFLICT
    const stalePatch = await patchEventHandler(
      makeJson(
        `/api/events/${mehendi.id}`,
        "PATCH",
        { venueName: "Stale Write", expectedUpdatedAt: mehendi.updatedAt },
        admin.cookie,
      ),
      { params: Promise.resolve({ eventId: mehendi.id }) },
    );
    expect(stalePatch.status).toBe(409);

    // Dashboard reflects live active events
    const dashRes = await dashboardHandler(
      makeJson("/api/dashboard", "GET", undefined, admin.cookie),
    );
    const dash = (await dashRes.json()).data;
    expect(dash.summary.events).toBe(2);
    expect(dash.upcomingEvents.map((e: { name: string }) => e.name)).toEqual([
      "Mehendi",
      "Wedding Ceremony",
    ]);
  }, 20_000);

  test("isolates foreign wedding edits and enforces read-only archive visibility", async () => {
    const { admin: adminA } = await setupWedding("wed-a@example.com");
    const { admin: adminB } = await setupWedding("wed-b@example.com");

    const createdRes = await createEventHandler(
      makeJson(
        "/api/events",
        "POST",
        { name: "Sangeet", type: "SANGEET", startsAt: "2027-02-13T13:30:00.000Z" },
        adminA.cookie,
      ),
    );
    const sangeet = (await createdRes.json()).data;

    // Foreign wedding denied read, edit, archive
    expect(
      (
        await getEventHandler(
          makeJson(`/api/events/${sangeet.id}`, "GET", undefined, adminB.cookie),
          { params: Promise.resolve({ eventId: sangeet.id }) },
        )
      ).status,
    ).toBe(404);
    expect(
      (
        await patchEventHandler(
          makeJson(`/api/events/${sangeet.id}`, "PATCH", { name: "Hacked" }, adminB.cookie),
          { params: Promise.resolve({ eventId: sangeet.id }) },
        )
      ).status,
    ).toBe(404);
    expect(
      (
        await archiveEventHandler(
          makeJson(`/api/events/${sangeet.id}`, "DELETE", undefined, adminB.cookie),
          { params: Promise.resolve({ eventId: sangeet.id }) },
        )
      ).status,
    ).toBe(404);

    // Archive event
    const archiveRes = await archiveEventHandler(
      makeJson(`/api/events/${sangeet.id}`, "DELETE", undefined, adminA.cookie),
      { params: Promise.resolve({ eventId: sangeet.id }) },
    );
    expect(archiveRes.status).toBe(200);
    expect(await archiveRes.json()).toEqual({ success: true });

    // Hidden from default list and dashboard
    const activeList = (
      await (await listEventsHandler(makeJson("/api/events", "GET", undefined, adminA.cookie))).json()
    ).data;
    expect(activeList).toHaveLength(0);

    const dash = (
      await (await dashboardHandler(makeJson("/api/dashboard", "GET", undefined, adminA.cookie))).json()
    ).data;
    expect(dash.summary.events).toBe(0);

    // Visible with includeArchived=true
    const allList = (
      await (
        await listEventsHandler(
          makeJson("/api/events?includeArchived=true", "GET", undefined, adminA.cookie),
        )
      ).json()
    ).data;
    expect(allList).toHaveLength(1);
    expect(allList[0].archivedAt).toBeTruthy();

    // Archived event is read-only
    const editArchived = await patchEventHandler(
      makeJson(`/api/events/${sangeet.id}`, "PATCH", { name: "Revive" }, adminA.cookie),
      { params: Promise.resolve({ eventId: sangeet.id }) },
    );
    expect(editArchived.status).toBe(409);
  }, 20_000);
});
