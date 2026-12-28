// @vitest-environment node
import { existsSync } from "node:fs";
import mongoose, { Types } from "mongoose";
import { MongoMemoryReplSet } from "mongodb-memory-server-core";
import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import { POST as signupHandler } from "../../src/app/api/auth/signup/route";
import { POST as createEventHandler } from "../../src/app/api/events/route";
import { POST as coverAuthHandler } from "../../src/app/api/uploads/covers/auth/route";
import { POST as coverConfirmHandler } from "../../src/app/api/uploads/covers/confirm/route";
import { POST as createWeddingHandler } from "../../src/app/api/wedding/route";
import { getEventModel } from "../../src/modules/events/models";
import { getWeddingModel } from "../../src/modules/wedding/models";

vi.mock("server-only", () => ({}));
vi.mock("../../src/server/env", () => ({
  getServerEnv: () => ({
    MONGODB_URI: replica.getUri("wedding_covers_test"),
    APP_URL: "https://mydreamwedding.example",
    TOKEN_HMAC_SECRET: "covers-test-hmac-secret-at-least-32-chars",
    IMAGEKIT_PUBLIC_KEY: "public_test_key",
    IMAGEKIT_PRIVATE_KEY: "private_test_key",
    IMAGEKIT_URL_ENDPOINT: "https://ik.imagekit.io/testcover",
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
      db.collection("cover_uploads").deleteMany({}),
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
  return { cookie, wedding, event };
}

describe("verified wedding and event cover uploads", () => {
  test("verifies staging uploads before promotion, preserves old cover on failure, and denies foreign confirmations", async () => {
    const wedA = await setupWedding("cov-a");
    const wedB = await setupWedding("cov-b");

    // Foreign event rejected on auth issuance
    expect(
      (
        await coverAuthHandler(
          makeJson(
            "/api/uploads/covers/auth",
            "POST",
            {
              targetType: "EVENT",
              eventId: wedB.event.id,
              mimeType: "image/jpeg",
              sizeBytes: 12000,
            },
            wedA.cookie,
          ),
        )
      ).status,
    ).toBe(404);

    // Issue wedding cover upload auth
    const authRes = await coverAuthHandler(
      makeJson(
        "/api/uploads/covers/auth",
        "POST",
        { targetType: "WEDDING", mimeType: "image/jpeg", sizeBytes: 12000 },
        wedA.cookie,
      ),
    );
    expect(authRes.status).toBe(201);
    const auth = (await authRes.json()).data;
    expect(auth.isPrivateFile).toBe(true);
    expect(auth.folder).toContain(wedA.wedding.id);

    // Foreign wedding cannot confirm Wedding A's uploadId
    expect(
      (
        await coverConfirmHandler(
          makeJson(
            "/api/uploads/covers/confirm",
            "POST",
            { uploadId: auth.uploadId, fileId: "ik_file_1" },
            wedB.cookie,
          ),
        )
      ).status,
    ).toBe(404);

    // Mock successful details + successful move -> sets coverImageObjectKey
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            fileId: "ik_file_1",
            filePath: `${auth.folder}/${auth.fileName}`,
            name: auth.fileName,
            size: 12000,
            fileType: "image",
            mime: "image/jpeg",
            isPrivateFile: true,
          }),
          { status: 200 },
        ),
      )
      .mockResolvedValueOnce(new Response(null, { status: 204 }));

    const confirmRes = await coverConfirmHandler(
      makeJson(
        "/api/uploads/covers/confirm",
        "POST",
        { uploadId: auth.uploadId, fileId: "ik_file_1" },
        wedA.cookie,
      ),
    );
    expect(confirmRes.status).toBe(200);
    const confirmed = (await confirmRes.json()).data;
    expect(confirmed.coverImageUrl).toContain("ik-t=");
    expect(confirmed.coverImageUrl).toContain("ik-s=");

    const weddingAfterFirst = await getWeddingModel().findById(wedA.wedding.id).lean();
    const firstKey = weddingAfterFirst!.coverImageObjectKey;
    expect(firstKey).toContain(`/weddings/${wedA.wedding.id}/final/covers/`);

    // Second upload whose promotion fails -> MUST preserve old cover key!
    const auth2 = (
      await (
        await coverAuthHandler(
          makeJson(
            "/api/uploads/covers/auth",
            "POST",
            { targetType: "WEDDING", mimeType: "image/png", sizeBytes: 5000 },
            wedA.cookie,
          ),
        )
      ).json()
    ).data;

    fetchMock
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            fileId: "ik_file_2",
            filePath: `${auth2.folder}/${auth2.fileName}`,
            name: auth2.fileName,
            size: 5000,
            fileType: "image",
            mime: "image/png",
            isPrivateFile: true,
          }),
          { status: 200 },
        ),
      )
      .mockResolvedValueOnce(new Response("move failed", { status: 500 }));

    const failedConfirm = await coverConfirmHandler(
      makeJson(
        "/api/uploads/covers/confirm",
        "POST",
        { uploadId: auth2.uploadId, fileId: "ik_file_2" },
        wedA.cookie,
      ),
    );
    expect(failedConfirm.status).toBe(503);

    const weddingAfterFail = await getWeddingModel().findById(wedA.wedding.id).lean();
    expect(weddingAfterFail?.coverImageObjectKey).toBe(firstKey);

    // Event cover upload succeeds and writes to event.coverImageObjectKey
    const evAuth = (
      await (
        await coverAuthHandler(
          makeJson(
            "/api/uploads/covers/auth",
            "POST",
            {
              targetType: "EVENT",
              eventId: wedA.event.id,
              mimeType: "image/webp",
              sizeBytes: 8000,
            },
            wedA.cookie,
          ),
        )
      ).json()
    ).data;
    fetchMock
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            fileId: "ik_ev_1",
            filePath: `${evAuth.folder}/${evAuth.fileName}`,
            name: evAuth.fileName,
            size: 8000,
            fileType: "image",
            mime: "image/webp",
            isPrivateFile: true,
          }),
          { status: 200 },
        ),
      )
      .mockResolvedValueOnce(new Response(null, { status: 204 }));

    const evConfirm = await coverConfirmHandler(
      makeJson(
        "/api/uploads/covers/confirm",
        "POST",
        { uploadId: evAuth.uploadId, fileId: "ik_ev_1" },
        wedA.cookie,
      ),
    );
    expect(evConfirm.status).toBe(200);
    const evDoc = await getEventModel()
      .findById(new Types.ObjectId(wedA.event.id))
      .lean();
    expect(evDoc?.coverImageObjectKey).toContain(`/weddings/${wedA.wedding.id}/final/covers/`);
  }, 25_000);
});
