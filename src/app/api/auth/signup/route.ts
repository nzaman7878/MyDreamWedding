import { buildSessionCookie, getClientIpKey } from "@/modules/auth/cookies";
import { signupSchema } from "@/modules/auth/schemas";
import { signup } from "@/modules/auth/service";
import { created, errorResponse } from "@/server/http/response";
import { parseJsonBody } from "@/server/http/validation";
import { logger } from "@/server/logging/logger";
import { assertSameOrigin } from "@/server/security/origin";
import { enforceRateLimit } from "@/server/security/rate-limit";

const SIGNUP_WINDOW_MS = 15 * 60 * 1000;
const SIGNUP_IP_LIMIT = 20;

export async function POST(request: Request): Promise<Response> {
  try {
    assertSameOrigin(request);
    const input = await parseJsonBody(request, signupSchema);

    await enforceRateLimit({
      scope: "auth:signup:ip",
      key: getClientIpKey(request),
      limit: SIGNUP_IP_LIMIT,
      windowMs: SIGNUP_WINDOW_MS,
    });

    const result = await signup(input);
    const cookieHeader = buildSessionCookie(result.session.rawToken, result.session.expiresAt);

    return created(
      { user: result.user, hasWedding: result.hasWedding },
      { noStore: true, headers: { "Set-Cookie": cookieHeader } },
    );
  } catch (error) {
    logger.warn("Signup request rejected", {
      route: "/api/auth/signup",
      method: "POST",
      error,
    });
    return errorResponse(error);
  }
}
