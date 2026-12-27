import { emptyQuerySchema, submitRsvpSchema } from "@/modules/invitations/schemas";
import { submitGuestRsvp } from "@/modules/invitations/service";
import { PRIVATE_TOKEN_HEADERS, errorResponse, ok } from "@/server/http/response";
import { parseJsonBody, parseQuery } from "@/server/http/validation";
import { logger } from "@/server/logging/logger";
import { assertSameOrigin } from "@/server/security/origin";

const MAX_RSVP_BODY_BYTES = 2 * 1024;

export async function POST(
  request: Request,
  context: { params: Promise<{ token: string }> },
): Promise<Response> {
  try {
    // Reject disallowed origins and malformed query/body before touching rate-limit counters.
    assertSameOrigin(request);
    parseQuery(request, emptyQuerySchema);
    const input = await parseJsonBody(request, submitRsvpSchema, {
      maxBytes: MAX_RSVP_BODY_BYTES,
    });

    const { token } = await context.params;
    const result = await submitGuestRsvp(token, input);
    return ok(result, { headers: PRIVATE_TOKEN_HEADERS });
  } catch (error) {
    logger.warn("Guest RSVP submission rejected", {
      route: "/api/public/invitations/[REDACTED]/rsvp",
      method: "POST",
      error,
    });
    return errorResponse(error, { headers: PRIVATE_TOKEN_HEADERS });
  }
}
