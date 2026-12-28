import { issueCoverUploadSchema } from "@/modules/covers/schemas";
import { issueCoverUpload } from "@/modules/covers/service";
import { requireWeddingMember } from "@/modules/wedding/access";
import { created, errorResponse } from "@/server/http/response";
import { parseJsonBody } from "@/server/http/validation";
import { logger } from "@/server/logging/logger";
import { assertSameOrigin } from "@/server/security/origin";

const MAX_BODY_BYTES = 2 * 1024;

export async function POST(request: Request): Promise<Response> {
  try {
    assertSameOrigin(request);
    const context = await requireWeddingMember(request, ["ADMIN", "MANAGER"]);
    const input = await parseJsonBody(request, issueCoverUploadSchema, {
      maxBytes: MAX_BODY_BYTES,
    });
    const issued = await issueCoverUpload(context.weddingId, input);
    return created(issued, { noStore: true });
  } catch (error) {
    logger.warn("Issue cover upload auth rejected", {
      route: "/api/uploads/covers/auth",
      method: "POST",
      error,
    });
    return errorResponse(error);
  }
}
