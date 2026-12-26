import "server-only";
import { getServerEnv } from "../env";
import { forbiddenError } from "../http/errors";

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

export interface VerifyOriginOptions {
  allowedOrigins?: readonly string[];
  allowMissingOrigin?: boolean;
}

function normalizeOrigin(value: string): string | null {
  try {
    const parsed = new URL(value);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
    if (parsed.username || parsed.password) return null;
    return parsed.origin;
  } catch {
    return null;
  }
}

function resolveAllowedOrigins(configured?: readonly string[]): Set<string> {
  const sources = configured ?? [getServerEnv().APP_URL];
  const allowed = new Set<string>();
  for (const source of sources) {
    const normalized = normalizeOrigin(source);
    if (normalized) {
      allowed.add(normalized);
    }
  }
  return allowed;
}

export function isOriginAllowed(origin: string, allowedOrigins?: readonly string[]): boolean {
  const normalized = normalizeOrigin(origin);
  if (!normalized) return false;
  return resolveAllowedOrigins(allowedOrigins).has(normalized);
}

export function assertSameOrigin(request: Request, options: VerifyOriginOptions = {}): void {
  if (SAFE_METHODS.has(request.method.toUpperCase())) return;

  const allowedOrigins = resolveAllowedOrigins(options.allowedOrigins);
  if (allowedOrigins.size === 0) {
    throw forbiddenError("Request origin could not be verified");
  }

  const originHeader = request.headers.get("origin");
  if (originHeader !== null) {
    const normalizedOrigin = normalizeOrigin(originHeader.trim());
    if (!normalizedOrigin || !allowedOrigins.has(normalizedOrigin)) {
      throw forbiddenError("Cross-origin request blocked");
    }
    return;
  }

  const fetchSite = request.headers.get("sec-fetch-site")?.trim().toLowerCase();
  if (fetchSite && fetchSite !== "same-origin") {
    throw forbiddenError("Cross-origin request blocked");
  }

  const refererHeader = request.headers.get("referer");
  if (refererHeader !== null) {
    const normalizedReferer = normalizeOrigin(refererHeader.trim());
    if (!normalizedReferer || !allowedOrigins.has(normalizedReferer)) {
      throw forbiddenError("Cross-origin request blocked");
    }
    return;
  }

  if (!options.allowMissingOrigin) {
    throw forbiddenError("Missing request origin");
  }
}
