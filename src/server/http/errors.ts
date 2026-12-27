import "server-only";

export type StandardErrorCode =
  | "VALIDATION_ERROR"
  | "UNAUTHENTICATED"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "CONFLICT"
  | "INVALID_TOKEN"
  | "TOKEN_EXPIRED"
  | "RATE_LIMITED"
  | "UPLOAD_ERROR"
  | "EXTERNAL_SERVICE_ERROR"
  | "INTERNAL_ERROR";

export type BusinessErrorCode =
  | "EMAIL_ALREADY_EXISTS"
  | "ALREADY_HAS_WEDDING"
  | "LAST_ADMIN"
  | "GUEST_LIMIT_EXCEEDED"
  | "PARTY_SIZE_CHANGED"
  | "INVITATION_ALREADY_ACCEPTED"
  | "INVITATION_EMAIL_MISMATCH";

export type ApiErrorCode = StandardErrorCode | BusinessErrorCode;

export type ErrorDetails = Record<string, string>;

export interface ApiErrorOptions {
  details?: ErrorDetails;
  headers?: HeadersInit;
  cause?: unknown;
}

export class ApiError extends Error {
  readonly status: number;
  readonly code: ApiErrorCode;
  readonly details?: ErrorDetails;
  readonly headers?: HeadersInit;

  constructor(
    status: number,
    code: ApiErrorCode,
    message: string,
    options: ApiErrorOptions = {},
  ) {
    super(message, options.cause !== undefined ? { cause: options.cause } : undefined);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    if (options.details && Object.keys(options.details).length > 0) {
      this.details = { ...options.details };
    }
    this.headers = options.headers;
  }
}

export function isApiError(error: unknown): error is ApiError {
  return error instanceof ApiError;
}

export function toApiError(error: unknown): ApiError {
  if (isApiError(error)) return error;
  return new ApiError(500, "INTERNAL_ERROR", "An unexpected error occurred", {
    cause: error,
  });
}

export function validationError(message = "Invalid request data", details?: ErrorDetails) {
  return new ApiError(400, "VALIDATION_ERROR", message, { details });
}

export function unauthenticatedError(message = "Authentication required") {
  return new ApiError(401, "UNAUTHENTICATED", message);
}

export function forbiddenError(message = "You do not have permission to perform this action") {
  return new ApiError(403, "FORBIDDEN", message);
}

export function notFoundError(message = "Requested resource was not found") {
  return new ApiError(404, "NOT_FOUND", message);
}

export function conflictError(
  message = "Request conflicts with the current resource state",
  code: ApiErrorCode = "CONFLICT",
  details?: ErrorDetails,
) {
  return new ApiError(409, code, message, { details });
}

export function invalidTokenError(message = "This link is invalid or unavailable") {
  return new ApiError(400, "INVALID_TOKEN", message);
}

export function tokenExpiredError(message = "This link has expired") {
  return new ApiError(400, "TOKEN_EXPIRED", message);
}

export function rateLimitedError(
  message = "Too many requests. Please try again shortly.",
  retryAfterSeconds?: number,
) {
  const headers =
    retryAfterSeconds !== undefined && retryAfterSeconds > 0
      ? { "Retry-After": String(Math.ceil(retryAfterSeconds)) }
      : undefined;
  return new ApiError(429, "RATE_LIMITED", message, { headers });
}

export function uploadError(message = "Unable to process file upload", details?: ErrorDetails) {
  return new ApiError(400, "UPLOAD_ERROR", message, { details });
}

export function externalServiceError(
  message = "An external service is temporarily unavailable",
  status: 502 | 503 = 503,
) {
  return new ApiError(status, "EXTERNAL_SERVICE_ERROR", message);
}
