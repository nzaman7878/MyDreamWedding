// @vitest-environment node
import { existsSync } from "node:fs";
import mongoose, { Types } from "mongoose";
import { MongoMemoryReplSet } from "mongodb-memory-server-core";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import { POST as signupHandler } from "../../src/app/api/auth/signup/route";
import { POST as createEventHandler } from "../../src/app/api/events/route";
import { GET as listOrganiserPhotosHandler } from "../../src/app/api/photos/route";
import { POST as confirmGuestUploadHandler } from "../../src/app/api/public/gallery/[token]/confirm/route";
import { POST as issueGuestUploadHandler } from "../../src/app/api/public/gallery/[token]/upload-url/route";
import {
  GET as getGalleryHandler,
  PATCH as patchGalleryHandler,
} from "../../src/app/api/wedding/gallery/route";
import { POST as createWeddingHandler } from "../../src/app/api/wedding/route";
import { GUEST_PHOTO_IP_LIMIT } from "../../src/modules/gallery/service";
import { PHOTO_QUOTA_WINDOW_MS } from "../../src/modules/photos/service";
import { getPhotoModel } from "../../src/modules/photos/models";
import { hashToken } from "../../src/server/security/crypto";

vi.mock("server-only", () => ({}));
vi.mock("../../src/server/env", () => ({
  getServerEnv: () => ({
    MONGODB_URI: replica.getUri("wedding_guest_uploads_test"),
    APP_URL: "https://mydreamwedding.example",
    TOKEN_HMAC_SECRET: "guest-uploads-hmac-secret-at-least-32-chars",
    IMAGEKIT_PUBLIC_KEY: "public_test_key",
    IMAGEKIT_PRIVATE_KEY: "private_test_key",
    IMAGEKIT_URL_ENDPOINT: "https://ik.imagekit.io/testguestup",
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

function makeJson(
  url: string,
  method: string,
  body?: unknown,
  cookie?: string,
  origin = ORIGIN,
  ip = "203.0.113.10",
) {
  const headers = new Headers({ origin, "x-forwarded-for": ip });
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
  const event = (
    await (
      await createEventHandler(
        makeJson(
          "/api/events",
          "POST",
          { name: "Sangeet", type: "SANGEET", startsAt: "2027-02-13T14:00:00.000Z" },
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
  return { cookie, wedding, event, token };
}

describe("guest gallery photo uploads", () => {
  test("verifies uploads, isolates galleries, rejects disabled-between-steps, enforces quotas, and surfaces photos to organisers", async () => {
    const wedA = await setupWedding("gu-a");
    const wedB = await setupWedding("gu-b");
    const Photo = getPhotoModel();

    // 1. Disabled uploads rejected (403) + CSRF rejected (403)
    const csrfRes = await issueGuestUploadHandler(
      makeJson(
        `/api/public/gallery/${wedA.token}/upload-url`,
        "POST",
        {
          eventId: wedA.event.id,
          originalFilename: "dance.jpg",
          contentType: "image/jpeg",
          sizeBytes: 12_000,
        },
        undefined,
        "https://evil.example",
      ),
      { params: Promise.resolve({ token: wedA.token }) },
    );
    expect(csrfRes.status).toBe(403);

    const disabledRes = await issueGuestUploadHandler(
      makeJson(`/api/public/gallery/${wedA.token}/upload-url`, "POST", {
        eventId: wedA.event.id,
        originalFilename: "dance.jpg",
        contentType: "image/jpeg",
        sizeBytes: 12_000,
      }),
      { params: Promise.resolve({ token: wedA.token }) },
    );
    expect(disabledRes.status).toBe(403);
    expect(disabledRes.headers.get("cache-control")).toBe("no-store");

    // Enable gallery & guest uploads for A and B
    await patchGalleryHandler(
      makeJson(
        "/api/wedding/gallery",
        "PATCH",
        { isEnabled: true, guestUploadsEnabled: true },
        wedA.cookie,
      ),
    );
    await patchGalleryHandler(
      makeJson(
        "/api/wedding/gallery",
        "PATCH",
        { isEnabled: true, guestUploadsEnabled: true },
        wedB.cookie,
      ),
    );

    // 2. Foreign eventId rejected with 400
    expect(
      (
        await issueGuestUploadHandler(
          makeJson(`/api/public/gallery/${wedA.token}/upload-url`, "POST", {
            eventId: wedB.event.id,
            originalFilename: "dance.jpg",
            contentType: "image/jpeg",
            sizeBytes: 12_000,
          }),
          { params: Promise.resolve({ token: wedA.token }) },
        )
      ).status,
    ).toBe(400);

    // 3. Issue -> Mock ImageKit -> Confirm -> Visible to organiser
    const issueRes = await issueGuestUploadHandler(
      makeJson(`/api/public/gallery/${wedA.token}/upload-url`, "POST", {
        eventId: wedA.event.id,
        originalFilename: "sangeet-dance.jpg",
        contentType: "image/jpeg",
        sizeBytes: 12_000,
        uploadedByName: "Rohan Sharma",
      }),
      { params: Promise.resolve({ token: wedA.token }) },
    );
    expect(issueRes.status).toBe(201);
    const issued = (await issueRes.json()).data;
    expect(issued.isPrivateFile).toBe(true);

    // Wrong gallery token cannot confirm wedding A's photoId (404)
    expect(
      (
        await confirmGuestUploadHandler(
          makeJson(`/api/public/gallery/${wedB.token}/confirm`, "POST", {
            photoId: issued.photoId,
            fileId: "ik_guest_1",
          }),
          { params: Promise.resolve({ token: wedB.token }) },
        )
      ).status,
    ).toBe(404);

    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            fileId: "ik_guest_1",
            filePath: `${issued.folder}/${issued.fileName}`,
            name: issued.fileName,
            size: 12_000,
            fileType: "image",
            mime: "image/jpeg",
            isPrivateFile: true,
            width: 1080,
            height: 720,
          }),
          { status: 200 },
        ),
      )
      .mockResolvedValueOnce(new Response("{}", { status: 200 }));

    const confirmRes = await confirmGuestUploadHandler(
      makeJson(`/api/public/gallery/${wedA.token}/confirm`, "POST", {
        photoId: issued.photoId,
        fileId: "ik_guest_1",
      }),
      { params: Promise.resolve({ token: wedA.token }) },
    );
    expect(confirmRes.status).toBe(200);
    expect(confirmRes.headers.get("referrer-policy")).toBe("no-referrer");
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const confirmed = (await confirmRes.json()).data;
    expect(confirmed.id).toBe(issued.photoId);

    // Idempotent repeat confirm succeeds without re-calling ImageKit
    const repeatRes = await confirmGuestUploadHandler(
      makeJson(`/api/public/gallery/${wedA.token}/confirm`, "POST", {
        photoId: issued.photoId,
        fileId: "ik_guest_1",
      }),
      { params: Promise.resolve({ token: wedA.token }) },
    );
    expect(repeatRes.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(2);

    // Organiser immediately sees the guest photo in /api/photos
    const orgPhotos = (
      await (
        await listOrganiserPhotosHandler(
          makeJson("/api/photos", "GET", undefined, wedA.cookie),
        )
      ).json()
    ).data;
    expect(orgPhotos).toHaveLength(1);
    expect(orgPhotos[0].id).toBe(issued.photoId);
    expect(orgPhotos[0].uploadedByType).toBe("GUEST");
    expect(orgPhotos[0].uploadedByName).toBe("Rohan Sharma");

    // 4. Disabled uploads between issue and confirm -> rejected with 403 and stays PENDING
    const midIssue = (
      await (
        await issueGuestUploadHandler(
          makeJson(`/api/public/gallery/${wedA.token}/upload-url`, "POST", {
            eventId: null,
            originalFilename: "mid-toggle.jpg",
            contentType: "image/jpeg",
            sizeBytes: 9_000,
          }),
          { params: Promise.resolve({ token: wedA.token }) },
        )
      ).json()
    ).data;

    await patchGalleryHandler(
      makeJson("/api/wedding/gallery", "PATCH", { guestUploadsEnabled: false }, wedA.cookie),
    );

    const midConfirmRes = await confirmGuestUploadHandler(
      makeJson(`/api/public/gallery/${wedA.token}/confirm`, "POST", {
        photoId: midIssue.photoId,
        fileId: "ik_mid_1",
      }),
      { params: Promise.resolve({ token: wedA.token }) },
    );
    expect(midConfirmRes.status).toBe(403);
    const pendingDoc = await Photo.findById(new Types.ObjectId(midIssue.photoId)).lean();
    expect(pendingDoc?.status).toBe("PENDING");

    // 5. Guest IP quota exhaustion returns 429 with Retry-After
    await patchGalleryHandler(
      makeJson("/api/wedding/gallery", "PATCH", { guestUploadsEnabled: true }, wedA.cookie),
    );
    const ipKey = "203.0.113.55";
    const windowStartMs = Math.floor(Date.now() / PHOTO_QUOTA_WINDOW_MS) * PHOTO_QUOTA_WINDOW_MS;
    const keyHash = hashToken(ipKey, "rate-limit:photos:guest-upload:ip");
    await mongoose.connection.db!.collection("rate_limit_counters").insertOne({
      _id: `photos:guest-upload:ip:${windowStartMs}:${keyHash}` as unknown as mongoose.Types.ObjectId,
      count: GUEST_PHOTO_IP_LIMIT,
      expiresAt: new Date(windowStartMs + PHOTO_QUOTA_WINDOW_MS),
    });

    const quotaRes = await issueGuestUploadHandler(
      makeJson(
        `/api/public/gallery/${wedA.token}/upload-url`,
        "POST",
        {
          eventId: null,
          originalFilename: "quota.jpg",
          contentType: "image/jpeg",
          sizeBytes: 5_000,
        },
        undefined,
        ORIGIN,
        ipKey,
      ),
      { params: Promise.resolve({ token: wedA.token }) },
    );
    expect(quotaRes.status).toBe(429);
  }, 25_000);
});
