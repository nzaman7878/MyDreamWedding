import "server-only";
import { randomUUID } from "node:crypto";
import { mongo, Types } from "mongoose";
import { formatWeddingDate, formatWeddingDateTime } from "@/lib/format";
import { getEventModel } from "@/modules/events/models";
import { getGuestModel } from "@/modules/guests/models";
import { getWeddingModel } from "@/modules/wedding/models";
import { connectDB } from "@/server/db/mongoose";
import {
  buildGuestInvitationEmail,
  buildRsvpReminderEmail,
} from "@/server/email/templates";
import { buildPagePagination, getPageSkip } from "@/server/http/pagination";
import { getServerEnv } from "@/server/env";
import { conflictError, notFoundError, validationError } from "@/server/http/errors";
import { hashToken } from "@/server/security/crypto";
import { type EmailJobDocument, type EmailJobType, getEmailJobModel } from "./models";
import {
  type SendBulkInvitationsInput,
  type SendBulkRemindersInput,
} from "./schemas";

export interface EnqueueEmailBatchResult {
  batchId: string | null;
  jobsCreated: number;
  skippedMissingEmail: number;
  skippedIneligible: number;
  skippedDuplicate: number;
}

export interface RenderedEmailJob {
  to: string;
  subject: string;
  html: string;
  text: string;
}

function buildJobIdempotencyKey(params: {
  weddingId: string;
  guestId: string;
  type: EmailJobType;
  campaignKey: string;
}): string {
  const raw = `${params.type}:${params.weddingId}:${params.guestId}:${params.campaignKey}`;
  const digest = hashToken(raw, "email-job-idempotency");
  return `ej_${params.type === "GUEST_INVITATION" ? "inv" : "rem"}_${digest.slice(0, 48)}`;
}

async function resolveSelectedGuests(
  weddingObjectId: Types.ObjectId,
  guestIds: string[],
) {
  const Guest = getGuestModel();
  const objectIds = guestIds.map((id) => new Types.ObjectId(id));
  const guests = await Guest.find({
    _id: { $in: objectIds },
    weddingId: weddingObjectId,
  })
    .select("_id name email emailNormalized rsvpStatus invitationSentAt reminderCount")
    .lean();

  if (guests.length !== objectIds.length) {
    throw validationError("One or more selected guests do not belong to this wedding", {
      guestIds: "Select only guests from your wedding workspace",
    });
  }
  return guests;
}

async function insertEmailJobs(params: {
  weddingObjectId: Types.ObjectId;
  type: EmailJobType;
  candidates: Array<{
    _id: Types.ObjectId;
    email: string;
    reminderCount: number;
  }>;
  explicitCampaignKey?: string;
  now: Date;
}): Promise<{ batchId: string | null; jobsCreated: number; skippedDuplicate: number }> {
  const EmailJob = getEmailJobModel();
  const batchId = `batch_${randomUUID()}`;
  const weddingId = params.weddingObjectId.toString();

  let jobsCreated = 0;
  let skippedDuplicate = 0;

  // Bound the number of writes per round trip. Retries must not touch existing jobs.
  const chunkSize = 250;
  for (let offset = 0; offset < params.candidates.length; offset += chunkSize) {
    const chunk = params.candidates.slice(offset, offset + chunkSize);
    const writes = chunk.map(guest => {
      const campaignKey = params.explicitCampaignKey ??
        (params.type === "GUEST_INVITATION" ? "initial" : `reminder-${guest.reminderCount}`);
      const idempotencyKey = buildJobIdempotencyKey({
        weddingId, guestId: guest._id.toString(), type: params.type, campaignKey,
      });
      return {
        updateOne: {
          filter: { weddingId: params.weddingObjectId, idempotencyKey },
          upsert: true,
          timestamps: false,
          update: {
            $setOnInsert: {
              type: params.type,
              guestId: guest._id,
              recipientEmail: guest.email,
              status: "PENDING" as const,
              batchId,
              attempts: 0,
              nextAttemptAt: params.now,
              lockedAt: null,
              lockId: null,
              sentAt: null,
              providerMessageId: null,
              lastError: null,
              createdAt: params.now,
              updatedAt: params.now,
            },
          },
        },
      };
    });
    try {
      const result = await EmailJob.bulkWrite(writes, { ordered: false });
      jobsCreated += result.upsertedCount;
      skippedDuplicate += result.matchedCount;
    } catch (error) {
      // Two organisers can upsert the same key at once. Count only confirmed
      // duplicate writes and propagate partial or unrelated failures.
      if (!(error instanceof mongo.MongoBulkWriteError)) throw error;
      const result = error.result;
      const failures = result.getWriteErrors();
      if (result.getWriteConcernError() || !failures.length ||
          failures.some(failure => failure.code !== 11000) ||
          result.upsertedCount + result.matchedCount + failures.length !== chunk.length) {
        throw error;
      }
      jobsCreated += result.upsertedCount;
      skippedDuplicate += result.matchedCount + failures.length;
    }
  }

  return {
    batchId: jobsCreated > 0 ? batchId : null,
    jobsCreated,
    skippedDuplicate,
  };
}

export async function enqueueSingleGuestInvitation(
  weddingId: string,
  guestId: string,
  options: { campaignKey?: string; now?: Date } = {},
): Promise<EnqueueEmailBatchResult> {
  await connectDB();
  const Guest = getGuestModel();
  const weddingObjectId = new Types.ObjectId(weddingId);

  const guest = await Guest.findOne({
    _id: new Types.ObjectId(guestId),
    weddingId: weddingObjectId,
  })
    .select("_id email reminderCount")
    .lean();
  if (!guest) {
    throw notFoundError("Guest was not found.");
  }
  if (!guest.email) {
    throw validationError("This guest does not have an email address.", {
      email: "Add an email address before sending an invitation",
    });
  }

  const inserted = await insertEmailJobs({
    weddingObjectId,
    type: "GUEST_INVITATION",
    candidates: [{ _id: guest._id, email: guest.email, reminderCount: guest.reminderCount }],
    explicitCampaignKey: options.campaignKey,
    now: options.now ?? new Date(),
  });

  return {
    ...inserted,
    skippedMissingEmail: 0,
    skippedIneligible: 0,
  };
}

export async function enqueueSingleGuestReminder(
  weddingId: string,
  guestId: string,
  options: { campaignKey?: string; now?: Date } = {},
): Promise<EnqueueEmailBatchResult> {
  await connectDB();
  const Guest = getGuestModel();
  const weddingObjectId = new Types.ObjectId(weddingId);

  const guest = await Guest.findOne({
    _id: new Types.ObjectId(guestId),
    weddingId: weddingObjectId,
  })
    .select("_id email rsvpStatus reminderCount")
    .lean();
  if (!guest) {
    throw notFoundError("Guest was not found.");
  }
  if (!guest.email) {
    throw validationError("This guest does not have an email address.", {
      email: "Add an email address before sending a reminder",
    });
  }
  if (guest.rsvpStatus !== "PENDING") {
    throw conflictError("RSVP reminders can only be sent to guests who have not responded yet.");
  }

  const inserted = await insertEmailJobs({
    weddingObjectId,
    type: "RSVP_REMINDER",
    candidates: [{ _id: guest._id, email: guest.email, reminderCount: guest.reminderCount }],
    explicitCampaignKey: options.campaignKey,
    now: options.now ?? new Date(),
  });

  return {
    ...inserted,
    skippedMissingEmail: 0,
    skippedIneligible: 0,
  };
}

export async function enqueueBulkGuestInvitations(
  weddingId: string,
  input: SendBulkInvitationsInput,
  now = new Date(),
): Promise<EnqueueEmailBatchResult> {
  await connectDB();
  const Guest = getGuestModel();
  const weddingObjectId = new Types.ObjectId(weddingId);

  const guests =
    input.scope === "SELECTED"
      ? await resolveSelectedGuests(weddingObjectId, input.guestIds!)
      : await Guest.find({ weddingId: weddingObjectId, invitationSentAt: null })
          .select("_id email emailNormalized rsvpStatus invitationSentAt reminderCount")
          .lean();

  let skippedMissingEmail = 0;
  let skippedIneligible = 0;
  const candidates: Array<{ _id: Types.ObjectId; email: string; reminderCount: number }> = [];

  for (const guest of guests) {
    if (!guest.email) {
      skippedMissingEmail += 1;
      continue;
    }
    if (input.scope === "ALL_UNSENT" && guest.invitationSentAt !== null) {
      skippedIneligible += 1;
      continue;
    }
    candidates.push({
      _id: guest._id,
      email: guest.email,
      reminderCount: guest.reminderCount,
    });
  }

  const inserted = await insertEmailJobs({
    weddingObjectId,
    type: "GUEST_INVITATION",
    candidates,
    explicitCampaignKey: input.campaignKey,
    now,
  });

  return {
    ...inserted,
    skippedMissingEmail,
    skippedIneligible,
  };
}

export async function enqueueBulkGuestReminders(
  weddingId: string,
  input: SendBulkRemindersInput,
  now = new Date(),
): Promise<EnqueueEmailBatchResult> {
  await connectDB();
  const Guest = getGuestModel();
  const weddingObjectId = new Types.ObjectId(weddingId);

  const guests =
    input.scope === "SELECTED"
      ? await resolveSelectedGuests(weddingObjectId, input.guestIds!)
      : await Guest.find({ weddingId: weddingObjectId, rsvpStatus: "PENDING" })
          .select("_id email emailNormalized rsvpStatus reminderCount")
          .lean();

  let skippedMissingEmail = 0;
  let skippedIneligible = 0;
  const candidates: Array<{ _id: Types.ObjectId; email: string; reminderCount: number }> = [];

  for (const guest of guests) {
    if (!guest.email) {
      skippedMissingEmail += 1;
      continue;
    }
    if (guest.rsvpStatus !== "PENDING") {
      skippedIneligible += 1;
      continue;
    }
    candidates.push({
      _id: guest._id,
      email: guest.email,
      reminderCount: guest.reminderCount,
    });
  }

  const inserted = await insertEmailJobs({
    weddingObjectId,
    type: "RSVP_REMINDER",
    candidates,
    explicitCampaignKey: input.campaignKey,
    now,
  });

  return {
    ...inserted,
    skippedMissingEmail,
    skippedIneligible,
  };
}

export async function cancelPendingEmailJobsForGuest(
  weddingId: string,
  guestId: string,
): Promise<number> {
  await connectDB();
  const EmailJob = getEmailJobModel();
  const result = await EmailJob.updateMany(
    {
      weddingId: new Types.ObjectId(weddingId),
      guestId: new Types.ObjectId(guestId),
      status: "PENDING",
    },
    {
      $set: {
        status: "CANCELLED",
        lastError: "Guest removed from wedding",
      },
    },
  );
  return result.modifiedCount;
}

/**
 * Renders an email job from live guest, wedding, and active invited event records
 * so secrets (invitationToken) are never persisted inside email_jobs.
 */
export async function renderEmailJob(
  job: Pick<EmailJobDocument, "weddingId" | "guestId" | "type" | "recipientEmail">,
): Promise<RenderedEmailJob | null> {
  await connectDB();
  const Guest = getGuestModel();
  const Wedding = getWeddingModel();
  const Event = getEventModel();

  const [guest, wedding] = await Promise.all([
    Guest.findOne({ _id: job.guestId, weddingId: job.weddingId })
      .select("name maxGuests rsvpStatus invitedEventIds invitationToken")
      .lean(),
    Wedding.findOne({ _id: job.weddingId, deletedAt: null })
      .select("brideName groomName title weddingDate timeZone location")
      .lean(),
  ]);

  if (!guest || !wedding || !guest.invitationToken) {
    return null;
  }
  if (job.type === "RSVP_REMINDER" && guest.rsvpStatus !== "PENDING") {
    return null;
  }

  const { APP_URL } = getServerEnv();
  const invitationUrl = `${new URL(APP_URL).origin}/invite/${encodeURIComponent(
    guest.invitationToken,
  )}`;
  const coupleTitle = wedding.title ?? `${wedding.groomName} & ${wedding.brideName}`;
  const weddingDateLabel = formatWeddingDate(wedding.weddingDate, wedding.timeZone);
  const locationParts = [
    wedding.location?.city,
    wedding.location?.state,
    wedding.location?.country,
  ].filter(Boolean);
  const locationLabel =
    wedding.location?.formattedAddress ?? (locationParts.length > 0 ? locationParts.join(", ") : null);

  if (job.type === "RSVP_REMINDER") {
    const template = buildRsvpReminderEmail({
      guestName: guest.name,
      coupleTitle,
      weddingDateLabel,
      maxGuests: guest.maxGuests,
      invitationUrl,
    });
    return { to: job.recipientEmail, ...template };
  }

  const events =
    guest.invitedEventIds.length > 0
      ? await Event.find({
          _id: { $in: guest.invitedEventIds },
          weddingId: job.weddingId,
          archivedAt: null,
        })
          .select("name startsAt venueName")
          .sort({ startsAt: 1, _id: 1 })
          .lean()
      : [];

  const template = buildGuestInvitationEmail({
    guestName: guest.name,
    coupleTitle,
    weddingDateLabel,
    locationLabel,
    maxGuests: guest.maxGuests,
    invitationUrl,
    events: events.map((event) => ({
      name: event.name,
      dateTimeLabel: formatWeddingDateTime(event.startsAt, wedding.timeZone),
      venueLabel: event.venueName,
    })),
  });

  return { to: job.recipientEmail, ...template };
}

export interface Campaign {
  batchId: string;
  createdAt: string;
  type: EmailJobType;
  total: number;
  failed: number;
}

export async function listCampaigns(weddingId: string, { page, limit }: { page: number; limit: number }) {
  await connectDB();
  const [result] = await getEmailJobModel().aggregate<{
    data: Campaign[];
    counts: { total: number }[];
  }>([
    { $match: { weddingId: new Types.ObjectId(weddingId) } },
    { $group: {
      _id: "$batchId", type: { $first: "$type" }, createdAt: { $min: "$createdAt" },
      total: { $sum: 1 }, failed: { $sum: { $cond: [{ $eq: ["$status", "FAILED"] }, 1, 0] } },
    } },
    { $facet: {
      counts: [{ $count: "total" }],
      data: [
        { $sort: { createdAt: -1, _id: 1 } },
        { $skip: getPageSkip(page, limit) }, { $limit: limit },
        { $project: { _id: 0, batchId: "$_id", type: 1, createdAt: { $toString: "$createdAt" }, total: 1, failed: 1 } },
      ],
    } },
  ]);
  return { data: result.data, pagination: buildPagePagination(page, limit, result.counts[0]?.total ?? 0) };
}

export interface EmailBatchProgress {
  batchId: string;
  total: number;
  pending: number;
  processing: number;
  sent: number;
  failed: number;
  cancelled: number;
  completed: boolean;
}

export interface RetryFailedBatchResult {
  retriedCount: number;
  batch: EmailBatchProgress;
}

export async function getEmailBatchProgress(
  weddingId: string,
  batchId: string,
): Promise<EmailBatchProgress> {
  await connectDB();
  const EmailJob = getEmailJobModel();

  const [row] = await EmailJob.aggregate<{
    total: number;
    pending: number;
    processing: number;
    sent: number;
    failed: number;
    cancelled: number;
  }>([
    { $match: { weddingId: new Types.ObjectId(weddingId), batchId } },
    {
      $group: {
        _id: null,
        total: { $sum: 1 },
        pending: { $sum: { $cond: [{ $eq: ["$status", "PENDING"] }, 1, 0] } },
        processing: { $sum: { $cond: [{ $eq: ["$status", "PROCESSING"] }, 1, 0] } },
        sent: { $sum: { $cond: [{ $eq: ["$status", "SENT"] }, 1, 0] } },
        failed: { $sum: { $cond: [{ $eq: ["$status", "FAILED"] }, 1, 0] } },
        cancelled: { $sum: { $cond: [{ $eq: ["$status", "CANCELLED"] }, 1, 0] } },
      },
    },
  ]);

  if (!row || row.total === 0) {
    throw notFoundError("Email batch was not found.");
  }

  return {
    batchId,
    total: row.total,
    pending: row.pending,
    processing: row.processing,
    sent: row.sent,
    failed: row.failed,
    cancelled: row.cancelled,
    completed: row.pending === 0 && row.processing === 0,
  };
}

export async function retryFailedEmailBatch(
  weddingId: string,
  batchId: string,
  now = new Date(),
): Promise<RetryFailedBatchResult> {
  await connectDB();
  const EmailJob = getEmailJobModel();
  const weddingObjectId = new Types.ObjectId(weddingId);

  // Confirm the batch exists within this wedding before retrying.
  const exists = await EmailJob.exists({ weddingId: weddingObjectId, batchId });
  if (!exists) {
    throw notFoundError("Email batch was not found.");
  }

  // Only reset FAILED jobs; SENT, PENDING, PROCESSING, and CANCELLED stay untouched.
  const result = await EmailJob.updateMany(
    {
      weddingId: weddingObjectId,
      batchId,
      status: "FAILED",
    },
    {
      $set: {
        status: "PENDING",
        attempts: 0,
        nextAttemptAt: now,
        lockedAt: null,
        lockId: null,
        lastError: null,
      },
    },
  );

  const batch = await getEmailBatchProgress(weddingId, batchId);
  return {
    retriedCount: result.modifiedCount,
    batch,
  };
}
