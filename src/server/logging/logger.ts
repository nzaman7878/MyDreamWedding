import "server-only";

export type LogLevel = "info" | "warn" | "error";

const REDACTED = "[REDACTED]";
const REDACTED_SIGNED_URL = "[REDACTED_SIGNED_URL]";
const REDACTED_URI = "[REDACTED_URI]";
const MAX_DEPTH = 6;

const REDACTED_KEY_NAMES = new Set([
  "password",
  "passwordhash",
  "newpassword",
  "currentpassword",
  "cookie",
  "cookies",
  "setcookie",
  "authorization",
  "proxyauthorization",
  "token",
  "rawtoken",
  "sessiontoken",
  "resettoken",
  "invitationtoken",
  "guesttoken",
  "gallerytoken",
  "tokenhash",
  "tokenseed",
  "secret",
  "sessionsecret",
  "tokenhmacsecret",
  "cronsecret",
  "apikey",
  "resendapikey",
  "googleplacesapikey",
  "r2accesskeyid",
  "r2secretaccesskey",
  "imagekitprivatekey",
  "imagekitpublickey",
  "mongodburi",
  "signature",
  "signedurl",
  "uploadurl",
  "downloadurl",
  "puturl",
  "geturl",
  "objectkey",
  "uploadkey",
  "xamzsignature",
  "xamzcredential",
  "xamzsecuritytoken",
]);

const TOKEN_PATH_PATTERN =
  /(\/(?:api\/public\/(?:invitations|member-invitations|gallery|galleries)|invite|member-invite|gallery|reset-password)\/)[^/?#\s]+/gi;

const SIGNED_URL_PATTERN =
  /https?:\/\/[^\s"'<>]*(?:X-Amz-(?:Signature|Credential|Security-Token|Algorithm|Date|Expires)|\.r2\.cloudflarestorage\.com|ik-s=|ik-t=)[^\s"'<>]*/gi;

const MONGO_URI_PATTERN = /mongodb(?:\+srv)?:\/\/[^\s"'<>]+/gi;

const BEARER_PATTERN = /\bBearer\s+[A-Za-z0-9\-._~+/]+=*/gi;

const COOKIE_ASSIGNMENT_PATTERN =
  /\b((?:__Host-|__Secure-)?(?:session|mdw_session|sid|token|auth_token|csrf)\s*=\s*)[^;\s"']+/gi;

const SECRET_QUERY_PARAM_PATTERN =
  /([?&](?:token|key|secret|sig|signature|access_token|id_token|api_key|apikey)=)[^&\s#"'<>]+/gi;

const KEY_VALUE_SECRET_PATTERN =
  /(\b(?:cookie|set-cookie|authorization)\s*[:=]\s*)[^\r\n]+/gi;

function normalizeKey(key: string): string {
  return key.replace(/[-_]/g, "").toLowerCase();
}

export function redactPath(path: string): string {
  const withoutQuery = path.replace(/\?[^#\s]*/, "?[REDACTED]");
  return withoutQuery.replace(TOKEN_PATH_PATTERN, `$1${REDACTED}`);
}

export function redactString(input: string): string {
  return input
    .replace(SIGNED_URL_PATTERN, REDACTED_SIGNED_URL)
    .replace(MONGO_URI_PATTERN, REDACTED_URI)
    .replace(TOKEN_PATH_PATTERN, `$1${REDACTED}`)
    .replace(SECRET_QUERY_PARAM_PATTERN, `$1${REDACTED}`)
    .replace(KEY_VALUE_SECRET_PATTERN, `$1${REDACTED}`)
    .replace(BEARER_PATTERN, `Bearer ${REDACTED}`)
    .replace(COOKIE_ASSIGNMENT_PATTERN, `$1${REDACTED}`);
}

export function redactValue(
  value: unknown,
  depth = 0,
  seen: WeakSet<object> = new WeakSet(),
): unknown {
  if (value === null || value === undefined) return value;
  if (typeof value === "string") return redactString(value);
  if (typeof value === "number" || typeof value === "boolean") return value;
  if (typeof value === "bigint") return value.toString();
  if (value instanceof Date) return value.toISOString();

  if (value instanceof Error) {
    return {
      name: value.name,
      message: redactString(value.message),
    };
  }

  if (typeof value !== "object") return String(value);
  if (seen.has(value)) return "[CIRCULAR]";
  if (depth >= MAX_DEPTH) return "[TRUNCATED]";

  seen.add(value);
  if (Array.isArray(value)) {
    return value.map((item) => redactValue(item, depth + 1, seen));
  }

  const output: Record<string, unknown> = {};
  for (const [key, entry] of Object.entries(value)) {
    if (REDACTED_KEY_NAMES.has(normalizeKey(key))) {
      output[key] = REDACTED;
      continue;
    }
    if ((key === "path" || key === "route") && typeof entry === "string") {
      output[key] = redactPath(entry);
      continue;
    }
    output[key] = redactValue(entry, depth + 1, seen);
  }
  return output;
}

function writeLog(level: LogLevel, message: string, context?: Record<string, unknown>) {
  const entry = {
    timestamp: new Date().toISOString(),
    level,
    message: redactString(message),
    ...(context ? (redactValue(context) as Record<string, unknown>) : {}),
  };
  const serialized = JSON.stringify(entry);
  if (level === "error") {
    console.error(serialized);
  } else if (level === "warn") {
    console.warn(serialized);
  } else {
    console.info(serialized);
  }
}

export const logger = {
  info(message: string, context?: Record<string, unknown>) {
    writeLog("info", message, context);
  },
  warn(message: string, context?: Record<string, unknown>) {
    writeLog("warn", message, context);
  },
  error(message: string, context?: Record<string, unknown>) {
    writeLog("error", message, context);
  },
};
