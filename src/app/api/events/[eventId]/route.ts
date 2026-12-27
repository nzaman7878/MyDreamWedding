import { updateEventSchema } from "@/modules/events/schemas";
import { archiveEvent, getEventById, updateEvent } from "@/modules/events/service";
import { requireWeddingMember } from "@/modules/wedding/access";
import { actionSuccess, errorResponse, ok } from "@/server/http/response";
import { parseJsonBody, parseObjectIdParam } from "@/server/http/validation";
import { logger } from "@/server/logging/logger";
import { assertSameOrigin } from "@/server/security/origin";

export async function GET(
  request: Request,
  context: { params: Promise<{ eventId: string }> },
): Promise<Response> {
  try {
    const workspace = await requireWeddingMember(request, ["ADMIN", "MANAGER"]);
    const { eventId } = await context.params;
    const validId = parseObjectIdParam(eventId, "eventId");
    const event = await getEventById(workspace.weddingId, validId);
    return ok(event, { noStore: true });
  } catch (error) {
    logger.warn("Get event rejected", {
      route: "/api/events/[eventId]",
      method: "GET",
      error,
    });
    return errorResponse(error);
  }
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ eventId: string }> },
): Promise<Response> {
  try {
    assertSameOrigin(request);
    const workspace = await requireWeddingMember(request, ["ADMIN", "MANAGER"]);
    const { eventId } = await context.params;
    const validId = parseObjectIdParam(eventId, "eventId");
    const input = await parseJsonBody(request, updateEventSchema);

    const updated = await updateEvent(workspace.weddingId, validId, input);
    return ok(updated, { noStore: true });
  } catch (error) {
    logger.warn("Update event rejected", {
      route: "/api/events/[eventId]",
      method: "PATCH",
      error,
    });
    return errorResponse(error);
  }
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ eventId: string }> },
): Promise<Response> {
  try {
    assertSameOrigin(request);
    const workspace = await requireWeddingMember(request, ["ADMIN", "MANAGER"]);
    const { eventId } = await context.params;
    const validId = parseObjectIdParam(eventId, "eventId");

    await archiveEvent(workspace.weddingId, validId);
    return actionSuccess({ noStore: true });
  } catch (error) {
    logger.warn("Archive event rejected", {
      route: "/api/events/[eventId]",
      method: "DELETE",
      error,
    });
    return errorResponse(error);
  }
}
