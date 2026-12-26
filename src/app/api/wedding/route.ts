import { requireSession } from "@/modules/auth/service";
import { requireWeddingMember } from "@/modules/wedding/access";
import { createWeddingSchema, updateWeddingSchema } from "@/modules/wedding/schemas";
import {
  createWeddingForUser,
  getWeddingById,
  updateWeddingById,
} from "@/modules/wedding/service";
import { created, errorResponse, ok } from "@/server/http/response";
import { parseJsonBody } from "@/server/http/validation";
import { logger } from "@/server/logging/logger";
import { assertSameOrigin } from "@/server/security/origin";

export async function GET(request: Request): Promise<Response> {
  try {
    const context = await requireWeddingMember(request, ["ADMIN", "MANAGER"]);
    const wedding = await getWeddingById(context.weddingId);
    return ok(wedding, { noStore: true });
  } catch (error) {
    logger.warn("Get wedding request rejected", {
      route: "/api/wedding",
      method: "GET",
      error,
    });
    return errorResponse(error);
  }
}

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

export async function PATCH(request: Request): Promise<Response> {
  try {
    assertSameOrigin(request);
    const context = await requireWeddingMember(request, ["ADMIN", "MANAGER"]);
    const input = await parseJsonBody(request, updateWeddingSchema);

    const updated = await updateWeddingById(context.weddingId, input);
    return ok(updated, { noStore: true });
  } catch (error) {
    logger.warn("Update wedding request rejected", {
      route: "/api/wedding",
      method: "PATCH",
      error,
    });
    return errorResponse(error);
  }
}
