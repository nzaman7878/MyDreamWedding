// @vitest-environment node
import { createHmac } from "node:crypto";
import { afterEach, describe, expect, test, vi } from "vitest";
import {
  createImageKitUploadAuth,
  deleteImageKitFile,
  moveImageKitFile,
  signImageKitPrivateUrl,
  verifyStagedImageKitUpload,
} from "../../src/server/storage/imagekit";

const PRIVATE_KEY = "private_test_imagekit_key";
const PUBLIC_KEY = "public_test_imagekit_key";
const ENDPOINT = "https://ik.imagekit.io/mydreamtest";

vi.mock("server-only", () => ({}));
vi.mock("../../src/server/env", () => ({
  getServerEnv: () => ({
    IMAGEKIT_PUBLIC_KEY: PUBLIC_KEY,
    IMAGEKIT_PRIVATE_KEY: PRIVATE_KEY,
    IMAGEKIT_URL_ENDPOINT: ENDPOINT,
  }),
}));

afterEach(() => {
  vi.restoreAllMocks();
});

describe("ImageKit private storage adapter", () => {
  test("creates scoped staging upload auth with independent final paths and valid HMAC-SHA1 signature", () => {
    const now = new Date("2027-01-01T00:00:00.000Z");
    const auth = createImageKitUploadAuth({
      weddingId: "wed_abc123",
      scope: "covers",
      mimeType: "image/jpeg",
      sizeBytes: 250_000,
      now,
    });

    expect(auth.publicKey).toBe(PUBLIC_KEY);
    expect(auth.isPrivateFile).toBe(true);
    expect(auth.folder).toBe("/weddings/wed_abc123/staging/covers");
    expect(auth.finalFolder).toBe("/weddings/wed_abc123/final/covers");
    expect(auth.stagingPath).not.toBe(auth.finalPath);
    expect(auth.expire).toBe(Math.floor(now.getTime() / 1000) + 600);

    const expectedSig = createHmac("sha1", PRIVATE_KEY)
      .update(`${auth.token}${auth.expire}`, "utf8")
      .digest("hex");
    expect(auth.signature).toBe(expectedSig);
    expect(JSON.stringify(auth)).not.toContain(PRIVATE_KEY);
  });

  test("rejects invalid file sizes and unsafe wedding identifiers", () => {
    expect(() =>
      createImageKitUploadAuth({
        weddingId: "wed_1",
        scope: "photos",
        mimeType: "image/png",
        sizeBytes: 0,
      }),
    ).toThrow(/1 byte and 10 MiB/);
    expect(() =>
      createImageKitUploadAuth({
        weddingId: "wed_1",
        scope: "photos",
        mimeType: "image/png",
        sizeBytes: 10 * 1024 * 1024 + 1,
      }),
    ).toThrow(/1 byte and 10 MiB/);
    expect(() =>
      createImageKitUploadAuth({
        weddingId: "../escape",
        scope: "photos",
        mimeType: "image/webp",
        sizeBytes: 500,
      }),
    ).toThrow(/Invalid wedding identifier/);
  });

  test("verifies staged file metadata strictly and rejects expiry, non-private, path, size, and MIME mismatches", async () => {
    const validNow = new Date("2027-01-01T00:05:00.000Z");
    const expiresAt = new Date("2027-01-01T00:10:00.000Z");
    const stagingPath = "/weddings/wed_1/staging/photos/abc.jpg";

    // Expired authorization rejected before hitting ImageKit API
    const fetchMock = vi.spyOn(globalThis, "fetch");
    await expect(
      verifyStagedImageKitUpload({
        fileId: "file_1",
        expectedStagingPath: stagingPath,
        expectedMimeType: "image/jpeg",
        expiresAt,
        now: new Date("2027-01-01T00:11:00.000Z"),
      }),
    ).rejects.toThrow(/expired/);
    expect(fetchMock).not.toHaveBeenCalled();

    // Public (non-private) file rejected
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          fileId: "file_1",
          filePath: stagingPath,
          name: "abc.jpg",
          size: 1000,
          fileType: "image",
          mime: "image/jpeg",
          isPrivateFile: false,
        }),
        { status: 200 },
      ),
    );
    await expect(
      verifyStagedImageKitUpload({
        fileId: "file_1",
        expectedStagingPath: stagingPath,
        expectedMimeType: "image/jpeg",
        expiresAt,
        now: validNow,
      }),
    ).rejects.toThrow(/private file/);

    // Size mismatch rejected
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          fileId: "file_1",
          filePath: stagingPath,
          name: "abc.jpg",
          size: 999,
          fileType: "image",
          mime: "image/jpeg",
          isPrivateFile: true,
        }),
        { status: 200 },
      ),
    );
    await expect(
      verifyStagedImageKitUpload({
        fileId: "file_1",
        expectedStagingPath: stagingPath,
        expectedMimeType: "image/jpeg",
        expectedSizeBytes: 1000,
        expiresAt,
        now: validNow,
      }),
    ).rejects.toThrow(/size does not match/);

    // MIME mismatch rejected
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          fileId: "file_1",
          filePath: stagingPath,
          name: "abc.jpg",
          size: 1000,
          fileType: "image",
          mime: "image/png",
          isPrivateFile: true,
        }),
        { status: 200 },
      ),
    );
    await expect(
      verifyStagedImageKitUpload({
        fileId: "file_1",
        expectedStagingPath: stagingPath,
        expectedMimeType: "image/jpeg",
        expiresAt,
        now: validNow,
      }),
    ).rejects.toThrow(/does not match the declared content type/);

    // Valid staged image succeeds
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          fileId: "file_1",
          filePath: stagingPath,
          name: "abc.jpg",
          size: 1000,
          fileType: "image",
          mime: "image/jpeg",
          isPrivateFile: true,
          width: 1200,
          height: 800,
        }),
        { status: 200 },
      ),
    );
    const verified = await verifyStagedImageKitUpload({
      fileId: "file_1",
      expectedStagingPath: stagingPath,
      expectedMimeType: "image/jpeg",
      expectedSizeBytes: 1000,
      expiresAt,
      now: validNow,
    });
    expect(verified).toMatchObject({ fileId: "file_1", size: 1000, isPrivateFile: true });
  });

  test("moves staged files, handles move failure, deletes idempotently, and signs expiring private URLs", async () => {
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(new Response(null, { status: 204 }))
      .mockResolvedValueOnce(new Response("boom", { status: 500 }))
      .mockResolvedValueOnce(new Response(null, { status: 204 }))
      .mockResolvedValueOnce(new Response(null, { status: 404 }));

    const movedPath = await moveImageKitFile(
      "/weddings/w1/staging/covers/a.jpg",
      "/weddings/w1/final/covers",
    );
    expect(movedPath).toBe("/weddings/w1/final/covers/a.jpg");

    await expect(
      moveImageKitFile("/weddings/w1/staging/covers/a.jpg", "/weddings/w1/final/covers"),
    ).rejects.toMatchObject({ status: 503, code: "EXTERNAL_SERVICE_ERROR" });

    expect(await deleteImageKitFile("file_1")).toEqual({ deleted: true });
    expect(await deleteImageKitFile("file_missing")).toEqual({ deleted: false });

    const now = new Date("2027-01-01T00:00:00.000Z");
    const expectedExp = String(Math.floor(now.getTime() / 1000) + 900);
    const signed = signImageKitPrivateUrl({
      filePath: "/weddings/w1/final/covers/a.jpg",
      expireSeconds: 900,
      now,
      attachment: true,
    });
    const pathToSign = "weddings/w1/final/covers/a.jpg?ik-attachment=true";
    const expectedSig = createHmac("sha1", PRIVATE_KEY)
      .update(`${pathToSign}${expectedExp}`, "utf8")
      .digest("hex");
    expect(signed).toBe(
      `${ENDPOINT}/${pathToSign}&ik-t=${expectedExp}&ik-s=${expectedSig}`,
    );
    expect(fetchMock).toHaveBeenCalledTimes(4);
  });
});
