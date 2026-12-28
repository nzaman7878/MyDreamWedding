// @vitest-environment node
import { existsSync } from "node:fs";
import mongoose from "mongoose";
import { MongoMemoryReplSet } from "mongodb-memory-server-core";
import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import { POST as signupHandler } from "../../src/app/api/auth/signup/route";
import { GET as getPublicWebsiteHandler } from "../../src/app/api/public/weddings/[slug]/route";
import {
  DELETE as deleteLivestreamHandler,
  GET as getLivestreamHandler,
  PATCH as patchLivestreamHandler,
} from "../../src/app/api/wedding/livestream/route";
import { POST as createWeddingHandler } from "../../src/app/api/wedding/route";
import { PATCH as patchWebsiteHandler } from "../../src/app/api/wedding/website/route";
import { parseYouTubeUrl } from "../../src/modules/livestream/youtube";

vi.mock("server-only", () => ({}));
vi.mock("../../src/server/env", () => ({
  getServerEnv: () => ({
    MONGODB_URI: replica.getUri("wedding_livestream_test"),
    APP_URL: "https://mydreamwedding.example",
    TOKEN_HMAC_SECRET: "livestream-test-hmac-secret-at-least-32-chars",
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

describe("parseYouTubeUrl", () => {
  test.each([
    "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
    "https://youtu.be/dQw4w9WgXcQ",
    "https://youtube.com/live/dQw4w9WgXcQ?feature=share",
    "https://m.youtube.com/embed/dQw4w9WgXcQ",
    "https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ",
    "https://youtube.com/shorts/dQw4w9WgXcQ",
  ])("accepts supported URL: %s", (url) => {
    expect(parseYouTubeUrl(url)).toEqual({
      videoId: "dQw4w9WgXcQ",
      watchUrl: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
      embedUrl: "https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?rel=0",
    });
  });

  test.each([
    "https://youtube.com.evil.example/watch?v=dQw4w9WgXcQ",
    "https://evil-youtube.com/watch?v=dQw4w9WgXcQ",
    "https://notyoutu.be/dQw4w9WgXcQ",
    "https://user:pass@youtube.com/watch?v=dQw4w9WgXcQ",
    "javascript:alert(1)",
    "https://www.youtube.com/watch?v=short",
    "https://vimeo.com/123456789",
  ])("rejects lookalike or invalid URL: %s", (url) => {
    expect(parseYouTubeUrl(url)).toBeNull();
  });
});

describe("livestream settings and public exposure", () => {
  test("validates URLs, hides disabled streams and unpublished weddings, and supports deletion", async () => {
    const signupRes = await signupHandler(
      makeJson("/api/auth/signup", "POST", {
        name: "Meera Kapoor",
        email: "live@example.com",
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
    const slug = wedding.website.slug as string;

    expect((await getLivestreamHandler(makeJson("/api/wedding/livestream", "GET"))).status).toBe(
      401,
    );

    // Enabling without URL rejected
    expect(
      (
        await patchLivestreamHandler(
          makeJson("/api/wedding/livestream", "PATCH", { isEnabled: true }, cookie),
        )
      ).status,
    ).toBe(400);

    // Lookalike host rejected
    expect(
      (
        await patchLivestreamHandler(
          makeJson(
            "/api/wedding/livestream",
            "PATCH",
            {
              youtubeUrl: "https://youtube.com.evil.example/watch?v=dQw4w9WgXcQ",
              isEnabled: true,
            },
            cookie,
          ),
        )
      ).status,
    ).toBe(400);

    // Enable valid stream while website is still UNPUBLISHED -> public route returns 404
    const enableRes = await patchLivestreamHandler(
      makeJson(
        "/api/wedding/livestream",
        "PATCH",
        { youtubeUrl: "https://youtu.be/dQw4w9WgXcQ", isEnabled: true },
        cookie,
      ),
    );
    expect(enableRes.status).toBe(200);
    expect((await enableRes.json()).data).toEqual({
      youtubeUrl: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
      embedUrl: "https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?rel=0",
      isEnabled: true,
    });

    expect(
      (
        await getPublicWebsiteHandler(makeJson(`/api/public/weddings/${slug}`, "GET"), {
          params: Promise.resolve({ slug }),
        })
      ).status,
    ).toBe(404);

    // Publish website -> livestream exposed safely with youtube-nocookie embedUrl
    await patchWebsiteHandler(
      makeJson("/api/wedding/website", "PATCH", { isPublished: true }, cookie),
    );
    const liveBody = (
      await (
        await getPublicWebsiteHandler(makeJson(`/api/public/weddings/${slug}`, "GET"), {
          params: Promise.resolve({ slug }),
        })
      ).json()
    ).data;
    expect(liveBody.livestream).toEqual({
      enabled: true,
      youtubeUrl: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
      embedUrl: "https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?rel=0",
    });

    // Disable stream -> hidden on public site even while published
    await patchLivestreamHandler(
      makeJson("/api/wedding/livestream", "PATCH", { isEnabled: false }, cookie),
    );
    const disabledBody = (
      await (
        await getPublicWebsiteHandler(makeJson(`/api/public/weddings/${slug}`, "GET"), {
          params: Promise.resolve({ slug }),
        })
      ).json()
    ).data;
    expect(disabledBody.livestream).toEqual({
      enabled: false,
      youtubeUrl: null,
      embedUrl: null,
    });

    // Remove livestream
    const delRes = await deleteLivestreamHandler(
      makeJson("/api/wedding/livestream", "DELETE", undefined, cookie),
    );
    expect(delRes.status).toBe(200);
    expect(await delRes.json()).toEqual({ success: true });

    const afterDel = (
      await (
        await getLivestreamHandler(makeJson("/api/wedding/livestream", "GET", undefined, cookie))
      ).json()
    ).data;
    expect(afterDel).toEqual({ youtubeUrl: null, embedUrl: null, isEnabled: false });
  }, 25_000);
});
