import { expenseSummaryQuerySchema } from "@/modules/expenses/schemas";
import { getExpenseSummary } from "@/modules/expenses/service";
import { requireWeddingMember } from "@/modules/wedding/access";
import { errorResponse, ok } from "@/server/http/response";
import { parseQuery } from "@/server/http/validation";
import { logger } from "@/server/logging/logger";

export async function GET(request: Request): Promise<Response> {
  try {
    const context = await requireWeddingMember(request, ["ADMIN", "MANAGER"]);
    const query = parseQuery(request, expenseSummaryQuerySchema);
    const summary = await getExpenseSummary(context.weddingId, query);
    return ok(summary, { noStore: true });
  } catch (error) {
    logger.warn("Expense summary request rejected", {
      route: "/api/expenses/summary",
      method: "GET",
      error,
    });
    return errorResponse(error);
  }
}
