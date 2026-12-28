// @vitest-environment node
import { existsSync } from "node:fs";
import mongoose from "mongoose";
import { MongoMemoryReplSet } from "mongodb-memory-server-core";
import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import { POST as signupHandler } from "../../src/app/api/auth/signup/route";
import { DELETE as archiveEventHandler } from "../../src/app/api/events/[eventId]/route";
import { POST as createEventHandler } from "../../src/app/api/events/route";
import { GET as publicGalleryHandler } from "../../src/app/api/public/gallery/[token]/route";
import { GET as galleryQrHandler } from "../../src/app/api/wedding/gallery/qr/route";
import {
  GET as getGalleryHandler,
  PATCH as patchGalleryHandler,
} from "../../src/app/api/wedding/gallery/route";
import { POST as createWeddingHandler } from "../../src/app/api/wedding/route";
import { deriveGalleryToken, hashGalleryToken } from "../../src/modules/gallery/tokens";
import { redactValue } from "../../src/server/logging/logger";

vi.mock("server-only", () => ({}));
vi.mock("../../src/server/env", () => ({
  getServerEnv: () => ({
    MONGODB_URI: replica.getUri("wedding_gallery_access_test"),
    APP_URL: "https://mydreamwedding.example",
    TOKEN_HMAC_SECRET: "gallery-access-hmac-secret-at-least-32-chars",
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
  const wedding = (
    await (
      await createWeddingHandler(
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
          cookie,
        ),
      )
    ).json()
  ).data;
  const activeEvent = (
    await (
      await createEventHandler(
        makeJson(
          "/api/events",
          "POST",
          { name: "Mehendi", type: "MEHENDI", startsAt: "2027-02-12T08:30:00.000Z" },
          cookie,
        ),
      )
    ).json()
  ).data;
  const archivedEvent = (
    await (
      await createEventHandler(
        makeJson(
          "/api/events",
          "POST",
          { name: "Archived Dinner", type: "RECEPTION", startsAt: "2027-02-13T18:00:00.000Z" },
          cookie,
        ),
      )
    ).json()
  ).data;
  await archiveEventHandler(
    makeJson(`/api/events/${archivedEvent.id}`, "DELETE", undefined, cookie),
    { params: Promise.resolve({ eventId: archivedEvent.id }) },
  );
  return { cookie, wedding, activeEvent, archivedEvent };
}

describe("gallery access, derived tokens, QR exports, and public metadata", () => {
  test("derives stable token without storing raw token, enforces flags, exports repeatable QR codes, and isolates rotated/changed-key tokens", async () => {
    const wed = await setupWedding("gal-a");

    // 1. Repeated GET returns identical stable galleryUrl and defaults disabled
    const get1Res = await getGalleryHandler(
      makeJson("/api/wedding/gallery", "GET", undefined, wed.cookie),
    );
    expect(get1Res.status).toBe(200);
    expect(get1Res.headers.get("cache-control")).toBe("no-store");
    const get1 = (await get1Res.json()).data;
    expect(get1.isEnabled).toBe(false);
    expect(get1.guestUploadsEnabled).toBe(false);

    const get2 = (
      await (
        await getGalleryHandler(makeJson("/api/wedding/gallery", "GET", undefined, wed.cookie))
      ).json()
    ).data;
    expect(get2.galleryUrl).toBe(get1.galleryUrl);

    const rawToken = decodeURIComponent(get1.sharePath.split("/").pop()!);
    expect(rawToken.length).toBeGreaterThanOrEqual(40);

    // Raw token must NEVER be persisted in MongoDB; only tokenHash + tokenSeed exist.
    const rawDoc = await mongoose.connection.db!.collection("weddings").findOne({
      _id: new mongoose.Types.ObjectId(wed.wedding.id),
    });
    expect(JSON.stringify(rawDoc)).not.toContain(rawToken);
    expect(rawDoc?.gallery?.tokenSeed).toBeTruthy();
    expect(rawDoc?.gallery?.tokenHash).toBe(hashGalleryToken(rawToken));

    // Different server HMAC secret derives a completely different token
    const alternateToken = deriveGalleryToken(
      wed.wedding.id,
      rawDoc?.gallery?.tokenSeed as string,
      "different-server-hmac-secret-at-least-32-chars",
    );
    expect(alternateToken).not.toBe(rawToken);

    // Logger redacts tokenSeed
    expect(redactValue({ tokenSeed: "secret-seed-value" })).toEqual({
      tokenSeed: "[REDACTED]",
    });

    // 2. Public metadata rejects disabled gallery (403) and invalid token (400)
    const disabledRes = await publicGalleryHandler(
      makeJson(`/api/public/gallery/${rawToken}`, "GET"),
      { params: Promise.resolve({ token: rawToken }) },
    );
    expect(disabledRes.status).toBe(403);
    expect(disabledRes.headers.get("cache-control")).toBe("no-store");
    expect(disabledRes.headers.get("referrer-policy")).toBe("no-referrer");
    expect(disabledRes.headers.get("x-robots-tag")).toContain("noindex");

    const invalidRes = await publicGalleryHandler(
      makeJson("/api/public/gallery/invalid-token-value-12345", "GET"),
      { params: Promise.resolve({ token: "invalid-token-value-12345" }) },
    );
    expect(invalidRes.status).toBe(400);

    // 3. Cannot enable guest uploads while gallery viewing is disabled
    const badFlagRes = await patchGalleryHandler(
      makeJson("/api/wedding/gallery", "PATCH", { guestUploadsEnabled: true }, wed.cookie),
    );
    expect(badFlagRes.status).toBe(400);

    // 4. Enable viewing + guest uploads -> public metadata returns minimal projection & active events only
    const enableRes = await patchGalleryHandler(
      makeJson(
        "/api/wedding/gallery",
        "PATCH",
        { isEnabled: true, guestUploadsEnabled: true },
        wed.cookie,
      ),
    );
    expect(enableRes.status).toBe(200);

    const publicRes = await publicGalleryHandler(
      makeJson(`/api/public/gallery/${rawToken}`, "GET"),
      { params: Promise.resolve({ token: rawToken }) },
    );
    expect(publicRes.status).toBe(200);
    const publicJson = await publicRes.json();
    expect(publicJson.data).toEqual({
      wedding: {
        brideName: "Meera",
        groomName: "Aarav",
        title: null,
        weddingDate: "2027-02-14",
        city: "Udaipur",
      },
      guestUploadsEnabled: true,
      events: [{ id: wed.activeEvent.id, name: "Mehendi", type: "MEHENDI" }],
    });
    expect(JSON.stringify(publicJson)).not.toContain("gal-a@example.com");
    expect(JSON.stringify(publicJson)).not.toContain(rawDoc?.gallery?.tokenSeed);

    // 5. Repeated QR exports (SVG & PNG) are identical with proper attachment & no-store headers
    const svg1Res = await galleryQrHandler(
      makeJson("/api/wedding/gallery/qr?format=svg", "GET", undefined, wed.cookie),
    );
    const svg2Res = await galleryQrHandler(
      makeJson("/api/wedding/gallery/qr?format=svg", "GET", undefined, wed.cookie),
    );
    expect(svg1Res.status).toBe(200);
    expect(svg1Res.headers.get("content-type")).toContain("image/svg+xml");
    expect(svg1Res.headers.get("content-disposition")).toContain('filename="wedding-gallery-qr.svg"');
    expect(svg1Res.headers.get("cache-control")).toBe("no-store");
    expect(svg1Res.headers.get("referrer-policy")).toBe("no-referrer");
    const svg1 = await svg1Res.text();
    const svg2 = await svg2Res.text();
    expect(svg1).toContain("<svg");
    expect(svg1).toBe(svg2);

    const pngRes = await galleryQrHandler(
      makeJson("/api/wedding/gallery/qr?format=png&inline=1", "GET", undefined, wed.cookie),
    );
    expect(pngRes.status).toBe(200);
    expect(pngRes.headers.get("content-type")).toBe("image/png");
    expect(pngRes.headers.get("content-disposition")).toBe("inline");
    const pngBytes = new Uint8Array(await pngRes.arrayBuffer());
    expect(Array.from(pngBytes.slice(0, 4))).toEqual([0x89, 0x50, 0x4e, 0x47]);

    // 6. Disabling viewing automatically disables guest uploads
    const disableRes = await patchGalleryHandler(
      makeJson("/api/wedding/gallery", "PATCH", { isEnabled: false }, wed.cookie),
    );
    expect((await disableRes.json()).data).toMatchObject({
      isEnabled: false,
      guestUploadsEnabled: false,
    });

    // 7. Rotating token invalidates the old link immediately and provisions a new stable link
    const rotateRes = await patchGalleryHandler(
      makeJson(
        "/api/wedding/gallery",
        "PATCH",
        { isEnabled: true, rotateToken: true },
        wed.cookie,
      ),
    );
    const rotated = (await rotateRes.json()).data;
    expect(rotated.galleryUrl).not.toBe(get1.galleryUrl);
    const newToken = decodeURIComponent(rotated.sharePath.split("/").pop()!);

    expect(
      (
        await publicGalleryHandler(makeJson(`/api/public/gallery/${rawToken}`, "GET"), {
          params: Promise.resolve({ token: rawToken }),
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await publicGalleryHandler(makeJson(`/api/public/gallery/${newToken}`, "GET"), {
          params: Promise.resolve({ token: newToken }),
        })
      ).status,
    ).toBe(200);
  }, 25_000);

  test("upgrades legacy wedding documents missing tokenSeed on first read", async () => {
    const wed = await setupWedding("gal-legacy");
    await mongoose.connection.db!.collection("weddings").updateOne(
      { _id: new mongoose.Types.ObjectId(wed.wedding.id) },
      { $set: { "gallery.tokenSeed": null } },
    );

    const upgraded1 = (
      await (
        await getGalleryHandler(makeJson("/api/wedding/gallery", "GET", undefined, wed.cookie))
      ).json()
    ).data;
    const upgraded2 = (
      await (
        await getGalleryHandler(makeJson("/api/wedding/gallery", "GET", undefined, wed.cookie))
      ).json()
    ).data;

    expect(upgraded1.galleryUrl).toBe(upgraded2.galleryUrl);
    const rawDoc = await mongoose.connection.db!.collection("weddings").findOne({
      _id: new mongoose.Types.ObjectId(wed.wedding.id),
    });
    expect(rawDoc?.gallery?.tokenSeed).toBeTruthy();
  }, 25_000);
});
