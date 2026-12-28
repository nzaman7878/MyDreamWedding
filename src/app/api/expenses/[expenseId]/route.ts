import { updateExpenseSchema } from "@/modules/expenses/schemas";
import { deleteExpense, getExpenseById, updateExpense } from "@/modules/expenses/service";
import { requireWeddingMember } from "@/modules/wedding/access";
import { actionSuccess, errorResponse, ok } from "@/server/http/response";
import { parseJsonBody, parseObjectIdParam } from "@/server/http/validation";
import { logger } from "@/server/logging/logger";
import { assertSameOrigin } from "@/server/security/origin";

const MAX_EXPENSE_BODY_BYTES = 8 * 1024;

export async function GET(
  request: Request,
  context: { params: Promise<{ expenseId: string }> },
): Promise<Response> {
  try {
    const workspace = await requireWeddingMember(request, ["ADMIN", "MANAGER"]);
    const { expenseId } = await context.params;
    const validId = parseObjectIdParam(expenseId, "expenseId");
    const expense = await getExpenseById(workspace.weddingId, validId);
    return ok(expense, { noStore: true });
  } catch (error) {
    logger.warn("Get expense rejected", {
      route: "/api/expenses/[expenseId]",
      method: "GET",
      error,
    });
    return errorResponse(error);
  }
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ expenseId: string }> },
): Promise<Response> {
  try {
    assertSameOrigin(request);
    const workspace = await requireWeddingMember(request, ["ADMIN", "MANAGER"]);
    const { expenseId } = await context.params;
    const validId = parseObjectIdParam(expenseId, "expenseId");
    const input = await parseJsonBody(request, updateExpenseSchema, {
      maxBytes: MAX_EXPENSE_BODY_BYTES,
    });
    const updated = await updateExpense(workspace.weddingId, validId, input);
    return ok(updated, { noStore: true });
  } catch (error) {
    logger.warn("Update expense rejected", {
      route: "/api/expenses/[expenseId]",
      method: "PATCH",
      error,
    });
    return errorResponse(error);
  }
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ expenseId: string }> },
): Promise<Response> {
  try {
    assertSameOrigin(request);
    const workspace = await requireWeddingMember(request, ["ADMIN", "MANAGER"]);
    const { expenseId } = await context.params;
    const validId = parseObjectIdParam(expenseId, "expenseId");
    await deleteExpense(workspace.weddingId, validId);
    return actionSuccess({ noStore: true });
  } catch (error) {
    logger.warn("Delete expense rejected", {
      route: "/api/expenses/[expenseId]",
      method: "DELETE",
      error,
    });
    return errorResponse(error);
  }
}
