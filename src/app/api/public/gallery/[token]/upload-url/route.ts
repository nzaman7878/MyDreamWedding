import { getClientIpKey } from "@/modules/auth/cookies";
import { issueGuestPhotoUploadSchema } from "@/modules/gallery/schemas";
import { issueGuestPhotoUpload } from "@/modules/gallery/service";
import { invalidTokenError } from "@/server/http/errors";
import { PRIVATE_TOKEN_HEADERS, created, errorResponse } from "@/server/http/response";
import { parseJsonBody } from "@/server/http/validation";
import { logger } from "@/server/logging/logger";
import { assertSameOrigin } from "@/server/security/origin";

const MAX_BODY_BYTES = 4 * 1024;

export async function POST(
  request: Request,
  context: { params: Promise<{ token: string }> },
): Promise<Response> {
  try {
    assertSameOrigin(request);
    const { token } = await context.params;
    if (!token || token.length < 16 || token.length > 256) {
      throw invalidTokenError("This gallery link is invalid or unavailable.");
    }
    const input = await parseJsonBody(request, issueGuestPhotoUploadSchema, {
      maxBytes: MAX_BODY_BYTES,
    });
    const issued = await issueGuestPhotoUpload(token, getClientIpKey(request), input);
    return created(issued, { headers: PRIVATE_TOKEN_HEADERS });
  } catch (error) {
    logger.warn("Issue guest photo upload rejected", {
      route: "/api/public/gallery/[REDACTED]/upload-url",
      method: "POST",
      error,
    });
    return errorResponse(error, { headers: PRIVATE_TOKEN_HEADERS });
  }
}
