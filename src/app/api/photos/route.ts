import { listPhotosQuerySchema } from "@/modules/photos/schemas";
import { listReadyPhotos } from "@/modules/photos/service";
import { requireWeddingMember } from "@/modules/wedding/access";
import { cursorList, errorResponse } from "@/server/http/response";
import { parseQuery } from "@/server/http/validation";
import { logger } from "@/server/logging/logger";

export async function GET(request: Request): Promise<Response> {
  try {
    const context = await requireWeddingMember(request, ["ADMIN", "MANAGER"]);
    const query = parseQuery(request, listPhotosQuerySchema);
    const result = await listReadyPhotos(context.weddingId, query);
    return cursorList(result.data, result.pagination, { noStore: true });
  } catch (error) {
    logger.warn("List photos rejected", {
      route: "/api/photos",
      method: "GET",
      error,
    });
    return errorResponse(error);
  }
}
