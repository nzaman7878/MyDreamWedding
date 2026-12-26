import { revokeMemberInvitation } from "@/modules/members/service";
import { requireWeddingAdmin } from "@/modules/wedding/access";
import { actionSuccess, errorResponse } from "@/server/http/response";
import { parseObjectIdParam } from "@/server/http/validation";
import { logger } from "@/server/logging/logger";
import { assertSameOrigin } from "@/server/security/origin";

export async function DELETE(
  request: Request,
  context: { params: Promise<{ invitationId: string }> },
): Promise<Response> {
  try {
    assertSameOrigin(request);
    const workspace = await requireWeddingAdmin(request);
    const { invitationId } = await context.params;
    const validId = parseObjectIdParam(invitationId, "invitationId");

    await revokeMemberInvitation(workspace.weddingId, validId);
    return actionSuccess({ noStore: true });
  } catch (error) {
    logger.warn("Revoke member invitation rejected", {
      route: "/api/members/invitations/[invitationId]",
      method: "DELETE",
      error,
    });
    return errorResponse(error);
  }
}
