import { updateLivestreamSchema } from "@/modules/livestream/schemas";
import {
  getLivestreamSettings,
  removeLivestreamSettings,
  updateLivestreamSettings,
} from "@/modules/livestream/service";
import { requireWeddingMember } from "@/modules/wedding/access";
import { actionSuccess, errorResponse, ok } from "@/server/http/response";
import { parseJsonBody } from "@/server/http/validation";
import { logger } from "@/server/logging/logger";
import { assertSameOrigin } from "@/server/security/origin";

const MAX_BODY_BYTES = 2 * 1024;

export async function GET(request: Request): Promise<Response> {
  try {
    const context = await requireWeddingMember(request, ["ADMIN", "MANAGER"]);
    const settings = await getLivestreamSettings(context.weddingId);
    return ok(settings, { noStore: true });
  } catch (error) {
    logger.warn("Get livestream settings rejected", {
      route: "/api/wedding/livestream",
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
    const input = await parseJsonBody(request, updateLivestreamSchema, {
      maxBytes: MAX_BODY_BYTES,
    });
    const updated = await updateLivestreamSettings(context.weddingId, input);
    return ok(updated, { noStore: true });
  } catch (error) {
    logger.warn("Update livestream settings rejected", {
      route: "/api/wedding/livestream",
      method: "PATCH",
      error,
    });
    return errorResponse(error);
  }
}

export async function DELETE(request: Request): Promise<Response> {
  try {
    assertSameOrigin(request);
    const context = await requireWeddingMember(request, ["ADMIN", "MANAGER"]);
    await removeLivestreamSettings(context.weddingId);
    return actionSuccess({ noStore: true });
  } catch (error) {
    logger.warn("Delete livestream settings rejected", {
      route: "/api/wedding/livestream",
      method: "DELETE",
      error,
    });
    return errorResponse(error);
  }
}
