// @vitest-environment node
import { existsSync } from "node:fs";
import mongoose, { Types } from "mongoose";
import { MongoMemoryReplSet } from "mongodb-memory-server-core";
import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import { POST as signupHandler } from "../../src/app/api/auth/signup/route";
import { DELETE as archiveEventHandler } from "../../src/app/api/events/[eventId]/route";
import { POST as createEventHandler } from "../../src/app/api/events/route";
import { POST as confirmPhotoHandler } from "../../src/app/api/photos/confirm/route";
import { POST as issuePhotoHandler } from "../../src/app/api/photos/upload-url/route";
import { POST as createWeddingHandler } from "../../src/app/api/wedding/route";
import { getPhotoModel } from "../../src/modules/photos/models";
import {
  MEMBER_PHOTO_UPLOAD_LIMIT,
  PHOTO_CONFIRM_GRACE_MS,
  confirmMemberPhotoUpload,
  issueMemberPhotoUpload,
} from "../../src/modules/photos/service";
import { getWeddingMembershipModel } from "../../src/modules/wedding/models";

vi.mock("server-only", () => ({}));
vi.mock("../../src/server/env", () => ({
  getServerEnv: () => ({
    MONGODB_URI: replica.getUri("wedding_photo_ingest_test"),
    APP_URL: "https://mydreamwedding.example",
    TOKEN_HMAC_SECRET: "photo-ingest-hmac-secret-at-least-32-chars",
    IMAGEKIT_PUBLIC_KEY: "public_test_key",
    IMAGEKIT_PRIVATE_KEY: "private_test_key",
    IMAGEKIT_URL_ENDPOINT: "https://ik.imagekit.io/testphotos",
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
          { name: "Sangeet", type: "SANGEET", startsAt: "2027-02-13T13:30:00.000Z" },
          cookie,
        ),
      )
    ).json()
  ).data;
  return { cookie, wedding, membershipId: membership!._id.toString(), event };
}

describe("organiser photo ingestion", () => {
  test("creates required indexes, enforces validation & quotas, confirms idempotently within grace window, and prevents tombstone resurrection", async () => {
    const wedA = await setupWedding("photo-a");
    const wedB = await setupWedding("photo-b");
    await getPhotoModel().init();

    const indexes = await getPhotoModel().collection.indexes();
    expect(indexes.find((i) => i.key?.uploadKey === 1)?.unique).toBe(true);
    expect(indexes.find((i) => i.key?.objectKey === 1)?.unique).toBe(true);
    expect(indexes.some((i) => i.key?.weddingId === 1 && i.key?.status === 1 && i.key?.createdAt === -1)).toBe(true);
    expect(indexes.some((i) => i.key?.weddingId === 1 && i.key?.status === 1 && i.key?.eventId === 1)).toBe(true);

    // Unauthenticated rejected
    expect(
      (
        await issuePhotoHandler(
          makeJson("/api/photos/upload-url", "POST", {
            originalFilename: "a.jpg",
            contentType: "image/jpeg",
            sizeBytes: 1000,
          }),
        )
      ).status,
    ).toBe(401);

    // Foreign event, invalid MIME, zero bytes, oversized rejected
    for (const bad of [
      { eventId: wedB.event.id, originalFilename: "a.jpg", contentType: "image/jpeg", sizeBytes: 1000 },
      { originalFilename: "a.gif", contentType: "image/gif", sizeBytes: 1000 },
      { originalFilename: "a.jpg", contentType: "image/jpeg", sizeBytes: 0 },
      { originalFilename: "a.jpg", contentType: "image/jpeg", sizeBytes: 10 * 1024 * 1024 + 1 },
    ]) {
      expect(
        (await issuePhotoHandler(makeJson("/api/photos/upload-url", "POST", bad, wedA.cookie)))
          .status,
      ).toBe(400);
    }

    // Issue upload for active event
    const issueRes = await issuePhotoHandler(
      makeJson(
        "/api/photos/upload-url",
        "POST",
        {
          eventId: wedA.event.id,
          originalFilename: "../unsafe/sangeet.jpg",
          contentType: "image/jpeg",
          sizeBytes: 50_000,
        },
        wedA.cookie,
      ),
    );
    expect(issueRes.status).toBe(201);
    expect(issueRes.headers.get("cache-control")).toBe("no-store");
    const issued = (await issueRes.json()).data;

    // Filename sanitized and staging != final
    const pendingDoc = await getPhotoModel().findById(issued.photoId).lean();
    expect(pendingDoc?.originalFilename).toBe("sangeet.jpg");
    expect(pendingDoc?.status).toBe("PENDING");
    expect(pendingDoc?.uploadKey).not.toBe(pendingDoc?.objectKey);

    // Foreign wedding cannot confirm Wedding A's photo
    expect(
      (
        await confirmPhotoHandler(
          makeJson(
            "/api/photos/confirm",
            "POST",
            { photoId: issued.photoId, fileId: "ik_p1" },
            wedB.cookie,
          ),
        )
      ).status,
    ).toBe(404);

    // Confirm succeeds inside grace window (e.g., 12 hours after 10-min upload expiry)
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            fileId: "ik_p1",
            filePath: `${issued.folder}/${issued.fileName}`,
            name: issued.fileName,
            size: 50_000,
            fileType: "image",
            mime: "image/jpeg",
            isPrivateFile: true,
            width: 1600,
            height: 1200,
          }),
          { status: 200 },
        ),
      )
      .mockResolvedValueOnce(new Response(null, { status: 204 }));

    const withinGrace = new Date(new Date(issued.expiresAt).getTime() + 12 * 60 * 60 * 1000);
    const confirmed = await confirmMemberPhotoUpload(
      wedA.wedding.id,
      { photoId: issued.photoId, fileId: "ik_p1" },
      withinGrace,
    );
    expect(confirmed).toMatchObject({
      id: issued.photoId,
      status: "READY",
      width: 1600,
      height: 1200,
    });
    expect(confirmed.url).toContain("ik-t=");
    expect(fetchMock).toHaveBeenCalledTimes(2);

    // Duplicate confirm with SAME fileId is idempotent (no extra ImageKit calls)
    const dupSame = await confirmMemberPhotoUpload(wedA.wedding.id, {
      photoId: issued.photoId,
      fileId: "ik_p1",
    });
    expect(dupSame.id).toBe(issued.photoId);
    expect(fetchMock).toHaveBeenCalledTimes(2);

    // Duplicate confirm with DIFFERENT fileId returns 409 CONFLICT
    await expect(
      confirmMemberPhotoUpload(wedA.wedding.id, {
        photoId: issued.photoId,
        fileId: "ik_other",
      }),
    ).rejects.toMatchObject({ status: 409 });

    // Tombstone protection: DELETED photo cannot be resurrected by late confirmation
    const tombIssued = await issueMemberPhotoUpload(
      { weddingId: wedA.wedding.id, membershipId: wedA.membershipId },
      { eventId: null, originalFilename: "tomb.png", contentType: "image/png", sizeBytes: 4000 },
    );
    await getPhotoModel().updateOne(
      { _id: new Types.ObjectId(tombIssued.photoId) },
      { $set: { status: "DELETED", deletedAt: new Date() } },
    );
    await expect(
      confirmMemberPhotoUpload(wedA.wedding.id, {
        photoId: tombIssued.photoId,
        fileId: "ik_tomb",
      }),
    ).rejects.toMatchObject({ status: 409 });
    expect((await getPhotoModel().findById(tombIssued.photoId).lean())?.status).toBe("DELETED");

    // Past 24h post-expiry grace window -> rejected
    const expiredIssued = await issueMemberPhotoUpload(
      { weddingId: wedA.wedding.id, membershipId: wedA.membershipId },
      { eventId: null, originalFilename: "late.webp", contentType: "image/webp", sizeBytes: 4000 },
    );
    await expect(
      confirmMemberPhotoUpload(
        wedA.wedding.id,
        { photoId: expiredIssued.photoId, fileId: "ik_late" },
        new Date(new Date(expiredIssued.expiresAt).getTime() + PHOTO_CONFIRM_GRACE_MS + 1000),
      ),
    ).rejects.toMatchObject({ status: 400 });

    // Archived event rejected on new upload issuance
    await archiveEventHandler(
      makeJson(`/api/events/${wedA.event.id}`, "DELETE", undefined, wedA.cookie),
      { params: Promise.resolve({ eventId: wedA.event.id }) },
    );
    expect(
      (
        await issuePhotoHandler(
          makeJson(
            "/api/photos/upload-url",
            "POST",
            {
              eventId: wedA.event.id,
              originalFilename: "old.jpg",
              contentType: "image/jpeg",
              sizeBytes: 1000,
            },
            wedA.cookie,
          ),
        )
      ).status,
    ).toBe(400);

    // Member upload quota limit (120/15m) enforced
    const quotaNow = new Date("2027-02-01T10:00:00.000Z");
    await mongoose.connection.db!.collection("rate_limit_counters").deleteMany({});
    for (let i = 0; i < MEMBER_PHOTO_UPLOAD_LIMIT; i += 1) {
      await issueMemberPhotoUpload(
        { weddingId: wedB.wedding.id, membershipId: wedB.membershipId },
        { eventId: null, originalFilename: `p${i}.jpg`, contentType: "image/jpeg", sizeBytes: 1000 },
        quotaNow,
      );
    }
    await expect(
      issueMemberPhotoUpload(
        { weddingId: wedB.wedding.id, membershipId: wedB.membershipId },
        { eventId: null, originalFilename: "over.jpg", contentType: "image/jpeg", sizeBytes: 1000 },
        quotaNow,
      ),
    ).rejects.toMatchObject({ status: 429, code: "RATE_LIMITED" });
  }, 30_000);
});
