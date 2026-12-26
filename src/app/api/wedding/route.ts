import { requireSession } from "@/modules/auth/service";
import { createWeddingSchema } from "@/modules/wedding/schemas";
import { createWeddingForUser } from "@/modules/wedding/service";
import { created, errorResponse } from "@/server/http/response";
import { parseJsonBody } from "@/server/http/validation";
import { logger } from "@/server/logging/logger";
import { assertSameOrigin } from "@/server/security/origin";

export async function POST(request: Request): Promise<Response> {
  try {
    assertSameOrigin(request);
    const context = await requireSession(request);
    const input = await parseJsonBody(request, createWeddingSchema);

    const wedding = await createWeddingForUser(context.user.id, input);
    return created(wedding, { noStore: true });
  } catch (error) {
    logger.warn("Create wedding request rejected", {
      route: "/api/wedding",
      method: "POST",
      error,
    });
    return errorResponse(error);
  }
}
