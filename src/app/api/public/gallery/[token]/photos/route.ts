import { getClientIpKey } from "@/modules/auth/cookies";
import { listPublicGalleryPhotos } from "@/modules/gallery/service";
import { listPhotosQuerySchema } from "@/modules/photos/schemas";
import { invalidTokenError } from "@/server/http/errors";
import { PRIVATE_TOKEN_HEADERS, cursorList, errorResponse } from "@/server/http/response";
import { parseQuery } from "@/server/http/validation";
import { logger } from "@/server/logging/logger";
import { enforceRateLimit } from "@/server/security/rate-limit";

const PUBLIC_GALLERY_WINDOW_MS = 15 * 60 * 1000;
const PUBLIC_GALLERY_IP_LIMIT = 180;
const PUBLIC_GALLERY_TOKEN_LIMIT = 120;

export async function GET(
  request: Request,
  context: { params: Promise<{ token: string }> },
): Promise<Response> {
  try {
    await enforceRateLimit({
      scope: "public:gallery:photos:ip",
      key: getClientIpKey(request),
      limit: PUBLIC_GALLERY_IP_LIMIT,
      windowMs: PUBLIC_GALLERY_WINDOW_MS,
    });

    const { token } = await context.params;
    if (!token || token.length < 16 || token.length > 256) {
      throw invalidTokenError("This gallery link is invalid or unavailable.");
    }

    await enforceRateLimit({
      scope: "public:gallery:photos:token",
      key: token,
      limit: PUBLIC_GALLERY_TOKEN_LIMIT,
      windowMs: PUBLIC_GALLERY_WINDOW_MS,
    });

    const query = parseQuery(request, listPhotosQuerySchema);
    const result = await listPublicGalleryPhotos(token, query);
    return cursorList(result.data, result.pagination, { headers: PRIVATE_TOKEN_HEADERS });
  } catch (error) {
    logger.warn("Public gallery photos read rejected", {
      route: "/api/public/gallery/[REDACTED]/photos",
      method: "GET",
      error,
    });
    return errorResponse(error, { headers: PRIVATE_TOKEN_HEADERS });
  }
}
