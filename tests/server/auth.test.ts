// @vitest-environment node
import { existsSync } from "node:fs";
import mongoose from "mongoose";
import { MongoMemoryReplSet } from "mongodb-memory-server-core";
import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import { GET as meHandler } from "../../src/app/api/auth/me/route";
import { POST as loginHandler } from "../../src/app/api/auth/login/route";
import { POST as logoutHandler } from "../../src/app/api/auth/logout/route";
import { POST as signupHandler } from "../../src/app/api/auth/signup/route";
import {
  SESSION_COOKIE_NAME,
  buildClearSessionCookie,
  buildSessionCookie,
  parseCookieHeader,
} from "../../src/modules/auth/cookies";
import { getSessionModel, getUserModel } from "../../src/modules/auth/models";
import { getSessionContext } from "../../src/modules/auth/service";

vi.mock("server-only", () => ({}));
vi.mock("../../src/server/env", () => ({
  getServerEnv: () => ({
    MONGODB_URI: replica.getUri("wedding_auth_test"),
    APP_URL: "http://localhost:3000",
    TOKEN_HMAC_SECRET: "auth-test-hmac-secret-at-least-32-characters",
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
      db.collection("rate_limit_counters").deleteMany({}),
    ]);
  }
});

function makeAuthRequest(path: string, body: unknown, cookie?: string, origin = ORIGIN) {
  const headers = new Headers({
    "content-type": "application/json",
    origin,
  });
  if (cookie) {
    headers.set("cookie", cookie);
  }
  return new Request(`${ORIGIN}${path}`, {
    method: "POST",
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

function extractSessionPair(setCookie: string | null): string {
  expect(setCookie).toBeTruthy();
  return setCookie!.split(";", 1)[0]!;
}

describe("cookie attributes", () => {
  test("sets HttpOnly, Secure (in production), SameSite=Lax, Path=/ and clears cleanly", () => {
    const expires = new Date(Date.now() + 60_000);
    const cookie = buildSessionCookie("rawTokenValue", expires, true);
    expect(cookie).toContain(`${SESSION_COOKIE_NAME}=rawTokenValue`);
    expect(cookie).toContain("Path=/");
    expect(cookie).toContain("HttpOnly");
    expect(cookie).toContain("Secure");
    expect(cookie).toContain("SameSite=Lax");
    expect(cookie).toContain("Max-Age=");

    const cleared = buildClearSessionCookie(true);
    expect(cleared).toContain(`${SESSION_COOKIE_NAME}=`);
    expect(cleared).toContain("Max-Age=0");
    expect(cleared).toContain("HttpOnly");
    expect(cleared).toContain("Secure");
    expect(cleared).toContain("SameSite=Lax");
  });
});

describe("signup, login, current user, expiry, and logout lifecycle", () => {
  test("creates account, hashes password & token, sets cookie, and returns /api/auth/me", async () => {
    const res = await signupHandler(
      makeAuthRequest("/api/auth/signup", {
        name: "Aarav Verma",
        email: "Aarav.Verma@example.com",
        password: "StrongPassword123",
      }),
    );

    expect(res.status).toBe(201);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const setCookie = res.headers.get("set-cookie");
    expect(setCookie).toContain(`${SESSION_COOKIE_NAME}=`);
    expect(setCookie).toContain("HttpOnly");
    expect(setCookie).toContain("SameSite=Lax");
    expect(setCookie).toContain("Path=/");

    const signupJson = await res.json();
    expect(signupJson).toMatchObject({
      data: {
        user: {
          name: "Aarav Verma",
          email: "Aarav.Verma@example.com",
        },
        hasWedding: false,
      },
    });
    expect(signupJson.data.user).not.toHaveProperty("passwordHash");

    // Ensure MongoDB stores hashed password and hashed session token only.
    const cookiePair = extractSessionPair(setCookie);
    const rawToken = parseCookieHeader(cookiePair, SESSION_COOKIE_NAME)!;
    const storedUser = await getUserModel().findOne({ emailNormalized: "aarav.verma@example.com" }).lean();
    expect(storedUser).not.toHaveProperty("passwordHash");

    const storedSession = await getSessionModel().findOne({ userId: storedUser!._id }).lean();
    expect(storedSession?.tokenHash).toMatch(/^[a-f0-9]{64}$/);
    expect(storedSession?.tokenHash).not.toBe(rawToken);

    await Promise.all([getUserModel().init(), getSessionModel().init()]);
    const indexes = await mongoose.connection.db!.collection("sessions").indexes();
    expect(indexes.find((idx) => idx.key?.expiresAt === 1)?.expireAfterSeconds).toBe(0);

    const meRes = await meHandler(
      new Request(`${ORIGIN}/api/auth/me`, { headers: { cookie: cookiePair } }),
    );
    expect(meRes.status).toBe(200);
    expect(meRes.headers.get("cache-control")).toBe("no-store");
    expect(await meRes.json()).toEqual({
      data: {
        user: signupJson.data.user,
        membership: null,
        wedding: null,
      },
    });
  }, 20_000);

  test("rejects duplicate normalized emails including concurrent signup races", async () => {
    const first = await signupHandler(
      makeAuthRequest("/api/auth/signup", {
        name: "Meera Kapoor",
        email: "Meera@example.com",
        password: "Password123",
      }),
    );
    expect(first.status).toBe(201);

    const duplicate = await signupHandler(
      makeAuthRequest("/api/auth/signup", {
        name: "Meera Duplicate",
        email: "  meera@EXAMPLE.com  ",
        password: "AnotherPassword123",
      }),
    );
    expect(duplicate.status).toBe(409);
    expect(await duplicate.json()).toMatchObject({
      error: { code: "EMAIL_ALREADY_EXISTS" },
    });

    const races = await Promise.all([
      signupHandler(
        makeAuthRequest("/api/auth/signup", {
          name: "Race One",
          email: "race@example.com",
          password: "Password123",
        }),
      ),
      signupHandler(
        makeAuthRequest("/api/auth/signup", {
          name: "Race Two",
          email: "RACE@example.com",
          password: "Password456",
        }),
      ),
    ]);
    const statuses = races.map((r) => r.status).sort((a, b) => a - b);
    expect(statuses).toEqual([201, 409]);
  }, 20_000);

  test("returns generic 401 for wrong password and unknown email", async () => {
    await signupHandler(
      makeAuthRequest("/api/auth/signup", {
        name: "Aarav Verma",
        email: "aarav@example.com",
        password: "CorrectPassword123",
      }),
    );

    const wrongPassword = await loginHandler(
      makeAuthRequest("/api/auth/login", {
        email: "aarav@example.com",
        password: "WrongPassword123",
      }),
    );
    const unknownEmail = await loginHandler(
      makeAuthRequest("/api/auth/login", {
        email: "nobody@example.com",
        password: "WrongPassword123",
      }),
    );

    expect(wrongPassword.status).toBe(401);
    expect(unknownEmail.status).toBe(401);
    expect(await wrongPassword.json()).toEqual({
      error: { code: "UNAUTHENTICATED", message: "Invalid email or password." },
    });
    expect(await unknownEmail.json()).toEqual({
      error: { code: "UNAUTHENTICATED", message: "Invalid email or password." },
    });
  }, 20_000);

  test("invalidates session on logout and rejects replay", async () => {
    const signupRes = await signupHandler(
      makeAuthRequest("/api/auth/signup", {
        name: "Aarav Verma",
        email: "logout@example.com",
        password: "StrongPassword123",
      }),
    );
    const cookiePair = extractSessionPair(signupRes.headers.get("set-cookie"));

    const logoutRes = await logoutHandler(
      makeAuthRequest("/api/auth/logout", undefined, cookiePair),
    );
    expect(logoutRes.status).toBe(200);
    expect(logoutRes.headers.get("cache-control")).toBe("no-store");
    expect(logoutRes.headers.get("set-cookie")).toContain("Max-Age=0");
    expect(await logoutRes.json()).toEqual({ success: true });

    const replayMe = await meHandler(
      new Request(`${ORIGIN}/api/auth/me`, { headers: { cookie: cookiePair } }),
    );
    expect(replayMe.status).toBe(401);

    const replayLogout = await logoutHandler(
      makeAuthRequest("/api/auth/logout", undefined, cookiePair),
    );
    expect(replayLogout.status).toBe(401);
    expect(replayLogout.headers.get("set-cookie")).toContain("Max-Age=0");
  }, 20_000);

  test("rejects and deletes expired sessions immediately before TTL cleanup", async () => {
    const signupRes = await signupHandler(
      makeAuthRequest("/api/auth/signup", {
        name: "Expiry User",
        email: "expiry@example.com",
        password: "StrongPassword123",
      }),
    );
    const rawToken = parseCookieHeader(
      extractSessionPair(signupRes.headers.get("set-cookie")),
      SESSION_COOKIE_NAME,
    )!;

    const expiredAt = new Date(Date.now() - 1_000);
    await getSessionModel().updateMany({}, { $set: { expiresAt: expiredAt } });

    expect(await getSessionContext(rawToken)).toBeNull();
    expect(await getSessionModel().countDocuments({})).toBe(0);
  }, 20_000);

  test("blocks cross-origin auth mutations", async () => {
    const res = await loginHandler(
      makeAuthRequest(
        "/api/auth/login",
        { email: "aarav@example.com", password: "Password123" },
        undefined,
        "https://evil.example",
      ),
    );
    expect(res.status).toBe(403);
    expect(await res.json()).toMatchObject({
      error: { code: "FORBIDDEN" },
    });
  });
});
