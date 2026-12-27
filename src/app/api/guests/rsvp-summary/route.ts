import { getRsvpSummary } from "@/modules/guests/service";
import { requireWeddingMember } from "@/modules/wedding/access";
import { errorResponse, ok } from "@/server/http/response";
import { logger } from "@/server/logging/logger";

export async function GET(request: Request): Promise<Response> {
  try {
    const context = await requireWeddingMember(request, ["ADMIN", "MANAGER"]);
    const summary = await getRsvpSummary(context.weddingId);
    return ok(summary, { noStore: true });
  } catch (error) {
    logger.warn("RSVP summary request rejected", {
      route: "/api/guests/rsvp-summary",
      method: "GET",
      error,
    });
    return errorResponse(error);
  }
}
