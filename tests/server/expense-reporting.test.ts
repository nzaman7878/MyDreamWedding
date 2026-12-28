// @vitest-environment node
import { existsSync } from "node:fs";
import mongoose from "mongoose";
import { MongoMemoryReplSet } from "mongodb-memory-server-core";
import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import { POST as signupHandler } from "../../src/app/api/auth/signup/route";
import { GET as dashboardHandler } from "../../src/app/api/dashboard/route";
import { POST as createEventHandler } from "../../src/app/api/events/route";
import {
  DELETE as deleteExpenseHandler,
  PATCH as patchExpenseHandler,
} from "../../src/app/api/expenses/[expenseId]/route";
import { POST as createExpenseHandler } from "../../src/app/api/expenses/route";
import { GET as expenseSummaryHandler } from "../../src/app/api/expenses/summary/route";
import { POST as createWeddingHandler } from "../../src/app/api/wedding/route";

vi.mock("server-only", () => ({}));
vi.mock("../../src/server/env", () => ({
  getServerEnv: () => ({
    MONGODB_URI: replica.getUri("wedding_expense_reporting_test"),
    APP_URL: "http://localhost:3000",
    TOKEN_HMAC_SECRET: "expense-reporting-test-secret-at-least-32-chars",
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

async function setupWedding(prefix: string) {
  const signupRes = await signupHandler(
    makeJson("/api/auth/signup", "POST", {
      name: "Meera Kapoor",
      email: `${prefix}@example.com`,
      password: "StrongPassword123",
    }),
  );
  const cookie = signupRes.headers.get("set-cookie")!.split(";", 1)[0]!;
  await createWeddingHandler(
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
  const event = (
    await (
      await createEventHandler(
        makeJson(
          "/api/events",
          "POST",
          { name: "Sangeet", type: "SANGEET", startsAt: "2027-02-13T13:30:00.000Z" },
          cookie,
        ),
      )
    ).json()
  ).data;
  return { cookie, event };
}

describe("expense summary reporting and dashboard totals", () => {
  test("reconciles totals and category breakdown after creates, edits, deletions, and filters across two weddings", async () => {
    const wedA = await setupWedding("rep-a");
    const wedB = await setupWedding("rep-b");

    // Unauthenticated rejected
    expect((await expenseSummaryHandler(makeJson("/api/expenses/summary", "GET"))).status).toBe(
      401,
    );

    const venue = (
      await (
        await createExpenseHandler(
          makeJson(
            "/api/expenses",
            "POST",
            {
              title: "Palace deposit",
              amountPaise: 60_000_000, // ₹6,00,000
              expenseDate: "2026-09-01",
              category: "VENUE",
            },
            wedA.cookie,
          ),
        )
      ).json()
    ).data;
    const catering1 = (
      await (
        await createExpenseHandler(
          makeJson(
            "/api/expenses",
            "POST",
            {
              title: "Catering advance",
              amountPaise: 30_000_050, // ₹3,00,000.50
              expenseDate: "2026-10-05",
              category: "CATERING",
              eventId: wedA.event.id,
            },
            wedA.cookie,
          ),
        )
      ).json()
    ).data;
    const decor = (
      await (
        await createExpenseHandler(
          makeJson(
            "/api/expenses",
            "POST",
            {
              title: "Florals",
              amountPaise: 12_000_025, // ₹1,20,000.25
              expenseDate: "2026-10-20",
              category: "DECORATION",
              eventId: wedA.event.id,
            },
            wedA.cookie,
          ),
        )
      ).json()
    ).data;

    // Wedding B expense must never bleed into Wedding A
    await createExpenseHandler(
      makeJson(
        "/api/expenses",
        "POST",
        {
          title: "Foreign venue",
          amountPaise: 99_999_900,
          expenseDate: "2026-10-10",
          category: "VENUE",
        },
        wedB.cookie,
      ),
    );

    const summaryRes = await expenseSummaryHandler(
      makeJson("/api/expenses/summary", "GET", undefined, wedA.cookie),
    );
    expect(summaryRes.status).toBe(200);
    expect(summaryRes.headers.get("cache-control")).toBe("no-store");
    expect((await summaryRes.json()).data).toEqual({
      totalExpensePaise: 102_000_075,
      currency: "INR",
      byCategory: [
        { category: "VENUE", amountPaise: 60_000_000 },
        { category: "CATERING", amountPaise: 30_000_050 },
        { category: "DECORATION", amountPaise: 12_000_025 },
      ],
    });

    const dashA = (
      await (await dashboardHandler(makeJson("/api/dashboard", "GET", undefined, wedA.cookie))).json()
    ).data;
    expect(dashA.summary.totalExpensePaise).toBe(102_000_075);

    // Filtered summary by eventId & date range
    const filteredA = (
      await (
        await expenseSummaryHandler(
          makeJson(
            `/api/expenses/summary?eventId=${wedA.event.id}&from=2026-10-01&to=2026-10-31`,
            "GET",
            undefined,
            wedA.cookie,
          ),
        )
      ).json()
    ).data;
    expect(filteredA).toEqual({
      totalExpensePaise: 42_000_075,
      currency: "INR",
      byCategory: [
        { category: "CATERING", amountPaise: 30_000_050 },
        { category: "DECORATION", amountPaise: 12_000_025 },
      ],
    });

    // Inverted date range rejected
    expect(
      (
        await expenseSummaryHandler(
          makeJson(
            "/api/expenses/summary?from=2026-11-01&to=2026-10-01",
            "GET",
            undefined,
            wedA.cookie,
          ),
        )
      ).status,
    ).toBe(400);

    // Edit catering amount & recategorize decor -> delete venue -> totals reconcile
    await patchExpenseHandler(
      makeJson(`/api/expenses/${catering1.id}`, "PATCH", { amountPaise: 42_000_000 }, wedA.cookie),
      { params: Promise.resolve({ expenseId: catering1.id }) },
    );
    await patchExpenseHandler(
      makeJson(`/api/expenses/${decor.id}`, "PATCH", { category: "CATERING" }, wedA.cookie),
      { params: Promise.resolve({ expenseId: decor.id }) },
    );
    await deleteExpenseHandler(
      makeJson(`/api/expenses/${venue.id}`, "DELETE", undefined, wedA.cookie),
      { params: Promise.resolve({ expenseId: venue.id }) },
    );

    const afterChanges = (
      await (
        await expenseSummaryHandler(
          makeJson("/api/expenses/summary", "GET", undefined, wedA.cookie),
        )
      ).json()
    ).data;
    expect(afterChanges).toEqual({
      totalExpensePaise: 54_000_025,
      currency: "INR",
      byCategory: [{ category: "CATERING", amountPaise: 54_000_025 }],
    });

    const dashAfter = (
      await (await dashboardHandler(makeJson("/api/dashboard", "GET", undefined, wedA.cookie))).json()
    ).data;
    expect(dashAfter.summary.totalExpensePaise).toBe(54_000_025);

    const summaryB = (
      await (
        await expenseSummaryHandler(
          makeJson("/api/expenses/summary", "GET", undefined, wedB.cookie),
        )
      ).json()
    ).data;
    expect(summaryB.totalExpensePaise).toBe(99_999_900);
  }, 25_000);
});
