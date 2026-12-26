import { getClientIpKey } from "@/modules/auth/cookies";
import { requestPasswordReset } from "@/modules/auth/password-reset";
import { forgotPasswordSchema, normalizeEmail } from "@/modules/auth/schemas";
import { PRIVATE_TOKEN_HEADERS, actionSuccess, errorResponse } from "@/server/http/response";
import { parseJsonBody } from "@/server/http/validation";
import { logger } from "@/server/logging/logger";
import { assertSameOrigin } from "@/server/security/origin";
import { enforceRateLimit } from "@/server/security/rate-limit";

const FORGOT_WINDOW_MS = 15 * 60 * 1000;
const FORGOT_EMAIL_LIMIT = 5;
const FORGOT_IP_LIMIT = 20;

export async function POST(request: Request): Promise<Response> {
  try {
    assertSameOrigin(request);
    const input = await parseJsonBody(request, forgotPasswordSchema);

    await enforceRateLimit({
      scope: "auth:forgot:email",
      key: normalizeEmail(input.email),
      limit: FORGOT_EMAIL_LIMIT,
      windowMs: FORGOT_WINDOW_MS,
    });
    await enforceRateLimit({
      scope: "auth:forgot:ip",
      key: getClientIpKey(request),
      limit: FORGOT_IP_LIMIT,
      windowMs: FORGOT_WINDOW_MS,
    });

    await requestPasswordReset(input);
    return actionSuccess({ headers: PRIVATE_TOKEN_HEADERS });
  } catch (error) {
    logger.warn("Forgot password request rejected", {
      route: "/api/auth/forgot-password",
      method: "POST",
      error,
    });
    return errorResponse(error, { headers: PRIVATE_TOKEN_HEADERS });
  }
}
