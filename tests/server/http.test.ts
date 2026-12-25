// @vitest-environment node
import { describe, expect, test, vi } from "vitest";
import { z } from "zod";
import {
  ApiError,
  conflictError,
  externalServiceError,
  forbiddenError,
  invalidTokenError,
  isApiError,
  notFoundError,
  rateLimitedError,
  toApiError,
  tokenExpiredError,
  unauthenticatedError,
  uploadError,
  validationError,
} from "../../src/server/http/errors";
import {
  DEFAULT_CURSOR_LIMIT,
  DEFAULT_PAGE,
  DEFAULT_PAGE_LIMIT,
  MAX_CURSOR_LIMIT,
  MAX_PAGE_LIMIT,
  buildCursorPagination,
  buildPagePagination,
  createCursorPaginationSchema,
  createPagePaginationSchema,
  decodeCursor,
  encodeCursor,
  getPageSkip,
  pagePaginationSchema,
} from "../../src/server/http/pagination";
import {
  NO_STORE_HEADERS,
  PRIVATE_TOKEN_HEADERS,
  actionSuccess,
  created,
  cursorList,
  errorResponse,
  list,
  noContent,
  ok,
} from "../../src/server/http/response";
import {
  parseJsonBody,
  parseObjectIdParam,
  parseParams,
  parseQuery,
} from "../../src/server/http/validation";
import { isValidObjectId, objectIdSchema } from "../../src/server/validation/object-id";

vi.mock("server-only", () => ({}));

describe("HTTP response envelopes", () => {
  test("ok returns 200 JSON with data envelope and optional no-store header", async () => {
    const res = ok({ id: "123", name: "Mehendi" }, { noStore: true });
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("application/json; charset=utf-8");
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.json()).toEqual({ data: { id: "123", name: "Mehendi" } });
  });

  test("created returns 201 JSON with data envelope", async () => {
    const res = created({ id: "abc" }, { headers: NO_STORE_HEADERS });
    expect(res.status).toBe(201);
    expect(res.headers.get("content-type")).toBe("application/json; charset=utf-8");
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.json()).toEqual({ data: { id: "abc" } });
  });

  test("list returns 200 JSON with data and page pagination envelope", async () => {
    const pagination = buildPagePagination(2, 50, 186);
    const res = list([{ id: "g1" }], pagination);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("application/json; charset=utf-8");
    expect(await res.json()).toEqual({
      data: [{ id: "g1" }],
      pagination: { page: 2, limit: 50, total: 186, totalPages: 4 },
    });
  });

  test("cursorList returns 200 JSON with data and cursor pagination envelope", async () => {
    const res = cursorList([{ id: "p1" }], buildCursorPagination("next-token", 12));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      data: [{ id: "p1" }],
      pagination: { nextCursor: "next-token", total: 12 },
    });
  });

  test("actionSuccess returns 200 JSON with { success: true }", async () => {
    const res = actionSuccess({ headers: PRIVATE_TOKEN_HEADERS });
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(res.headers.get("referrer-policy")).toBe("no-referrer");
    expect(res.headers.get("x-robots-tag")).toBe("noindex, nofollow");
    expect(await res.json()).toEqual({ success: true });
  });

  test("noContent returns 204 with empty body", async () => {
    const res = noContent({ noStore: true });
    expect(res.status).toBe(204);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(res.headers.get("content-type")).toBeNull();
    expect(await res.text()).toBe("");
  });
});

describe("domain errors and error responses", () => {
  test("error factories produce expected status codes and error codes", () => {
    expect(validationError("Bad input", { email: "Invalid" })).toMatchObject({
      status: 400,
      code: "VALIDATION_ERROR",
      message: "Bad input",
      details: { email: "Invalid" },
    });
    expect(unauthenticatedError()).toMatchObject({ status: 401, code: "UNAUTHENTICATED" });
    expect(forbiddenError()).toMatchObject({ status: 403, code: "FORBIDDEN" });
    expect(notFoundError()).toMatchObject({ status: 404, code: "NOT_FOUND" });
    expect(conflictError("Already exists", "EMAIL_ALREADY_EXISTS")).toMatchObject({
      status: 409,
      code: "EMAIL_ALREADY_EXISTS",
    });
    expect(conflictError("Last admin", "LAST_ADMIN")).toMatchObject({
      status: 409,
      code: "LAST_ADMIN",
    });
    expect(invalidTokenError()).toMatchObject({ status: 400, code: "INVALID_TOKEN" });
    expect(tokenExpiredError()).toMatchObject({ status: 400, code: "TOKEN_EXPIRED" });
    expect(rateLimitedError("Slow down", 12.2)).toMatchObject({
      status: 429,
      code: "RATE_LIMITED",
      headers: { "Retry-After": "13" },
    });
    expect(uploadError()).toMatchObject({ status: 400, code: "UPLOAD_ERROR" });
    expect(externalServiceError("Places down", 502)).toMatchObject({
      status: 502,
      code: "EXTERNAL_SERVICE_ERROR",
    });
  });

  test("errorResponse serializes ApiError with no-store and Retry-After headers", async () => {
    const res = errorResponse(rateLimitedError("Too many RSVP attempts", 30));
    expect(res.status).toBe(429);
    expect(res.headers.get("content-type")).toBe("application/json; charset=utf-8");
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(res.headers.get("retry-after")).toBe("30");
    expect(await res.json()).toEqual({
      error: {
        code: "RATE_LIMITED",
        message: "Too many RSVP attempts",
      },
    });
  });

  test("errorResponse masks unexpected errors without leaking internals", async () => {
    const raw = new Error("mongodb+srv://secret-user:secret-pass@cluster/db");
    expect(isApiError(raw)).toBe(false);
    expect(toApiError(raw).status).toBe(500);

    const res = errorResponse(raw);
    expect(res.status).toBe(500);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const json = await res.json();
    expect(json).toEqual({
      error: {
        code: "INTERNAL_ERROR",
        message: "An unexpected error occurred",
      },
    });
    expect(JSON.stringify(json)).not.toContain("secret-pass");
  });

  test("errorResponse omits empty details objects", async () => {
    const res = errorResponse(new ApiError(400, "VALIDATION_ERROR", "Missing field", { details: {} }));
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({
      error: {
        code: "VALIDATION_ERROR",
        message: "Missing field",
      },
    });
  });
});

describe("ObjectId validation", () => {
  const validId = "507f1f77bcf86cd799439011";

  test("accepts valid 24-character hex ObjectIds", () => {
    expect(isValidObjectId(validId)).toBe(true);
    expect(isValidObjectId(validId.toUpperCase())).toBe(true);
    expect(objectIdSchema.parse(`  ${validId}  `)).toBe(validId);
    expect(parseObjectIdParam(validId, "eventId")).toBe(validId);
  });

  test("rejects 12-character strings and malformed values", () => {
    expect(isValidObjectId("not-an-id-12")).toBe(false);
    expect(isValidObjectId("507f1f77bcf86cd79943901z")).toBe(false);
    expect(isValidObjectId("")).toBe(false);
    expect(isValidObjectId(null)).toBe(false);

    expect(() => parseObjectIdParam("not-an-id-12", "guestId")).toThrow(ApiError);
    try {
      parseObjectIdParam("not-an-id-12", "guestId");
    } catch (error) {
      expect(isApiError(error)).toBe(true);
      if (isApiError(error)) {
        expect(error.status).toBe(400);
        expect(error.code).toBe("VALIDATION_ERROR");
        expect(error.details).toEqual({ guestId: "Must be a valid ID" });
      }
    }
  });
});

describe("request body, query, and param parsing", () => {
  const guestSchema = z.object({
    name: z.string().trim().min(1, "Name is required"),
    maxGuests: z.number().int().min(1, "Must allow at least 1 guest"),
  });

  test("parseJsonBody parses valid JSON and strips undeclared fields", async () => {
    const req = new Request("http://localhost:3000/api/guests", {
      method: "POST",
      headers: { "content-type": "application/json; charset=utf-8" },
      body: JSON.stringify({ name: "  Vikram Patel  ", maxGuests: 4, weddingId: "forged" }),
    });

    const data = await parseJsonBody(req, guestSchema);
    expect(data).toEqual({ name: "Vikram Patel", maxGuests: 4 });
    expect(data).not.toHaveProperty("weddingId");
  });

  test("parseJsonBody rejects non-JSON content types", async () => {
    const req = new Request("http://localhost:3000/api/guests", {
      method: "POST",
      headers: { "content-type": "text/plain" },
      body: '{"name":"Vikram","maxGuests":2}',
    });
    const res = errorResponse(await parseJsonBody(req, guestSchema).catch((e) => e));
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({
      error: {
        code: "VALIDATION_ERROR",
        message: "Content-Type must be application/json",
      },
    });
  });

  test("parseJsonBody rejects empty and malformed JSON bodies", async () => {
    const emptyReq = new Request("http://localhost:3000/api/guests", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "   ",
    });
    const emptyRes = errorResponse(await parseJsonBody(emptyReq, guestSchema).catch((e) => e));
    expect(emptyRes.status).toBe(400);
    expect(await emptyRes.json()).toEqual({
      error: { code: "VALIDATION_ERROR", message: "Request body is required" },
    });

    const badJsonReq = new Request("http://localhost:3000/api/guests", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "{name:}",
    });
    const badJsonRes = errorResponse(await parseJsonBody(badJsonReq, guestSchema).catch((e) => e));
    expect(badJsonRes.status).toBe(400);
    expect(await badJsonRes.json()).toEqual({
      error: { code: "VALIDATION_ERROR", message: "Malformed JSON request body" },
    });
  });

  test("parseJsonBody rejects oversized payloads with 413", async () => {
    const req = new Request("http://localhost:3000/api/guests", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name: "x".repeat(200), maxGuests: 1 }),
    });
    const res = errorResponse(
      await parseJsonBody(req, guestSchema, { maxBytes: 100 }).catch((e) => e),
    );
    expect(res.status).toBe(413);
    expect(await res.json()).toEqual({
      error: { code: "VALIDATION_ERROR", message: "Request body is too large" },
    });
  });

  test("parseJsonBody returns structured field errors without echoing invalid inputs", async () => {
    const req = new Request("http://localhost:3000/api/guests", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name: "", maxGuests: 0 }),
    });
    const res = errorResponse(await parseJsonBody(req, guestSchema).catch((e) => e));
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({
      error: {
        code: "VALIDATION_ERROR",
        message: "Invalid request data",
        details: {
          name: "Name is required",
          maxGuests: "Must allow at least 1 guest",
        },
      },
    });
  });

  test("parseQuery handles single params, repeated params, and ignores prototype keys", () => {
    const schema = z.object({
      search: z.string().optional(),
      eventId: z.union([z.string(), z.array(z.string())]).optional(),
    });
    const url = new URL(
      "http://localhost:3000/api/guests?search=patel&eventId=1&eventId=2&__proto__=pollute",
    );
    const parsed = parseQuery(url, schema);
    expect(parsed).toEqual({ search: "patel", eventId: ["1", "2"] });
    expect(Object.prototype).not.toHaveProperty("pollute");
  });

  test("parseParams validates route parameter objects", () => {
    const schema = z.object({ eventId: objectIdSchema });
    expect(parseParams({ eventId: "507f1f77bcf86cd799439011" }, schema)).toEqual({
      eventId: "507f1f77bcf86cd799439011",
    });

    const err = (() => {
      try {
        parseParams({ eventId: "bad" }, schema);
      } catch (e) {
        return e;
      }
    })();
    expect(isApiError(err)).toBe(true);
    if (isApiError(err)) {
      expect(err.status).toBe(400);
      expect(err.details).toEqual({ eventId: "Must be a valid ID" });
    }
  });
});

describe("pagination helpers", () => {
  test("page pagination applies defaults, computes skip and totalPages, and rejects invalid values", () => {
    expect(parseQuery(new URL("http://localhost:3000/api/guests"), pagePaginationSchema)).toEqual({
      page: DEFAULT_PAGE,
      limit: DEFAULT_PAGE_LIMIT,
    });
    expect(getPageSkip(3, 25)).toBe(50);
    expect(buildPagePagination(1, 50, 0)).toEqual({ page: 1, limit: 50, total: 0, totalPages: 0 });
    expect(buildPagePagination(2, 50, 101)).toEqual({
      page: 2,
      limit: 50,
      total: 101,
      totalPages: 3,
    });

    const custom = createPagePaginationSchema({ defaultLimit: 20, maxLimit: MAX_PAGE_LIMIT });
    expect(
      parseQuery(new URL("http://localhost:3000/api/guests?page=2&limit=100"), custom),
    ).toEqual({ page: 2, limit: 100 });

    for (const bad of ["page=0", "page=-1", "page=1.5", "page=", "page=abc", "limit=101", "limit=0"]) {
      expect(() =>
        parseQuery(new URL(`http://localhost:3000/api/guests?${bad}`), custom),
      ).toThrow(ApiError);
    }
  });

  test("cursor pagination enforces bounds and validates encoded cursors", () => {
    const schema = createCursorPaginationSchema();
    expect(parseQuery(new URL("http://localhost:3000/api/photos"), schema)).toEqual({
      limit: DEFAULT_CURSOR_LIMIT,
    });
    expect(
      parseQuery(new URL(`http://localhost:3000/api/photos?limit=${MAX_CURSOR_LIMIT}`), schema),
    ).toEqual({ limit: MAX_CURSOR_LIMIT });
    expect(() =>
      parseQuery(new URL(`http://localhost:3000/api/photos?limit=${MAX_CURSOR_LIMIT + 1}`), schema),
    ).toThrow(ApiError);

    const cursorPayloadSchema = z.object({
      createdAt: z.string(),
      id: objectIdSchema,
      eventFilter: z.string().nullable(),
    });
    const payload = {
      createdAt: "2027-02-14T12:00:00.000Z",
      id: "507f1f77bcf86cd799439011",
      eventFilter: "other",
    };
    const encoded = encodeCursor(payload);
    expect(decodeCursor(encoded, cursorPayloadSchema)).toEqual(payload);

    expect(() => decodeCursor("not!valid!base64", cursorPayloadSchema)).toThrow(ApiError);
    expect(() => decodeCursor(encodeCursor({ createdAt: "bad" }), cursorPayloadSchema)).toThrow(
      ApiError,
    );
    expect(buildCursorPagination(null)).toEqual({ nextCursor: null });
  });
});
