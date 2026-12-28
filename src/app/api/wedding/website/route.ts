import { updateWebsiteSettingsSchema } from "@/modules/website/schemas";
import { getWebsiteSettings, updateWebsiteSettings } from "@/modules/website/service";
import { requireWeddingMember } from "@/modules/wedding/access";
import { errorResponse, ok } from "@/server/http/response";
import { parseJsonBody } from "@/server/http/validation";
import { logger } from "@/server/logging/logger";
import { assertSameOrigin } from "@/server/security/origin";

const MAX_BODY_BYTES = 4 * 1024;

export async function GET(request: Request): Promise<Response> {
  try {
    const context = await requireWeddingMember(request, ["ADMIN", "MANAGER"]);
    const settings = await getWebsiteSettings(context.weddingId);
    return ok(settings, { noStore: true });
  } catch (error) {
    logger.warn("Get website settings rejected", {
      route: "/api/wedding/website",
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
    const input = await parseJsonBody(request, updateWebsiteSettingsSchema, {
      maxBytes: MAX_BODY_BYTES,
    });
    const updated = await updateWebsiteSettings(context.weddingId, input);
    return ok(updated, { noStore: true });
  } catch (error) {
    logger.warn("Update website settings rejected", {
      route: "/api/wedding/website",
      method: "PATCH",
      error,
    });
    return errorResponse(error);
  }
}
