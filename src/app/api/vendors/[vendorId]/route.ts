import { updateVendorSchema } from "@/modules/vendors/schemas";
import { archiveVendor, getVendorById, updateVendor } from "@/modules/vendors/service";
import { requireWeddingMember } from "@/modules/wedding/access";
import { actionSuccess, errorResponse, ok } from "@/server/http/response";
import { parseJsonBody, parseObjectIdParam } from "@/server/http/validation";
import { logger } from "@/server/logging/logger";
import { assertSameOrigin } from "@/server/security/origin";

const MAX_VENDOR_BODY_BYTES = 8 * 1024;

export async function GET(
  request: Request,
  context: { params: Promise<{ vendorId: string }> },
): Promise<Response> {
  try {
    const workspace = await requireWeddingMember(request, ["ADMIN", "MANAGER"]);
    const { vendorId } = await context.params;
    const validId = parseObjectIdParam(vendorId, "vendorId");
    const vendor = await getVendorById(workspace.weddingId, validId);
    return ok(vendor, { noStore: true });
  } catch (error) {
    logger.warn("Get vendor rejected", {
      route: "/api/vendors/[vendorId]",
      method: "GET",
      error,
    });
    return errorResponse(error);
  }
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ vendorId: string }> },
): Promise<Response> {
  try {
    assertSameOrigin(request);
    const workspace = await requireWeddingMember(request, ["ADMIN", "MANAGER"]);
    const { vendorId } = await context.params;
    const validId = parseObjectIdParam(vendorId, "vendorId");
    const input = await parseJsonBody(request, updateVendorSchema, {
      maxBytes: MAX_VENDOR_BODY_BYTES,
    });
    const updated = await updateVendor(workspace.weddingId, validId, input);
    return ok(updated, { noStore: true });
  } catch (error) {
    logger.warn("Update vendor rejected", {
      route: "/api/vendors/[vendorId]",
      method: "PATCH",
      error,
    });
    return errorResponse(error);
  }
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ vendorId: string }> },
): Promise<Response> {
  try {
    assertSameOrigin(request);
    const workspace = await requireWeddingMember(request, ["ADMIN", "MANAGER"]);
    const { vendorId } = await context.params;
    const validId = parseObjectIdParam(vendorId, "vendorId");
    await archiveVendor(workspace.weddingId, validId);
    return actionSuccess({ noStore: true });
  } catch (error) {
    logger.warn("Archive vendor rejected", {
      route: "/api/vendors/[vendorId]",
      method: "DELETE",
      error,
    });
    return errorResponse(error);
  }
}
