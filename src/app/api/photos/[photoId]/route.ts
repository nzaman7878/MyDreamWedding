import { deletePhoto } from "@/modules/photos/service";
import { requireWeddingMember } from "@/modules/wedding/access";
import { actionSuccess, errorResponse } from "@/server/http/response";
import { parseObjectIdParam } from "@/server/http/validation";
import { logger } from "@/server/logging/logger";
import { assertSameOrigin } from "@/server/security/origin";

export async function DELETE(
  request: Request,
  context: { params: Promise<{ photoId: string }> },
): Promise<Response> {
  try {
    assertSameOrigin(request);
    const workspace = await requireWeddingMember(request, ["ADMIN", "MANAGER"]);
    const { photoId } = await context.params;
    const validId = parseObjectIdParam(photoId, "photoId");
    await deletePhoto(workspace.weddingId, validId);
    return actionSuccess({ noStore: true });
  } catch (error) {
    logger.warn("Delete photo rejected", {
      route: "/api/photos/[photoId]",
      method: "DELETE",
      error,
    });
    return errorResponse(error);
  }
}
