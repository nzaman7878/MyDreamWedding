import { qrFormatQuerySchema } from "@/modules/gallery/schemas";
import { generateGalleryQrCode } from "@/modules/gallery/service";
import { requireWeddingMember } from "@/modules/wedding/access";
import { errorResponse } from "@/server/http/response";
import { parseQuery } from "@/server/http/validation";
import { logger } from "@/server/logging/logger";

export async function GET(request: Request): Promise<Response> {
  try {
    const context = await requireWeddingMember(request, ["ADMIN", "MANAGER"]);
    const query = parseQuery(request, qrFormatQuerySchema);
    const qr = await generateGalleryQrCode(context.weddingId, query.format);

    const headers = new Headers({
      "Content-Type": qr.contentType,
      "Cache-Control": "no-store",
      "Referrer-Policy": "no-referrer",
      "X-Content-Type-Options": "nosniff",
      "Content-Disposition":
        query.inline === "1" ? "inline" : `attachment; filename="${qr.fileName}"`,
    });

    const responseBody =
      typeof qr.body === "string" ? qr.body : new Uint8Array(qr.body);

    return new Response(responseBody, { status: 200, headers });
  } catch (error) {
    logger.warn("Generate gallery QR rejected", {
      route: "/api/wedding/gallery/qr",
      method: "GET",
      error,
    });
    return errorResponse(error);
  }
}
