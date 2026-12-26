import { buildSessionCookie, getClientIpKey } from "@/modules/auth/cookies";
import { loginSchema, normalizeEmail } from "@/modules/auth/schemas";
import { login } from "@/modules/auth/service";
import { errorResponse, ok } from "@/server/http/response";
import { parseJsonBody } from "@/server/http/validation";
import { logger } from "@/server/logging/logger";
import { assertSameOrigin } from "@/server/security/origin";
import { enforceRateLimit } from "@/server/security/rate-limit";

const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const LOGIN_EMAIL_LIMIT = 10;
const LOGIN_IP_LIMIT = 30;

export async function POST(request: Request): Promise<Response> {
  try {
    assertSameOrigin(request);
    const input = await parseJsonBody(request, loginSchema);

    await enforceRateLimit({
      scope: "auth:login:email",
      key: normalizeEmail(input.email),
      limit: LOGIN_EMAIL_LIMIT,
      windowMs: LOGIN_WINDOW_MS,
    });
    await enforceRateLimit({
      scope: "auth:login:ip",
      key: getClientIpKey(request),
      limit: LOGIN_IP_LIMIT,
      windowMs: LOGIN_WINDOW_MS,
    });

    const result = await login(input);
    const cookieHeader = buildSessionCookie(result.session.rawToken, result.session.expiresAt);

    return ok(
      { user: result.user, hasWedding: result.hasWedding },
      { noStore: true, headers: { "Set-Cookie": cookieHeader } },
    );
  } catch (error) {
    logger.warn("Login request rejected", {
      route: "/api/auth/login",
      method: "POST",
      error,
    });
    return errorResponse(error);
  }
}
