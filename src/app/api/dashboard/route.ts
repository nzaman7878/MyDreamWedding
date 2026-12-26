import { requireWeddingMember } from "@/modules/wedding/access";
import { getDashboardOverview } from "@/modules/wedding/dashboard";
import { errorResponse, ok } from "@/server/http/response";
import { logger } from "@/server/logging/logger";

export async function GET(request: Request): Promise<Response> {
  try {
    const context = await requireWeddingMember(request, ["ADMIN", "MANAGER"]);
    const overview = await getDashboardOverview(context.weddingId);
    return ok(overview, { noStore: true });
  } catch (error) {
    logger.warn("Dashboard request rejected", {
      route: "/api/dashboard",
      method: "GET",
      error,
    });
    return errorResponse(error);
  }
}
