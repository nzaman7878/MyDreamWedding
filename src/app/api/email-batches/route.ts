import { listCampaigns } from "@/modules/email-jobs/service";
import { requireWeddingMember } from "@/modules/wedding/access";
import { createPagePaginationSchema } from "@/server/http/pagination";
import { errorResponse, list } from "@/server/http/response";
import { parseQuery } from "@/server/http/validation";

const querySchema = createPagePaginationSchema({ defaultLimit: 10 }).strict();

export async function GET(request: Request) {
  try {
    const context = await requireWeddingMember(request, ["ADMIN", "MANAGER"]);
    const result = await listCampaigns(context.weddingId, parseQuery(request, querySchema));
    return list(result.data, result.pagination, { noStore: true });
  } catch (error) {
    return errorResponse(error);
  }
}
