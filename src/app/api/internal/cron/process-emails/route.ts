import { getQueueLagSeconds, processEmailJobs } from "@/modules/email-jobs/worker";
import { getServerEnv } from "@/server/env";
import { unauthenticatedError } from "@/server/http/errors";
import { errorResponse, ok } from "@/server/http/response";
import { logger } from "@/server/logging/logger";
import { timingSafeEqualString } from "@/server/security/crypto";

export const maxDuration = 60;

function assertCronAuthorized(request: Request): void {
  const authHeader = request.headers.get("authorization");
  if (!authHeader) {
    throw unauthenticatedError("Missing cron authorization header");
  }
  const match = /^Bearer\s+(.+)$/i.exec(authHeader.trim());
  const providedSecret = match?.[1]?.trim();
  if (!providedSecret) {
    throw unauthenticatedError("Invalid cron authorization header");
  }

  const { CRON_SECRET } = getServerEnv();
  if (!timingSafeEqualString(providedSecret, CRON_SECRET)) {
    throw unauthenticatedError("Invalid cron credentials");
  }
}

// Vercel Cron invokes configured endpoints with HTTP GET and Authorization: Bearer <CRON_SECRET>.
export async function GET(request: Request): Promise<Response> {
  try {
    assertCronAuthorized(request);
    const result = await processEmailJobs({ timeBudgetMs: 40_000, spacingMs: 550 });
    const lagSeconds = await getQueueLagSeconds();
    const attention = result.failed + result.staleFailed > 0 || lagSeconds >= 1800;
    const metrics = { ...result, lagSeconds, attention };
    const log = attention ? logger.warn : logger.info;
    log("Email queue run", { operation: "email_jobs.run", ...metrics });
    return ok(metrics, { noStore: true });
  } catch (error) {
    logger.warn("Cron email processor rejected", {
      route: "/api/internal/cron/process-emails",
      method: "GET",
      error,
    });
    return errorResponse(error);
  }
}
