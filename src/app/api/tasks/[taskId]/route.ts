import { updateTaskSchema } from "@/modules/tasks/schemas";
import { deleteTask, getTaskById, updateTask } from "@/modules/tasks/service";
import { requireWeddingMember } from "@/modules/wedding/access";
import { actionSuccess, errorResponse, ok } from "@/server/http/response";
import { parseJsonBody, parseObjectIdParam } from "@/server/http/validation";
import { logger } from "@/server/logging/logger";
import { assertSameOrigin } from "@/server/security/origin";

export async function GET(
  request: Request,
  context: { params: Promise<{ taskId: string }> },
): Promise<Response> {
  try {
    const workspace = await requireWeddingMember(request, ["ADMIN", "MANAGER"]);
    const { taskId } = await context.params;
    const validId = parseObjectIdParam(taskId, "taskId");
    const task = await getTaskById(workspace.weddingId, validId);
    return ok(task, { noStore: true });
  } catch (error) {
    logger.warn("Get task rejected", {
      route: "/api/tasks/[taskId]",
      method: "GET",
      error,
    });
    return errorResponse(error);
  }
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ taskId: string }> },
): Promise<Response> {
  try {
    assertSameOrigin(request);
    const workspace = await requireWeddingMember(request, ["ADMIN", "MANAGER"]);
    const { taskId } = await context.params;
    const validId = parseObjectIdParam(taskId, "taskId");
    const input = await parseJsonBody(request, updateTaskSchema);

    const updated = await updateTask(workspace.weddingId, validId, input);
    return ok(updated, { noStore: true });
  } catch (error) {
    logger.warn("Update task rejected", {
      route: "/api/tasks/[taskId]",
      method: "PATCH",
      error,
    });
    return errorResponse(error);
  }
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ taskId: string }> },
): Promise<Response> {
  try {
    assertSameOrigin(request);
    const workspace = await requireWeddingMember(request, ["ADMIN", "MANAGER"]);
    const { taskId } = await context.params;
    const validId = parseObjectIdParam(taskId, "taskId");

    await deleteTask(workspace.weddingId, validId);
    return actionSuccess({ noStore: true });
  } catch (error) {
    logger.warn("Delete task rejected", {
      route: "/api/tasks/[taskId]",
      method: "DELETE",
      error,
    });
    return errorResponse(error);
  }
}
