// @vitest-environment node
import { existsSync } from "node:fs";
import mongoose, { Types } from "mongoose";
import { MongoMemoryReplSet } from "mongodb-memory-server-core";
import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import { POST as signupHandler } from "../../src/app/api/auth/signup/route";
import { DELETE as archiveEventHandler } from "../../src/app/api/events/[eventId]/route";
import { POST as createEventHandler } from "../../src/app/api/events/route";
import { DELETE as deleteMemberHandler } from "../../src/app/api/members/[membershipId]/route";
import {
  DELETE as deleteTaskHandler,
  GET as getTaskHandler,
  PATCH as patchTaskHandler,
} from "../../src/app/api/tasks/[taskId]/route";
import {
  GET as listTasksHandler,
  POST as createTaskHandler,
} from "../../src/app/api/tasks/route";
import { POST as createWeddingHandler } from "../../src/app/api/wedding/route";
import { getWeddingMembershipModel } from "../../src/modules/wedding/models";

vi.mock("server-only", () => ({}));
vi.mock("../../src/server/env", () => ({
  getServerEnv: () => ({
    MONGODB_URI: replica.getUri("wedding_tasks_test"),
    APP_URL: "http://localhost:3000",
    TOKEN_HMAC_SECRET: "tasks-test-hmac-secret-at-least-32-chars",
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
  const evRes = await createEventHandler(
    makeJson(
      "/api/events",
      "POST",
      { name: "Mehendi", type: "MEHENDI", startsAt: "2027-02-12T08:30:00.000Z" },
      admin.cookie,
    ),
  );
  const event = (await evRes.json()).data;

  return {
    wedding,
    event,
    admin: { ...admin, membershipId: adminMembership!._id.toString() },
    manager: { ...manager, membershipId: managerMembership._id.toString() },
  };
}

describe("wedding tasks management", () => {
  test("rejects foreign assignee/event references and forged fields", async () => {
    const wedA = await setupWeddingWithMember("a");
    const wedB = await setupWeddingWithMember("b");

    expect(
      (
        await createTaskHandler(
          makeJson(
            "/api/tasks",
            "POST",
            { title: "Foreign member", assignedMembershipId: wedB.manager.membershipId },
            wedA.admin.cookie,
          ),
        )
      ).status,
    ).toBe(400);

    expect(
      (
        await createTaskHandler(
          makeJson(
            "/api/tasks",
            "POST",
            { title: "Foreign event", eventId: wedB.event.id },
            wedA.admin.cookie,
          ),
        )
      ).status,
    ).toBe(400);

    expect(
      (
        await createTaskHandler(
          makeJson(
            "/api/tasks",
            "POST",
            { title: "Forged tenant", weddingId: wedB.wedding.id },
            wedA.admin.cookie,
          ),
        )
      ).status,
    ).toBe(400);

    expect(
      (
        await createTaskHandler(
          makeJson(
            "/api/tasks",
            "POST",
            { title: "Forged completedAt", completedAt: "2027-01-01T00:00:00.000Z" },
            wedA.admin.cookie,
          ),
        )
      ).status,
    ).toBe(400);
  }, 20_000);

  test("handles removed assignees as 'Former member' and retains/clears archived event references", async () => {
    const { admin, manager, event } = await setupWeddingWithMember("hist");

    // Create task linked to manager & active event
    const createdRes = await createTaskHandler(
      makeJson(
        "/api/tasks",
        "POST",
        {
          title: "Book Mehendi artists",
          assignedMembershipId: manager.membershipId,
          eventId: event.id,
          priority: "HIGH",
        },
        admin.cookie,
      ),
    );
    expect(createdRes.status).toBe(201);
    const task = (await createdRes.json()).data;
    expect(task.assignee).toEqual({
      membershipId: manager.membershipId,
      name: "Rohan Kapoor",
      role: "MANAGER",
      isFormerMember: false,
    });
    expect(task.assignee).not.toHaveProperty("email");

    // Remove the assigned member and archive the event
    expect(
      (
        await deleteMemberHandler(
          makeJson(`/api/members/${manager.membershipId}`, "DELETE", undefined, admin.cookie),
          { params: Promise.resolve({ membershipId: manager.membershipId }) },
        )
      ).status,
    ).toBe(200);
    expect(
      (
        await archiveEventHandler(
          makeJson(`/api/events/${event.id}`, "DELETE", undefined, admin.cookie),
          { params: Promise.resolve({ eventId: event.id }) },
        )
      ).status,
    ).toBe(200);

    // New task referencing removed member or archived event MUST be rejected
    expect(
      (
        await createTaskHandler(
          makeJson(
            "/api/tasks",
            "POST",
            { title: "Bad assignee", assignedMembershipId: manager.membershipId },
            admin.cookie,
          ),
        )
      ).status,
    ).toBe(400);
    expect(
      (
        await createTaskHandler(
          makeJson("/api/tasks", "POST", { title: "Bad event", eventId: event.id }, admin.cookie),
        )
      ).status,
    ).toBe(400);

    // Existing task shows "Former member" and archived event
    const getRes = await getTaskHandler(
      makeJson(`/api/tasks/${task.id}`, "GET", undefined, admin.cookie),
      { params: Promise.resolve({ taskId: task.id }) },
    );
    const hydrated = (await getRes.json()).data;
    expect(hydrated.assignee).toEqual({
      membershipId: manager.membershipId,
      name: "Former member",
      role: null,
      isFormerMember: true,
    });
    expect(hydrated.event.archivedAt).toBeTruthy();

    // Editing while retaining existing historical links succeeds
    const retainRes = await patchTaskHandler(
      makeJson(
        `/api/tasks/${task.id}`,
        "PATCH",
        {
          title: "Book Mehendi artists (confirmed)",
          assignedMembershipId: manager.membershipId,
          eventId: event.id,
        },
        admin.cookie,
      ),
      { params: Promise.resolve({ taskId: task.id }) },
    );
    expect(retainRes.status).toBe(200);

    // Clearing historical links succeeds
    const clearRes = await patchTaskHandler(
      makeJson(
        `/api/tasks/${task.id}`,
        "PATCH",
        { assignedMembershipId: null, eventId: null },
        admin.cookie,
      ),
      { params: Promise.resolve({ taskId: task.id }) },
    );
    expect(clearRes.status).toBe(200);
    const cleared = (await clearRes.json()).data;
    expect(cleared.assignee).toBeNull();
    expect(cleared.event).toBeNull();
  }, 20_000);

  test("manages completedAt transitions, optimistic concurrency, filtering, and hard delete", async () => {
    const wed = await setupWeddingWithMember("status");
    const other = await setupWeddingWithMember("other");

    // Creating directly as COMPLETED sets completedAt
    const doneRes = await createTaskHandler(
      makeJson(
        "/api/tasks",
        "POST",
        { title: "Already done", status: "COMPLETED", priority: "LOW" },
        wed.admin.cookie,
      ),
    );
    const doneTask = (await doneRes.json()).data;
    expect(doneTask.completedAt).toBeTruthy();

    // Metadata edit on COMPLETED task preserves completedAt
    const editDoneRes = await patchTaskHandler(
      makeJson(
        `/api/tasks/${doneTask.id}`,
        "PATCH",
        { title: "Already done (edited)", expectedVersion: doneTask.version },
        wed.admin.cookie,
      ),
      { params: Promise.resolve({ taskId: doneTask.id }) },
    );
    const editedDone = (await editDoneRes.json()).data;
    expect(editedDone.completedAt).toBe(doneTask.completedAt);

    // Stale expectedVersion returns 409 CONFLICT
    expect(
      (
        await patchTaskHandler(
          makeJson(
            `/api/tasks/${doneTask.id}`,
            "PATCH",
            { title: "Stale", expectedVersion: doneTask.version },
            wed.admin.cookie,
          ),
          { params: Promise.resolve({ taskId: doneTask.id }) },
        )
      ).status,
    ).toBe(409);

    // Moving away from COMPLETED clears completedAt
    const reopenedRes = await patchTaskHandler(
      makeJson(
        `/api/tasks/${doneTask.id}`,
        "PATCH",
        { status: "IN_PROGRESS" },
        wed.manager.cookie,
      ),
      { params: Promise.resolve({ taskId: doneTask.id }) },
    );
    const reopened = (await reopenedRes.json()).data;
    expect(reopened.completedAt).toBeNull();

    // Moving back to COMPLETED sets completedAt again
    const completedAgainRes = await patchTaskHandler(
      makeJson(`/api/tasks/${doneTask.id}`, "PATCH", { status: "COMPLETED" }, wed.manager.cookie),
      { params: Promise.resolve({ taskId: doneTask.id }) },
    );
    expect((await completedAgainRes.json()).data.completedAt).toBeTruthy();

    // Query filters: eventId=none, assignedMembershipId=none, conflicting mine=true
    const generalList = await (
      await listTasksHandler(
        makeJson("/api/tasks?eventId=none&assignedMembershipId=none", "GET", undefined, wed.admin.cookie),
      )
    ).json();
    expect(generalList.data).toHaveLength(1);
    expect(generalList.pagination).toMatchObject({ page: 1, limit: 20, total: 1, totalPages: 1 });

    const conflictMine = await (
      await listTasksHandler(
        makeJson(
          `/api/tasks?mine=true&assignedMembershipId=${wed.admin.membershipId}`,
          "GET",
          undefined,
          wed.manager.cookie,
        ),
      )
    ).json();
    expect(conflictMine.data).toHaveLength(0);

    // Foreign wedding denied read/update/delete
    expect(
      (
        await getTaskHandler(
          makeJson(`/api/tasks/${doneTask.id}`, "GET", undefined, other.admin.cookie),
          { params: Promise.resolve({ taskId: doneTask.id }) },
        )
      ).status,
    ).toBe(404);
    expect(
      (
        await deleteTaskHandler(
          makeJson(`/api/tasks/${doneTask.id}`, "DELETE", undefined, other.admin.cookie),
          { params: Promise.resolve({ taskId: doneTask.id }) },
        )
      ).status,
    ).toBe(404);

    // Hard delete succeeds
    const delRes = await deleteTaskHandler(
      makeJson(`/api/tasks/${doneTask.id}`, "DELETE", undefined, wed.admin.cookie),
      { params: Promise.resolve({ taskId: doneTask.id }) },
    );
    expect(delRes.status).toBe(200);
    expect(await delRes.json()).toEqual({ success: true });
    expect(
      (
        await getTaskHandler(
          makeJson(`/api/tasks/${doneTask.id}`, "GET", undefined, wed.admin.cookie),
          { params: Promise.resolve({ taskId: doneTask.id }) },
        )
      ).status,
    ).toBe(404);
  }, 20_000);
});
