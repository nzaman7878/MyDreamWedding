import "server-only";
import { randomUUID } from "node:crypto";
import { getGuestModel } from "@/modules/guests/models";
import { connectDB } from "@/server/db/mongoose";
import { sendEmail } from "@/server/email/resend";
import { logger } from "@/server/logging/logger";
import { type EmailJobDocument, getEmailJobModel } from "./models";
import { renderEmailJob } from "./service";

export const EMAIL_BATCH_DEFAULT_SIZE = 20;
export const EMAIL_BATCH_MAX_SIZE = 50;
export const EMAIL_MAX_ATTEMPTS = 3;
export const EMAIL_STALE_LOCK_TIMEOUT_MS = 10 * 60 * 1000;
export const EMAIL_RETRY_DELAYS_MS = [5 * 60 * 1000, 30 * 60 * 1000] as const;

export interface ProcessEmailBatchOptions {
  batchSize?: number;
  timeBudgetMs?: number;
  spacingMs?: number;
  now?: Date;
  workerId?: string;
}

export interface ProcessEmailBatchResult {
  recovered: number;
  staleFailed: number;
  claimed: number;
  sent: number;
  retried: number;
  failed: number;
  cancelled: number;
}

function summarizeError(error: unknown): string {
  const message =
    error instanceof Error && error.message.trim().length > 0
      ? error.message.trim()
      : "Email delivery failed";
  return message.slice(0, 300);
}

export function getRetryDelayMs(attemptNumber: number): number {
  const idx = Math.max(0, Math.min(attemptNumber - 1, EMAIL_RETRY_DELAYS_MS.length - 1));
  return EMAIL_RETRY_DELAYS_MS[idx]!;
}

export async function recoverStaleEmailJobs(now = new Date()): Promise<{
  recovered: number;
  staleFailed: number;
}> {
  await connectDB();
  const EmailJob = getEmailJobModel();
  const cutoff = new Date(now.getTime() - EMAIL_STALE_LOCK_TIMEOUT_MS);

  const [failedResult, recoveredResult] = await Promise.all([
    EmailJob.updateMany(
      {
        status: "PROCESSING",
        lockedAt: { $lte: cutoff },
        attempts: { $gte: EMAIL_MAX_ATTEMPTS },
      },
      {
        $set: {
          status: "FAILED",
          lockedAt: null,
          lockId: null,
          lastError: "Worker lease expired after maximum attempts",
        },
      },
    ),
    EmailJob.updateMany(
      {
        status: "PROCESSING",
        lockedAt: { $lte: cutoff },
        attempts: { $lt: EMAIL_MAX_ATTEMPTS },
      },
      {
        $set: {
          status: "PENDING",
          nextAttemptAt: now,
          lockedAt: null,
          lockId: null,
          lastError: "Recovered after expired worker lease",
        },
      },
    ),
  ]);

  return {
    recovered: recoveredResult.modifiedCount,
    staleFailed: failedResult.modifiedCount,
  };
}

export async function claimNextEmailJob(
  workerId: string,
  now = new Date(),
): Promise<EmailJobDocument | null> {
  await connectDB();
  const EmailJob = getEmailJobModel();

  return EmailJob.findOneAndUpdate(
    {
      status: "PENDING",
      nextAttemptAt: { $lte: now },
      attempts: { $lt: EMAIL_MAX_ATTEMPTS },
    },
    {
      $set: {
        status: "PROCESSING",
        lockedAt: now,
        lockId: workerId,
      },
      $inc: { attempts: 1 },
    },
    {
      sort: { nextAttemptAt: 1, createdAt: 1, _id: 1 },
      returnDocument: "after",
    },
  ).lean();
}

export async function getQueueLagSeconds(now = new Date()) {
  await connectDB();
  const first = await getEmailJobModel()
    .findOne({ status: "PENDING", nextAttemptAt: { $lte: now } })
    .sort({ nextAttemptAt: 1, createdAt: 1 })
    .select("nextAttemptAt")
    .lean();
  return first ? Math.floor((now.getTime() - first.nextAttemptAt.getTime()) / 1000) : 0;
}

export async function processEmailJobs(
  options: ProcessEmailBatchOptions = {},
): Promise<ProcessEmailBatchResult> {
  const now = options.now ?? new Date();
  const deadline = performance.now() + (options.timeBudgetMs ?? Infinity);
  const workerId = options.workerId ?? `worker_${randomUUID()}`;
  const rawBatchSize = options.batchSize ?? EMAIL_BATCH_DEFAULT_SIZE;
  const batchSize = Math.max(1, Math.min(Math.trunc(rawBatchSize), EMAIL_BATCH_MAX_SIZE));

  await connectDB();
  const EmailJob = getEmailJobModel();
  const Guest = getGuestModel();

  const { recovered, staleFailed } = await recoverStaleEmailJobs(now);

  let claimed = 0;
  let sent = 0;
  let retried = 0;
  let failed = 0;
  let cancelled = 0;

  for (let i = 0; i < batchSize; i += 1) {
    if (i && options.spacingMs) await new Promise((resolve) => setTimeout(resolve, options.spacingMs));
    // Leave headroom for the final provider request and database writes.
    if (performance.now() >= deadline) break;
    const job = await claimNextEmailJob(workerId, now);
    if (!job) break;
    claimed += 1;

    const leaseFilter = {
      _id: job._id,
      status: "PROCESSING" as const,
      lockId: workerId,
    };

    try {
      const rendered = await renderEmailJob(job);
      if (!rendered) {
        await EmailJob.updateOne(leaseFilter, {
          $set: {
            status: "CANCELLED",
            lockedAt: null,
            lockId: null,
            lastError: "Guest is no longer eligible for this email",
          },
        });
        cancelled += 1;
        continue;
      }

      const sendResult = await sendEmail({
        to: rendered.to,
        subject: rendered.subject,
        html: rendered.html,
        text: rendered.text,
        idempotencyKey: job.idempotencyKey,
      });

      const markedSent = await EmailJob.findOneAndUpdate(
        leaseFilter,
        {
          $set: {
            status: "SENT",
            sentAt: now,
            providerMessageId: sendResult.id,
            lockedAt: null,
            lockId: null,
            lastError: null,
          },
        },
        { returnDocument: "after" },
      ).lean();

      if (markedSent) {
        if (job.type === "GUEST_INVITATION") {
          await Guest.updateOne(
            { _id: job.guestId, weddingId: job.weddingId },
            { $set: { invitationSentAt: now } },
          );
        } else {
          await Guest.updateOne(
            { _id: job.guestId, weddingId: job.weddingId },
            {
              $set: { lastReminderSentAt: now },
              $inc: { reminderCount: 1 },
            },
          );
        }
        sent += 1;
      }
    } catch (error) {
      const lastError = summarizeError(error);
      logger.warn("Email job attempt failed", {
        operation: "email_jobs.process",
        jobId: job._id.toString(),
        attempt: job.attempts,
        error,
      });

      if (job.attempts >= EMAIL_MAX_ATTEMPTS) {
        await EmailJob.updateOne(leaseFilter, {
          $set: {
            status: "FAILED",
            lockedAt: null,
            lockId: null,
            lastError,
          },
        });
        failed += 1;
      } else {
        const nextAttemptAt = new Date(now.getTime() + getRetryDelayMs(job.attempts));
        await EmailJob.updateOne(leaseFilter, {
          $set: {
            status: "PENDING",
            nextAttemptAt,
            lockedAt: null,
            lockId: null,
            lastError,
          },
        });
        retried += 1;
      }
    }
  }

  return {
    recovered,
    staleFailed,
    claimed,
    sent,
    retried,
    failed,
    cancelled,
  };
}
