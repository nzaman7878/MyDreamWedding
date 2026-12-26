import "server-only";
import { getServerEnv } from "../env";
import { externalServiceError } from "../http/errors";
import { logger } from "../logging/logger";

const RESEND_API_URL = "https://api.resend.com/emails";
const SEND_TIMEOUT_MS = 10_000;

export interface EmailMessage {
  to: string;
  subject: string;
  html: string;
  text: string;
  idempotencyKey?: string;
}

export interface EmailSendResult {
  id: string;
}

export async function sendEmail(message: EmailMessage): Promise<EmailSendResult> {
  const { RESEND_API_KEY, EMAIL_FROM } = getServerEnv();
  const headers: Record<string, string> = {
    Authorization: `Bearer ${RESEND_API_KEY}`,
    "Content-Type": "application/json",
  };
  if (message.idempotencyKey) {
    headers["Idempotency-Key"] = message.idempotencyKey;
  }

  let response: Response;
  try {
    response = await fetch(RESEND_API_URL, {
      method: "POST",
      headers,
      body: JSON.stringify({
        from: EMAIL_FROM,
        to: [message.to],
        subject: message.subject,
        html: message.html,
        text: message.text,
      }),
      signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
    });
  } catch (error) {
    logger.error("Email provider request failed", {
      operation: "email.send",
      error,
    });
    throw externalServiceError("Email delivery is temporarily unavailable.", 503);
  }

  if (!response.ok) {
    logger.error("Email provider returned non-success status", {
      operation: "email.send",
      status: response.status,
    });
    throw externalServiceError("Email delivery is temporarily unavailable.", 503);
  }

  const payload = (await response.json().catch(() => null)) as { id?: unknown } | null;
  if (!payload || typeof payload.id !== "string" || payload.id.length === 0) {
    logger.error("Email provider returned unexpected response shape", {
      operation: "email.send",
    });
    throw externalServiceError("Email delivery is temporarily unavailable.", 502);
  }

  return { id: payload.id };
}
