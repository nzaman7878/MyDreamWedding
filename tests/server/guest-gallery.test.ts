// @vitest-environment node
import { existsSync } from "node:fs";
import mongoose, { Types } from "mongoose";
import { MongoMemoryReplSet } from "mongodb-memory-server-core";
import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import { POST as signupHandler } from "../../src/app/api/auth/signup/route";
import { POST as createEventHandler } from "../../src/app/api/events/route";
import { GET as publicGalleryPhotosHandler } from "../../src/app/api/public/gallery/[token]/photos/route";
import {
  GET as getGalleryHandler,
  PATCH as patchGalleryHandler,
} from "../../src/app/api/wedding/gallery/route";
import { POST as createWeddingHandler } from "../../src/app/api/wedding/route";
import { PUBLIC_GALLERY_URL_TTL_SECONDS } from "../../src/modules/gallery/service";
import { getPhotoModel } from "../../src/modules/photos/models";
import { getWeddingMembershipModel } from "../../src/modules/wedding/models";

vi.mock("server-only", () => ({}));
vi.mock("../../src/server/env", () => ({
  getServerEnv: () => ({
    MONGODB_URI: replica.getUri("wedding_guest_gallery_test"),
    APP_URL: "https://mydreamwedding.example",
    TOKEN_HMAC_SECRET: "guest-gallery-hmac-secret-at-least-32-chars",
    IMAGEKIT_PUBLIC_KEY: "public_test_key",
    IMAGEKIT_PRIVATE_KEY: "private_test_key",
    IMAGEKIT_URL_ENDPOINT: "https://ik.imagekit.io/testguest",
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
      db.collection("photos").deleteMany({}),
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
  const userId = (await signupRes.json()).data.user.id as string;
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
  const membership = await getWeddingMembershipModel()
    .findOne({ userId: new Types.ObjectId(userId) })
    .lean();
  const event = (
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
  const gallery = (
    await (
      await getGalleryHandler(makeJson("/api/wedding/gallery", "GET", undefined, cookie))
    ).json()
  ).data;
  const token = decodeURIComponent(gallery.sharePath.split("/").pop()!);
  return { cookie, wedding, membershipId: membership!._id.toString(), event, token };
}

describe("public guest gallery browsing", () => {
  test("enforces disabled viewing, excludes pending/deleted, isolates tokens, minimizes projection, and paginates equal timestamps", async () => {
    const wedA = await setupWedding("gg-a");
    const wedB = await setupWedding("gg-b");
    const Photo = getPhotoModel();
    const sameTime = new Date("2027-02-13T12:00:00.000Z");

    const baseA = {
      weddingId: new Types.ObjectId(wedA.wedding.id),
      uploadedByType: "MEMBER" as const,
      uploadedByMembershipId: new Types.ObjectId(wedA.membershipId),
      contentType: "image/jpeg" as const,
      sizeBytes: 15_000,
      uploadExpiresAt: sameTime,
      confirmedAt: sameTime,
      createdAt: sameTime,
      updatedAt: sameTime,
    };

    const [a1, a2, aOther] = await Photo.create([
      {
        ...baseA,
        eventId: new Types.ObjectId(wedA.event.id),
        originalFilename: "private-name-1.jpg",
        uploadKey: "/w/a/s/1.jpg",
        objectKey: "/w/a/f/1.jpg",
        imagekitFileId: "ik_a1",
        status: "READY",
      },
      {
        ...baseA,
        eventId: new Types.ObjectId(wedA.event.id),
        originalFilename: "private-name-2.jpg",
        uploadKey: "/w/a/s/2.jpg",
        objectKey: "/w/a/f/2.jpg",
        imagekitFileId: "ik_a2",
        status: "READY",
      },
      {
        ...baseA,
        eventId: null,
        originalFilename: "private-other.jpg",
        uploadKey: "/w/a/s/o.jpg",
        objectKey: "/w/a/f/o.jpg",
        imagekitFileId: "ik_ao",
        status: "READY",
      },
      {
        ...baseA,
        eventId: new Types.ObjectId(wedA.event.id),
        originalFilename: "pending.jpg",
        uploadKey: "/w/a/s/p.jpg",
        objectKey: "/w/a/f/p.jpg",
        status: "PENDING",
      },
      {
        ...baseA,
        eventId: new Types.ObjectId(wedA.event.id),
        originalFilename: "deleted.jpg",
        uploadKey: "/w/a/s/d.jpg",
        objectKey: "/w/a/f/d.jpg",
        status: "DELETED",
      },
      {
        weddingId: new Types.ObjectId(wedB.wedding.id),
        eventId: new Types.ObjectId(wedB.event.id),
        uploadedByType: "MEMBER" as const,
        uploadedByMembershipId: new Types.ObjectId(wedB.membershipId),
        originalFilename: "foreign.jpg",
        contentType: "image/jpeg" as const,
        sizeBytes: 15_000,
        uploadKey: "/w/b/s/1.jpg",
        objectKey: "/w/b/f/1.jpg",
        imagekitFileId: "ik_b1",
        status: "READY",
        uploadExpiresAt: sameTime,
        confirmedAt: sameTime,
        createdAt: sameTime,
        updatedAt: sameTime,
      },
    ]);

    // 1. Disabled viewing is rejected with 403 and privacy headers
    const disabledRes = await publicGalleryPhotosHandler(
      makeJson(`/api/public/gallery/${wedA.token}/photos`, "GET"),
      { params: Promise.resolve({ token: wedA.token }) },
    );
    expect(disabledRes.status).toBe(403);
    expect(disabledRes.headers.get("cache-control")).toBe("no-store");
    expect(disabledRes.headers.get("referrer-policy")).toBe("no-referrer");
    expect(disabledRes.headers.get("x-robots-tag")).toContain("noindex");

    // 2. Invalid token returns 400
    expect(
      (
        await publicGalleryPhotosHandler(
          makeJson("/api/public/gallery/nonexistent-token-123456/photos", "GET"),
          { params: Promise.resolve({ token: "nonexistent-token-123456" }) },
        )
      ).status,
    ).toBe(400);

    // Enable wedding A & B galleries
    await patchGalleryHandler(
      makeJson("/api/wedding/gallery", "PATCH", { isEnabled: true }, wedA.cookie),
    );
    await patchGalleryHandler(
      makeJson("/api/wedding/gallery", "PATCH", { isEnabled: true }, wedB.cookie),
    );

    // 3. Equal-timestamp pagination across 3 READY wedding-A photos (page size 2)
    const nowSec = Math.floor(Date.now() / 1000);
    const p1Res = await publicGalleryPhotosHandler(
      makeJson(`/api/public/gallery/${wedA.token}/photos?limit=2`, "GET"),
      { params: Promise.resolve({ token: wedA.token }) },
    );
    expect(p1Res.status).toBe(200);
    const p1 = await p1Res.json();
    expect(p1.data).toHaveLength(2);
    expect(p1.pagination.nextCursor).toBeTruthy();

    // Minimal projection + short-lived signed URL (~300s TTL)
    const first = p1.data[0];
    expect(Object.keys(first).sort()).toEqual([
      "createdAt",
      "eventId",
      "eventName",
      "height",
      "id",
      "thumbnailUrl",
      "viewUrl",
      "width",
    ]);
    const serialized = JSON.stringify(p1);
    expect(serialized).not.toContain("private-name");
    expect(serialized).not.toContain("ik_a");
    expect(serialized).not.toContain(wedA.membershipId);
    const ikExpire = Number(new URL(first.thumbnailUrl).searchParams.get("ik-t"));
    expect(ikExpire - nowSec).toBeLessThanOrEqual(PUBLIC_GALLERY_URL_TTL_SECONDS + 5);
    expect(ikExpire - nowSec).toBeGreaterThanOrEqual(PUBLIC_GALLERY_URL_TTL_SECONDS - 10);

    const p2 = await (
      await publicGalleryPhotosHandler(
        makeJson(
          `/api/public/gallery/${wedA.token}/photos?limit=2&cursor=${encodeURIComponent(p1.pagination.nextCursor)}`,
          "GET",
        ),
        { params: Promise.resolve({ token: wedA.token }) },
      )
    ).json();
    expect(p2.data).toHaveLength(1);
    expect(p2.pagination.nextCursor).toBeNull();

    const seenIds = [...p1.data, ...p2.data].map((item: { id: string }) => item.id).sort();
    expect(seenIds).toEqual(
      [a1!._id.toString(), a2!._id.toString(), aOther!._id.toString()].sort(),
    );

    // 4. Changed-filter cursor rejected with 400
    expect(
      (
        await publicGalleryPhotosHandler(
          makeJson(
            `/api/public/gallery/${wedA.token}/photos?eventId=other&cursor=${encodeURIComponent(p1.pagination.nextCursor)}`,
            "GET",
          ),
          { params: Promise.resolve({ token: wedA.token }) },
        )
      ).status,
    ).toBe(400);

    // 5. eventId=other & foreign eventId isolation
    const otherRes = await (
      await publicGalleryPhotosHandler(
        makeJson(`/api/public/gallery/${wedA.token}/photos?eventId=other`, "GET"),
        { params: Promise.resolve({ token: wedA.token }) },
      )
    ).json();
    expect(otherRes.data).toHaveLength(1);
    expect(otherRes.data[0].id).toBe(aOther!._id.toString());

    const foreignEventRes = await (
      await publicGalleryPhotosHandler(
        makeJson(`/api/public/gallery/${wedA.token}/photos?eventId=${wedB.event.id}`, "GET"),
        { params: Promise.resolve({ token: wedA.token }) },
      )
    ).json();
    expect(foreignEventRes.data).toHaveLength(0);

    // Wedding B token only sees wedding B's photo
    const wedBRes = await (
      await publicGalleryPhotosHandler(
        makeJson(`/api/public/gallery/${wedB.token}/photos`, "GET"),
        { params: Promise.resolve({ token: wedB.token }) },
      )
    ).json();
    expect(wedBRes.data).toHaveLength(1);
    expect(wedBRes.data[0].eventName).toBe("Mehendi");
  }, 25_000);
});
