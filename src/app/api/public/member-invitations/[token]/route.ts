import { getClientIpKey } from "@/modules/auth/cookies";
import { memberInvitationTokenSchema } from "@/modules/members/schemas";
import { getPublicMemberInvitation } from "@/modules/members/service";
import { validationError } from "@/server/http/errors";
import { PRIVATE_TOKEN_HEADERS, errorResponse, ok } from "@/server/http/response";
import { logger } from "@/server/logging/logger";
import { enforceRateLimit } from "@/server/security/rate-limit";

const PREVIEW_WINDOW_MS = 15 * 60 * 1000;
const PREVIEW_IP_LIMIT = 60;

export async function GET(
  request: Request,
  context: { params: Promise<{ token: string }> },
): Promise<Response> {
  try {
    await enforceRateLimit({
      scope: "public:member-invite:ip",
      key: getClientIpKey(request),
      limit: PREVIEW_IP_LIMIT,
      windowMs: PREVIEW_WINDOW_MS,
    });

    const { token } = await context.params;
    const parsed = memberInvitationTokenSchema.safeParse(token);
    if (!parsed.success) {
      throw validationError("Invalid invitation token");
    }

    const preview = await getPublicMemberInvitation(parsed.data);
    return ok(preview, { headers: PRIVATE_TOKEN_HEADERS });
  } catch (error) {
    logger.warn("Public member invitation preview rejected", {
      route: "/api/public/member-invitations/[REDACTED]",
      method: "GET",
      error,
    });
    return errorResponse(error, { headers: PRIVATE_TOKEN_HEADERS });
  }
}
