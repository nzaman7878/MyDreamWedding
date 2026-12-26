import { getClientIpKey } from "@/modules/auth/cookies";
import { requireSession } from "@/modules/auth/service";
import { memberInvitationTokenSchema } from "@/modules/members/schemas";
import { acceptMemberInvitation } from "@/modules/members/service";
import { validationError } from "@/server/http/errors";
import { PRIVATE_TOKEN_HEADERS, errorResponse, ok } from "@/server/http/response";
import { logger } from "@/server/logging/logger";
import { assertSameOrigin } from "@/server/security/origin";
import { enforceRateLimit } from "@/server/security/rate-limit";

const ACCEPT_WINDOW_MS = 15 * 60 * 1000;
const ACCEPT_IP_LIMIT = 30;

export async function POST(
  request: Request,
  context: { params: Promise<{ token: string }> },
): Promise<Response> {
  try {
    assertSameOrigin(request);
    const session = await requireSession(request);

    await enforceRateLimit({
      scope: "members:accept:ip",
      key: getClientIpKey(request),
      limit: ACCEPT_IP_LIMIT,
      windowMs: ACCEPT_WINDOW_MS,
    });

    const { token } = await context.params;
    const parsed = memberInvitationTokenSchema.safeParse(token);
    if (!parsed.success) {
      throw validationError("Invalid invitation token");
    }

    const result = await acceptMemberInvitation(session.user.id, parsed.data);
    return ok(result, { headers: PRIVATE_TOKEN_HEADERS });
  } catch (error) {
    logger.warn("Accept member invitation rejected", {
      route: "/api/member-invitations/[REDACTED]/accept",
      method: "POST",
      error,
    });
    return errorResponse(error, { headers: PRIVATE_TOKEN_HEADERS });
  }
}
