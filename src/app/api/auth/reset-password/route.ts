import { buildClearSessionCookie, getClientIpKey } from "@/modules/auth/cookies";
import { resetPassword } from "@/modules/auth/password-reset";
import { resetPasswordSchema } from "@/modules/auth/schemas";
import { PRIVATE_TOKEN_HEADERS, actionSuccess, errorResponse } from "@/server/http/response";
import { parseJsonBody } from "@/server/http/validation";
import { logger } from "@/server/logging/logger";
import { assertSameOrigin } from "@/server/security/origin";
import { enforceRateLimit } from "@/server/security/rate-limit";

const RESET_WINDOW_MS = 15 * 60 * 1000;
const RESET_IP_LIMIT = 20;

export async function POST(request: Request): Promise<Response> {
  try {
    assertSameOrigin(request);
    const input = await parseJsonBody(request, resetPasswordSchema);

    await enforceRateLimit({
      scope: "auth:reset:ip",
      key: getClientIpKey(request),
      limit: RESET_IP_LIMIT,
      windowMs: RESET_WINDOW_MS,
    });

    await resetPassword(input);
    return actionSuccess({
      headers: {
        ...PRIVATE_TOKEN_HEADERS,
        "Set-Cookie": buildClearSessionCookie(),
      },
    });
  } catch (error) {
    logger.warn("Reset password request rejected", {
      route: "/api/auth/reset-password",
      method: "POST",
      error,
    });
    return errorResponse(error, { headers: PRIVATE_TOKEN_HEADERS });
  }
}
