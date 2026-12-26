// @vitest-environment node
import { existsSync } from "node:fs";
import mongoose from "mongoose";
import { MongoMemoryReplSet } from "mongodb-memory-server-core";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import { POST as loginHandler } from "../../src/app/api/auth/login/route";
import { GET as meHandler } from "../../src/app/api/auth/me/route";
import { POST as signupHandler } from "../../src/app/api/auth/signup/route";
import { POST as createWeddingHandler } from "../../src/app/api/wedding/route";
import { getWeddingMembershipModel, getWeddingModel } from "../../src/modules/wedding/models";
import { createWeddingSchema } from "../../src/modules/wedding/schemas";
import { createWeddingForUser } from "../../src/modules/wedding/service";
import { buildBaseWeddingSlug } from "../../src/modules/wedding/slug";

vi.mock("server-only", () => ({}));
vi.mock("../../src/server/env", () => ({
  getServerEnv: () => ({
    MONGODB_URI: replica.getUri("wedding_creation_test"),
    APP_URL: "http://localhost:3000",
    TOKEN_HMAC_SECRET: "wedding-test-hmac-secret-at-least-32-characters",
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
      db.collection("rate_limit_counters").deleteMany({}),
    ]);
  }
});

afterEach(() => {
  vi.restoreAllMocks();
});

function makePost(path: string, body: unknown, cookie?: string) {
  const headers = new Headers({
    "content-type": "application/json",
    origin: ORIGIN,
  });
  if (cookie) {
    headers.set("cookie", cookie);
  }
  return new Request(`${ORIGIN}${path}`, {
    method: "POST",
    headers,
    body: JSON.stringify(body),
  });
}

async function createUserAndCookie(email: string, name = "Meera Kapoor") {
  const res = await signupHandler(
    makePost("/api/auth/signup", { name, email, password: "StrongPassword123" }),
  );
  expect(res.status).toBe(201);
  const json = await res.json();
  const cookie = res.headers.get("set-cookie")!.split(";", 1)[0]!;
  return { userId: json.data.user.id as string, cookie, email };
}

const VALID_WEDDING = {
  brideName: "Meera",
  groomName: "Aarav",
  title: "Aarav & Meera",
  description: "Three days of celebration.",
  weddingDate: "2027-02-14",
  timeZone: "Asia/Kolkata",
  location: {
    city: "Udaipur",
    state: "Rajasthan",
    country: "India",
    formattedAddress: "Udaipur, Rajasthan, India",
  },
};

describe("slug generation and schema validation", () => {
  test("normalizes diacritics, punctuation, and non-latin names into stable slugs", () => {
    expect(buildBaseWeddingSlug("Meera", "Aarav", "2027-02-14")).toBe("meera-aarav-14022027");
    expect(buildBaseWeddingSlug("Ananya & Co.", "Rohan-Dev", "2027-11-05")).toBe(
      "ananya-co-rohan-dev-05112027",
    );
    expect(buildBaseWeddingSlug("मीरा", "आरव", "2027-02-14")).toBe("bride-groom-14022027");
  });

  test("rejects impossible calendar dates and invalid timezones", () => {
    expect(
      createWeddingSchema.safeParse({ ...VALID_WEDDING, weddingDate: "2027-02-30" }).success,
    ).toBe(false);
    expect(
      createWeddingSchema.safeParse({ ...VALID_WEDDING, weddingDate: "14-02-2027" }).success,
    ).toBe(false);
    expect(
      createWeddingSchema.safeParse({ ...VALID_WEDDING, timeZone: "Mars/Olympus" }).success,
    ).toBe(false);
    expect(
      createWeddingSchema.safeParse({ ...VALID_WEDDING, location: { city: "  " } }).success,
    ).toBe(false);
  });
});

describe("transactional wedding creation", () => {
  test("creates wedding and ADMIN membership, handles slug collisions, and updates auth/me & login", async () => {
    const first = await createUserAndCookie("meera@example.com", "Meera Kapoor");
    const second = await createUserAndCookie("aarav2@example.com", "Aarav Two");

    await Promise.all([getWeddingModel().init(), getWeddingMembershipModel().init()]);

    const unauth = await createWeddingHandler(makePost("/api/wedding", VALID_WEDDING));
    expect(unauth.status).toBe(401);

    const res1 = await createWeddingHandler(
      makePost("/api/wedding", VALID_WEDDING, first.cookie),
    );
    expect(res1.status).toBe(201);
    expect(res1.headers.get("cache-control")).toBe("no-store");
    const json1 = await res1.json();
    expect(json1.data).toMatchObject({
      brideName: "Meera",
      groomName: "Aarav",
      weddingDate: "2027-02-14",
      timeZone: "Asia/Kolkata",
      location: { city: "Udaipur", state: "Rajasthan", country: "India" },
      website: { slug: "meera-aarav-14022027", theme: "CLASSIC", isPublished: false },
    });
    expect(json1.data).not.toHaveProperty("gallery");

    // Stored gallery tokenHash must exist and be a 64-char hex HMAC.
    const rawWedding = await getWeddingModel()
      .findById(json1.data.id)
      .select("+gallery.tokenHash")
      .lean();
    expect(rawWedding?.gallery.tokenHash).toMatch(/^[a-f0-9]{64}$/);

    // Verify required unique indexes.
    const weddingIndexes = await mongoose.connection.db!.collection("weddings").indexes();
    expect(weddingIndexes.find((idx) => idx.key?.["website.slug"] === 1)?.unique).toBe(true);
    expect(weddingIndexes.find((idx) => idx.key?.["gallery.tokenHash"] === 1)?.unique).toBe(true);

    const membershipIndexes = await mongoose.connection
      .db!.collection("wedding_memberships")
      .indexes();
    expect(membershipIndexes.find((idx) => idx.key?.userId === 1)?.unique).toBe(true);

    // /api/auth/me and /api/auth/login now reflect ownership.
    const meRes = await meHandler(
      new Request(`${ORIGIN}/api/auth/me`, { headers: { cookie: first.cookie } }),
    );
    expect(await meRes.json()).toMatchObject({
      data: {
        membership: { role: "ADMIN" },
        wedding: {
          id: json1.data.id,
          brideName: "Meera",
          groomName: "Aarav",
          weddingDate: "2027-02-14",
        },
      },
    });

    const loginRes = await loginHandler(
      makePost("/api/auth/login", { email: first.email, password: "StrongPassword123" }),
    );
    expect(loginRes.status).toBe(200);
    expect((await loginRes.json()).data.hasWedding).toBe(true);

    // Second wedding with same names & date receives suffixed unique slug.
    const res2 = await createWeddingHandler(
      makePost("/api/wedding", VALID_WEDDING, second.cookie),
    );
    expect(res2.status).toBe(201);
    expect((await res2.json()).data.website.slug).toBe("meera-aarav-14022027-2");
  }, 20_000);

  test("races two creates for the same user and guarantees one complete wedding", async () => {
    const user = await createUserAndCookie("race-owner@example.com", "Race Owner");
    await Promise.all([getWeddingModel().init(), getWeddingMembershipModel().init()]);

    const results = await Promise.all([
      createWeddingHandler(makePost("/api/wedding", VALID_WEDDING, user.cookie)),
      createWeddingHandler(makePost("/api/wedding", VALID_WEDDING, user.cookie)),
    ]);

    const sortedStatuses = results.map((r) => r.status).sort((a, b) => a - b);
    expect(sortedStatuses).toEqual([201, 409]);

    const conflict = results.find((r) => r.status === 409)!;
    expect(await conflict.json()).toMatchObject({
      error: { code: "ALREADY_HAS_WEDDING" },
    });

    expect(await getWeddingModel().countDocuments({})).toBe(1);
    expect(await getWeddingMembershipModel().countDocuments({})).toBe(1);
  }, 20_000);

  test("rolls back wedding document completely when membership insert fails", async () => {
    const user = await createUserAndCookie("rollback-owner@example.com", "Rollback Owner");
    await Promise.all([getWeddingModel().init(), getWeddingMembershipModel().init()]);

    const Membership = getWeddingMembershipModel();
    const createSpy = vi
      .spyOn(Membership, "create")
      .mockRejectedValueOnce(new Error("Simulated membership failure"));

    const parsed = createWeddingSchema.parse(VALID_WEDDING);
    await expect(createWeddingForUser(user.userId, parsed)).rejects.toThrow(
      "Simulated membership failure",
    );
    expect(createSpy).toHaveBeenCalledTimes(1);

    // Full rollback: zero weddings and zero memberships remain.
    expect(await getWeddingModel().countDocuments({})).toBe(0);
    expect(await getWeddingMembershipModel().countDocuments({})).toBe(0);
  }, 20_000);
});
