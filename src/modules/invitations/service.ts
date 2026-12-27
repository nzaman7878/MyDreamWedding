import "server-only";
import { Types } from "mongoose";
import { formatWeddingDate } from "@/lib/format";
import { getEventModel } from "@/modules/events/models";
import { type RsvpStatus, getGuestModel } from "@/modules/guests/models";
import { type WeddingLocation, getWeddingModel } from "@/modules/wedding/models";
import { connectDB } from "@/server/db/mongoose";
import { getServerEnv } from "@/server/env";
import { notFoundError } from "@/server/http/errors";
import { guestInvitationTokenSchema } from "./schemas";

export const UNAVAILABLE_INVITATION_MESSAGE = "This invitation link is invalid or unavailable.";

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
    .select("weddingId name maxGuests invitedEventIds rsvpStatus attendingCount")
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
