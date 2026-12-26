import { buildClearSessionCookie } from "@/modules/auth/cookies";
import { logoutSession, requireSession } from "@/modules/auth/service";
import { actionSuccess, errorResponse } from "@/server/http/response";
import { logger } from "@/server/logging/logger";
import { assertSameOrigin } from "@/server/security/origin";

export async function POST(request: Request): Promise<Response> {
  const clearCookie = buildClearSessionCookie();
  try {
    assertSameOrigin(request);
    const context = await requireSession(request);
    await logoutSession(context.sessionId);

    return actionSuccess({ noStore: true, headers: { "Set-Cookie": clearCookie } });
  } catch (error) {
    logger.warn("Logout request rejected", {
      route: "/api/auth/logout",
      method: "POST",
      error,
    });
    return errorResponse(error, { headers: { "Set-Cookie": clearCookie } });
  }
}
