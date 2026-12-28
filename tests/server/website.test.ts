// @vitest-environment node
import { existsSync } from "node:fs";
import mongoose from "mongoose";
import { MongoMemoryReplSet } from "mongodb-memory-server-core";
import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import { POST as signupHandler } from "../../src/app/api/auth/signup/route";
import { DELETE as archiveEventHandler } from "../../src/app/api/events/[eventId]/route";
import { POST as createEventHandler } from "../../src/app/api/events/route";
import { GET as getPublicWebsiteHandler } from "../../src/app/api/public/weddings/[slug]/route";
import { POST as createWeddingHandler } from "../../src/app/api/wedding/route";
import {
  GET as getWebsiteSettingsHandler,
  PATCH as patchWebsiteSettingsHandler,
} from "../../src/app/api/wedding/website/route";
import { getWeddingModel } from "../../src/modules/wedding/models";

vi.mock("server-only", () => ({}));
vi.mock("../../src/server/env", () => ({
  getServerEnv: () => ({
    MONGODB_URI: replica.getUri("wedding_website_test"),
    APP_URL: "https://mydreamwedding.example",
    TOKEN_HMAC_SECRET: "website-test-hmac-secret-at-least-32-chars",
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
  if (mongoose.connection.readyState === 1) {
    const db = mongoose.connection.db!;
    await Promise.all([
      db.collection("users").deleteMany({}),
      db.collection("sessions").deleteMany({}),
      db.collection("weddings").deleteMany({}),
      db.collection("wedding_memberships").deleteMany({}),
      db.collection("events").deleteMany({}),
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
  const wedRes = await createWeddingHandler(
    makeJson(
      "/api/wedding",
      "POST",
      {
        brideName: "Meera",
        groomName: "Aarav",
        weddingDate: "2027-02-14",
        timeZone: "Asia/Kolkata",
        location: {
          formattedAddress: "City Palace, Udaipur, Rajasthan, India",
          city: "Udaipur",
          state: "Rajasthan",
          country: "India",
          latitude: 24.5854,
          longitude: 73.7125,
          googlePlaceId: "secret_place_id",
        },
      },
      cookie,
    ),
  );
  const wedding = (await wedRes.json()).data;
  return { cookie, wedding };
}

describe("wedding website settings and public publishing", () => {
  test("assigns unique slugs on collision, rejects slug edits, publishes/unpublishes, and strictly allowlists public projection", async () => {
    const wedA = await setupWedding("web-a");
    await getWeddingModel().init();
    const wedB = await setupWedding("web-b");

    // Identical couple names & date produce distinct unique slugs
    expect(wedA.wedding.website.slug).not.toBe(wedB.wedding.website.slug);
    const slugA = wedA.wedding.website.slug as string;

    // Unauthenticated settings request rejected
    expect((await getWebsiteSettingsHandler(makeJson("/api/wedding/website", "GET"))).status).toBe(
      401,
    );

    // Unpublished website returns 404 (does not reveal existence)
    const unpubRes = await getPublicWebsiteHandler(makeJson(`/api/public/weddings/${slugA}`, "GET"), {
      params: Promise.resolve({ slug: slugA }),
    });
    expect(unpubRes.status).toBe(404);
    expect(unpubRes.headers.get("cache-control")).toBe("no-store");

    // Arbitrary slug edit is strictly forbidden
    expect(
      (
        await patchWebsiteSettingsHandler(
          makeJson("/api/wedding/website", "PATCH", { slug: "custom-slug" }, wedA.cookie),
        )
      ).status,
    ).toBe(400);

    // Add one active event and one archived event
    await createEventHandler(
      makeJson(
        "/api/events",
        "POST",
        { name: "Sangeet", type: "SANGEET", startsAt: "2027-02-13T13:30:00.000Z" },
        wedA.cookie,
      ),
    );
    const oldEvent = (
      await (
        await createEventHandler(
          makeJson(
            "/api/events",
            "POST",
            { name: "Cancelled Tea", type: "CUSTOM", startsAt: "2027-02-12T10:00:00.000Z" },
            wedA.cookie,
          ),
        )
      ).json()
    ).data;
    await archiveEventHandler(
      makeJson(`/api/events/${oldEvent.id}`, "DELETE", undefined, wedA.cookie),
      { params: Promise.resolve({ eventId: oldEvent.id }) },
    );

    // Publish with MINIMAL theme and welcomeMessage
    const pubPatch = await patchWebsiteSettingsHandler(
      makeJson(
        "/api/wedding/website",
        "PATCH",
        {
          theme: "MINIMAL",
          welcomeMessage: "Come celebrate with us in Udaipur!",
          isPublished: true,
        },
        wedA.cookie,
      ),
    );
    expect(pubPatch.status).toBe(200);
    expect((await pubPatch.json()).data).toMatchObject({
      slug: slugA,
      theme: "MINIMAL",
      isPublished: true,
      welcomeMessage: "Come celebrate with us in Udaipur!",
      publicUrl: `https://mydreamwedding.example/w/${slugA}`,
    });

    // Public read returns allowlisted fields only & excludes archived event
    const liveRes = await getPublicWebsiteHandler(makeJson(`/api/public/weddings/${slugA}`, "GET"), {
      params: Promise.resolve({ slug: slugA }),
    });
    expect(liveRes.status).toBe(200);
    expect(liveRes.headers.get("cache-control")).toBe("no-store");
    const liveBody = (await liveRes.json()).data;

    expect(Object.keys(liveBody).sort()).toEqual([
      "brideName",
      "coverImageUrl",
      "description",
      "events",
      "gallery",
      "groomName",
      "livestream",
      "location",
      "slug",
      "theme",
      "timeZone",
      "title",
      "weddingDate",
      "welcomeMessage",
    ]);
    expect(liveBody.theme).toBe("MINIMAL");
    expect(liveBody.events).toHaveLength(1);
    expect(liveBody.events[0].name).toBe("Sangeet");

    const serialized = JSON.stringify(liveBody);
    expect(serialized).not.toContain(wedA.wedding.id);
    expect(serialized).not.toContain("secret_place_id");
    expect(serialized).not.toContain("Cancelled Tea");

    // Unpublish immediately returns 404 again
    await patchWebsiteSettingsHandler(
      makeJson("/api/wedding/website", "PATCH", { isPublished: false }, wedA.cookie),
    );
    const afterUnpub = await getPublicWebsiteHandler(
      makeJson(`/api/public/weddings/${slugA}`, "GET"),
      { params: Promise.resolve({ slug: slugA }) },
    );
    expect(afterUnpub.status).toBe(404);
  }, 25_000);
});
