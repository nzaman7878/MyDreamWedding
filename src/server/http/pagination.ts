import "server-only";
import { z } from "zod";
import { validationError } from "./errors";
import { type CursorPagination, type PagePagination } from "./response";

export const DEFAULT_PAGE = 1;
export const DEFAULT_PAGE_LIMIT = 50;
export const MAX_PAGE_LIMIT = 100;

export const DEFAULT_CURSOR_LIMIT = 24;
export const MAX_CURSOR_LIMIT = 48;

const POSITIVE_INT_PATTERN = /^\d+$/;
const BASE64URL_PATTERN = /^[A-Za-z0-9_-]+$/;

function positiveIntParam(label: string, defaultValue: number, max?: number) {
  return z
    .string()
    .trim()
    .optional()
    .transform((value, ctx) => {
      if (value === undefined) return defaultValue;
      if (!POSITIVE_INT_PATTERN.test(value)) {
        ctx.addIssue({ code: "custom", message: `${label} must be a positive integer` });
        return z.NEVER;
      }
      const parsed = Number(value);
      if (!Number.isSafeInteger(parsed) || parsed < 1) {
        ctx.addIssue({ code: "custom", message: `${label} must be at least 1` });
        return z.NEVER;
      }
      if (max !== undefined && parsed > max) {
        ctx.addIssue({ code: "custom", message: `${label} cannot exceed ${max}` });
        return z.NEVER;
      }
      return parsed;
    });
}

export interface PagePaginationSchemaOptions {
  defaultLimit?: number;
  maxLimit?: number;
}

export function createPagePaginationSchema(options: PagePaginationSchemaOptions = {}) {
  const defaultLimit = options.defaultLimit ?? DEFAULT_PAGE_LIMIT;
  const maxLimit = options.maxLimit ?? MAX_PAGE_LIMIT;

  return z.object({
    page: positiveIntParam("Page", DEFAULT_PAGE),
    limit: positiveIntParam("Limit", defaultLimit, maxLimit),
  });
}

export const pagePaginationSchema = createPagePaginationSchema();

export function getPageSkip(page: number, limit: number): number {
  return (page - 1) * limit;
}

export function buildPagePagination(page: number, limit: number, total: number): PagePagination {
  const totalPages = total <= 0 ? 0 : Math.ceil(total / limit);
  return { page, limit, total, totalPages };
}

export interface CursorPaginationSchemaOptions {
  defaultLimit?: number;
  maxLimit?: number;
}

export function createCursorPaginationSchema(options: CursorPaginationSchemaOptions = {}) {
  const defaultLimit = options.defaultLimit ?? DEFAULT_CURSOR_LIMIT;
  const maxLimit = options.maxLimit ?? MAX_CURSOR_LIMIT;

  return z.object({
    cursor: z
      .string()
      .trim()
      .min(1, "Cursor must not be empty")
      .max(512, "Cursor is too long")
      .optional(),
    limit: positiveIntParam("Limit", defaultLimit, maxLimit),
  });
}

export function encodeCursor(payload: Record<string, unknown>): string {
  return Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
}

export function decodeCursor<S extends z.ZodType>(cursor: string, schema: S): z.output<S> {
  if (cursor.length === 0 || cursor.length > 512 || !BASE64URL_PATTERN.test(cursor)) {
    throw validationError("Invalid pagination cursor", { cursor: "Malformed cursor" });
  }

  let parsed: unknown;
  try {
    const decoded = Buffer.from(cursor, "base64url").toString("utf8");
    parsed = JSON.parse(decoded);
  } catch {
    throw validationError("Invalid pagination cursor", { cursor: "Malformed cursor" });
  }

  const result = schema.safeParse(parsed);
  if (!result.success) {
    throw validationError("Invalid pagination cursor", { cursor: "Malformed cursor" });
  }
  return result.data;
}

export function buildCursorPagination(nextCursor: string | null, total?: number): CursorPagination {
  return total !== undefined ? { nextCursor, total } : { nextCursor };
}
