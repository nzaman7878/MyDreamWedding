// @vitest-environment node
import { existsSync } from "node:fs";
import mongoose from "mongoose";
import { MongoMemoryReplSet } from "mongodb-memory-server-core";
import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import { POST as signupHandler } from "../../src/app/api/auth/signup/route";
import { GET as dashboardHandler } from "../../src/app/api/dashboard/route";
import { GET as getInvitationLinkHandler } from "../../src/app/api/guests/[guestId]/invitation-link/route";
import { PATCH as patchGuestHandler } from "../../src/app/api/guests/[guestId]/route";
import { POST as createGuestHandler } from "../../src/app/api/guests/route";
import { GET as rsvpSummaryHandler } from "../../src/app/api/guests/rsvp-summary/route";
import { POST as submitRsvpHandler } from "../../src/app/api/public/invitations/[token]/rsvp/route";
import { POST as createWeddingHandler } from "../../src/app/api/wedding/route";
import { getGuestModel } from "../../src/modules/guests/models";
import { submitGuestRsvp } from "../../src/modules/invitations/service";

vi.mock("server-only", () => ({}));
vi.mock("../../src/server/env", () => ({
  getServerEnv: () => ({
    MONGODB_URI: replica.getUri("wedding_rsvp_test"),
    APP_URL: "https://mydreamwedding.example",
    TOKEN_HMAC_SECRET: "rsvp-test-hmac-secret-at-least-32-chars",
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
  origin = ORIGIN,
) {
  const headers = new Headers({ origin });
  if (body !== undefined) headers.set("content-type", "application/json");
  if (cookie) headers.set("cookie", cookie);
  return new Request(`${ORIGIN}${url}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

async function setupWedding(prefix: string) {
  const signupRes = await signupHandler(
    makeJson("/api/auth/signup", "POST", {
      name: "Meera Kapoor",
      email: `${prefix}@example.com`,
      password: "StrongPassword123",
    }),
  );
  const cookie = signupRes.headers.get("set-cookie")!.split(";", 1)[0]!;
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
      cookie,
    ),
  );
  const wedding = (await wedRes.json()).data;
  return { cookie, wedding };
}

async function createGuestWithToken(cookie: string, name: string, maxGuests: number) {
  const guest = (
    await (
      await createGuestHandler(makeJson("/api/guests", "POST", { name, maxGuests }, cookie))
    ).json()
  ).data;
  const linkData = (
    await (
      await getInvitationLinkHandler(
        makeJson(`/api/guests/${guest.id}/invitation-link`, "GET", undefined, cookie),
        { params: Promise.resolve({ guestId: guest.id }) },
      )
    ).json()
  ).data;
  const token = linkData.url.split("/invite/")[1] as string;
  return { guest, token };
}

describe("public RSVP collection and summaries", () => {
  test("handles attending, idempotent repeats, not attending, concurrent races, and capacity changes", async () => {
    const { cookie } = await setupWedding("rsvp-flow");
    const { guest, token } = await createGuestWithToken(cookie, "Vikram Patel", 4);

    // Confirm ATTENDING (3 of 4)
    const firstRes = await submitRsvpHandler(
      makeJson(`/api/public/invitations/${token}/rsvp`, "POST", {
        status: "ATTENDING",
        attendingCount: 3,
        expectedVersion: 0,
      }),
      { params: Promise.resolve({ token }) },
    );
    expect(firstRes.status).toBe(200);
    expect(firstRes.headers.get("cache-control")).toBe("no-store");
    expect(firstRes.headers.get("referrer-policy")).toBe("no-referrer");
    expect(firstRes.headers.get("x-robots-tag")).toBe("noindex, nofollow");
    const firstData = (await firstRes.json()).data;
    expect(firstData).toMatchObject({ status: "ATTENDING", attendingCount: 3, version: 1 });

    // Repeating identical response is idempotent (version unchanged)
    const repeatRes = await submitRsvpHandler(
      makeJson(`/api/public/invitations/${token}/rsvp`, "POST", {
        status: "ATTENDING",
        attendingCount: 3,
        expectedVersion: 1,
      }),
      { params: Promise.resolve({ token }) },
    );
    expect(repeatRes.status).toBe(200);
    expect((await repeatRes.json()).data.version).toBe(1);

    // Stale expectedVersion returns 409 CONFLICT
    const staleRes = await submitRsvpHandler(
      makeJson(`/api/public/invitations/${token}/rsvp`, "POST", {
        status: "ATTENDING",
        attendingCount: 2,
        expectedVersion: 0,
      }),
      { params: Promise.resolve({ token }) },
    );
    expect(staleRes.status).toBe(409);
    expect((await staleRes.json()).error.code).toBe("CONFLICT");

    // Concurrent RSVP edits at the same version: exactly one succeeds, one gets 409
    const [raceA, raceB] = await Promise.all([
      submitRsvpHandler(
        makeJson(`/api/public/invitations/${token}/rsvp`, "POST", {
          status: "ATTENDING",
          attendingCount: 2,
          expectedVersion: 1,
        }),
        { params: Promise.resolve({ token }) },
      ),
      submitRsvpHandler(
        makeJson(`/api/public/invitations/${token}/rsvp`, "POST", {
          status: "ATTENDING",
          attendingCount: 4,
          expectedVersion: 1,
        }),
        { params: Promise.resolve({ token }) },
      ),
    ]);
    expect([raceA.status, raceB.status].sort()).toEqual([200, 409]);

    // Organiser lowers maxGuests while guest is NOT_ATTENDING; later ATTENDING above new limit gets PARTY_SIZE_CHANGED
    const declineRes = await submitRsvpHandler(
      makeJson(`/api/public/invitations/${token}/rsvp`, "POST", {
        status: "NOT_ATTENDING",
        attendingCount: 0,
      }),
      { params: Promise.resolve({ token }) },
    );
    expect(declineRes.status).toBe(200);

    const lowerRes = await patchGuestHandler(
      makeJson(`/api/guests/${guest.id}`, "PATCH", { maxGuests: 2 }, cookie),
      { params: Promise.resolve({ guestId: guest.id }) },
    );
    expect(lowerRes.status).toBe(200);

    const overCapRes = await submitRsvpHandler(
      makeJson(`/api/public/invitations/${token}/rsvp`, "POST", {
        status: "ATTENDING",
        attendingCount: 3,
      }),
      { params: Promise.resolve({ token }) },
    );
    expect(overCapRes.status).toBe(400);
    expect((await overCapRes.json()).error.code).toBe("PARTY_SIZE_CHANGED");
  }, 25_000);

  test("enforces exact rate-limit check order and keeps raw tokens out of counter IDs", async () => {
    const { cookie } = await setupWedding("rsvp-rl");
    const { token } = await createGuestWithToken(cookie, "Rate Limit Guest", 2);
    const countersCol = mongoose.connection.db!.collection("rate_limit_counters");
    await countersCol.deleteMany({});

    // 1. Disallowed origin rejected BEFORE counters
    expect(
      (
        await submitRsvpHandler(
          makeJson(
            `/api/public/invitations/${token}/rsvp`,
            "POST",
            { status: "ATTENDING", attendingCount: 1 },
            undefined,
            "https://evil.example",
          ),
          { params: Promise.resolve({ token }) },
        )
      ).status,
    ).toBe(403);

    // 2. Unexpected query param rejected BEFORE counters
    expect(
      (
        await submitRsvpHandler(
          makeJson(`/api/public/invitations/${token}/rsvp?extra=1`, "POST", {
            status: "ATTENDING",
            attendingCount: 1,
          }),
          { params: Promise.resolve({ token }) },
        )
      ).status,
    ).toBe(400);

    // 3. Malformed body rejected BEFORE counters
    expect(
      (
        await submitRsvpHandler(
          makeJson(`/api/public/invitations/${token}/rsvp`, "POST", {
            status: "ATTENDING",
            attendingCount: 0,
          }),
          { params: Promise.resolve({ token }) },
        )
      ).status,
    ).toBe(400);

    // 4. Nonexistent token rejected BEFORE counters
    expect(
      (
        await submitRsvpHandler(
          makeJson(`/api/public/invitations/${"Z".repeat(43)}/rsvp`, "POST", {
            status: "ATTENDING",
            attendingCount: 1,
          }),
          { params: Promise.resolve({ token: "Z".repeat(43) }) },
        )
      ).status,
    ).toBe(404);

    // 5. Over-capacity rejected BEFORE counters
    expect(
      (
        await submitRsvpHandler(
          makeJson(`/api/public/invitations/${token}/rsvp`, "POST", {
            status: "ATTENDING",
            attendingCount: 5,
          }),
          { params: Promise.resolve({ token }) },
        )
      ).status,
    ).toBe(400);

    expect(await countersCol.countDocuments({})).toBe(0);

    // 6. Per-invitation limit (20) admits 20 attempts (including idempotent repeats) and blocks the 21st WITHOUT hitting global counter again
    const fixedNow = new Date("2027-01-10T10:00:00.000Z");
    for (let i = 0; i < 20; i += 1) {
      await submitGuestRsvp(token, { status: "ATTENDING", attendingCount: 1 }, fixedNow);
    }

    await expect(
      submitGuestRsvp(token, { status: "ATTENDING", attendingCount: 1 }, fixedNow),
    ).rejects.toMatchObject({ status: 429, code: "RATE_LIMITED" });

    const counters = await countersCol.find({}).toArray();
    const tokenCounter = counters.find((c) => String(c._id).startsWith("public:rsvp:token:"));
    const globalCounter = counters.find((c) => String(c._id).startsWith("public:rsvp:global:"));
    expect(tokenCounter?.count).toBe(21);
    expect(globalCounter?.count).toBe(20);
    expect(String(tokenCounter?._id)).not.toContain(token);
  }, 25_000);

  test("reconciles RSVP summary and dashboard counts separately across two weddings", async () => {
    const wedA = await setupWedding("sum-a");
    const wedB = await setupWedding("sum-b");

    // Unauthenticated rejected
    expect(
      (await rsvpSummaryHandler(makeJson("/api/guests/rsvp-summary", "GET"))).status,
    ).toBe(401);

    const g1 = await createGuestWithToken(wedA.cookie, "Family One", 4);
    const g2 = await createGuestWithToken(wedA.cookie, "Family Two", 3);
    await createGuestWithToken(wedA.cookie, "Family Three", 2); // remains PENDING
    const gOther = await createGuestWithToken(wedB.cookie, "Other Family", 5);

    await submitGuestRsvp(g1.token, { status: "ATTENDING", attendingCount: 3 });
    await submitGuestRsvp(g2.token, { status: "NOT_ATTENDING", attendingCount: 0 });
    await submitGuestRsvp(gOther.token, { status: "ATTENDING", attendingCount: 5 });

    // Confirm raw attendingCount=0 is never summed on NOT_ATTENDING and weddings are isolated
    const summaryARes = await rsvpSummaryHandler(
      makeJson("/api/guests/rsvp-summary", "GET", undefined, wedA.cookie),
    );
    expect(summaryARes.status).toBe(200);
    expect(summaryARes.headers.get("cache-control")).toBe("no-store");
    expect((await summaryARes.json()).data).toEqual({
      totalGuests: 3,
      pendingInvitations: 1,
      attendingInvitations: 1,
      notAttendingInvitations: 1,
      totalPeopleAttending: 3,
    });

    const dashA = (
      await (await dashboardHandler(makeJson("/api/dashboard", "GET", undefined, wedA.cookie))).json()
    ).data;
    expect(dashA.summary.guests).toBe(3);
    expect(dashA.summary.rsvps).toEqual({
      pending: 1,
      attending: 1,
      notAttending: 1,
      totalPeopleAttending: 3,
    });

    const summaryB = (
      await (
        await rsvpSummaryHandler(
          makeJson("/api/guests/rsvp-summary", "GET", undefined, wedB.cookie),
        )
      ).json()
    ).data;
    expect(summaryB).toEqual({
      totalGuests: 1,
      pendingInvitations: 0,
      attendingInvitations: 1,
      notAttendingInvitations: 0,
      totalPeopleAttending: 5,
    });

    expect(await getGuestModel().countDocuments({})).toBe(4);
  }, 25_000);
});
