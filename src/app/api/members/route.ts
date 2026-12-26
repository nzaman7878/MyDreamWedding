import { listWeddingMembers } from "@/modules/members/service";
import { requireWeddingMember } from "@/modules/wedding/access";
import { errorResponse, ok } from "@/server/http/response";
import { logger } from "@/server/logging/logger";

export async function GET(request: Request): Promise<Response> {
  try {
    const context = await requireWeddingMember(request, ["ADMIN", "MANAGER"]);
    const members = await listWeddingMembers(context.weddingId);
    return ok(members, { noStore: true });
  } catch (error) {
    logger.warn("List wedding members rejected", {
      route: "/api/members",
      method: "GET",
      error,
    });
    return errorResponse(error);
  }
}
