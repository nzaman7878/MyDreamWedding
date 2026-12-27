// @vitest-environment node
import { existsSync } from "node:fs";
import mongoose, { Types } from "mongoose";
import { MongoMemoryReplSet } from "mongodb-memory-server-core";
import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import { POST as signupHandler } from "../../src/app/api/auth/signup/route";
import { GET as dashboardHandler } from "../../src/app/api/dashboard/route";
import {
  GET as listTasksHandler,
  POST as createTaskHandler,
} from "../../src/app/api/tasks/route";
import { POST as createWeddingHandler } from "../../src/app/api/wedding/route";
import { isTaskOverdue } from "../../src/modules/tasks/overdue";
import { getWeddingMembershipModel } from "../../src/modules/wedding/models";

vi.mock("server-only", () => ({}));
vi.mock("../../src/server/env", () => ({
  getServerEnv: () => ({
    MONGODB_URI: replica.getUri("wedding_task_views_test"),
    APP_URL: "http://localhost:3000",
    TOKEN_HMAC_SECRET: "task-views-test-hmac-secret-at-least-32-chars",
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
      db.collection("tasks").deleteMany({}),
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

describe("overdue date boundary precision", () => {
  test("compares due dates in wedding timezone (Asia/Kolkata)", () => {
    // 2027-02-14 00:00 IST
    const dueIso = "2027-02-13T18:30:00.000Z";
    // 2027-02-14 23:59 IST -> still today, NOT overdue
    expect(isTaskOverdue(dueIso, "TODO", "Asia/Kolkata", new Date("2027-02-14T18:29:00.000Z"))).toBe(
      false,
    );
    // 2027-02-15 00:01 IST -> yesterday, OVERDUE
    expect(isTaskOverdue(dueIso, "TODO", "Asia/Kolkata", new Date("2027-02-14T18:31:00.000Z"))).toBe(
      true,
    );
    // Completed or undated tasks are never overdue
    expect(
      isTaskOverdue(dueIso, "COMPLETED", "Asia/Kolkata", new Date("2027-02-20T00:00:00.000Z")),
    ).toBe(false);
    expect(
      isTaskOverdue(null, "TODO", "Asia/Kolkata", new Date("2027-02-20T00:00:00.000Z")),
    ).toBe(false);
  });
});

describe("member task views and dashboard task counts", () => {
  test("separates My Tasks results between two members and aggregates dashboard counts and upcoming order", async () => {
    const memberA = await signup("member-a@example.com", "Meera Kapoor");
    const memberB = await signup("member-b@example.com", "Rohan Kapoor");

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
        memberA.cookie,
      ),
    );
    const wedding = (await wedRes.json()).data;

    const memA = await getWeddingMembershipModel().findOne({ userId: memberA.userId }).lean();
    const memB = await getWeddingMembershipModel().create({
      userId: new Types.ObjectId(memberB.userId),
      weddingId: new Types.ObjectId(wedding.id),
      role: "MANAGER",
      joinedAt: new Date(),
    });

    // Undated incomplete
    await createTaskHandler(
      makeJson(
        "/api/tasks",
        "POST",
        { title: "Undated A", assignedMembershipId: memA!._id.toString() },
        memberA.cookie,
      ),
    );
    // Later due incomplete
    await createTaskHandler(
      makeJson(
        "/api/tasks",
        "POST",
        {
          title: "Later B",
          assignedMembershipId: memB._id.toString(),
          dueDate: "2027-02-12T00:00:00.000Z",
          priority: "HIGH",
        },
        memberA.cookie,
      ),
    );
    // Earliest due incomplete
    await createTaskHandler(
      makeJson(
        "/api/tasks",
        "POST",
        {
          title: "Soonest A",
          assignedMembershipId: memA!._id.toString(),
          dueDate: "2027-02-05T00:00:00.000Z",
        },
        memberA.cookie,
      ),
    );
    // Completed task
    await createTaskHandler(
      makeJson(
        "/api/tasks",
        "POST",
        {
          title: "Done B",
          assignedMembershipId: memB._id.toString(),
          status: "COMPLETED",
        },
        memberB.cookie,
      ),
    );

    const mineA = (
      await (
        await listTasksHandler(makeJson("/api/tasks?mine=true", "GET", undefined, memberA.cookie))
      ).json()
    ).data;
    const mineB = (
      await (
        await listTasksHandler(makeJson("/api/tasks?mine=true", "GET", undefined, memberB.cookie))
      ).json()
    ).data;
    const completed = (
      await (
        await listTasksHandler(
          makeJson("/api/tasks?status=COMPLETED", "GET", undefined, memberA.cookie),
        )
      ).json()
    ).data;

    expect(mineA.map((t: { title: string }) => t.title).sort()).toEqual(["Soonest A", "Undated A"]);
    expect(mineB.map((t: { title: string }) => t.title).sort()).toEqual(["Done B", "Later B"]);
    expect(completed.map((t: { title: string }) => t.title)).toEqual(["Done B"]);

    const dash = (
      await (await dashboardHandler(makeJson("/api/dashboard", "GET", undefined, memberB.cookie))).json()
    ).data;
    expect(dash.summary.tasks).toEqual({ total: 4, completed: 1 });
    // Dated incomplete tasks ordered ascending before undated incomplete tasks; completed excluded.
    expect(dash.upcomingTasks.map((t: { title: string }) => t.title)).toEqual([
      "Soonest A",
      "Later B",
      "Undated A",
    ]);
  }, 20_000);
});
