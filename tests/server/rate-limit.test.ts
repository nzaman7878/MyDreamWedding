// @vitest-environment node
import { existsSync } from "node:fs";
import mongoose from "mongoose";
import { MongoMemoryReplSet } from "mongodb-memory-server-core";
import { afterAll, beforeAll, beforeEach, expect, test, vi } from "vitest";
import { isApiError } from "../../src/server/http/errors";
import { checkRateLimit, enforceRateLimit } from "../../src/server/security/rate-limit";

vi.mock("server-only", () => ({}));
vi.mock("../../src/server/env", () => ({
  getServerEnv: () => ({
    MONGODB_URI: replica.getUri("wedding_rate_limit_test"),
    TOKEN_HMAC_SECRET: "rate-limit-test-secret-at-least-32-chars-long",
  }),
}));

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
    await mongoose.connection.db?.collection("rate_limit_counters").deleteMany({});
  }
});

test("handles concurrent counter races atomically and enforces exact limit", async () => {
  const fixedNow = new Date("2027-02-14T10:00:00.000Z");
  const limit = 10;
  const totalRequests = 25;

  const results = await Promise.all(
    Array.from({ length: totalRequests }, () =>
      checkRateLimit({
        scope: "public:rsvp:token",
        key: "rawGuestInvitationTokenValue",
        limit,
        windowMs: 60_000,
        now: fixedNow,
      }),
    ),
  );

  const allowed = results.filter((entry) => entry.allowed);
  const blocked = results.filter((entry) => !entry.allowed);

  expect(allowed).toHaveLength(limit);
  expect(blocked).toHaveLength(totalRequests - limit);
  expect(blocked.every((entry) => entry.remaining === 0 && entry.retryAfterSeconds === 60)).toBe(
    true,
  );

  const docs = await mongoose.connection
    .db!.collection<{ _id: string; count: number; expiresAt: Date }>("rate_limit_counters")
    .find({})
    .toArray();
  expect(docs).toHaveLength(1);
  expect(docs[0]?.count).toBe(totalRequests);
  // Raw key must never be stored in MongoDB.
  expect(docs[0]?._id).not.toContain("rawGuestInvitationTokenValue");
}, 20_000);

test("resets quota cleanly in the next window and registers a TTL index on expiresAt", async () => {
  const windowStart = new Date("2027-02-14T10:00:00.000Z");
  const nextWindow = new Date("2027-02-14T10:01:00.000Z");

  const first = await checkRateLimit({
    scope: "auth:login",
    key: "aarav@example.com",
    limit: 2,
    windowMs: 60_000,
    now: windowStart,
  });
  const second = await checkRateLimit({
    scope: "auth:login",
    key: "aarav@example.com",
    limit: 2,
    windowMs: 60_000,
    now: windowStart,
  });
  const third = await checkRateLimit({
    scope: "auth:login",
    key: "aarav@example.com",
    limit: 2,
    windowMs: 60_000,
    now: windowStart,
  });

  expect(first).toMatchObject({ allowed: true, remaining: 1 });
  expect(second).toMatchObject({ allowed: true, remaining: 0 });
  expect(third).toMatchObject({ allowed: false, remaining: 0, retryAfterSeconds: 60 });

  const afterExpiry = await checkRateLimit({
    scope: "auth:login",
    key: "aarav@example.com",
    limit: 2,
    windowMs: 60_000,
    now: nextWindow,
  });
  expect(afterExpiry).toMatchObject({ allowed: true, remaining: 1 });

  const model = mongoose.models.RateLimitCounter;
  await model?.init();
  const indexes = await mongoose.connection.db!.collection("rate_limit_counters").indexes();
  const ttlIndex = indexes.find((idx) => idx.key?.expiresAt === 1);
  expect(ttlIndex?.expireAfterSeconds).toBe(0);
}, 20_000);

test("enforceRateLimit throws 429 RATE_LIMITED with Retry-After header", async () => {
  const now = new Date("2027-02-14T10:00:15.000Z");
  await enforceRateLimit({
    scope: "auth:forgot",
    key: "127.0.0.1",
    limit: 1,
    windowMs: 60_000,
    now,
  });

  let caught: unknown;
  try {
    await enforceRateLimit(
      {
        scope: "auth:forgot",
        key: "127.0.0.1",
        limit: 1,
        windowMs: 60_000,
        now,
      },
      "Too many reset attempts",
    );
  } catch (err) {
    caught = err;
  }

  expect(isApiError(caught)).toBe(true);
  if (isApiError(caught)) {
    expect(caught.status).toBe(429);
    expect(caught.code).toBe("RATE_LIMITED");
    expect(caught.message).toBe("Too many reset attempts");
    expect(caught.headers).toEqual({ "Retry-After": "45" });
  }
}, 20_000);
