import { updateMemberRoleSchema } from "@/modules/members/schemas";
import { removeWeddingMember, updateMemberRole } from "@/modules/members/service";
import { requireWeddingAdmin } from "@/modules/wedding/access";
import { actionSuccess, errorResponse, ok } from "@/server/http/response";
import { parseJsonBody, parseObjectIdParam } from "@/server/http/validation";
import { logger } from "@/server/logging/logger";
import { assertSameOrigin } from "@/server/security/origin";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ membershipId: string }> },
): Promise<Response> {
  try {
    assertSameOrigin(request);
    const workspace = await requireWeddingAdmin(request);
    const { membershipId } = await context.params;
    const validId = parseObjectIdParam(membershipId, "membershipId");
    const input = await parseJsonBody(request, updateMemberRoleSchema);

    const updated = await updateMemberRole(workspace.weddingId, validId, input.role);
    return ok(updated, { noStore: true });
  } catch (error) {
    logger.warn("Update member role rejected", {
      route: "/api/members/[membershipId]",
      method: "PATCH",
      error,
    });
    return errorResponse(error);
  }
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ membershipId: string }> },
): Promise<Response> {
  try {
    assertSameOrigin(request);
    const workspace = await requireWeddingAdmin(request);
    const { membershipId } = await context.params;
    const validId = parseObjectIdParam(membershipId, "membershipId");

    await removeWeddingMember(workspace.weddingId, validId);
    return actionSuccess({ noStore: true });
  } catch (error) {
    logger.warn("Remove wedding member rejected", {
      route: "/api/members/[membershipId]",
      method: "DELETE",
      error,
    });
    return errorResponse(error);
  }
}
