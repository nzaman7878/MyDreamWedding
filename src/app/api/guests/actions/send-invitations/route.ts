import { sendBulkInvitationsSchema } from "@/modules/email-jobs/schemas";
import { enqueueBulkGuestInvitations } from "@/modules/email-jobs/service";
import { requireWeddingMember } from "@/modules/wedding/access";
import { errorResponse, ok } from "@/server/http/response";
import { parseJsonBody } from "@/server/http/validation";
import { logger } from "@/server/logging/logger";
import { assertSameOrigin } from "@/server/security/origin";

const MAX_BULK_BODY_BYTES = 32 * 1024;

export async function POST(request: Request): Promise<Response> {
  try {
    assertSameOrigin(request);
    const workspace = await requireWeddingMember(request, ["ADMIN", "MANAGER"]);
    const input = await parseJsonBody(request, sendBulkInvitationsSchema, {
      maxBytes: MAX_BULK_BODY_BYTES,
    });
    const result = await enqueueBulkGuestInvitations(workspace.weddingId, input);
    return ok(result, { status: 202, noStore: true });
  } catch (error) {
    logger.warn("Enqueue bulk guest invitations rejected", {
      route: "/api/guests/actions/send-invitations",
      method: "POST",
      error,
    });
    return errorResponse(error);
  }
}
