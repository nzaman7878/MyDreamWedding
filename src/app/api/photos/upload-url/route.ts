import { issuePhotoUploadSchema } from "@/modules/photos/schemas";
import { issueMemberPhotoUpload } from "@/modules/photos/service";
import { requireWeddingMember } from "@/modules/wedding/access";
import { created, errorResponse } from "@/server/http/response";
import { parseJsonBody } from "@/server/http/validation";
import { logger } from "@/server/logging/logger";
import { assertSameOrigin } from "@/server/security/origin";

const MAX_BODY_BYTES = 4 * 1024;

export async function POST(request: Request): Promise<Response> {
  try {
    assertSameOrigin(request);
    const context = await requireWeddingMember(request, ["ADMIN", "MANAGER"]);
    const input = await parseJsonBody(request, issuePhotoUploadSchema, {
      maxBytes: MAX_BODY_BYTES,
    });
    const issued = await issueMemberPhotoUpload(context, input);
    return created(issued, { noStore: true });
  } catch (error) {
    logger.warn("Issue photo upload rejected", {
      route: "/api/photos/upload-url",
      method: "POST",
      error,
    });
    return errorResponse(error);
  }
}
