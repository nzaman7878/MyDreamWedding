import { getPublicWeddingWebsite } from "@/modules/website/service";
import { errorResponse, ok } from "@/server/http/response";
import { logger } from "@/server/logging/logger";

export async function GET(
  _request: Request,
  context: { params: Promise<{ slug: string }> },
): Promise<Response> {
  try {
    const { slug } = await context.params;
    const site = await getPublicWeddingWebsite(slug);
    return ok(site, { noStore: true });
  } catch (error) {
    logger.warn("Public wedding website read rejected", {
      route: "/api/public/weddings/[slug]",
      method: "GET",
      error,
    });
    return errorResponse(error);
  }
}
