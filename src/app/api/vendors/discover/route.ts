import { discoverVendorsQuerySchema } from "@/modules/vendors/schemas";
import { discoverVendorsForWedding } from "@/modules/vendors/service";
import { requireWeddingMember } from "@/modules/wedding/access";
import { errorResponse, ok } from "@/server/http/response";
import { parseQuery } from "@/server/http/validation";
import { logger } from "@/server/logging/logger";
import { enforceRateLimit } from "@/server/security/rate-limit";

const MEMBER_WINDOW_MS = 60 * 1000;
const MEMBER_LIMIT = 15;
const WEDDING_WINDOW_MS = 15 * 60 * 1000;
const WEDDING_LIMIT = 30;

export async function GET(request: Request): Promise<Response> {
  try {
    const context = await requireWeddingMember(request, ["ADMIN", "MANAGER"]);
    const query = parseQuery(request, discoverVendorsQuerySchema);

    await enforceRateLimit(
      {
        scope: "vendors:discover:member",
        key: context.membershipId,
        limit: MEMBER_LIMIT,
        windowMs: MEMBER_WINDOW_MS,
      },
      "Too many vendor searches. Please wait a moment and try again.",
    );
    await enforceRateLimit(
      {
        scope: "vendors:discover:wedding",
        key: context.weddingId,
        limit: WEDDING_LIMIT,
        windowMs: WEDDING_WINDOW_MS,
      },
      "Your workspace has reached the temporary vendor search limit. Please try again shortly.",
    );

    const result = await discoverVendorsForWedding(context.weddingId, query);
    return ok(result, { noStore: true });
  } catch (error) {
    logger.warn("Vendor discovery search rejected", {
      route: "/api/vendors/discover",
      method: "GET",
      error,
    });
    return errorResponse(error);
  }
}
