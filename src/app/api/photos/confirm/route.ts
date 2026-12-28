import { confirmPhotoUploadSchema } from "@/modules/photos/schemas";
import { confirmMemberPhotoUpload } from "@/modules/photos/service";
import { requireWeddingMember } from "@/modules/wedding/access";
import { errorResponse, ok } from "@/server/http/response";
import { parseJsonBody } from "@/server/http/validation";
import { logger } from "@/server/logging/logger";
import { assertSameOrigin } from "@/server/security/origin";

const MAX_BODY_BYTES = 2 * 1024;

export async function POST(request: Request): Promise<Response> {
  try {
    assertSameOrigin(request);
    const context = await requireWeddingMember(request, ["ADMIN", "MANAGER"]);
    const input = await parseJsonBody(request, confirmPhotoUploadSchema, {
      maxBytes: MAX_BODY_BYTES,
    });
    const photo = await confirmMemberPhotoUpload(context.weddingId, input);
    return ok(photo, { noStore: true });
  } catch (error) {
    logger.warn("Confirm photo upload rejected", {
      route: "/api/photos/confirm",
      method: "POST",
      error,
    });
    return errorResponse(error);
  }
}
