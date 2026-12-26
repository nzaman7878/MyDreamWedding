// @vitest-environment node
import { existsSync } from "node:fs";
import mongoose, { Types } from "mongoose";
import { MongoMemoryReplSet } from "mongodb-memory-server-core";
import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import { GET as meHandler } from "../../src/app/api/auth/me/route";
import { POST as signupHandler } from "../../src/app/api/auth/signup/route";
import {
  DELETE as deleteMemberHandler,
  PATCH as patchMemberHandler,
} from "../../src/app/api/members/[membershipId]/route";
import { GET as listInvitesHandler } from "../../src/app/api/members/invitations/route";
import { GET as listMembersHandler } from "../../src/app/api/members/route";
import {
  GET as getWeddingHandler,
  POST as createWeddingHandler,
} from "../../src/app/api/wedding/route";
import { getWeddingMembershipModel } from "../../src/modules/wedding/models";

vi.mock("server-only", () => ({}));
vi.mock("../../src/server/env", () => ({
  getServerEnv: () => ({
    MONGODB_URI: replica.getUri("wedding_member_admin_test"),
    APP_URL: "http://localhost:3000",
    TOKEN_HMAC_SECRET: "member-admin-test-hmac-secret-at-least-32-chars",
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
      db.collection("wedding_member_invitations").deleteMany({}),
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
  return { userId: json.data.user.id as string, cookie, email, name };
}

async function setupTwoAdminsAndManager() {
  const adminA = await signup("admin-a@example.com", "Meera Kapoor");
  const adminB = await signup("admin-b@example.com", "Aarav Verma");
  const manager = await signup("manager@example.com", "Rohan Kapoor");

  const wedRes = await createWeddingHandler(
    makeJson(
      "/api/wedding",
      "POST",
      { brideName: "Meera", groomName: "Aarav", weddingDate: "2027-02-14", location: { city: "Udaipur" } },
      adminA.cookie,
    ),
  );
  const wedding = (await wedRes.json()).data;

  const Membership = getWeddingMembershipModel();
  const membershipA = await Membership.findOne({ userId: adminA.userId }).lean();
  const membershipB = await Membership.create({
    userId: new Types.ObjectId(adminB.userId),
    weddingId: new Types.ObjectId(wedding.id),
    role: "ADMIN",
    joinedAt: new Date(),
  });
  const membershipM = await Membership.create({
    userId: new Types.ObjectId(manager.userId),
    weddingId: new Types.ObjectId(wedding.id),
    role: "MANAGER",
    joinedAt: new Date(),
  });

  return {
    wedding,
    adminA: { ...adminA, membershipId: membershipA!._id.toString() },
    adminB: { ...adminB, membershipId: membershipB._id.toString() },
    manager: { ...manager, membershipId: membershipM._id.toString() },
  };
}

describe("member administration and concurrency-safe last-Admin protection", () => {
  test("lists roster for both roles, denies manager mutations, and isolates weddings", async () => {
    const { adminA, adminB, manager } = await setupTwoAdminsAndManager();

    const adminList = await listMembersHandler(
      makeJson("/api/members", "GET", undefined, adminA.cookie),
    );
    const managerList = await listMembersHandler(
      makeJson("/api/members", "GET", undefined, manager.cookie),
    );
    expect(adminList.status).toBe(200);
    expect(managerList.status).toBe(200);
    expect(adminList.headers.get("cache-control")).toBe("no-store");
    const roster = (await managerList.json()).data;
    expect(roster).toHaveLength(3);
    expect(roster[0].user).not.toHaveProperty("passwordHash");

    // Manager denied role change & removal
    expect(
      (
        await patchMemberHandler(
          makeJson(`/api/members/${adminB.membershipId}`, "PATCH", { role: "MANAGER" }, manager.cookie),
          { params: Promise.resolve({ membershipId: adminB.membershipId }) },
        )
      ).status,
    ).toBe(403);
    expect(
      (
        await deleteMemberHandler(
          makeJson(`/api/members/${adminB.membershipId}`, "DELETE", undefined, manager.cookie),
          { params: Promise.resolve({ membershipId: adminB.membershipId }) },
        )
      ).status,
    ).toBe(403);

    // Cross-wedding isolation
    const foreign = await signup("foreign@example.com", "Foreign Admin");
    await createWeddingHandler(
      makeJson(
        "/api/wedding",
        "POST",
        { brideName: "Diya", groomName: "Kabir", weddingDate: "2027-06-01", location: { city: "Goa" } },
        foreign.cookie,
      ),
    );
    expect(
      (
        await deleteMemberHandler(
          makeJson(`/api/members/${manager.membershipId}`, "DELETE", undefined, foreign.cookie),
          { params: Promise.resolve({ membershipId: manager.membershipId }) },
        )
      ).status,
    ).toBe(404);
  }, 20_000);

  test("races two concurrent Admin removals: strictly one succeeds and one remains", async () => {
    const { wedding, adminA, adminB } = await setupTwoAdminsAndManager();

    const results = await Promise.all([
      deleteMemberHandler(
        makeJson(`/api/members/${adminB.membershipId}`, "DELETE", undefined, adminA.cookie),
        { params: Promise.resolve({ membershipId: adminB.membershipId }) },
      ),
      deleteMemberHandler(
        makeJson(`/api/members/${adminA.membershipId}`, "DELETE", undefined, adminB.cookie),
        { params: Promise.resolve({ membershipId: adminA.membershipId }) },
      ),
    ]);

    const sortedStatuses = results.map((r) => r.status).sort((a, b) => a - b);
    expect(sortedStatuses).toEqual([200, 409]);

    const conflict = results.find((r) => r.status === 409)!;
    expect((await conflict.json()).error.code).toBe("LAST_ADMIN");

    const Membership = getWeddingMembershipModel();
    const remainingAdmins = await Membership.find({
      weddingId: wedding.id,
      role: "ADMIN",
    }).lean();
    expect(remainingAdmins).toHaveLength(1);

    // Verify the removed Admin's existing session immediately loses wedding access.
    const removed =
      remainingAdmins[0]!.userId.toString() === adminA.userId ? adminB : adminA;
    expect(
      (await getWeddingHandler(makeJson("/api/wedding", "GET", undefined, removed.cookie))).status,
    ).toBe(403);
    expect(
      (await listMembersHandler(makeJson("/api/members", "GET", undefined, removed.cookie))).status,
    ).toBe(403);

    const meRes = await meHandler(
      new Request(`${ORIGIN}/api/auth/me`, { headers: { cookie: removed.cookie } }),
    );
    expect(meRes.status).toBe(200);
    expect(await meRes.json()).toMatchObject({
      data: { membership: null, wedding: null },
    });
  }, 20_000);

  test("races two concurrent Admin demotions: strictly one succeeds and demoted session loses Admin access immediately", async () => {
    const { wedding, adminA, adminB } = await setupTwoAdminsAndManager();

    const results = await Promise.all([
      patchMemberHandler(
        makeJson(`/api/members/${adminB.membershipId}`, "PATCH", { role: "MANAGER" }, adminA.cookie),
        { params: Promise.resolve({ membershipId: adminB.membershipId }) },
      ),
      patchMemberHandler(
        makeJson(`/api/members/${adminA.membershipId}`, "PATCH", { role: "MANAGER" }, adminB.cookie),
        { params: Promise.resolve({ membershipId: adminA.membershipId }) },
      ),
    ]);

    const sortedStatuses = results.map((r) => r.status).sort((a, b) => a - b);
    expect(sortedStatuses).toEqual([200, 409]);

    const conflict = results.find((r) => r.status === 409)!;
    expect((await conflict.json()).error.code).toBe("LAST_ADMIN");

    const Membership = getWeddingMembershipModel();
    const remainingAdmins = await Membership.find({
      weddingId: wedding.id,
      role: "ADMIN",
    }).lean();
    expect(remainingAdmins).toHaveLength(1);

    const demoted =
      remainingAdmins[0]!.userId.toString() === adminA.userId ? adminB : adminA;
    // Fresh permissions: demoted Admin can still view wedding/roster, but loses Admin routes immediately.
    expect(
      (await getWeddingHandler(makeJson("/api/wedding", "GET", undefined, demoted.cookie))).status,
    ).toBe(200);
    expect(
      (
        await listInvitesHandler(
          makeJson("/api/members/invitations", "GET", undefined, demoted.cookie),
        )
      ).status,
    ).toBe(403);
  }, 20_000);
});
