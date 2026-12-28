import { getPhotoDownloadLink } from "@/modules/photos/service";
import { requireWeddingMember } from "@/modules/wedding/access";
import { errorResponse, ok } from "@/server/http/response";
import { parseObjectIdParam } from "@/server/http/validation";
import { logger } from "@/server/logging/logger";

export async function GET(
  request: Request,
  context: { params: Promise<{ photoId: string }> },
): Promise<Response> {
  try {
    const workspace = await requireWeddingMember(request, ["ADMIN", "MANAGER"]);
    const { photoId } = await context.params;
    const validId = parseObjectIdParam(photoId, "photoId");
    const link = await getPhotoDownloadLink(workspace.weddingId, validId);
    return ok(link, { noStore: true });
  } catch (error) {
    logger.warn("Get photo download link rejected", {
      route: "/api/photos/[photoId]/download",
      method: "GET",
      error,
    });
    return errorResponse(error);
  }
}
