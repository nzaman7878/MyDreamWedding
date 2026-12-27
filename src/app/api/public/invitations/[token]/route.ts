import { getClientIpKey } from "@/modules/auth/cookies";
import {
  UNAVAILABLE_INVITATION_MESSAGE,
  getPublicGuestInvitation,
} from "@/modules/invitations/service";
import { notFoundError } from "@/server/http/errors";
import { PRIVATE_TOKEN_HEADERS, errorResponse, ok } from "@/server/http/response";
import { logger } from "@/server/logging/logger";
import { enforceRateLimit } from "@/server/security/rate-limit";

const PUBLIC_INVITE_WINDOW_MS = 15 * 60 * 1000;
const PUBLIC_INVITE_IP_LIMIT = 120;
const PUBLIC_INVITE_TOKEN_LIMIT = 60;

export async function GET(
  request: Request,
  context: { params: Promise<{ token: string }> },
): Promise<Response> {
  try {
    await enforceRateLimit({
      scope: "public:invitation:ip",
      key: getClientIpKey(request),
      limit: PUBLIC_INVITE_IP_LIMIT,
      windowMs: PUBLIC_INVITE_WINDOW_MS,
    });

    const { token } = await context.params;
    if (!token || token.length > 256) {
      throw notFoundError(UNAVAILABLE_INVITATION_MESSAGE);
    }

    await enforceRateLimit({
      scope: "public:invitation:token",
      key: token,
      limit: PUBLIC_INVITE_TOKEN_LIMIT,
      windowMs: PUBLIC_INVITE_WINDOW_MS,
    });

    const invitation = await getPublicGuestInvitation(token);
    return ok(invitation, { headers: PRIVATE_TOKEN_HEADERS });
  } catch (error) {
    logger.warn("Public guest invitation read rejected", {
      route: "/api/public/invitations/[REDACTED]",
      method: "GET",
      error,
    });
    return errorResponse(error, { headers: PRIVATE_TOKEN_HEADERS });
  }
}
