import { createGuestSchema, listGuestsQuerySchema } from "@/modules/guests/schemas";
import { createGuest, listGuests } from "@/modules/guests/service";
import { requireWeddingMember } from "@/modules/wedding/access";
import { created, errorResponse, list } from "@/server/http/response";
import { parseJsonBody, parseQuery } from "@/server/http/validation";
import { logger } from "@/server/logging/logger";
import { assertSameOrigin } from "@/server/security/origin";

const MAX_GUEST_BODY_BYTES = 8 * 1024;

export async function GET(request: Request): Promise<Response> {
  try {
    const context = await requireWeddingMember(request, ["ADMIN", "MANAGER"]);
    const query = parseQuery(request, listGuestsQuerySchema);
    const result = await listGuests(context.weddingId, query);
    return list(result.data, result.pagination, { noStore: true });
  } catch (error) {
    logger.warn("List guests rejected", {
      route: "/api/guests",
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
    const input = await parseJsonBody(request, createGuestSchema, {
      maxBytes: MAX_GUEST_BODY_BYTES,
    });
    const guest = await createGuest(context.weddingId, input);
    return created(guest, { noStore: true });
  } catch (error) {
    logger.warn("Create guest rejected", {
      route: "/api/guests",
      method: "POST",
      error,
    });
    return errorResponse(error);
  }
}
