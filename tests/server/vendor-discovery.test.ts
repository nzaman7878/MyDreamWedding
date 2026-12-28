// @vitest-environment node
import { existsSync } from "node:fs";
import mongoose from "mongoose";
import { MongoMemoryReplSet } from "mongodb-memory-server-core";
import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import { POST as signupHandler } from "../../src/app/api/auth/signup/route";
import { GET as discoverVendorsHandler } from "../../src/app/api/vendors/discover/route";
import { POST as saveFromPlaceHandler } from "../../src/app/api/vendors/from-place/route";
import { POST as createWeddingHandler } from "../../src/app/api/wedding/route";
import { getVendorModel } from "../../src/modules/vendors/models";

vi.mock("server-only", () => ({}));
vi.mock("../../src/server/env", () => ({
  getServerEnv: () => ({
    MONGODB_URI: replica.getUri("wedding_vendor_discovery_test"),
    APP_URL: "https://mydreamwedding.example",
    TOKEN_HMAC_SECRET: "vendor-discovery-test-secret-at-least-32-chars",
  }),
}));

const ORIGIN = "https://mydreamwedding.example";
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
  vi.restoreAllMocks();
  if (mongoose.connection.readyState === 1) {
    const db = mongoose.connection.db!;
    await Promise.all([
      db.collection("users").deleteMany({}),
      db.collection("sessions").deleteMany({}),
      db.collection("weddings").deleteMany({}),
      db.collection("wedding_memberships").deleteMany({}),
      db.collection("vendors").deleteMany({}),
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
        location: { city: "Udaipur", state: "Rajasthan", country: "India" },
      },
      cookie,
    ),
  );
  return { cookie };
}

describe("OpenStreetMap vendor discovery and save-from-place", () => {
  test("sends compliant User-Agent, saves authoritative OSM details, prevents duplicates per wedding, and handles empty/throttle/outage", async () => {
    const wedA = await setupWedding("osm-a");
    const wedB = await setupWedding("osm-b");
    await getVendorModel().init();

    // Unauthenticated rejected
    expect(
      (await discoverVendorsHandler(makeJson("/api/vendors/discover?category=VENUE", "GET")))
        .status,
    ).toBe(401);

    // Mock search returning 1 place with contact tags & verify User-Agent header
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(
        JSON.stringify([
          {
            osm_type: "way",
            osm_id: 123456,
            name: "City Palace Lawn",
            display_name: "City Palace Lawn, Old City, Udaipur, Rajasthan, India",
            extratags: {
              "contact:phone": "+91 294 2419021",
              website: "https://citypalace.example",
            },
          },
        ]),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );

    const searchRes = await discoverVendorsHandler(
      makeJson("/api/vendors/discover?category=VENUE", "GET", undefined, wedA.cookie),
    );
    expect(searchRes.status).toBe(200);
    expect(searchRes.headers.get("cache-control")).toBe("no-store");

    const sentHeaders = new Headers(fetchMock.mock.calls[0]?.[1]?.headers);
    expect(sentHeaders.get("user-agent")).toBe(
      "MyDreamWedding/1.0 (+https://mydreamwedding.example)",
    );
    expect(String(fetchMock.mock.calls[0]?.[0])).toContain("nominatim.openstreetmap.org/search");
    expect(String(fetchMock.mock.calls[0]?.[0])).toContain("Udaipur");

    const searchBody = (await searchRes.json()).data;
    expect(searchBody.results).toEqual([
      {
        externalPlaceId: "osm:way:123456",
        name: "City Palace Lawn",
        address: "City Palace Lawn, Old City, Udaipur, Rajasthan, India",
        phone: "+91 294 2419021",
        email: null,
        website: "https://citypalace.example/",
        alreadySaved: false,
      },
    ]);

    // Forged metadata rejected by strict schema
    expect(
      (
        await saveFromPlaceHandler(
          makeJson(
            "/api/vendors/from-place",
            "POST",
            { externalPlaceId: "osm:way:123456", category: "VENUE", name: "Spoofed" },
            wedA.cookie,
          ),
        )
      ).status,
    ).toBe(400);

    // Save from authoritative lookup
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify([
          {
            osm_type: "way",
            osm_id: 123456,
            name: "City Palace Lawn",
            display_name: "City Palace Lawn, Old City, Udaipur, Rajasthan, India",
            extratags: {
              "contact:phone": "+91 294 2419021",
              website: "https://citypalace.example",
            },
          },
        ]),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );
    const savedRes = await saveFromPlaceHandler(
      makeJson(
        "/api/vendors/from-place",
        "POST",
        { externalPlaceId: "osm:way:123456", category: "VENUE" },
        wedA.cookie,
      ),
    );
    expect(savedRes.status).toBe(201);
    expect((await savedRes.json()).data).toMatchObject({
      name: "City Palace Lawn",
      source: "OPENSTREETMAP",
      externalPlaceId: "osm:way:123456",
      googlePlaceId: null,
    });

    // Duplicate save in Wedding A returns 409 CONFLICT
    expect(
      (
        await saveFromPlaceHandler(
          makeJson(
            "/api/vendors/from-place",
            "POST",
            { externalPlaceId: "osm:way:123456", category: "VENUE" },
            wedA.cookie,
          ),
        )
      ).status,
    ).toBe(409);

    // Wedding B CAN save the exact same OSM place independently
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify([
          {
            osm_type: "way",
            osm_id: 123456,
            name: "City Palace Lawn",
            display_name: "City Palace Lawn, Old City, Udaipur, Rajasthan, India",
          },
        ]),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );
    expect(
      (
        await saveFromPlaceHandler(
          makeJson(
            "/api/vendors/from-place",
            "POST",
            { externalPlaceId: "osm:way:123456", category: "VENUE" },
            wedB.cookie,
          ),
        )
      ).status,
    ).toBe(201);

    // Empty search results
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify([]), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );
    const emptyRes = await discoverVendorsHandler(
      makeJson("/api/vendors/discover?category=CHOREOGRAPHER", "GET", undefined, wedA.cookie),
    );
    expect((await emptyRes.json()).data.results).toEqual([]);

    // Upstream 429 throttling -> 429 RATE_LIMITED
    fetchMock.mockResolvedValueOnce(new Response("Too Many Requests", { status: 429 }));
    const throttledRes = await discoverVendorsHandler(
      makeJson("/api/vendors/discover?category=CATERER", "GET", undefined, wedA.cookie),
    );
    expect(throttledRes.status).toBe(429);

    // Upstream outage -> 503 EXTERNAL_SERVICE_ERROR
    fetchMock.mockRejectedValueOnce(new Error("Network unreachable"));
    const outageRes = await discoverVendorsHandler(
      makeJson("/api/vendors/discover?category=DECORATOR", "GET", undefined, wedA.cookie),
    );
    expect(outageRes.status).toBe(503);
    expect((await outageRes.json()).error.code).toBe("EXTERNAL_SERVICE_ERROR");
  }, 25_000);
});
