// @vitest-environment node
import { existsSync } from "node:fs";
import mongoose, { Types } from "mongoose";
import { MongoMemoryReplSet } from "mongodb-memory-server-core";
import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import { POST as signupHandler } from "../../src/app/api/auth/signup/route";
import {
  GET as getWeddingHandler,
  PATCH as patchWeddingHandler,
  POST as createWeddingHandler,
} from "../../src/app/api/wedding/route";
import { requireWeddingAdmin } from "../../src/modules/wedding/access";
import { getWeddingMembershipModel, getWeddingModel } from "../../src/modules/wedding/models";
import { isApiError } from "../../src/server/http/errors";

vi.mock("server-only", () => ({}));
vi.mock("../../src/server/env", () => ({
  getServerEnv: () => ({
    MONGODB_URI: replica.getUri("wedding_workspace_access_test"),
    APP_URL: "http://localhost:3000",
    TOKEN_HMAC_SECRET: "workspace-test-hmac-secret-at-least-32-chars",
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

function makeRequest(method: string, body?: unknown, cookie?: string) {
  const headers = new Headers({ origin: ORIGIN });
  if (body !== undefined) headers.set("content-type", "application/json");
  if (cookie) headers.set("cookie", cookie);
  return new Request(`${ORIGIN}/api/wedding`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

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

describe("workspace access and wedding settings", () => {
  test("rejects unauthenticated users and users without a wedding membership", async () => {
    expect((await getWeddingHandler(makeRequest("GET"))).status).toBe(401);
    expect((await patchWeddingHandler(makeRequest("PATCH", { brideName: "New" }))).status).toBe(
      401,
    );

    const outsider = await signup("outsider@example.com", "Outsider");
    expect((await getWeddingHandler(makeRequest("GET", undefined, outsider.cookie))).status).toBe(
      403,
    );
    expect(
      (await patchWeddingHandler(makeRequest("PATCH", { brideName: "New" }, outsider.cookie)))
        .status,
    ).toBe(403);
  }, 20_000);

  test("allows both ADMIN and MANAGER to read/update their own wedding while keeping slug and sibling fields intact", async () => {
    const admin = await signup("admin-a@example.com", "Admin A");
    const manager = await signup("manager-a@example.com", "Manager A");

    const createRes = await createWeddingHandler(
      makeRequest(
        "POST",
        {
          brideName: "Meera",
          groomName: "Aarav",
          weddingDate: "2027-02-14",
          location: {
            city: "Udaipur",
            state: "Rajasthan",
            country: "India",
            latitude: 24.5854,
            longitude: 73.7125,
          },
        },
        admin.cookie,
      ),
    );
    const weddingA = (await createRes.json()).data;

    await getWeddingMembershipModel().create({
      userId: new Types.ObjectId(manager.userId),
      weddingId: new Types.ObjectId(weddingA.id),
      role: "MANAGER",
      joinedAt: new Date(),
    });

    // Admin read & update
    const getRes = await getWeddingHandler(makeRequest("GET", undefined, admin.cookie));
    expect(getRes.status).toBe(200);
    expect(getRes.headers.get("cache-control")).toBe("no-store");
    const getJson = await getRes.json();
    expect(getJson.data.gallery).toEqual({ isEnabled: false, guestUploadsEnabled: false });
    expect(getJson.data.gallery).not.toHaveProperty("tokenHash");

    // Admin-only guard allows ADMIN and denies MANAGER
    expect((await requireWeddingAdmin(makeRequest("GET", undefined, admin.cookie))).role).toBe(
      "ADMIN",
    );
    const managerDenied = await requireWeddingAdmin(
      makeRequest("GET", undefined, manager.cookie),
    ).catch((e) => e);
    expect(isApiError(managerDenied)).toBe(true);
    if (isApiError(managerDenied)) {
      expect(managerDenied.status).toBe(403);
      expect(managerDenied.code).toBe("FORBIDDEN");
    }

    // Manager updates names, date, and partial location — slug and coordinates remain intact.
    const patchRes = await patchWeddingHandler(
      makeRequest(
        "PATCH",
        {
          brideName: "Meera Kapoor",
          weddingDate: "2027-02-18",
          title: "  ",
          location: { city: "Jaipur" },
        },
        manager.cookie,
      ),
    );
    expect(patchRes.status).toBe(200);
    expect(patchRes.headers.get("cache-control")).toBe("no-store");
    const patched = (await patchRes.json()).data;
    expect(patched.brideName).toBe("Meera Kapoor");
    expect(patched.weddingDate).toBe("2027-02-18");
    expect(patched.title).toBeNull();
    expect(patched.website.slug).toBe("meera-aarav-14022027");
    expect(patched.location).toMatchObject({
      city: "Jaipur",
      state: "Rajasthan",
      country: "India",
      latitude: 24.5854,
      longitude: 73.7125,
    });
  }, 20_000);

  test("rejects forged tenant/immutable fields and isolates two weddings", async () => {
    const ownerA = await signup("owner-a@example.com", "Owner A");
    const ownerB = await signup("owner-b@example.com", "Owner B");

    const wedARes = await createWeddingHandler(
      makeRequest(
        "POST",
        { brideName: "Ananya", groomName: "Rohan", weddingDate: "2027-03-10", location: { city: "Jaipur" } },
        ownerA.cookie,
      ),
    );
    const wedBRes = await createWeddingHandler(
      makeRequest(
        "POST",
        { brideName: "Diya", groomName: "Kabir", weddingDate: "2027-04-20", location: { city: "Goa" } },
        ownerB.cookie,
      ),
    );
    const weddingA = (await wedARes.json()).data;
    const weddingB = (await wedBRes.json()).data;

    const forgedBodies = [
      { weddingId: weddingB.id, brideName: "Tampered" },
      { _id: weddingB.id, brideName: "Tampered" },
      { role: "ADMIN", brideName: "Tampered" },
      { website: { slug: "stolen-slug" } },
      { gallery: { isEnabled: true } },
      { createdByUserId: ownerB.userId },
      {},
    ];

    for (const body of forgedBodies) {
      const res = await patchWeddingHandler(makeRequest("PATCH", body, ownerA.cookie));
      expect(res.status).toBe(400);
      expect((await res.json()).error.code).toBe("VALIDATION_ERROR");
    }

    // Confirm both weddings are completely untouched.
    const checkA = (await (await getWeddingHandler(makeRequest("GET", undefined, ownerA.cookie))).json()).data;
    const checkB = (await (await getWeddingHandler(makeRequest("GET", undefined, ownerB.cookie))).json()).data;
    expect(checkA.id).toBe(weddingA.id);
    expect(checkA.brideName).toBe("Ananya");
    expect(checkB.id).toBe(weddingB.id);
    expect(checkB.brideName).toBe("Diya");
  }, 20_000);

  test("returns 404 when membership references a deleted or missing wedding", async () => {
    const orphan = await signup("orphan@example.com", "Orphan User");
    await getWeddingMembershipModel().create({
      userId: new Types.ObjectId(orphan.userId),
      weddingId: new Types.ObjectId(),
      role: "ADMIN",
      joinedAt: new Date(),
    });

    const foreignRes = await getWeddingHandler(makeRequest("GET", undefined, orphan.cookie));
    expect(foreignRes.status).toBe(404);

    // Also verify soft-deleted weddings are blocked.
    const deletedUser = await signup("deleted@example.com", "Deleted Owner");
    const created = await createWeddingHandler(
      makeRequest(
        "POST",
        { brideName: "Maya", groomName: "Dev", weddingDate: "2027-06-01", location: { city: "Pune" } },
        deletedUser.cookie,
      ),
    );
    const weddingId = (await created.json()).data.id;
    await getWeddingModel().updateOne({ _id: weddingId }, { $set: { deletedAt: new Date() } });

    const deletedRes = await getWeddingHandler(makeRequest("GET", undefined, deletedUser.cookie));
    expect(deletedRes.status).toBe(404);
  }, 20_000);
});
