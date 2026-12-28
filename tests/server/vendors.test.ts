// @vitest-environment node
import { existsSync } from "node:fs";
import mongoose, { Types } from "mongoose";
import { MongoMemoryReplSet } from "mongodb-memory-server-core";
import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import { POST as signupHandler } from "../../src/app/api/auth/signup/route";
import { GET as dashboardHandler } from "../../src/app/api/dashboard/route";
import { DELETE as archiveEventHandler } from "../../src/app/api/events/[eventId]/route";
import { POST as createEventHandler } from "../../src/app/api/events/route";
import {
  DELETE as archiveVendorHandler,
  GET as getVendorHandler,
  PATCH as patchVendorHandler,
} from "../../src/app/api/vendors/[vendorId]/route";
import {
  GET as listVendorsHandler,
  POST as createVendorHandler,
} from "../../src/app/api/vendors/route";
import { POST as createWeddingHandler } from "../../src/app/api/wedding/route";
import { getVendorModel } from "../../src/modules/vendors/models";
import { getWeddingMembershipModel } from "../../src/modules/wedding/models";

vi.mock("server-only", () => ({}));
vi.mock("../../src/server/env", () => ({
  getServerEnv: () => ({
    MONGODB_URI: replica.getUri("wedding_vendors_test"),
    APP_URL: "http://localhost:3000",
    TOKEN_HMAC_SECRET: "vendors-test-hmac-secret-at-least-32-chars",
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
      db.collection("vendors").deleteMany({}),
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
        weddingDate: "2027-02-14",
        timeZone: "Asia/Kolkata",
        location: { city: "Udaipur" },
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
  const event = (
    await (
      await createEventHandler(
        makeJson(
          "/api/events",
          "POST",
          { name: "Sangeet", type: "SANGEET", startsAt: "2027-02-13T13:30:00.000Z" },
          admin.cookie,
        ),
      )
    ).json()
  ).data;
  return { wedding, admin, manager, event };
}

describe("manual vendor directory", () => {
  test("supports CRUD for ADMIN and MANAGER, pagination, category filter, safe URLs, and dashboard count", async () => {
    const wed = await setupWedding("crud");
    await getVendorModel().init();

    // Rejects javascript: website URL and forged fields
    expect(
      (
        await createVendorHandler(
          makeJson(
            "/api/vendors",
            "POST",
            { name: "Bad URL", category: "PHOTOGRAPHER", website: "javascript:alert(1)" },
            wed.admin.cookie,
          ),
        )
      ).status,
    ).toBe(400);
    expect(
      (
        await createVendorHandler(
          makeJson(
            "/api/vendors",
            "POST",
            { name: "Forged", category: "VENUE", source: "GOOGLE_PLACES" },
            wed.admin.cookie,
          ),
        )
      ).status,
    ).toBe(400);

    const v1Res = await createVendorHandler(
      makeJson(
        "/api/vendors",
        "POST",
        {
          name: "Pixel Photography",
          category: "PHOTOGRAPHER",
          contactPerson: "Rohit Verma",
          phone: "+91 98765 43210",
          email: "rohit@pixel.example",
          website: "https://pixel.example",
          totalAgreedCostPaise: 20_000_000, // ₹2,00,000
          eventIds: [wed.event.id],
          notes: "Drone coverage included",
        },
        wed.admin.cookie,
      ),
    );
    expect(v1Res.status).toBe(201);
    expect(v1Res.headers.get("cache-control")).toBe("no-store");
    const v1 = (await v1Res.json()).data;
    expect(v1).toMatchObject({
      name: "Pixel Photography",
      category: "PHOTOGRAPHER",
      source: "MANUAL",
      googlePlaceId: null,
      totalAgreedCostPaise: 20_000_000,
      archivedAt: null,
    });
    expect(v1.events).toEqual([{ id: wed.event.id, name: "Sangeet", archivedAt: null }]);

    // Manager creates two more vendors
    for (const item of [
      { name: "Royal Heritage Decor", category: "DECORATOR" },
      { name: "Saffron Catering", category: "CATERER" },
    ]) {
      expect(
        (
          await createVendorHandler(
            makeJson("/api/vendors", "POST", item, wed.manager.cookie),
          )
        ).status,
      ).toBe(201);
    }

    // Pagination (page 1 & page 2 with limit=2)
    const p1 = await (
      await listVendorsHandler(
        makeJson("/api/vendors?page=1&limit=2", "GET", undefined, wed.manager.cookie),
      )
    ).json();
    expect(p1.data.map((v: { name: string }) => v.name)).toEqual([
      "Pixel Photography",
      "Royal Heritage Decor",
    ]);
    expect(p1.pagination).toEqual({ page: 1, limit: 2, total: 3, totalPages: 2 });

    const p2 = await (
      await listVendorsHandler(
        makeJson("/api/vendors?page=2&limit=2", "GET", undefined, wed.manager.cookie),
      )
    ).json();
    expect(p2.data.map((v: { name: string }) => v.name)).toEqual(["Saffron Catering"]);

    // Category filter & literal search
    const filtered = await (
      await listVendorsHandler(
        makeJson(
          "/api/vendors?category=PHOTOGRAPHER&search=Rohit",
          "GET",
          undefined,
          wed.manager.cookie,
        ),
      )
    ).json();
    expect(filtered.data).toHaveLength(1);
    expect(filtered.data[0].id).toBe(v1.id);

    // Dashboard reports active vendor count
    const dash = (
      await (
        await dashboardHandler(makeJson("/api/dashboard", "GET", undefined, wed.admin.cookie))
      ).json()
    ).data;
    expect(dash.summary.vendors).toBe(3);

    // Updating retains archived event link if already linked
    await archiveEventHandler(
      makeJson(`/api/events/${wed.event.id}`, "DELETE", undefined, wed.admin.cookie),
      { params: Promise.resolve({ eventId: wed.event.id }) },
    );
    const updatedRes = await patchVendorHandler(
      makeJson(
        `/api/vendors/${v1.id}`,
        "PATCH",
        {
          notes: "Updated deliverables",
          eventIds: [wed.event.id],
          expectedUpdatedAt: v1.updatedAt,
        },
        wed.manager.cookie,
      ),
      { params: Promise.resolve({ vendorId: v1.id }) },
    );
    expect(updatedRes.status).toBe(200);
    expect((await updatedRes.json()).data.events[0].archivedAt).toBeTruthy();

    // Stale expectedUpdatedAt returns 409 CONFLICT
    expect(
      (
        await patchVendorHandler(
          makeJson(
            `/api/vendors/${v1.id}`,
            "PATCH",
            { notes: "Stale", expectedUpdatedAt: v1.updatedAt },
            wed.manager.cookie,
          ),
          { params: Promise.resolve({ vendorId: v1.id }) },
        )
      ).status,
    ).toBe(409);
  }, 25_000);

  test("enforces archived read-only visibility, dashboard exclusion, and cross-wedding isolation", async () => {
    const wedA = await setupWedding("iso-a");
    const wedB = await setupWedding("iso-b");

    const vA = (
      await (
        await createVendorHandler(
          makeJson(
            "/api/vendors",
            "POST",
            { name: "Wedding A Venue", category: "VENUE" },
            wedA.admin.cookie,
          ),
        )
      ).json()
    ).data;

    // Cross-wedding read, update, archive, and event link rejected
    expect(
      (
        await getVendorHandler(
          makeJson(`/api/vendors/${vA.id}`, "GET", undefined, wedB.admin.cookie),
          { params: Promise.resolve({ vendorId: vA.id }) },
        )
      ).status,
    ).toBe(404);
    expect(
      (
        await patchVendorHandler(
          makeJson(`/api/vendors/${vA.id}`, "PATCH", { name: "Hijack" }, wedB.admin.cookie),
          { params: Promise.resolve({ vendorId: vA.id }) },
        )
      ).status,
    ).toBe(404);
    expect(
      (
        await archiveVendorHandler(
          makeJson(`/api/vendors/${vA.id}`, "DELETE", undefined, wedB.admin.cookie),
          { params: Promise.resolve({ vendorId: vA.id }) },
        )
      ).status,
    ).toBe(404);
    expect(
      (
        await createVendorHandler(
          makeJson(
            "/api/vendors",
            "POST",
            { name: "Bad Event", category: "DECORATOR", eventIds: [wedB.event.id] },
            wedA.admin.cookie,
          ),
        )
      ).status,
    ).toBe(400);

    // Archive vendor A
    const delRes = await archiveVendorHandler(
      makeJson(`/api/vendors/${vA.id}`, "DELETE", undefined, wedA.admin.cookie),
      { params: Promise.resolve({ vendorId: vA.id }) },
    );
    expect(delRes.status).toBe(200);
    expect(await delRes.json()).toEqual({ success: true });

    // Hidden by default, visible with includeArchived=true
    const activeOnly = (
      await (
        await listVendorsHandler(makeJson("/api/vendors", "GET", undefined, wedA.admin.cookie))
      ).json()
    ).data;
    expect(activeOnly).toHaveLength(0);

    const withArchived = (
      await (
        await listVendorsHandler(
          makeJson("/api/vendors?includeArchived=true", "GET", undefined, wedA.admin.cookie),
        )
      ).json()
    ).data;
    expect(withArchived).toHaveLength(1);
    expect(withArchived[0].archivedAt).toBeTruthy();

    // Archived vendor is read-only (409 on edit, 404 on second archive)
    expect(
      (
        await patchVendorHandler(
          makeJson(`/api/vendors/${vA.id}`, "PATCH", { name: "Edited" }, wedA.admin.cookie),
          { params: Promise.resolve({ vendorId: vA.id }) },
        )
      ).status,
    ).toBe(409);
    expect(
      (
        await archiveVendorHandler(
          makeJson(`/api/vendors/${vA.id}`, "DELETE", undefined, wedA.admin.cookie),
          { params: Promise.resolve({ vendorId: vA.id }) },
        )
      ).status,
    ).toBe(404);

    // Dashboard excludes archived vendors
    const dashA = (
      await (
        await dashboardHandler(makeJson("/api/dashboard", "GET", undefined, wedA.admin.cookie))
      ).json()
    ).data;
    expect(dashA.summary.vendors).toBe(0);
  }, 25_000);
});
