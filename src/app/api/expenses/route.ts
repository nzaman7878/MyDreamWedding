import { createExpenseSchema, listExpensesQuerySchema } from "@/modules/expenses/schemas";
import { createExpense, listExpenses } from "@/modules/expenses/service";
import { requireWeddingMember } from "@/modules/wedding/access";
import { created, errorResponse, list } from "@/server/http/response";
import { parseJsonBody, parseQuery } from "@/server/http/validation";
import { logger } from "@/server/logging/logger";
import { assertSameOrigin } from "@/server/security/origin";

const MAX_EXPENSE_BODY_BYTES = 8 * 1024;

export async function GET(request: Request): Promise<Response> {
  try {
    const context = await requireWeddingMember(request, ["ADMIN", "MANAGER"]);
    const query = parseQuery(request, listExpensesQuerySchema);
    const result = await listExpenses(context.weddingId, query);
    return list(result.data, result.pagination, { noStore: true });
  } catch (error) {
    logger.warn("List expenses rejected", {
      route: "/api/expenses",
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
    const input = await parseJsonBody(request, createExpenseSchema, {
      maxBytes: MAX_EXPENSE_BODY_BYTES,
    });
    const expense = await createExpense(context.weddingId, context.membershipId, input);
    return created(expense, { noStore: true });
  } catch (error) {
    logger.warn("Create expense rejected", {
      route: "/api/expenses",
      method: "POST",
      error,
    });
    return errorResponse(error);
  }
}
