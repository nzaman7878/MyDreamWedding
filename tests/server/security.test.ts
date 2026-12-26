// @vitest-environment node
import { afterEach, describe, expect, test, vi } from "vitest";
import { isApiError } from "../../src/server/http/errors";
import { logger, redactPath, redactString, redactValue } from "../../src/server/logging/logger";
import {
  generateToken,
  hashPassword,
  hashToken,
  hmacSha256,
  timingSafeEqualString,
  verifyPassword,
} from "../../src/server/security/crypto";
import { assertSameOrigin, isOriginAllowed } from "../../src/server/security/origin";

vi.mock("server-only", () => ({}));
vi.mock("../../src/server/env", () => ({
  getServerEnv: () => ({
    APP_URL: "https://mydreamwedding.com",
    TOKEN_HMAC_SECRET: "test-hmac-secret-at-least-32-characters-long",
  }),
}));

afterEach(() => {
  vi.restoreAllMocks();
});

describe("crypto utilities", () => {
  test("generateToken returns distinct high-entropy base64url tokens", () => {
    const first = generateToken();
    const second = generateToken();
    expect(first).not.toBe(second);
    expect(first).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(() => generateToken(8)).toThrow(RangeError);
  });

  test("hashToken produces domain-separated deterministic HMAC digests", () => {
    const raw = "example-raw-token";
    const sessionHash = hashToken(raw, "session");
    const resetHash = hashToken(raw, "password-reset");

    expect(sessionHash).toMatch(/^[a-f0-9]{64}$/);
    expect(sessionHash).toBe(hashToken(raw, "session"));
    expect(sessionHash).not.toBe(resetHash);
    expect(sessionHash).not.toBe(hmacSha256(raw));
  });

  test("timingSafeEqualString compares strings accurately regardless of length", () => {
    expect(timingSafeEqualString("abc123", "abc123")).toBe(true);
    expect(timingSafeEqualString("abc123", "abc124")).toBe(false);
    expect(timingSafeEqualString("short", "much-longer-string")).toBe(false);
  });

  test("hashPassword and verifyPassword use salted scrypt hashes and reject bad inputs", async () => {
    const hashA = await hashPassword("Sangeet@2027!");
    const hashB = await hashPassword("Sangeet@2027!");

    expect(hashA).toMatch(/^scrypt\$16384\$8\$1\$/);
    expect(hashA).not.toBe(hashB);
    expect(await verifyPassword("Sangeet@2027!", hashA)).toBe(true);
    expect(await verifyPassword("WrongPassword", hashA)).toBe(false);
    expect(await verifyPassword("Sangeet@2027!", "not-a-valid-hash")).toBe(false);
    expect(await verifyPassword("", hashA)).toBe(false);
    await expect(hashPassword("")).rejects.toThrow("Password must not be empty");
  });
});

describe("redacted logging", () => {
  test("redactPath strips query strings and hides token-bearing path segments", () => {
    expect(redactPath("/invite/Fkm28KmSx92L?ref=whatsapp")).toBe("/invite/[REDACTED]?[REDACTED]");
    expect(redactPath("/gallery/7hP3kD9aXYZ")).toBe("/gallery/[REDACTED]");
    expect(redactPath("/api/public/invitations/abc123/rsvp")).toBe(
      "/api/public/invitations/[REDACTED]/rsvp",
    );
    expect(redactPath("/api/public/gallery/galToken/upload-url")).toBe(
      "/api/public/gallery/[REDACTED]/upload-url",
    );
    expect(redactPath("/api/public/member-invitations/memTok/accept")).toBe(
      "/api/public/member-invitations/[REDACTED]/accept",
    );
    expect(redactPath("/api/events/507f1f77bcf86cd799439011")).toBe(
      "/api/events/507f1f77bcf86cd799439011",
    );
  });

  test("redactString redacts signed URLs, cookies, bearer tokens, URIs, and paths", () => {
    const signedUrl =
      "https://acct.r2.cloudflarestorage.com/bucket/photo.jpg?X-Amz-Algorithm=AWS4-HMAC-SHA256&X-Amz-Credential=cred123&X-Amz-Signature=sig999";
    const input = [
      `PUT ${signedUrl}`,
      "Cookie: mdw_session=rawSessionSecret123; theme=ivory",
      "Authorization: Bearer jwtOrSecretToken",
      "mongodb+srv://admin:superpass@cluster.example/db",
      "GET /invite/secretGuestToken/rsvp",
      "raw cookie fragment mdw_session=inlineCookieSecret; other=1",
    ].join("\n");

    const redacted = redactString(input);
    expect(redacted).not.toContain("sig999");
    expect(redacted).not.toContain("cred123");
    expect(redacted).not.toContain("r2.cloudflarestorage.com");
    expect(redacted).not.toContain("rawSessionSecret123");
    expect(redacted).not.toContain("inlineCookieSecret");
    expect(redacted).not.toContain("jwtOrSecretToken");
    expect(redacted).not.toContain("superpass");
    expect(redacted).not.toContain("secretGuestToken");
    expect(redacted).toContain("[REDACTED_SIGNED_URL]");
    expect(redacted).toContain("[REDACTED_URI]");
    expect(redacted).toContain("/invite/[REDACTED]/rsvp");
    expect(redacted).toContain("mdw_session=[REDACTED]");
  });

  test("redactValue masks sensitive keys, nested values, Error messages, and cycles", () => {
    const cyclic: Record<string, unknown> = {
      requestId: "req-1",
      password: "MySecretPassword",
      setCookie: "mdw_session=rawTokenValue",
      objectKey: "weddings/w1/photos/p1.jpg",
      signedUrl: "https://example.com/file?X-Amz-Signature=abc",
      route: "/api/public/invitations/rawGuestToken?x=1",
      nested: {
        error: new Error("Failed mongodb://user:pass@localhost/db"),
      },
    };
    cyclic.self = cyclic;

    const redacted = redactValue(cyclic) as Record<string, unknown>;
    expect(redacted.requestId).toBe("req-1");
    expect(redacted.password).toBe("[REDACTED]");
    expect(redacted.setCookie).toBe("[REDACTED]");
    expect(redacted.objectKey).toBe("[REDACTED]");
    expect(redacted.signedUrl).toBe("[REDACTED]");
    expect(redacted.route).toBe("/api/public/invitations/[REDACTED]?[REDACTED]");
    expect((redacted.nested as { error: { message: string } }).error.message).toBe(
      "Failed [REDACTED_URI]",
    );
    expect(redacted.self).toBe("[CIRCULAR]");
  });

  test("logger emits single-line redacted JSON", () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    logger.error("Request failed for /gallery/myGalleryToken", {
      requestId: "req-42",
      cookie: "mdw_session=superSecret",
      status: 500,
    });

    expect(errorSpy).toHaveBeenCalledTimes(1);
    const payload = JSON.parse(String(errorSpy.mock.calls[0]?.[0]));
    expect(payload.level).toBe("error");
    expect(payload.requestId).toBe("req-42");
    expect(payload.status).toBe(500);
    expect(payload.message).toBe("Request failed for /gallery/[REDACTED]");
    expect(payload.cookie).toBe("[REDACTED]");
    expect(JSON.stringify(payload)).not.toContain("myGalleryToken");
    expect(JSON.stringify(payload)).not.toContain("superSecret");
  });
});

describe("same-origin mutation checks", () => {
  test("isOriginAllowed compares normalized origins strictly", () => {
    expect(isOriginAllowed("https://mydreamwedding.com")).toBe(true);
    expect(isOriginAllowed("https://mydreamwedding.com/")).toBe(true);
    expect(isOriginAllowed("http://mydreamwedding.com")).toBe(false);
    expect(isOriginAllowed("https://mydreamwedding.com.evil.test")).toBe(false);
    expect(isOriginAllowed("null")).toBe(false);
    expect(isOriginAllowed("https://localhost:3000", ["https://localhost:3000"])).toBe(true);
  });

  test("safe methods bypass origin checks", () => {
    const getReq = new Request("https://mydreamwedding.com/api/events", { method: "GET" });
    expect(() => assertSameOrigin(getReq)).not.toThrow();
  });

  test("allows mutations from the configured origin or matching same-origin referer", () => {
    const originReq = new Request("https://mydreamwedding.com/api/events", {
      method: "POST",
      headers: { origin: "https://mydreamwedding.com" },
    });
    expect(() => assertSameOrigin(originReq)).not.toThrow();

    const refererReq = new Request("https://mydreamwedding.com/api/events", {
      method: "PATCH",
      headers: {
        "sec-fetch-site": "same-origin",
        referer: "https://mydreamwedding.com/app/events",
      },
    });
    expect(() => assertSameOrigin(refererReq)).not.toThrow();
  });

  test("rejects forbidden, null, cross-site, and missing origins on mutations", () => {
    const cases = [
      new Request("https://mydreamwedding.com/api/events", {
        method: "POST",
        headers: { origin: "https://evil.example" },
      }),
      new Request("https://mydreamwedding.com/api/events", {
        method: "POST",
        headers: { origin: "null" },
      }),
      new Request("https://mydreamwedding.com/api/events", {
        method: "DELETE",
        headers: {
          "sec-fetch-site": "cross-site",
          referer: "https://mydreamwedding.com/app",
        },
      }),
      new Request("https://mydreamwedding.com/api/events", {
        method: "POST",
        headers: { referer: "https://evil.example/page" },
      }),
      new Request("https://mydreamwedding.com/api/events", { method: "POST" }),
    ];

    for (const req of cases) {
      let caught: unknown;
      try {
        assertSameOrigin(req);
      } catch (err) {
        caught = err;
      }
      expect(isApiError(caught)).toBe(true);
      if (isApiError(caught)) {
        expect(caught.status).toBe(403);
        expect(caught.code).toBe("FORBIDDEN");
      }
    }
  });

  test("allowMissingOrigin permits explicit non-browser callers without origin/referer", () => {
    const req = new Request("https://mydreamwedding.com/api/internal/cron/process-emails", {
      method: "POST",
    });
    expect(() => assertSameOrigin(req, { allowMissingOrigin: true })).not.toThrow();

    const forged = new Request("https://mydreamwedding.com/api/internal/cron/process-emails", {
      method: "POST",
      headers: { origin: "https://evil.example" },
    });
    expect(() => assertSameOrigin(forged, { allowMissingOrigin: true })).toThrow();
  });
});
