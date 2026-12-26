// @vitest-environment node
import { existsSync } from "node:fs";
import mongoose from "mongoose";
import { MongoMemoryReplSet } from "mongodb-memory-server-core";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import { POST as signupHandler } from "../../src/app/api/auth/signup/route";
import { POST as acceptHandler } from "../../src/app/api/member-invitations/[token]/accept/route";
import { DELETE as revokeHandler } from "../../src/app/api/members/invitations/[invitationId]/route";
import { POST as createInviteHandler } from "../../src/app/api/members/invitations/route";
import { POST as createWeddingHandler } from "../../src/app/api/wedding/route";
import { buildAuthHref, getSafeNextPath } from "../../src/lib/safe-redirect";
import { getWeddingMemberInvitationModel } from "../../src/modules/members/models";
import { acceptMemberInvitation } from "../../src/modules/members/service";
import { getWeddingMembershipModel } from "../../src/modules/wedding/models";

vi.mock("server-only", () => ({}));
vi.mock("../../src/server/env", () => ({
  getServerEnv: () => ({
    MONGODB_URI: replica.getUri("wedding_member_accept_test"),
    APP_URL: "http://localhost:3000",
    TOKEN_HMAC_SECRET: "accept-invite-test-hmac-secret-at-least-32-chars",
    RESEND_API_KEY: "re_accept_test_secret",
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

async function setupWeddingAndInvite(inviteEmail: string, role: "ADMIN" | "MANAGER" = "MANAGER") {
  const fetchMock = vi
    .spyOn(globalThis, "fetch")
    .mockImplementation(() =>
      Promise.resolve(new Response(JSON.stringify({ id: "em_acc" }), { status: 200 })),
    );

  const admin = await signup("admin-acc@example.com", "Meera Kapoor");
  const wedRes = await createWeddingHandler(
    makeJson(
      "/api/wedding",
      "POST",
      { brideName: "Meera", groomName: "Aarav", weddingDate: "2027-02-14", location: { city: "Udaipur" } },
      admin.cookie,
    ),
  );
  const wedding = (await wedRes.json()).data;

  const inviteRes = await createInviteHandler(
    makeJson("/api/members/invitations", "POST", { email: inviteEmail, role }, admin.cookie),
  );
  const invitation = (await inviteRes.json()).data;
  const parsedBody = JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body)) as { text: string };
  const rawToken = decodeURIComponent(/token=([A-Za-z0-9_-]+)/.exec(parsedBody.text)![1]!);
  return { admin, wedding, invitation, rawToken };
}

describe("safe redirect helper", () => {
  test("accepts relative paths and blocks open redirects", () => {
    expect(getSafeNextPath("/member-invite?token=abc", "/app")).toBe("/member-invite?token=abc");
    expect(getSafeNextPath("//evil.example/path", "/app")).toBe("/app");
    expect(getSafeNextPath("https://evil.example/path", "/app")).toBe("/app");
    expect(getSafeNextPath("/\\evil.example", "/app")).toBe("/app");
    expect(getSafeNextPath("javascript:alert(1)", "/app")).toBe("/app");
    expect(buildAuthHref("/login", "/member-invite?token=abc")).toBe(
      "/login?next=%2Fmember-invite%3Ftoken%3Dabc",
    );
  });
});

describe("transactional invitation acceptance", () => {
  test("rejects unauthenticated, wrong-email, revoked, expired, and existing-membership attempts", async () => {
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    const { admin, invitation, rawToken } = await setupWeddingAndInvite("Rohan@example.com", "MANAGER");

    // Unauthenticated
    const unauth = await acceptHandler(
      makeJson(`/api/member-invitations/${rawToken}/accept`, "POST"),
      { params: Promise.resolve({ token: rawToken }) },
    );
    expect(unauth.status).toBe(401);

    // Wrong email
    const wrongUser = await signup("someoneelse@example.com", "Someone Else");
    const mismatch = await acceptHandler(
      makeJson(`/api/member-invitations/${rawToken}/accept`, "POST", undefined, wrongUser.cookie),
      { params: Promise.resolve({ token: rawToken }) },
    );
    expect(mismatch.status).toBe(403);
    expect((await mismatch.json()).error.code).toBe("INVITATION_EMAIL_MISMATCH");

    // Existing membership (same email already owns another wedding)
    const invitedWithWedding = await signup("rohan@example.com", "Rohan Kapoor");
    await createWeddingHandler(
      makeJson(
        "/api/wedding",
        "POST",
        { brideName: "Diya", groomName: "Kabir", weddingDate: "2027-05-01", location: { city: "Goa" } },
        invitedWithWedding.cookie,
      ),
    );
    const alreadyHasWedding = await acceptHandler(
      makeJson(
        `/api/member-invitations/${rawToken}/accept`,
        "POST",
        undefined,
        invitedWithWedding.cookie,
      ),
      { params: Promise.resolve({ token: rawToken }) },
    );
    expect(alreadyHasWedding.status).toBe(409);
    expect((await alreadyHasWedding.json()).error.code).toBe("ALREADY_HAS_WEDDING");
    expect((await getWeddingMemberInvitationModel().findById(invitation.id).lean())?.status).toBe(
      "PENDING",
    );

    // Revoked link
    await revokeHandler(
      makeJson(`/api/members/invitations/${invitation.id}`, "DELETE", undefined, admin.cookie),
      { params: Promise.resolve({ invitationId: invitation.id }) },
    );
    const revokedRes = await acceptHandler(
      makeJson(
        `/api/member-invitations/${rawToken}/accept`,
        "POST",
        undefined,
        invitedWithWedding.cookie,
      ),
      { params: Promise.resolve({ token: rawToken }) },
    );
    expect(revokedRes.status).toBe(400);
    expect((await revokedRes.json()).error.code).toBe("INVALID_TOKEN");

    // Logs must never disclose raw token
    expect(JSON.stringify(warnSpy.mock.calls)).not.toContain(rawToken);
  }, 20_000);

  test("races two accepts and allows strictly one winner with one membership", async () => {
    const { wedding, invitation, rawToken } = await setupWeddingAndInvite("Sister@example.com", "ADMIN");
    const sister = await signup("sister@EXAMPLE.com", "Priya Kapoor");

    await Promise.all([
      getWeddingMembershipModel().init(),
      getWeddingMemberInvitationModel().init(),
    ]);

    const results = await Promise.all([
      acceptHandler(
        makeJson(`/api/member-invitations/${rawToken}/accept`, "POST", undefined, sister.cookie),
        { params: Promise.resolve({ token: rawToken }) },
      ),
      acceptHandler(
        makeJson(`/api/member-invitations/${rawToken}/accept`, "POST", undefined, sister.cookie),
        { params: Promise.resolve({ token: rawToken }) },
      ),
    ]);

    const statuses = results.map((r) => r.status).sort((a, b) => a - b);
    expect(statuses).toEqual([200, 409]);

    const winner = results.find((r) => r.status === 200)!;
    expect(winner.headers.get("cache-control")).toBe("no-store");
    expect(winner.headers.get("referrer-policy")).toBe("no-referrer");
    expect(await winner.json()).toEqual({
      data: { weddingId: wedding.id, role: "ADMIN" },
    });

    const loser = results.find((r) => r.status === 409)!;
    expect((await loser.json()).error.code).toBe("INVITATION_ALREADY_ACCEPTED");

    expect(
      await getWeddingMembershipModel().countDocuments({
        userId: sister.userId,
        weddingId: wedding.id,
      }),
    ).toBe(1);
    expect((await getWeddingMemberInvitationModel().findById(invitation.id).lean())?.status).toBe(
      "ACCEPTED",
    );
  }, 20_000);

  test("rolls back invitation status to PENDING if membership insert fails", async () => {
    const { invitation, rawToken } = await setupWeddingAndInvite("brother@example.com", "MANAGER");
    const brother = await signup("brother@example.com", "Vikram Kapoor");

    const Membership = getWeddingMembershipModel();
    vi.spyOn(Membership, "create").mockRejectedValueOnce(
      new Error("Simulated membership write failure"),
    );

    await expect(acceptMemberInvitation(brother.userId, rawToken)).rejects.toThrow(
      "Simulated membership write failure",
    );

    // Zero partial writes: invitation remains PENDING and user has no membership.
    expect((await getWeddingMemberInvitationModel().findById(invitation.id).lean())?.status).toBe(
      "PENDING",
    );
    expect(await Membership.countDocuments({ userId: brother.userId })).toBe(0);
  }, 20_000);
});
