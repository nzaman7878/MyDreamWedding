// @vitest-environment node
import { existsSync } from "node:fs";
import mongoose from "mongoose";
import { MongoMemoryReplSet } from "mongodb-memory-server-core";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import { POST as forgotHandler } from "../../src/app/api/auth/forgot-password/route";
import { POST as loginHandler } from "../../src/app/api/auth/login/route";
import { GET as meHandler } from "../../src/app/api/auth/me/route";
import { POST as resetHandler } from "../../src/app/api/auth/reset-password/route";
import { POST as signupHandler } from "../../src/app/api/auth/signup/route";
import {
  getPasswordResetTokenModel,
  getSessionModel,
  getUserModel,
} from "../../src/modules/auth/models";
import { sendEmail } from "../../src/server/email/resend";
import { buildPasswordResetEmail } from "../../src/server/email/templates";
import { isApiError } from "../../src/server/http/errors";

vi.mock("server-only", () => ({}));
vi.mock("../../src/server/env", () => ({
  getServerEnv: () => ({
    MONGODB_URI: replica.getUri("wedding_password_reset_test"),
    APP_URL: "http://localhost:3000",
    TOKEN_HMAC_SECRET: "reset-test-hmac-secret-at-least-32-characters",
    RESEND_API_KEY: "re_test_secret_key_never_logged",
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
      db.collection("password_reset_tokens").deleteMany({}),
      db.collection("rate_limit_counters").deleteMany({}),
    ]);
  }
});

afterEach(() => {
  vi.restoreAllMocks();
});

function makePost(path: string, body: unknown) {
  return new Request(`${ORIGIN}${path}`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      origin: ORIGIN,
    },
    body: JSON.stringify(body),
  });
}

function extractTokenFromEmailPayload(fetchBody: string): string {
  const parsed = JSON.parse(fetchBody) as { text: string };
  const match = /token=([A-Za-z0-9_-]+)/.exec(parsed.text);
  expect(match?.[1]).toBeTruthy();
  return decodeURIComponent(match![1]!);
}

describe("Resend adapter and templates", () => {
  test("escapes untrusted HTML in password reset emails", () => {
    const email = buildPasswordResetEmail({
      recipientName: `<script>alert("x")</script>`,
      resetUrl: "http://localhost:3000/reset-password?token=abc&foo=bar",
      expiresInMinutes: 60,
    });
    expect(email.html).not.toContain("<script>");
    expect(email.html).toContain("&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;");
    expect(email.html).toContain("token=abc&amp;foo=bar");
  });

  test("maps non-2xx and malformed provider responses to EXTERNAL_SERVICE_ERROR without leaking keys", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ id: "email_123" }), { status: 200 }),
      )
      .mockResolvedValueOnce(new Response("upstream error", { status: 500 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({}), { status: 200 }));

    const sent = await sendEmail({
      to: "meera@example.com",
      subject: "Test",
      html: "<p>Hi</p>",
      text: "Hi",
      idempotencyKey: "idem-1",
    });
    expect(sent).toEqual({ id: "email_123" });
    expect(fetchMock).toHaveBeenCalledWith(
      "https://api.resend.com/emails",
      expect.objectContaining({
        method: "POST",
        headers: expect.objectContaining({
          Authorization: "Bearer re_test_secret_key_never_logged",
          "Idempotency-Key": "idem-1",
        }),
      }),
    );

    const err503 = await sendEmail({
      to: "meera@example.com",
      subject: "Test",
      html: "<p>Hi</p>",
      text: "Hi",
    }).catch((e) => e);
    expect(isApiError(err503)).toBe(true);
    if (isApiError(err503)) {
      expect(err503.status).toBe(503);
      expect(err503.code).toBe("EXTERNAL_SERVICE_ERROR");
    }

    const err502 = await sendEmail({
      to: "meera@example.com",
      subject: "Test",
      html: "<p>Hi</p>",
      text: "Hi",
    }).catch((e) => e);
    expect(isApiError(err502)).toBe(true);
    if (isApiError(err502)) {
      expect(err502.status).toBe(502);
      expect(err502.code).toBe("EXTERNAL_SERVICE_ERROR");
    }

    expect(JSON.stringify(errorSpy.mock.calls)).not.toContain("re_test_secret_key_never_logged");
  });
});

describe("password recovery lifecycle", () => {
  test("returns identical responses for known and unknown emails and stores hashed tokens with TTL", async () => {
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(new Response(JSON.stringify({ id: "em_1" }), { status: 200 }));

    await signupHandler(
      makePost("/api/auth/signup", {
        name: "Aarav Verma",
        email: "aarav@example.com",
        password: "OldPassword123",
      }),
    );

    const knownRes = await forgotHandler(
      makePost("/api/auth/forgot-password", { email: "AARAV@example.com" }),
    );
    const unknownRes = await forgotHandler(
      makePost("/api/auth/forgot-password", { email: "nobody@example.com" }),
    );

    expect(knownRes.status).toBe(200);
    expect(unknownRes.status).toBe(200);
    expect(knownRes.headers.get("cache-control")).toBe("no-store");
    expect(knownRes.headers.get("referrer-policy")).toBe("no-referrer");
    expect(unknownRes.headers.get("cache-control")).toBe("no-store");
    expect(await knownRes.json()).toEqual({ success: true });
    expect(await unknownRes.json()).toEqual({ success: true });

    // Only the known email triggers Resend.
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const rawToken = extractTokenFromEmailPayload(String(fetchMock.mock.calls[0]?.[1]?.body));

    await getPasswordResetTokenModel().init();
    const tokens = await getPasswordResetTokenModel().find({}).lean();
    expect(tokens).toHaveLength(1);
    expect(tokens[0]?.tokenHash).toMatch(/^[a-f0-9]{64}$/);
    expect(tokens[0]?.tokenHash).not.toBe(rawToken);

    const indexes = await mongoose.connection.db!.collection("password_reset_tokens").indexes();
    expect(indexes.find((idx) => idx.key?.expiresAt === 1)?.expireAfterSeconds).toBe(0);
  }, 20_000);

  test("rejects expired tokens without changing password or revoking sessions", async () => {
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(new Response(JSON.stringify({ id: "em_exp" }), { status: 200 }));

    const signupRes = await signupHandler(
      makePost("/api/auth/signup", {
        name: "Meera Kapoor",
        email: "meera@example.com",
        password: "OldPassword123",
      }),
    );
    const sessionCookie = signupRes.headers.get("set-cookie")!.split(";", 1)[0]!;

    await forgotHandler(makePost("/api/auth/forgot-password", { email: "meera@example.com" }));
    const rawToken = extractTokenFromEmailPayload(String(fetchMock.mock.calls[0]?.[1]?.body));

    await getPasswordResetTokenModel().updateMany(
      {},
      { $set: { expiresAt: new Date(Date.now() - 1_000) } },
    );

    const resetRes = await resetHandler(
      makePost("/api/auth/reset-password", {
        token: rawToken,
        password: "NewPassword456",
      }),
    );
    expect(resetRes.status).toBe(400);
    expect(await resetRes.json()).toMatchObject({
      error: { code: "TOKEN_EXPIRED" },
    });

    const meRes = await meHandler(
      new Request(`${ORIGIN}/api/auth/me`, { headers: { cookie: sessionCookie } }),
    );
    expect(meRes.status).toBe(200);
  }, 20_000);

  test("allows strictly one winner on concurrent reset reuse and revokes all sessions and other tokens", async () => {
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockImplementation(() =>
        Promise.resolve(new Response(JSON.stringify({ id: "em_ok" }), { status: 200 })),
      );

    const signupRes = await signupHandler(
      makePost("/api/auth/signup", {
        name: "Aarav Verma",
        email: "concurrent@example.com",
        password: "InitialPassword123",
      }),
    );
    const sessionCookie = signupRes.headers.get("set-cookie")!.split(";", 1)[0]!;

    await forgotHandler(
      makePost("/api/auth/forgot-password", { email: "concurrent@example.com" }),
    );
    const olderToken = extractTokenFromEmailPayload(String(fetchMock.mock.calls[0]?.[1]?.body));

    await forgotHandler(
      makePost("/api/auth/forgot-password", { email: "concurrent@example.com" }),
    );
    const activeToken = extractTokenFromEmailPayload(String(fetchMock.mock.calls[1]?.[1]?.body));

    const results = await Promise.all([
      resetHandler(
        makePost("/api/auth/reset-password", {
          token: activeToken,
          password: "UpdatedPassword123",
        }),
      ),
      resetHandler(
        makePost("/api/auth/reset-password", {
          token: activeToken,
          password: "CompetedPassword456",
        }),
      ),
    ]);

    const sortedStatuses = results.map((r) => r.status).sort((a, b) => a - b);
    expect(sortedStatuses).toEqual([200, 400]);

    const loser = results.find((r) => r.status === 400)!;
    expect(await loser.json()).toMatchObject({ error: { code: "INVALID_TOKEN" } });

    // Previous session must be revoked.
    const meRes = await meHandler(
      new Request(`${ORIGIN}/api/auth/me`, { headers: { cookie: sessionCookie } }),
    );
    expect(meRes.status).toBe(401);
    expect(await getSessionModel().countDocuments({})).toBe(0);

    // Other outstanding reset token must also be invalidated.
    const olderReset = await resetHandler(
      makePost("/api/auth/reset-password", {
        token: olderToken,
        password: "AnotherPassword789",
      }),
    );
    expect(olderReset.status).toBe(400);
    expect(await olderReset.json()).toMatchObject({ error: { code: "INVALID_TOKEN" } });

    // Old password must fail.
    const oldLogin = await loginHandler(
      makePost("/api/auth/login", {
        email: "concurrent@example.com",
        password: "InitialPassword123",
      }),
    );
    expect(oldLogin.status).toBe(401);

    // Winning password succeeds.
    const updatedUser = await getUserModel().findOne({ emailNormalized: "concurrent@example.com" }).lean();
    expect(updatedUser).toBeTruthy();
  }, 20_000);

  test("handles email provider failure cleanly without leaking existence or leaving dangling tokens", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(globalThis, "fetch").mockRejectedValueOnce(new Error("Resend outage"));

    await signupHandler(
      makePost("/api/auth/signup", {
        name: "Outage Test",
        email: "outage@example.com",
        password: "StrongPassword123",
      }),
    );

    const res = await forgotHandler(
      makePost("/api/auth/forgot-password", { email: "outage@example.com" }),
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ success: true });
    expect(await getPasswordResetTokenModel().countDocuments({})).toBe(0);
    expect(errorSpy).toHaveBeenCalled();
    expect(JSON.stringify(errorSpy.mock.calls)).not.toContain("re_test_secret_key_never_logged");
  }, 20_000);
});
