import { confirmGuestPhotoUploadSchema } from "@/modules/gallery/schemas";
import { confirmGuestPhotoUpload } from "@/modules/gallery/service";
import { invalidTokenError } from "@/server/http/errors";
import { PRIVATE_TOKEN_HEADERS, errorResponse, ok } from "@/server/http/response";
import { parseJsonBody } from "@/server/http/validation";
import { logger } from "@/server/logging/logger";
import { assertSameOrigin } from "@/server/security/origin";

const MAX_BODY_BYTES = 2 * 1024;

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
    const input = await parseJsonBody(request, confirmGuestPhotoUploadSchema, {
      maxBytes: MAX_BODY_BYTES,
    });
    const confirmed = await confirmGuestPhotoUpload(token, input);
    return ok(confirmed, { headers: PRIVATE_TOKEN_HEADERS });
  } catch (error) {
    logger.warn("Confirm guest photo upload rejected", {
      route: "/api/public/gallery/[REDACTED]/confirm",
      method: "POST",
      error,
    });
    return errorResponse(error, { headers: PRIVATE_TOKEN_HEADERS });
  }
}
