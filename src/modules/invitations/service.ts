import "server-only";
import { Types } from "mongoose";
import { formatWeddingDate } from "@/lib/format";
import { getEventModel } from "@/modules/events/models";
import { type RsvpStatus, getGuestModel } from "@/modules/guests/models";
import { type WeddingLocation, getWeddingModel } from "@/modules/wedding/models";
import { connectDB } from "@/server/db/mongoose";
import { getServerEnv } from "@/server/env";
import { ApiError, conflictError, notFoundError } from "@/server/http/errors";
import { enforceRateLimit } from "@/server/security/rate-limit";
import { type SubmitRsvpInput, guestInvitationTokenSchema } from "./schemas";

export const UNAVAILABLE_INVITATION_MESSAGE = "This invitation link is invalid or unavailable.";
export const RSVP_TOKEN_WINDOW_MS = 15 * 60 * 1000;
export const RSVP_TOKEN_LIMIT = 20;
export const RSVP_GLOBAL_WINDOW_MS = 60 * 1000;
export const RSVP_GLOBAL_LIMIT = 300;

export interface GuestInvitationLinkData {
  url: string;
  whatsappText: string;
  whatsappUrl: string;
}

export interface PublicInvitationEvent {
  name: string;
  startsAt: string;
  endsAt: string | null;
  venueName: string | null;
  address: string | null;
  dressCode: string | null;
  description: string | null;
}

export interface PublicInvitationData {
  guest: {
    name: string;
    maxGuests: number;
    rsvpStatus: RsvpStatus;
    attendingCount: number | null;
    version: number;
  };
  wedding: {
    brideName: string;
    groomName: string;
    weddingDate: string;
    timeZone: string;
    title: string | null;
    location: string | null;
  };
  events: PublicInvitationEvent[];
}

export interface SubmitRsvpResult {
  status: "ATTENDING" | "NOT_ATTENDING";
  attendingCount: number;
  updatedAt: string;
  version: number;
}

function formatLocationLabel(location: WeddingLocation | undefined): string | null {
  if (!location) return null;
  if (location.formattedAddress && location.formattedAddress.trim().length > 0) {
    return location.formattedAddress.trim();
  }
  const parts = [location.city, location.state, location.country]
    .map((part) => part?.trim())
    .filter((part): part is string => Boolean(part && part.length > 0));
  return parts.length > 0 ? parts.join(", ") : null;
}

function buildAppOrigin(): string {
  const { APP_URL } = getServerEnv();
  return new URL(APP_URL).origin;
}

export function buildWhatsappShareText(params: {
  guestName: string;
  groomName: string;
  brideName: string;
  weddingDate: string;
  timeZone: string;
  url: string;
}): string {
  const dateLabel = formatWeddingDate(params.weddingDate, params.timeZone);
  return [
    `Namaste ${params.guestName},`,
    `You are warmly invited to the wedding celebrations of ${params.groomName} & ${params.brideName} on ${dateLabel}.`,
    `View your private invitation: ${params.url}`,
  ].join("\n\n");
}

export async function getGuestInvitationLink(
  weddingId: string,
  guestId: string,
): Promise<GuestInvitationLinkData> {
  await connectDB();
  const Guest = getGuestModel();
  const Wedding = getWeddingModel();
  const weddingObjectId = new Types.ObjectId(weddingId);

  const [guest, wedding] = await Promise.all([
    Guest.findOne({ _id: new Types.ObjectId(guestId), weddingId: weddingObjectId })
      .select("name invitationToken")
      .lean(),
    Wedding.findOne({ _id: weddingObjectId, deletedAt: null })
      .select("brideName groomName weddingDate timeZone")
      .lean(),
  ]);

  if (!guest || !wedding || !guest.invitationToken) {
    throw notFoundError("Guest was not found.");
  }

  const origin = buildAppOrigin();
  const url = `${origin}/invite/${encodeURIComponent(guest.invitationToken)}`;
  const whatsappText = buildWhatsappShareText({
    guestName: guest.name,
    groomName: wedding.groomName,
    brideName: wedding.brideName,
    weddingDate: wedding.weddingDate,
    timeZone: wedding.timeZone,
    url,
  });
  const whatsappUrl = `https://wa.me/?text=${encodeURIComponent(whatsappText)}`;

  return { url, whatsappText, whatsappUrl };
}

export async function getPublicGuestInvitation(
  rawToken: string,
): Promise<PublicInvitationData> {
  const parsed = guestInvitationTokenSchema.safeParse(rawToken);
  if (!parsed.success) {
    throw notFoundError(UNAVAILABLE_INVITATION_MESSAGE);
  }

  await connectDB();
  const Guest = getGuestModel();
  const Wedding = getWeddingModel();
  const Event = getEventModel();

  const guest = await Guest.findOne({ invitationToken: parsed.data })
    .select("weddingId name maxGuests invitedEventIds rsvpStatus attendingCount version")
    .lean();
  if (!guest) {
    throw notFoundError(UNAVAILABLE_INVITATION_MESSAGE);
  }

  const wedding = await Wedding.findOne({ _id: guest.weddingId, deletedAt: null })
    .select("brideName groomName weddingDate timeZone title location")
    .lean();
  if (!wedding) {
    throw notFoundError(UNAVAILABLE_INVITATION_MESSAGE);
  }

  const events =
    guest.invitedEventIds.length > 0
      ? await Event.find({
          _id: { $in: guest.invitedEventIds },
          weddingId: guest.weddingId,
          archivedAt: null,
        })
          .select("name startsAt endsAt venueName address dressCode description")
          .sort({ startsAt: 1, _id: 1 })
          .lean()
      : [];

  return {
    guest: {
      name: guest.name,
      maxGuests: guest.maxGuests,
      rsvpStatus: guest.rsvpStatus,
      attendingCount: guest.attendingCount,
      version: guest.version,
    },
    wedding: {
      brideName: wedding.brideName,
      groomName: wedding.groomName,
      weddingDate: wedding.weddingDate,
      timeZone: wedding.timeZone,
      title: wedding.title,
      location: formatLocationLabel(wedding.location),
    },
    events: events.map((event) => ({
      name: event.name,
      startsAt: event.startsAt.toISOString(),
      endsAt: event.endsAt ? event.endsAt.toISOString() : null,
      venueName: event.venueName,
      address: event.address,
      dressCode: event.dressCode,
      description: event.description,
    })),
  };
}

function partySizeChangedError(maxGuests: number): ApiError {
  const label = maxGuests === 1 ? "1 guest" : `up to ${maxGuests} guests`;
  return new ApiError(
    400,
    "PARTY_SIZE_CHANGED",
    `Your reserved party size is now ${label}. Please review your guest count and confirm again.`,
    {
      details: {
        attendingCount: `Enter a number between 1 and ${maxGuests}`,
      },
    },
  );
}

export async function submitGuestRsvp(
  rawToken: string,
  input: SubmitRsvpInput,
  now = new Date(),
): Promise<SubmitRsvpResult> {
  const parsed = guestInvitationTokenSchema.safeParse(rawToken);
  if (!parsed.success) {
    throw notFoundError(UNAVAILABLE_INVITATION_MESSAGE);
  }

  await connectDB();
  const Guest = getGuestModel();
  const Wedding = getWeddingModel();

  // Resolve existing guest & active wedding before consuming any quota.
  const guest = await Guest.findOne({ invitationToken: parsed.data })
    .select("_id weddingId maxGuests rsvpStatus attendingCount rsvpUpdatedAt version updatedAt")
    .lean();
  if (!guest) {
    throw notFoundError(UNAVAILABLE_INVITATION_MESSAGE);
  }

  const weddingExists = await Wedding.exists({ _id: guest.weddingId, deletedAt: null });
  if (!weddingExists) {
    throw notFoundError(UNAVAILABLE_INVITATION_MESSAGE);
  }

  // Validate capacity before touching rate-limit counters.
  if (input.status === "ATTENDING" && input.attendingCount > guest.maxGuests) {
    throw partySizeChangedError(guest.maxGuests);
  }

  // Enforce per-invitation counter first; only admitted attempts consume the shared ceiling.
  await enforceRateLimit(
    {
      scope: "public:rsvp:token",
      key: parsed.data,
      limit: RSVP_TOKEN_LIMIT,
      windowMs: RSVP_TOKEN_WINDOW_MS,
      now,
    },
    "Too many RSVP attempts for this invitation. Please try again in a few minutes.",
  );
  await enforceRateLimit(
    {
      scope: "public:rsvp:global",
      key: "global",
      limit: RSVP_GLOBAL_LIMIT,
      windowMs: RSVP_GLOBAL_WINDOW_MS,
      now,
    },
    "We are receiving a high number of RSVPs right now. Please try again shortly.",
  );

  // Version check rejects stale edits while letting identical repeat responses return idempotently.
  if (input.expectedVersion !== undefined && input.expectedVersion !== guest.version) {
    throw conflictError(
      "Your invitation was updated. Please review the latest details and confirm again.",
    );
  }

  if (guest.rsvpStatus === input.status && guest.attendingCount === input.attendingCount) {
    return {
      status: input.status,
      attendingCount: input.attendingCount,
      updatedAt: (guest.rsvpUpdatedAt ?? guest.updatedAt).toISOString(),
      version: guest.version,
    };
  }

  const filter: Record<string, unknown> = {
    _id: guest._id,
    weddingId: guest.weddingId,
    version: guest.version,
  };
  if (input.status === "ATTENDING") {
    filter.maxGuests = { $gte: input.attendingCount };
  }

  const updated = await Guest.findOneAndUpdate(
    filter,
    {
      $set: {
        rsvpStatus: input.status,
        attendingCount: input.attendingCount,
        rsvpUpdatedAt: now,
      },
      $inc: { version: 1 },
    },
    { returnDocument: "after", runValidators: true },
  ).lean();

  if (!updated) {
    const latest = await Guest.findOne({ _id: guest._id, weddingId: guest.weddingId })
      .select("maxGuests")
      .lean();
    if (!latest) {
      throw notFoundError(UNAVAILABLE_INVITATION_MESSAGE);
    }
    if (input.status === "ATTENDING" && input.attendingCount > latest.maxGuests) {
      throw partySizeChangedError(latest.maxGuests);
    }
    throw conflictError(
      "Your invitation was updated concurrently. Please review the latest details and confirm again.",
    );
  }

  return {
    status: input.status,
    attendingCount: input.attendingCount,
    updatedAt: (updated.rsvpUpdatedAt ?? updated.updatedAt).toISOString(),
    version: updated.version,
  };
}
