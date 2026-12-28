import { saveDiscoveredVendorSchema } from "@/modules/vendors/schemas";
import { saveDiscoveredVendor } from "@/modules/vendors/service";
import { requireWeddingMember } from "@/modules/wedding/access";
import { created, errorResponse } from "@/server/http/response";
import { parseJsonBody } from "@/server/http/validation";
import { logger } from "@/server/logging/logger";
import { assertSameOrigin } from "@/server/security/origin";

const MAX_BODY_BYTES = 2 * 1024;

export async function POST(request: Request): Promise<Response> {
  try {
    assertSameOrigin(request);
    const context = await requireWeddingMember(request, ["ADMIN", "MANAGER"]);
    const input = await parseJsonBody(request, saveDiscoveredVendorSchema, {
      maxBytes: MAX_BODY_BYTES,
    });
    const vendor = await saveDiscoveredVendor(context.weddingId, input);
    return created(vendor, { noStore: true });
  } catch (error) {
    logger.warn("Save discovered vendor rejected", {
      route: "/api/vendors/from-place",
      method: "POST",
      error,
    });
    return errorResponse(error);
  }
}
