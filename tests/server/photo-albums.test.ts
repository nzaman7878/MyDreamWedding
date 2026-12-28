// @vitest-environment node
import { existsSync } from "node:fs";
import mongoose, { Types } from "mongoose";
import { MongoMemoryReplSet } from "mongodb-memory-server-core";
import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import { POST as signupHandler } from "../../src/app/api/auth/signup/route";
import { DELETE as archiveEventHandler } from "../../src/app/api/events/[eventId]/route";
import { POST as createEventHandler } from "../../src/app/api/events/route";
import { GET as downloadPhotoHandler } from "../../src/app/api/photos/[photoId]/download/route";
import { GET as listPhotosHandler } from "../../src/app/api/photos/route";
import { POST as createWeddingHandler } from "../../src/app/api/wedding/route";
import { getPhotoModel } from "../../src/modules/photos/models";
import { getWeddingMembershipModel } from "../../src/modules/wedding/models";

vi.mock("server-only", () => ({}));
vi.mock("../../src/server/env", () => ({
  getServerEnv: () => ({
    MONGODB_URI: replica.getUri("wedding_photo_albums_test"),
    APP_URL: "https://mydreamwedding.example",
    TOKEN_HMAC_SECRET: "photo-albums-hmac-secret-at-least-32-chars",
    IMAGEKIT_PUBLIC_KEY: "public_test_key",
    IMAGEKIT_PRIVATE_KEY: "private_test_key",
    IMAGEKIT_URL_ENDPOINT: "https://ik.imagekit.io/testalbums",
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
  return { cookie, wedding, membershipId: membership!._id.toString(), event };
}

describe("READY-only cursor photo albums and signed downloads", () => {
  test("paginates equal timestamps without duplicates, rejects changed-filter cursors, preserves archived albums, and signs attachment downloads", async () => {
    const wedA = await setupWedding("alb-a");
    const wedB = await setupWedding("alb-b");
    const Photo = getPhotoModel();
    const sameTime = new Date("2027-02-13T12:00:00.000Z");

    const base = {
      weddingId: new Types.ObjectId(wedA.wedding.id),
      uploadedByType: "MEMBER" as const,
      uploadedByMembershipId: new Types.ObjectId(wedA.membershipId),
      contentType: "image/jpeg" as const,
      sizeBytes: 10_000,
      uploadExpiresAt: sameTime,
      confirmedAt: sameTime,
      createdAt: sameTime,
      updatedAt: sameTime,
    };

    const [p1, p2, p3, pOther] = await Photo.create([
      {
        ...base,
        eventId: new Types.ObjectId(wedA.event.id),
        originalFilename: "m1.jpg",
        uploadKey: "/w/a/s/1.jpg",
        objectKey: "/w/a/f/1.jpg",
        status: "READY",
      },
      {
        ...base,
        eventId: new Types.ObjectId(wedA.event.id),
        originalFilename: "m2.jpg",
        uploadKey: "/w/a/s/2.jpg",
        objectKey: "/w/a/f/2.jpg",
        status: "READY",
      },
      {
        ...base,
        eventId: new Types.ObjectId(wedA.event.id),
        originalFilename: "m3.jpg",
        uploadKey: "/w/a/s/3.jpg",
        objectKey: "/w/a/f/3.jpg",
        status: "READY",
      },
      {
        ...base,
        eventId: null,
        originalFilename: "general.jpg",
        uploadKey: "/w/a/s/g.jpg",
        objectKey: "/w/a/f/g.jpg",
        status: "READY",
      },
      {
        ...base,
        eventId: null,
        originalFilename: "pending.jpg",
        uploadKey: "/w/a/s/p.jpg",
        objectKey: "/w/a/f/p.jpg",
        status: "PENDING",
      },
      {
        ...base,
        eventId: null,
        originalFilename: "deleted.jpg",
        uploadKey: "/w/a/s/d.jpg",
        objectKey: "/w/a/f/d.jpg",
        status: "DELETED",
      },
    ]);

    // Cursor pagination across 4 READY items with EQUAL createdAt (page size 2)
    const page1Res = await listPhotosHandler(
      makeJson("/api/photos?limit=2", "GET", undefined, wedA.cookie),
    );
    expect(page1Res.status).toBe(200);
    expect(page1Res.headers.get("cache-control")).toBe("no-store");
    const page1 = await page1Res.json();
    expect(page1.data).toHaveLength(2);
    expect(page1.pagination.nextCursor).toBeTruthy();

    const page2 = await (
      await listPhotosHandler(
        makeJson(
          `/api/photos?limit=2&cursor=${encodeURIComponent(page1.pagination.nextCursor)}`,
          "GET",
          undefined,
          wedA.cookie,
        ),
      )
    ).json();
    expect(page2.data).toHaveLength(2);
    expect(page2.pagination.nextCursor).toBeNull();

    const seenIds = [...page1.data, ...page2.data].map((p: { id: string }) => p.id).sort();
    expect(seenIds).toEqual(
      [p1!._id.toString(), p2!._id.toString(), p3!._id.toString(), pOther!._id.toString()].sort(),
    );

    // Reusing cursor with a DIFFERENT filter is rejected with 400
    expect(
      (
        await listPhotosHandler(
          makeJson(
            `/api/photos?eventId=other&cursor=${encodeURIComponent(page1.pagination.nextCursor)}`,
            "GET",
            undefined,
            wedA.cookie,
          ),
        )
      ).status,
    ).toBe(400);

    // eventId=other returns ONLY Wedding Memories (READY)
    const otherOnly = (
      await (
        await listPhotosHandler(
          makeJson("/api/photos?eventId=other", "GET", undefined, wedA.cookie),
        )
      ).json()
    ).data;
    expect(otherOnly).toHaveLength(1);
    expect(otherOnly[0].originalFilename).toBe("general.jpg");

    // Archive Mehendi -> READY photos remain visible with eventArchived=true
    await archiveEventHandler(
      makeJson(`/api/events/${wedA.event.id}`, "DELETE", undefined, wedA.cookie),
      { params: Promise.resolve({ eventId: wedA.event.id }) },
    );
    const archivedAlbum = (
      await (
        await listPhotosHandler(
          makeJson(`/api/photos?eventId=${wedA.event.id}`, "GET", undefined, wedA.cookie),
        )
      ).json()
    ).data;
    expect(archivedAlbum).toHaveLength(3);
    expect(archivedAlbum[0].eventArchived).toBe(true);

    // Signed attachment download link (ik-attachment=true, ik-t, ik-s) & foreign denial
    const dlRes = await downloadPhotoHandler(
      makeJson(`/api/photos/${p1!._id.toString()}/download`, "GET", undefined, wedA.cookie),
      { params: Promise.resolve({ photoId: p1!._id.toString() }) },
    );
    expect(dlRes.status).toBe(200);
    expect(dlRes.headers.get("cache-control")).toBe("no-store");
    const dl = (await dlRes.json()).data;
    expect(dl.downloadUrl).toContain("ik-attachment=true");
    expect(dl.downloadUrl).toContain("ik-t=");
    expect(dl.downloadUrl).toContain("ik-s=");
    expect(dl.fileName).toBe("m1.jpg");

    expect(
      (
        await downloadPhotoHandler(
          makeJson(`/api/photos/${p1!._id.toString()}/download`, "GET", undefined, wedB.cookie),
          { params: Promise.resolve({ photoId: p1!._id.toString() }) },
        )
      ).status,
    ).toBe(404);
  }, 25_000);
});
