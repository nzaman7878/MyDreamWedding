import { batchIdSchema } from "@/modules/email-jobs/schemas";
import { getEmailBatchProgress } from "@/modules/email-jobs/service";
import { requireWeddingMember } from "@/modules/wedding/access";
import { notFoundError } from "@/server/http/errors";
import { errorResponse, ok } from "@/server/http/response";
import { logger } from "@/server/logging/logger";

export async function GET(
  request: Request,
  context: { params: Promise<{ batchId: string }> },
): Promise<Response> {
  try {
    const workspace = await requireWeddingMember(request, ["ADMIN", "MANAGER"]);
    const { batchId } = await context.params;
    const parsed = batchIdSchema.safeParse(batchId);
    if (!parsed.success) {
      throw notFoundError("Email batch was not found.");
    }

    const progress = await getEmailBatchProgress(workspace.weddingId, parsed.data);
    return ok(progress, { noStore: true });
  } catch (error) {
    logger.warn("Get email batch status rejected", {
      route: "/api/email-batches/[batchId]",
      method: "GET",
      error,
    });
    return errorResponse(error);
  }
}
