import { inviteMemberSchema } from "@/modules/members/schemas";
import { inviteMember, listPendingInvitations } from "@/modules/members/service";
import { requireWeddingAdmin } from "@/modules/wedding/access";
import { created, errorResponse, ok } from "@/server/http/response";
import { parseJsonBody } from "@/server/http/validation";
import { logger } from "@/server/logging/logger";
import { assertSameOrigin } from "@/server/security/origin";
import { enforceRateLimit } from "@/server/security/rate-limit";

const INVITE_WINDOW_MS = 15 * 60 * 1000;
const INVITE_WEDDING_LIMIT = 30;

export async function GET(request: Request): Promise<Response> {
  try {
    const context = await requireWeddingAdmin(request);
    const invitations = await listPendingInvitations(context.weddingId);
    return ok(invitations, { noStore: true });
  } catch (error) {
    logger.warn("List member invitations rejected", {
      route: "/api/members/invitations",
      method: "GET",
      error,
    });
    return errorResponse(error);
  }
}

export async function POST(request: Request): Promise<Response> {
  try {
    assertSameOrigin(request);
    const context = await requireWeddingAdmin(request);
    const input = await parseJsonBody(request, inviteMemberSchema);

    await enforceRateLimit({
      scope: "members:invite:wedding",
      key: context.weddingId,
      limit: INVITE_WEDDING_LIMIT,
      windowMs: INVITE_WINDOW_MS,
    });

    const invitation = await inviteMember(context, input);
    return created(invitation, { noStore: true });
  } catch (error) {
    logger.warn("Create member invitation rejected", {
      route: "/api/members/invitations",
      method: "POST",
      error,
    });
    return errorResponse(error);
  }
}
