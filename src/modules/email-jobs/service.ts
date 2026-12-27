import "server-only";
import { randomUUID } from "node:crypto";
import { Types } from "mongoose";
import { formatWeddingDate, formatWeddingDateTime } from "@/lib/format";
import { getEventModel } from "@/modules/events/models";
import { getGuestModel } from "@/modules/guests/models";
import { getWeddingModel } from "@/modules/wedding/models";
import { connectDB } from "@/server/db/mongoose";
import {
  buildGuestInvitationEmail,
  buildRsvpReminderEmail,
} from "@/server/email/templates";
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

function isDuplicateKeyError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: unknown }).code === 11000
  );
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

  for (const guest of params.candidates) {
    const campaignKey =
      params.explicitCampaignKey ??
      (params.type === "GUEST_INVITATION"
        ? "initial"
        : `reminder-${guest.reminderCount}`);
    const idempotencyKey = buildJobIdempotencyKey({
      weddingId,
      guestId: guest._id.toString(),
      type: params.type,
      campaignKey,
    });

    try {
      await EmailJob.create({
        weddingId: params.weddingObjectId,
        type: params.type,
        guestId: guest._id,
        recipientEmail: guest.email,
        status: "PENDING",
        batchId,
        idempotencyKey,
        attempts: 0,
        nextAttemptAt: params.now,
        lockedAt: null,
        lockId: null,
        sentAt: null,
        providerMessageId: null,
        lastError: null,
      });
      jobsCreated += 1;
    } catch (error) {
      if (isDuplicateKeyError(error)) {
        skippedDuplicate += 1;
        continue;
      }
      throw error;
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
