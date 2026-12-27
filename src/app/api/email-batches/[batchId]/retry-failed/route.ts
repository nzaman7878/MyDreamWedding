import { batchIdSchema } from "@/modules/email-jobs/schemas";
import { retryFailedEmailBatch } from "@/modules/email-jobs/service";
import { requireWeddingMember } from "@/modules/wedding/access";
import { notFoundError } from "@/server/http/errors";
import { errorResponse, ok } from "@/server/http/response";
import { logger } from "@/server/logging/logger";
import { assertSameOrigin } from "@/server/security/origin";

export async function POST(
  request: Request,
  context: { params: Promise<{ batchId: string }> },
): Promise<Response> {
  try {
    assertSameOrigin(request);
    const workspace = await requireWeddingMember(request, ["ADMIN", "MANAGER"]);
    const { batchId } = await context.params;
    const parsed = batchIdSchema.safeParse(batchId);
    if (!parsed.success) {
      throw notFoundError("Email batch was not found.");
    }

    const result = await retryFailedEmailBatch(workspace.weddingId, parsed.data);
    return ok(result, { noStore: true });
  } catch (error) {
    logger.warn("Retry failed email batch rejected", {
      route: "/api/email-batches/[batchId]/retry-failed",
      method: "POST",
      error,
    });
    return errorResponse(error);
  }
}
