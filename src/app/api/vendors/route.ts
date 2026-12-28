import { createVendorSchema, listVendorsQuerySchema } from "@/modules/vendors/schemas";
import { createVendor, listVendors } from "@/modules/vendors/service";
import { requireWeddingMember } from "@/modules/wedding/access";
import { created, errorResponse, list } from "@/server/http/response";
import { parseJsonBody, parseQuery } from "@/server/http/validation";
import { logger } from "@/server/logging/logger";
import { assertSameOrigin } from "@/server/security/origin";

const MAX_VENDOR_BODY_BYTES = 8 * 1024;

export async function GET(request: Request): Promise<Response> {
  try {
    const context = await requireWeddingMember(request, ["ADMIN", "MANAGER"]);
    const query = parseQuery(request, listVendorsQuerySchema);
    const result = await listVendors(context.weddingId, query);
    return list(result.data, result.pagination, { noStore: true });
  } catch (error) {
    logger.warn("List vendors rejected", {
      route: "/api/vendors",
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
    const input = await parseJsonBody(request, createVendorSchema, {
      maxBytes: MAX_VENDOR_BODY_BYTES,
    });
    const vendor = await createVendor(context.weddingId, input);
    return created(vendor, { noStore: true });
  } catch (error) {
    logger.warn("Create vendor rejected", {
      route: "/api/vendors",
      method: "POST",
      error,
    });
    return errorResponse(error);
  }
}
