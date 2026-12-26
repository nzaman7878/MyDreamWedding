// @vitest-environment node
import { existsSync } from "node:fs";
import mongoose, { Types } from "mongoose";
import { MongoMemoryReplSet } from "mongodb-memory-server-core";
import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import { POST as signupHandler } from "../../src/app/api/auth/signup/route";
import { GET as dashboardHandler } from "../../src/app/api/dashboard/route";
import { POST as createWeddingHandler } from "../../src/app/api/wedding/route";
import { computeDaysRemaining } from "../../src/modules/wedding/dashboard";
import { getWeddingMembershipModel } from "../../src/modules/wedding/models";

vi.mock("server-only", () => ({}));
vi.mock("../../src/server/env", () => ({
  getServerEnv: () => ({
    MONGODB_URI: replica.getUri("wedding_dashboard_test"),
    APP_URL: "http://localhost:3000",
    TOKEN_HMAC_SECRET: "dashboard-test-hmac-secret-at-least-32-chars",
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
      db.collection("rate_limit_counters").deleteMany({}),
    ]);
  }
});

async function signup(email: string, name: string) {
  const res = await signupHandler(
    new Request(`${ORIGIN}/api/auth/signup`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: ORIGIN },
      body: JSON.stringify({ name, email, password: "StrongPassword123" }),
    }),
  );
  const json = await res.json();
  const cookie = res.headers.get("set-cookie")!.split(";", 1)[0]!;
  return { userId: json.data.user.id as string, cookie };
}

describe("dashboard countdown and API contract", () => {
  test("computeDaysRemaining respects the wedding timezone across UTC midnight", () => {
    // 2027-02-13T20:00:00Z is already 2027-02-14 01:30 AM in Asia/Kolkata.
    const istWeddingMorning = new Date("2027-02-13T20:00:00.000Z");
    expect(computeDaysRemaining("2027-02-14", "Asia/Kolkata", istWeddingMorning)).toBe(0);
    expect(computeDaysRemaining("2027-02-14", "UTC", istWeddingMorning)).toBe(1);

    expect(
      computeDaysRemaining("2027-02-14", "Asia/Kolkata", new Date("2027-01-03T06:00:00.000Z")),
    ).toBe(42);
    expect(
      computeDaysRemaining("2027-02-14", "Asia/Kolkata", new Date("2027-02-16T06:00:00.000Z")),
    ).toBe(-2);
  });

  test("GET /api/dashboard enforces auth and membership and returns honest baseline data", async () => {
    expect((await dashboardHandler(new Request(`${ORIGIN}/api/dashboard`))).status).toBe(401);

    const noWedding = await signup("nowedding@example.com", "No Wedding");
    expect(
      (
        await dashboardHandler(
          new Request(`${ORIGIN}/api/dashboard`, { headers: { cookie: noWedding.cookie } }),
        )
      ).status,
    ).toBe(403);

    const admin = await signup("admin-dash@example.com", "Meera Kapoor");
    const manager = await signup("manager-dash@example.com", "Rohan Kapoor");

    const createRes = await createWeddingHandler(
      new Request(`${ORIGIN}/api/wedding`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: ORIGIN,
          cookie: admin.cookie,
        },
        body: JSON.stringify({
          brideName: "Meera",
          groomName: "Aarav",
          title: "Aarav & Meera",
          weddingDate: "2027-02-14",
          timeZone: "Asia/Kolkata",
          location: { city: "Udaipur", state: "Rajasthan" },
        }),
      }),
    );
    const wedding = (await createRes.json()).data;

    await getWeddingMembershipModel().create({
      userId: new Types.ObjectId(manager.userId),
      weddingId: new Types.ObjectId(wedding.id),
      role: "MANAGER",
      joinedAt: new Date(),
    });

    for (const member of [admin, manager]) {
      const res = await dashboardHandler(
        new Request(`${ORIGIN}/api/dashboard`, { headers: { cookie: member.cookie } }),
      );
      expect(res.status).toBe(200);
      expect(res.headers.get("cache-control")).toBe("no-store");
      const payload = await res.json();
      expect(payload.data).toMatchObject({
        wedding: {
          id: wedding.id,
          brideName: "Meera",
          groomName: "Aarav",
          title: "Aarav & Meera",
          weddingDate: "2027-02-14",
          timeZone: "Asia/Kolkata",
          city: "Udaipur",
          state: "Rajasthan",
        },
        countdown: {
          weddingDate: "2027-02-14",
        },
        summary: {
          events: 0,
          tasks: { total: 0, completed: 0 },
          guests: 0,
          rsvps: { pending: 0, attending: 0, notAttending: 0 },
          totalExpensePaise: 0,
          vendors: 0,
        },
        upcomingEvents: [],
        upcomingTasks: [],
      });
      expect(typeof payload.data.countdown.daysRemaining).toBe("number");
    }
  }, 20_000);
});
