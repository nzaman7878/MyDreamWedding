import "server-only";
import { type ApiErrorCode, type ErrorDetails, toApiError } from "./errors";

export interface PagePagination {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface CursorPagination {
  nextCursor: string | null;
  total?: number;
}

export interface DataResponse<T> {
  data: T;
}

export interface PaginatedResponse<T> {
  data: T[];
  pagination: PagePagination;
}

export interface CursorPaginatedResponse<T> {
  data: T[];
  pagination: CursorPagination;
}

export interface SuccessResponse {
  success: true;
}

export interface ErrorResponse {
  error: {
    code: ApiErrorCode;
    message: string;
    details?: ErrorDetails;
  };
}

export interface JsonResponseOptions {
  status?: number;
  headers?: HeadersInit;
  noStore?: boolean;
}

export const NO_STORE_HEADERS = Object.freeze({
  "Cache-Control": "no-store",
});

export const PRIVATE_TOKEN_HEADERS = Object.freeze({
  "Cache-Control": "no-store",
  "Referrer-Policy": "no-referrer",
  "X-Robots-Tag": "noindex, nofollow",
});

function buildHeaders(options: JsonResponseOptions = {}, extra?: HeadersInit): Headers {
  const headers = new Headers(extra);
  if (options.headers) {
    new Headers(options.headers).forEach((value, key) => {
      headers.set(key, value);
    });
  }
  if (options.noStore) {
    headers.set("Cache-Control", "no-store");
  }
  headers.set("Content-Type", "application/json; charset=utf-8");
  return headers;
}

function sendJson<T>(body: T, status: number, options: JsonResponseOptions = {}, extra?: HeadersInit) {
  return new Response(JSON.stringify(body), {
    status,
    headers: buildHeaders(options, extra),
  });
}

export function ok<T>(data: T, options: JsonResponseOptions = {}): Response {
  const body: DataResponse<T> = { data };
  return sendJson(body, options.status ?? 200, options);
}

export function created<T>(data: T, options: Omit<JsonResponseOptions, "status"> = {}): Response {
  const body: DataResponse<T> = { data };
  return sendJson(body, 201, options);
}

export function list<T>(
  data: T[],
  pagination: PagePagination,
  options: JsonResponseOptions = {},
): Response {
  const body: PaginatedResponse<T> = { data, pagination };
  return sendJson(body, options.status ?? 200, options);
}

export function cursorList<T>(
  data: T[],
  pagination: CursorPagination,
  options: JsonResponseOptions = {},
): Response {
  const body: CursorPaginatedResponse<T> = { data, pagination };
  return sendJson(body, options.status ?? 200, options);
}

export function actionSuccess(options: JsonResponseOptions = {}): Response {
  const body: SuccessResponse = { success: true };
  return sendJson(body, options.status ?? 200, options);
}

export function noContent(options: Pick<JsonResponseOptions, "headers" | "noStore"> = {}): Response {
  const headers = new Headers(options.headers);
  if (options.noStore) {
    headers.set("Cache-Control", "no-store");
  }
  return new Response(null, { status: 204, headers });
}

export function errorResponse(error: unknown, options: Omit<JsonResponseOptions, "status"> = {}): Response {
  const apiError = toApiError(error);
  const body: ErrorResponse = {
    error: {
      code: apiError.code,
      message: apiError.message,
      ...(apiError.details ? { details: apiError.details } : {}),
    },
  };
  return sendJson(body, apiError.status, { ...options, noStore: options.noStore ?? true }, apiError.headers);
}
