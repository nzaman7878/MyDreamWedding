import { updateGallerySettingsSchema } from "@/modules/gallery/schemas";
import { getGallerySettings, updateGallerySettings } from "@/modules/gallery/service";
import { requireWeddingMember } from "@/modules/wedding/access";
import { errorResponse, ok } from "@/server/http/response";
import { parseJsonBody } from "@/server/http/validation";
import { logger } from "@/server/logging/logger";
import { assertSameOrigin } from "@/server/security/origin";

const MAX_BODY_BYTES = 2 * 1024;

export async function GET(request: Request): Promise<Response> {
  try {
    const context = await requireWeddingMember(request, ["ADMIN", "MANAGER"]);
    const settings = await getGallerySettings(context.weddingId);
    return ok(settings, { noStore: true });
  } catch (error) {
    logger.warn("Get gallery settings rejected", {
      route: "/api/wedding/gallery",
      method: "GET",
      error,
    });
    return errorResponse(error);
  }
}

export async function PATCH(request: Request): Promise<Response> {
  try {
    assertSameOrigin(request);
    const context = await requireWeddingMember(request, ["ADMIN", "MANAGER"]);
    const input = await parseJsonBody(request, updateGallerySettingsSchema, {
      maxBytes: MAX_BODY_BYTES,
    });
    const updated = await updateGallerySettings(context.weddingId, input);
    return ok(updated, { noStore: true });
  } catch (error) {
    logger.warn("Update gallery settings rejected", {
      route: "/api/wedding/gallery",
      method: "PATCH",
      error,
    });
    return errorResponse(error);
  }
}
