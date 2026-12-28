import { getClientIpKey } from "@/modules/auth/cookies";
import { getPublicGalleryMetadata } from "@/modules/gallery/service";
import { invalidTokenError } from "@/server/http/errors";
import { PRIVATE_TOKEN_HEADERS, errorResponse, ok } from "@/server/http/response";
import { logger } from "@/server/logging/logger";
import { enforceRateLimit } from "@/server/security/rate-limit";

const PUBLIC_GALLERY_WINDOW_MS = 15 * 60 * 1000;
const PUBLIC_GALLERY_IP_LIMIT = 120;
const PUBLIC_GALLERY_TOKEN_LIMIT = 60;

export async function GET(
  request: Request,
  context: { params: Promise<{ token: string }> },
): Promise<Response> {
  try {
    await enforceRateLimit({
      scope: "public:gallery:ip",
      key: getClientIpKey(request),
      limit: PUBLIC_GALLERY_IP_LIMIT,
      windowMs: PUBLIC_GALLERY_WINDOW_MS,
    });

    const { token } = await context.params;
    if (!token || token.length < 16 || token.length > 256) {
      throw invalidTokenError("This gallery link is invalid or unavailable.");
    }

    await enforceRateLimit({
      scope: "public:gallery:token",
      key: token,
      limit: PUBLIC_GALLERY_TOKEN_LIMIT,
      windowMs: PUBLIC_GALLERY_WINDOW_MS,
    });

    const metadata = await getPublicGalleryMetadata(token);
    return ok(metadata, { headers: PRIVATE_TOKEN_HEADERS });
  } catch (error) {
    logger.warn("Public gallery metadata read rejected", {
      route: "/api/public/gallery/[REDACTED]",
      method: "GET",
      error,
    });
    return errorResponse(error, { headers: PRIVATE_TOKEN_HEADERS });
  }
}
