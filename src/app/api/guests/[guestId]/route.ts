import { updateGuestSchema } from "@/modules/guests/schemas";
import { deleteGuest, getGuestById, updateGuest } from "@/modules/guests/service";
import { requireWeddingMember } from "@/modules/wedding/access";
import { actionSuccess, errorResponse, ok } from "@/server/http/response";
import { parseJsonBody, parseObjectIdParam } from "@/server/http/validation";
import { logger } from "@/server/logging/logger";
import { assertSameOrigin } from "@/server/security/origin";

const MAX_GUEST_BODY_BYTES = 8 * 1024;

export async function GET(
  request: Request,
  context: { params: Promise<{ guestId: string }> },
): Promise<Response> {
  try {
    const workspace = await requireWeddingMember(request, ["ADMIN", "MANAGER"]);
    const { guestId } = await context.params;
    const validId = parseObjectIdParam(guestId, "guestId");
    const guest = await getGuestById(workspace.weddingId, validId);
    return ok(guest, { noStore: true });
  } catch (error) {
    logger.warn("Get guest rejected", {
      route: "/api/guests/[guestId]",
      method: "GET",
      error,
    });
    return errorResponse(error);
  }
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ guestId: string }> },
): Promise<Response> {
  try {
    assertSameOrigin(request);
    const workspace = await requireWeddingMember(request, ["ADMIN", "MANAGER"]);
    const { guestId } = await context.params;
    const validId = parseObjectIdParam(guestId, "guestId");
    const input = await parseJsonBody(request, updateGuestSchema, {
      maxBytes: MAX_GUEST_BODY_BYTES,
    });

    const updated = await updateGuest(workspace.weddingId, validId, input);
    return ok(updated, { noStore: true });
  } catch (error) {
    logger.warn("Update guest rejected", {
      route: "/api/guests/[guestId]",
      method: "PATCH",
      error,
    });
    return errorResponse(error);
  }
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ guestId: string }> },
): Promise<Response> {
  try {
    assertSameOrigin(request);
    const workspace = await requireWeddingMember(request, ["ADMIN", "MANAGER"]);
    const { guestId } = await context.params;
    const validId = parseObjectIdParam(guestId, "guestId");

    await deleteGuest(workspace.weddingId, validId);
    return actionSuccess({ noStore: true });
  } catch (error) {
    logger.warn("Delete guest rejected", {
      route: "/api/guests/[guestId]",
      method: "DELETE",
      error,
    });
    return errorResponse(error);
  }
}
