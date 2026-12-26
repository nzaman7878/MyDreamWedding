import { getCurrentUser, requireSession } from "@/modules/auth/service";
import { errorResponse, ok } from "@/server/http/response";

export async function GET(request: Request): Promise<Response> {
  try {
    const context = await requireSession(request);
    const data = await getCurrentUser(context);
    return ok(data, { noStore: true });
  } catch (error) {
    return errorResponse(error);
  }
}
