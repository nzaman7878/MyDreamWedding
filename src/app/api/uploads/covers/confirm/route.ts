import { confirmCoverUploadSchema } from "@/modules/covers/schemas";
import { confirmCoverUpload } from "@/modules/covers/service";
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
    const input = await parseJsonBody(request, confirmCoverUploadSchema, {
      maxBytes: MAX_BODY_BYTES,
    });
    const result = await confirmCoverUpload(context.weddingId, input);
    return ok(result, { noStore: true });
  } catch (error) {
    logger.warn("Confirm cover upload rejected", {
      route: "/api/uploads/covers/confirm",
      method: "POST",
      error,
    });
    return errorResponse(error);
  }
}
