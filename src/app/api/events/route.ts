import { listEventsQuerySchema, createEventSchema } from "@/modules/events/schemas";
import { createEvent, listEvents } from "@/modules/events/service";
import { requireWeddingMember } from "@/modules/wedding/access";
import { created, errorResponse, ok } from "@/server/http/response";
import { parseJsonBody, parseQuery } from "@/server/http/validation";
import { logger } from "@/server/logging/logger";
import { assertSameOrigin } from "@/server/security/origin";

export async function GET(request: Request): Promise<Response> {
  try {
    const context = await requireWeddingMember(request, ["ADMIN", "MANAGER"]);
    const query = parseQuery(request, listEventsQuerySchema);
    const events = await listEvents(context.weddingId, query);
    return ok(events, { noStore: true });
  } catch (error) {
    logger.warn("List events rejected", {
      route: "/api/events",
      method: "GET",
      error,
    });
    return errorResponse(error);
  }
}

export async function POST(request: Request): Promise<Response> {
  try {
    assertSameOrigin(request);
    const context = await requireWeddingMember(request, ["ADMIN", "MANAGER"]);
    const input = await parseJsonBody(request, createEventSchema);
    const event = await createEvent(context.weddingId, input);
    return created(event, { noStore: true });
  } catch (error) {
    logger.warn("Create event rejected", {
      route: "/api/events",
      method: "POST",
      error,
    });
    return errorResponse(error);
  }
}
