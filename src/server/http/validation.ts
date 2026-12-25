import "server-only";
import { type z } from "zod";
import { objectIdSchema } from "../validation/object-id";
import { ApiError, type ErrorDetails, validationError } from "./errors";

const DEFAULT_MAX_JSON_BYTES = 1_048_576; // 1 MiB
const DISALLOWED_QUERY_KEYS = new Set(["__proto__", "constructor", "prototype"]);

export interface ParseJsonOptions {
  maxBytes?: number;
}

export function formatZodDetails(issues: z.ZodError["issues"]): ErrorDetails {
  const details: ErrorDetails = {};
  for (const issue of issues) {
    const key = issue.path.length > 0 ? issue.path.map(String).join(".") : "request";
    if (!(key in details)) {
      details[key] = issue.message;
    }
  }
  return details;
}

function isJsonContentType(headerValue: string): boolean {
  const mediaType = headerValue.split(";", 1)[0]?.trim().toLowerCase() ?? "";
  return mediaType === "application/json" || mediaType.endsWith("+json");
}

export async function parseJsonBody<S extends z.ZodType>(
  request: Request,
  schema: S,
  options: ParseJsonOptions = {},
): Promise<z.output<S>> {
  const maxBytes = options.maxBytes ?? DEFAULT_MAX_JSON_BYTES;
  const contentType = request.headers.get("content-type");
  if (contentType !== null && !isJsonContentType(contentType)) {
    throw validationError("Content-Type must be application/json");
  }

  const contentLength = request.headers.get("content-length");
  if (contentLength !== null) {
    const parsedLength = Number(contentLength);
    if (Number.isFinite(parsedLength) && parsedLength > maxBytes) {
      throw new ApiError(413, "VALIDATION_ERROR", "Request body is too large");
    }
  }

  const raw = await request.text();
  if (Buffer.byteLength(raw, "utf8") > maxBytes) {
    throw new ApiError(413, "VALIDATION_ERROR", "Request body is too large");
  }
  if (raw.trim().length === 0) {
    throw validationError("Request body is required");
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw validationError("Malformed JSON request body");
  }

  const result = schema.safeParse(parsed);
  if (!result.success) {
    throw validationError("Invalid request data", formatZodDetails(result.error.issues));
  }
  return result.data;
}

function extractSearchParams(input: Request | URL | URLSearchParams): URLSearchParams {
  if (input instanceof URLSearchParams) return input;
  if (input instanceof URL) return input.searchParams;
  return new URL(input.url).searchParams;
}

export function parseQuery<S extends z.ZodType>(
  input: Request | URL | URLSearchParams,
  schema: S,
): z.output<S> {
  const searchParams = extractSearchParams(input);
  const raw: Record<string, string | string[]> = Object.create(null);

  for (const [key, value] of searchParams.entries()) {
    if (DISALLOWED_QUERY_KEYS.has(key)) continue;
    const existing = raw[key];
    if (existing === undefined) {
      raw[key] = value;
    } else if (Array.isArray(existing)) {
      existing.push(value);
    } else {
      raw[key] = [existing, value];
    }
  }

  const result = schema.safeParse(raw);
  if (!result.success) {
    throw validationError("Invalid query parameters", formatZodDetails(result.error.issues));
  }
  return result.data;
}

export function parseParams<S extends z.ZodType>(params: unknown, schema: S): z.output<S> {
  const result = schema.safeParse(params);
  if (!result.success) {
    throw validationError("Invalid route parameters", formatZodDetails(result.error.issues));
  }
  return result.data;
}

export function parseObjectIdParam(value: unknown, fieldName = "id"): string {
  const result = objectIdSchema.safeParse(value);
  if (!result.success) {
    throw validationError("Invalid route parameters", {
      [fieldName]: "Must be a valid ID",
    });
  }
  return result.data;
}
