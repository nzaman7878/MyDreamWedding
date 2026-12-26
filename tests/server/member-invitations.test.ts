// @vitest-environment node
import { existsSync } from "node:fs";
import mongoose, { Types } from "mongoose";
import { MongoMemoryReplSet } from "mongodb-memory-server-core";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import { POST as signupHandler } from "../../src/app/api/auth/signup/route";
import { DELETE as revokeHandler } from "../../src/app/api/members/invitations/[invitationId]/route";
import {
  GET as listInvitesHandler,
  POST as createInviteHandler,
} from "../../src/app/api/members/invitations/route";
import { GET as publicPreviewHandler } from "../../src/app/api/public/member-invitations/[token]/route";
import { POST as createWeddingHandler } from "../../src/app/api/wedding/route";
import { getWeddingMemberInvitationModel } from "../../src/modules/members/models";
import { getWeddingMembershipModel } from "../../src/modules/wedding/models";

vi.mock("server-only", () => ({}));
vi.mock("../../src/server/env", () => ({
  getServerEnv: () => ({
    MONGODB_URI: replica.getUri("wedding_member_invitations_test"),
    APP_URL: "http://localhost:3000",
    TOKEN_HMAC_SECRET: "member-invite-test-hmac-secret-at-least-32-chars",
    RESEND_API_KEY: "re_member_invite_secret_key",
    EMAIL_FROM: "noreply@mydreamwedding.com",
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

afterEach(() => {
  vi.restoreAllMocks();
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
  return { userId: json.data.user.id as string, cookie, email };
}

async function setupWeddingWithAdminAndManager() {
  const admin = await signup("admin@example.com", "Meera Kapoor");
  const manager = await signup("manager@example.com", "Rohan Kapoor");
  const wedRes = await createWeddingHandler(
    makeJson(
      "/api/wedding",
      "POST",
      {
        brideName: "Meera",
        groomName: "Aarav",
        title: "Aarav & Meera",
        weddingDate: "2027-02-14",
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
  return { admin, manager, wedding };
}

function extractToken(fetchBody: string): string {
  const parsed = JSON.parse(fetchBody) as { text: string };
  const match = /token=([A-Za-z0-9_-]+)/.exec(parsed.text);
  expect(match?.[1]).toBeTruthy();
  return decodeURIComponent(match![1]!);
}

describe("member invitations lifecycle", () => {
  test("denies Manager access to list, create, and revoke member invitations", async () => {
    const { manager } = await setupWeddingWithAdminAndManager();

    expect(
      (await listInvitesHandler(makeJson("/api/members/invitations", "GET", undefined, manager.cookie)))
        .status,
    ).toBe(403);
    expect(
      (
        await createInviteHandler(
          makeJson(
            "/api/members/invitations",
            "POST",
            { email: "guest@example.com", role: "MANAGER" },
            manager.cookie,
          ),
        )
      ).status,
    ).toBe(403);
    expect(
      (
        await revokeHandler(
          makeJson(
            `/api/members/invitations/${new Types.ObjectId().toString()}`,
            "DELETE",
            undefined,
            manager.cookie,
          ),
          { params: Promise.resolve({ invitationId: new Types.ObjectId().toString() }) },
        )
      ).status,
    ).toBe(403);
  }, 20_000);

  test("creates invite with hashed token, blocks duplicates & members, previews publicly, and revokes cleanly", async () => {
    const logSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockImplementation(() =>
        Promise.resolve(new Response(JSON.stringify({ id: "em_inv_1" }), { status: 200 })),
      );

    await getWeddingMemberInvitationModel().init();
    const { admin, manager } = await setupWeddingWithAdminAndManager();

    // Existing member cannot be invited again.
    const existingMemberRes = await createInviteHandler(
      makeJson(
        "/api/members/invitations",
        "POST",
        { email: manager.email, role: "ADMIN" },
        admin.cookie,
      ),
    );
    expect(existingMemberRes.status).toBe(409);

    // Valid invitation.
    const createRes = await createInviteHandler(
      makeJson(
        "/api/members/invitations",
        "POST",
        { email: "Sister@example.com", role: "MANAGER" },
        admin.cookie,
      ),
    );
    expect(createRes.status).toBe(201);
    expect(createRes.headers.get("cache-control")).toBe("no-store");
    const created = (await createRes.json()).data;
    expect(created).not.toHaveProperty("tokenHash");
    expect(created).toMatchObject({
      email: "Sister@example.com",
      role: "MANAGER",
      status: "PENDING",
      isExpired: false,
    });

    const rawToken = extractToken(String(fetchMock.mock.calls[0]?.[1]?.body));
    const stored = await getWeddingMemberInvitationModel()
      .findById(created.id)
      .select("+tokenHash")
      .lean();
    expect(stored?.tokenHash).toMatch(/^[a-f0-9]{64}$/);
    expect(stored?.tokenHash).not.toBe(rawToken);

    // Active duplicate blocked (case-insensitive).
    const dupRes = await createInviteHandler(
      makeJson(
        "/api/members/invitations",
        "POST",
        { email: "sister@EXAMPLE.com", role: "ADMIN" },
        admin.cookie,
      ),
    );
    expect(dupRes.status).toBe(409);

    // List returns pending invitation without tokenHash.
    const listRes = await listInvitesHandler(
      makeJson("/api/members/invitations", "GET", undefined, admin.cookie),
    );
    const listJson = await listRes.json();
    expect(listJson.data).toHaveLength(1);
    expect(listJson.data[0]).not.toHaveProperty("tokenHash");

    // Public preview returns minimal projection with privacy headers.
    const previewRes = await publicPreviewHandler(
      new Request(`${ORIGIN}/api/public/member-invitations/${rawToken}`),
      { params: Promise.resolve({ token: rawToken }) },
    );
    expect(previewRes.status).toBe(200);
    expect(previewRes.headers.get("cache-control")).toBe("no-store");
    expect(previewRes.headers.get("referrer-policy")).toBe("no-referrer");
    expect(previewRes.headers.get("x-robots-tag")).toBe("noindex, nofollow");
    const previewJson = await previewRes.json();
    expect(previewJson.data).toMatchObject({
      email: "Sister@example.com",
      role: "MANAGER",
      wedding: {
        brideName: "Meera",
        groomName: "Aarav",
        weddingDate: "2027-02-14",
      },
      requiresLogin: false,
    });
    expect(previewJson.data).not.toHaveProperty("id");
    expect(previewJson.data).not.toHaveProperty("weddingId");
    expect(previewJson.data).not.toHaveProperty("tokenHash");

    // Foreign wedding admin cannot revoke another wedding's invitation.
    const foreignAdmin = await signup("other-admin@example.com", "Other Admin");
    await createWeddingHandler(
      makeJson(
        "/api/wedding",
        "POST",
        { brideName: "Diya", groomName: "Kabir", weddingDate: "2027-05-01", location: { city: "Goa" } },
        foreignAdmin.cookie,
      ),
    );
    const foreignRevoke = await revokeHandler(
      makeJson(`/api/members/invitations/${created.id}`, "DELETE", undefined, foreignAdmin.cookie),
      { params: Promise.resolve({ invitationId: created.id }) },
    );
    expect(foreignRevoke.status).toBe(404);

    // Real admin revokes invitation -> preview fails with INVALID_TOKEN.
    const revokeRes = await revokeHandler(
      makeJson(`/api/members/invitations/${created.id}`, "DELETE", undefined, admin.cookie),
      { params: Promise.resolve({ invitationId: created.id }) },
    );
    expect(revokeRes.status).toBe(200);
    expect(await revokeRes.json()).toEqual({ success: true });

    const afterRevoke = await publicPreviewHandler(
      new Request(`${ORIGIN}/api/public/member-invitations/${rawToken}`),
      { params: Promise.resolve({ token: rawToken }) },
    );
    expect(afterRevoke.status).toBe(400);
    expect((await afterRevoke.json()).error.code).toBe("INVALID_TOKEN");

    // Logs must never contain the raw token or Resend key.
    expect(JSON.stringify(logSpy.mock.calls)).not.toContain(rawToken);
    expect(JSON.stringify(logSpy.mock.calls)).not.toContain("re_member_invite_secret_key");
  }, 20_000);

  test("rejects expired preview tokens and cleans up dangling invite on provider failure", async () => {
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(new Response(JSON.stringify({ id: "em_exp" }), { status: 200 }))
      .mockResolvedValueOnce(new Response("Resend down", { status: 500 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ id: "em_new" }), { status: 200 }));
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    const { admin } = await setupWeddingWithAdminAndManager();
    const res1 = await createInviteHandler(
      makeJson(
        "/api/members/invitations",
        "POST",
        { email: "brother@example.com", role: "MANAGER" },
        admin.cookie,
      ),
    );
    const created1 = (await res1.json()).data;
    const expiredToken = extractToken(String(fetchMock.mock.calls[0]?.[1]?.body));

    await getWeddingMemberInvitationModel().updateOne(
      { _id: created1.id },
      { $set: { expiresAt: new Date(Date.now() - 1_000) } },
    );

    const expiredPreview = await publicPreviewHandler(
      new Request(`${ORIGIN}/api/public/member-invitations/${expiredToken}`),
      { params: Promise.resolve({ token: expiredToken }) },
    );
    expect(expiredPreview.status).toBe(400);
    expect((await expiredPreview.json()).error.code).toBe("TOKEN_EXPIRED");

    // Re-inviting after expiry revokes the stale row, then fails cleanly if Resend errors (deleting dangling row).
    const failedRes = await createInviteHandler(
      makeJson(
        "/api/members/invitations",
        "POST",
        { email: "brother@example.com", role: "ADMIN" },
        admin.cookie,
      ),
    );
    expect(failedRes.status).toBe(503);
    expect(await getWeddingMemberInvitationModel().countDocuments({ status: "PENDING" })).toBe(0);
    expect(JSON.stringify(errorSpy.mock.calls)).not.toContain("re_member_invite_secret_key");

    // Retrying after outage succeeds cleanly.
    const retryRes = await createInviteHandler(
      makeJson(
        "/api/members/invitations",
        "POST",
        { email: "brother@example.com", role: "ADMIN" },
        admin.cookie,
      ),
    );
    expect(retryRes.status).toBe(201);
  }, 20_000);
});
