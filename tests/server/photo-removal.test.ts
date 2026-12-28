// @vitest-environment node
import { existsSync } from "node:fs";
import mongoose, { Types } from "mongoose";
import { MongoMemoryReplSet } from "mongodb-memory-server-core";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import { POST as signupHandler } from "../../src/app/api/auth/signup/route";
import { GET as downloadPhotoHandler } from "../../src/app/api/photos/[photoId]/download/route";
import { DELETE as deletePhotoHandler } from "../../src/app/api/photos/[photoId]/route";
import { POST as confirmPhotoHandler } from "../../src/app/api/photos/confirm/route";
import { GET as listPhotosHandler } from "../../src/app/api/photos/route";
import { POST as createWeddingHandler } from "../../src/app/api/wedding/route";
import { getPhotoModel } from "../../src/modules/photos/models";
import { getWeddingMembershipModel } from "../../src/modules/wedding/models";

vi.mock("server-only", () => ({}));
vi.mock("../../src/server/env", () => ({
  getServerEnv: () => ({
    MONGODB_URI: replica.getUri("wedding_photo_removal_test"),
    APP_URL: "https://mydreamwedding.example",
    TOKEN_HMAC_SECRET: "photo-removal-hmac-secret-at-least-32-chars",
    IMAGEKIT_PUBLIC_KEY: "public_test_key",
    IMAGEKIT_PRIVATE_KEY: "private_test_key",
    IMAGEKIT_URL_ENDPOINT: "https://ik.imagekit.io/testremoval",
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

afterEach(() => {
  vi.restoreAllMocks();
});

function makeJson(url: string, method: string, body?: unknown, cookie?: string, origin = ORIGIN) {
  const headers = new Headers({ origin });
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
  return { cookie, wedding, membershipId: membership!._id.toString() };
}

describe("photo removal and metadata tombstones", () => {
  test("enforces tenant/CSRF checks, preserves metadata on storage failure, tombstones on retry, and blocks late confirmation", async () => {
    const wedA = await setupWedding("rem-a");
    const wedB = await setupWedding("rem-b");
    const Photo = getPhotoModel();
    const now = new Date("2027-02-13T12:00:00.000Z");

    const readyPhoto = await Photo.create({
      weddingId: new Types.ObjectId(wedA.wedding.id),
      eventId: null,
      uploadedByType: "MEMBER",
      uploadedByMembershipId: new Types.ObjectId(wedA.membershipId),
      originalFilename: "ceremony.jpg",
      contentType: "image/jpeg",
      sizeBytes: 12_345,
      uploadKey: `/weddings/${wedA.wedding.id}/staging/photos/c1.jpg`,
      objectKey: `/weddings/${wedA.wedding.id}/final/photos/c1.jpg`,
      imagekitFileId: "ik_file_ready_1",
      width: 1200,
      height: 800,
      status: "READY",
      uploadExpiresAt: now,
      confirmedAt: now,
      deletedAt: null,
    });

    const pendingPhoto = await Photo.create({
      weddingId: new Types.ObjectId(wedA.wedding.id),
      eventId: null,
      uploadedByType: "MEMBER",
      uploadedByMembershipId: new Types.ObjectId(wedA.membershipId),
      originalFilename: "late.jpg",
      contentType: "image/jpeg",
      sizeBytes: 8_000,
      uploadKey: `/weddings/${wedA.wedding.id}/staging/photos/p1.jpg`,
      objectKey: `/weddings/${wedA.wedding.id}/final/photos/p1.jpg`,
      imagekitFileId: null,
      width: null,
      height: null,
      status: "PENDING",
      uploadExpiresAt: new Date(Date.now() + 600_000),
      confirmedAt: null,
      deletedAt: null,
    });

    const readyId = readyPhoto._id.toString();
    const pendingId = pendingPhoto._id.toString();

    const fetchMock = vi.spyOn(globalThis, "fetch");

    // 1. Cross-origin DELETE is rejected with 403 and does not touch storage
    const csrfRes = await deletePhotoHandler(
      makeJson(`/api/photos/${readyId}`, "DELETE", undefined, wedA.cookie, "https://evil.example"),
      { params: Promise.resolve({ photoId: readyId }) },
    );
    expect(csrfRes.status).toBe(403);
    expect(fetchMock).not.toHaveBeenCalled();

    // 2. Unauthenticated DELETE is rejected with 401
    const unauthRes = await deletePhotoHandler(
      makeJson(`/api/photos/${readyId}`, "DELETE"),
      { params: Promise.resolve({ photoId: readyId }) },
    );
    expect(unauthRes.status).toBe(401);
    expect(fetchMock).not.toHaveBeenCalled();

    // 3. Foreign wedding DELETE fails with 404 and does NOT call ImageKit
    const foreignRes = await deletePhotoHandler(
      makeJson(`/api/photos/${readyId}`, "DELETE", undefined, wedB.cookie),
      { params: Promise.resolve({ photoId: readyId }) },
    );
    expect(foreignRes.status).toBe(404);
    expect(fetchMock).not.toHaveBeenCalled();

    // 4. Storage failure (500 from ImageKit) returns retryable 503 and preserves DB metadata
    fetchMock.mockResolvedValueOnce(new Response("ImageKit outage", { status: 500 }));
    const failRes = await deletePhotoHandler(
      makeJson(`/api/photos/${readyId}`, "DELETE", undefined, wedA.cookie),
      { params: Promise.resolve({ photoId: readyId }) },
    );
    expect(failRes.status).toBe(503);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0]?.[0]).toBe(
      "https://api.imagekit.io/v1/files/ik_file_ready_1",
    );
    expect(fetchMock.mock.calls[0]?.[1]?.method).toBe("DELETE");

    const preserved = await Photo.findById(readyPhoto._id).lean();
    expect(preserved?.status).toBe("READY");
    expect(preserved?.deletedAt).toBeNull();

    // 5. Retry succeeds (even if ImageKit now returns 404 indicating prior removal)
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 404 }));
    const okRes = await deletePhotoHandler(
      makeJson(`/api/photos/${readyId}`, "DELETE", undefined, wedA.cookie),
      { params: Promise.resolve({ photoId: readyId }) },
    );
    expect(okRes.status).toBe(200);
    expect(okRes.headers.get("cache-control")).toBe("no-store");
    expect(await okRes.json()).toEqual({ success: true });

    // Metadata is retained as a DELETED tombstone (NOT physically removed)
    const tombstone = await Photo.findById(readyPhoto._id).lean();
    expect(tombstone).not.toBeNull();
    expect(tombstone?.status).toBe("DELETED");
    expect(tombstone?.deletedAt).toBeInstanceOf(Date);

    // Repeat DELETE on already tombstoned photo is idempotent and skips ImageKit
    const callsBeforeRepeat = fetchMock.mock.calls.length;
    const repeatRes = await deletePhotoHandler(
      makeJson(`/api/photos/${readyId}`, "DELETE", undefined, wedA.cookie),
      { params: Promise.resolve({ photoId: readyId }) },
    );
    expect(repeatRes.status).toBe(200);
    expect(fetchMock.mock.calls.length).toBe(callsBeforeRepeat);

    // Deleted photo is excluded from READY listing & download returns 404
    const listBody = await (
      await listPhotosHandler(makeJson("/api/photos", "GET", undefined, wedA.cookie))
    ).json();
    expect(listBody.data).toHaveLength(0);

    const dlRes = await downloadPhotoHandler(
      makeJson(`/api/photos/${readyId}/download`, "GET", undefined, wedA.cookie),
      { params: Promise.resolve({ photoId: readyId }) },
    );
    expect(dlRes.status).toBe(404);

    // 6. Deleting a PENDING upload tombstones it and blocks late confirmation from restoring it
    const pendingDelRes = await deletePhotoHandler(
      makeJson(`/api/photos/${pendingId}`, "DELETE", undefined, wedA.cookie),
      { params: Promise.resolve({ photoId: pendingId }) },
    );
    expect(pendingDelRes.status).toBe(200);
    const pendingTombstone = await Photo.findById(pendingPhoto._id).lean();
    expect(pendingTombstone?.status).toBe("DELETED");

    const lateConfirmRes = await confirmPhotoHandler(
      makeJson(
        "/api/photos/confirm",
        "POST",
        { photoId: pendingId, fileId: "ik_late_file" },
        wedA.cookie,
      ),
    );
    expect(lateConfirmRes.status).toBe(409);

    const stillDeleted = await Photo.findById(pendingPhoto._id).lean();
    expect(stillDeleted?.status).toBe("DELETED");
    expect(stillDeleted?.imagekitFileId).toBeNull();
  }, 25_000);
});
