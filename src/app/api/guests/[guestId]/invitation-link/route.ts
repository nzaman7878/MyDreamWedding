import { getGuestInvitationLink } from "@/modules/invitations/service";
import { requireWeddingMember } from "@/modules/wedding/access";
import { PRIVATE_TOKEN_HEADERS, errorResponse, ok } from "@/server/http/response";
import { parseObjectIdParam } from "@/server/http/validation";
import { logger } from "@/server/logging/logger";

export async function GET(
  request: Request,
  context: { params: Promise<{ guestId: string }> },
): Promise<Response> {
  try {
    const workspace = await requireWeddingMember(request, ["ADMIN", "MANAGER"]);
    const { guestId } = await context.params;
    const validId = parseObjectIdParam(guestId, "guestId");
    const linkData = await getGuestInvitationLink(workspace.weddingId, validId);
    return ok(linkData, { headers: PRIVATE_TOKEN_HEADERS });
  } catch (error) {
    logger.warn("Get guest invitation link rejected", {
      route: "/api/guests/[guestId]/invitation-link",
      method: "GET",
      error,
    });
    return errorResponse(error, { headers: PRIVATE_TOKEN_HEADERS });
  }
}
