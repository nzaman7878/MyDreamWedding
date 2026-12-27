import { createTaskSchema, listTasksQuerySchema } from "@/modules/tasks/schemas";
import { createTask, listTasks } from "@/modules/tasks/service";
import { requireWeddingMember } from "@/modules/wedding/access";
import { created, errorResponse, list } from "@/server/http/response";
import { parseJsonBody, parseQuery } from "@/server/http/validation";
import { logger } from "@/server/logging/logger";
import { assertSameOrigin } from "@/server/security/origin";

export async function GET(request: Request): Promise<Response> {
  try {
    const context = await requireWeddingMember(request, ["ADMIN", "MANAGER"]);
    const query = parseQuery(request, listTasksQuerySchema);
    const result = await listTasks(context.weddingId, context.membershipId, query);
    return list(result.data, result.pagination, { noStore: true });
  } catch (error) {
    logger.warn("List tasks rejected", {
      route: "/api/tasks",
      method: "GET",
      error,
    });
    return errorResponse(error);
  }
}

export async function POST(request: Request): Promise<Response> {
  try {
    assertSameOrigin(request);
    const context = await requireWeddingMember(request, ["ADMIN", "MANAGER"]);
    const input = await parseJsonBody(request, createTaskSchema);
    const task = await createTask(context.weddingId, input);
    return created(task, { noStore: true });
  } catch (error) {
    logger.warn("Create task rejected", {
      route: "/api/tasks",
      method: "POST",
      error,
    });
    return errorResponse(error);
  }
}
