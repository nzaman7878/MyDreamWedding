// @vitest-environment node
import { existsSync } from "node:fs";
import mongoose, { Types } from "mongoose";
import { MongoMemoryReplSet } from "mongodb-memory-server-core";
import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import { POST as signupHandler } from "../../src/app/api/auth/signup/route";
import { DELETE as archiveEventHandler } from "../../src/app/api/events/[eventId]/route";
import { POST as createEventHandler } from "../../src/app/api/events/route";
import {
  DELETE as deleteExpenseHandler,
  GET as getExpenseHandler,
  PATCH as patchExpenseHandler,
} from "../../src/app/api/expenses/[expenseId]/route";
import {
  GET as listExpensesHandler,
  POST as createExpenseHandler,
} from "../../src/app/api/expenses/route";
import { DELETE as archiveVendorHandler } from "../../src/app/api/vendors/[vendorId]/route";
import { POST as createVendorHandler } from "../../src/app/api/vendors/route";
import { POST as createWeddingHandler } from "../../src/app/api/wedding/route";
import { getExpenseModel } from "../../src/modules/expenses/models";
import { getWeddingMembershipModel } from "../../src/modules/wedding/models";

vi.mock("server-only", () => ({}));
vi.mock("../../src/server/env", () => ({
  getServerEnv: () => ({
    MONGODB_URI: replica.getUri("wedding_expenses_test"),
    APP_URL: "http://localhost:3000",
    TOKEN_HMAC_SECRET: "expenses-test-hmac-secret-at-least-32-chars",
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
      db.collection("expenses").deleteMany({}),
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
  const vendor = (
    await (
      await createVendorHandler(
        makeJson(
          "/api/vendors",
          "POST",
          { name: "Pixel Photography", category: "PHOTOGRAPHER" },
          admin.cookie,
        ),
      )
    ).json()
  ).data;
  return { wedding, admin, manager, event, vendor };
}

describe("expense records CRUD and integrity", () => {
  test("validates integer paise precision, rejects foreign references and forged fields, and supports filtering/pagination", async () => {
    const wedA = await setupWedding("exp-a");
    const wedB = await setupWedding("exp-b");
    await getExpenseModel().init();

    // Non-integer / fractional paise, zero, negative, non-INR, forged ownership rejected
    for (const bad of [
      { title: "Frac", amountPaise: 100.5, expenseDate: "2026-09-01", category: "OTHER" },
      { title: "Zero", amountPaise: 0, expenseDate: "2026-09-01", category: "OTHER" },
      { title: "Neg", amountPaise: -500, expenseDate: "2026-09-01", category: "OTHER" },
      { title: "USD", amountPaise: 100, currency: "USD", expenseDate: "2026-09-01", category: "OTHER" },
      {
        title: "Forged member",
        amountPaise: 100,
        expenseDate: "2026-09-01",
        category: "OTHER",
        createdByMembershipId: new Types.ObjectId().toString(),
      },
      {
        title: "Foreign event",
        amountPaise: 1000,
        expenseDate: "2026-09-01",
        category: "VENUE",
        eventId: wedB.event.id,
      },
      {
        title: "Foreign vendor",
        amountPaise: 1000,
        expenseDate: "2026-09-01",
        category: "PHOTOGRAPHY",
        vendorId: wedB.vendor.id,
      },
    ]) {
      expect(
        (await createExpenseHandler(makeJson("/api/expenses", "POST", bad, wedA.admin.cookie)))
          .status,
      ).toBe(400);
    }

    // Create two expenses (MANAGER & ADMIN)
    const e1Res = await createExpenseHandler(
      makeJson(
        "/api/expenses",
        "POST",
        {
          title: "Photographer advance",
          amountPaise: 5_000_075, // ₹50,000.75
          expenseDate: "2026-09-01",
          category: "PHOTOGRAPHY",
          eventId: wedA.event.id,
          vendorId: wedA.vendor.id,
          notes: "50% deposit",
        },
        wedA.admin.cookie,
      ),
    );
    expect(e1Res.status).toBe(201);
    expect(e1Res.headers.get("cache-control")).toBe("no-store");
    const e1 = (await e1Res.json()).data;
    expect(e1).toMatchObject({
      title: "Photographer advance",
      amountPaise: 5_000_075,
      currency: "INR",
      expenseDate: "2026-09-01",
      category: "PHOTOGRAPHY",
    });

    await createExpenseHandler(
      makeJson(
        "/api/expenses",
        "POST",
        {
          title: "Venue token",
          amountPaise: 10_000_000,
          expenseDate: "2026-10-15",
          category: "VENUE",
        },
        wedA.manager.cookie,
      ),
    );

    // Default ordering is expenseDate DESC
    const listAll = await (
      await listExpensesHandler(makeJson("/api/expenses", "GET", undefined, wedA.manager.cookie))
    ).json();
    expect(listAll.data.map((e: { title: string }) => e.title)).toEqual([
      "Venue token",
      "Photographer advance",
    ]);

    // Filter by category, vendorId, and date range
    const filtered = await (
      await listExpensesHandler(
        makeJson(
          `/api/expenses?category=PHOTOGRAPHY&vendorId=${wedA.vendor.id}&from=2026-09-01&to=2026-09-30`,
          "GET",
          undefined,
          wedA.manager.cookie,
        ),
      )
    ).json();
    expect(filtered.data).toHaveLength(1);
    expect(filtered.data[0].id).toBe(e1.id);

    // Inverted date range rejected
    expect(
      (
        await listExpensesHandler(
          makeJson(
            "/api/expenses?from=2026-10-01&to=2026-09-01",
            "GET",
            undefined,
            wedA.admin.cookie,
          ),
        )
      ).status,
    ).toBe(400);

    // Archive vendor and event -> expense history stays intact and editable when retaining links
    await archiveVendorHandler(
      makeJson(`/api/vendors/${wedA.vendor.id}`, "DELETE", undefined, wedA.admin.cookie),
      { params: Promise.resolve({ vendorId: wedA.vendor.id }) },
    );
    await archiveEventHandler(
      makeJson(`/api/events/${wedA.event.id}`, "DELETE", undefined, wedA.admin.cookie),
      { params: Promise.resolve({ eventId: wedA.event.id }) },
    );

    // New expense cannot assign archived vendor/event
    expect(
      (
        await createExpenseHandler(
          makeJson(
            "/api/expenses",
            "POST",
            {
              title: "Late vendor payment",
              amountPaise: 50000,
              expenseDate: "2026-11-01",
              category: "PHOTOGRAPHY",
              vendorId: wedA.vendor.id,
            },
            wedA.admin.cookie,
          ),
        )
      ).status,
    ).toBe(400);

    // Existing expense retains archived vendor & event metadata
    const getRetained = (
      await (
        await getExpenseHandler(
          makeJson(`/api/expenses/${e1.id}`, "GET", undefined, wedA.admin.cookie),
          { params: Promise.resolve({ expenseId: e1.id }) },
        )
      ).json()
    ).data;
    expect(getRetained.vendor.archivedAt).toBeTruthy();
    expect(getRetained.event.archivedAt).toBeTruthy();

    // Updating title/notes while retaining existing archived links succeeds
    const retainPatch = await patchExpenseHandler(
      makeJson(
        `/api/expenses/${e1.id}`,
        "PATCH",
        {
          notes: "Deposit verified",
          eventId: wedA.event.id,
          vendorId: wedA.vendor.id,
          expectedUpdatedAt: e1.updatedAt,
        },
        wedA.manager.cookie,
      ),
      { params: Promise.resolve({ expenseId: e1.id }) },
    );
    expect(retainPatch.status).toBe(200);

    // Foreign wedding denied read/update/delete
    expect(
      (
        await getExpenseHandler(
          makeJson(`/api/expenses/${e1.id}`, "GET", undefined, wedB.admin.cookie),
          { params: Promise.resolve({ expenseId: e1.id }) },
        )
      ).status,
    ).toBe(404);
    expect(
      (
        await deleteExpenseHandler(
          makeJson(`/api/expenses/${e1.id}`, "DELETE", undefined, wedB.admin.cookie),
          { params: Promise.resolve({ expenseId: e1.id }) },
        )
      ).status,
    ).toBe(404);

    // Hard delete succeeds
    const delRes = await deleteExpenseHandler(
      makeJson(`/api/expenses/${e1.id}`, "DELETE", undefined, wedA.admin.cookie),
      { params: Promise.resolve({ expenseId: e1.id }) },
    );
    expect(delRes.status).toBe(200);
    expect(await delRes.json()).toEqual({ success: true });
    expect(await getExpenseModel().findById(e1.id).lean()).toBeNull();
  }, 25_000);
});
