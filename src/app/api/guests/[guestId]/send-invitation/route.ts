import { sendSingleGuestEmailSchema } from "@/modules/email-jobs/schemas";
import { enqueueSingleGuestInvitation } from "@/modules/email-jobs/service";
import { requireWeddingMember } from "@/modules/wedding/access";
import { errorResponse, ok } from "@/server/http/response";
import { parseJsonBody, parseObjectIdParam } from "@/server/http/validation";
import { logger } from "@/server/logging/logger";
import { assertSameOrigin } from "@/server/security/origin";

const MAX_BODY_BYTES = 2 * 1024;

export async function POST(
  request: Request,
  context: { params: Promise<{ guestId: string }> },
): Promise<Response> {
  try {
    assertSameOrigin(request);
    const workspace = await requireWeddingMember(request, ["ADMIN", "MANAGER"]);
    const { guestId } = await context.params;
    const validId = parseObjectIdParam(guestId, "guestId");

    const hasBody = Number(request.headers.get("content-length") ?? "0") > 0;
    const input = hasBody
      ? await parseJsonBody(request, sendSingleGuestEmailSchema, { maxBytes: MAX_BODY_BYTES })
      : undefined;

    const result = await enqueueSingleGuestInvitation(workspace.weddingId, validId, {
      campaignKey: input?.campaignKey,
    });
    return ok(result, { status: 202, noStore: true });
  } catch (error) {
    logger.warn("Enqueue single guest invitation rejected", {
      route: "/api/guests/[guestId]/send-invitation",
      method: "POST",
      error,
    });
    return errorResponse(error);
  }
}
