import "server-only";
import { Types } from "mongoose";
import { signCoverImageUrl } from "@/modules/covers/service";
import { getEventModel } from "@/modules/events/models";
import { parseYouTubeUrl } from "@/modules/livestream/youtube";
import {
  type WeddingLocation,
  type WeddingTheme,
  getWeddingModel,
} from "@/modules/wedding/models";
import { connectDB } from "@/server/db/mongoose";
import { getServerEnv } from "@/server/env";
import { notFoundError } from "@/server/http/errors";
import { type UpdateWebsiteSettingsInput, weddingSlugSchema } from "./schemas";

export interface WebsiteSettingsData {
  slug: string;
  theme: WeddingTheme;
  isPublished: boolean;
  welcomeMessage: string | null;
  publicUrl: string;
}

export interface PublicWebsiteEvent {
  name: string;
  startsAt: string;
  endsAt: string | null;
  venueName: string | null;
  address: string | null;
  dressCode: string | null;
  description: string | null;
  coverImageUrl: string | null;
}

export interface PublicWeddingWebsiteData {
  slug: string;
  brideName: string;
  groomName: string;
  title: string;
  description: string | null;
  weddingDate: string;
  timeZone: string;
  location: string | null;
  theme: WeddingTheme;
  welcomeMessage: string | null;
  coverImageUrl: string | null;
  events: PublicWebsiteEvent[];
  gallery: {
    enabled: boolean;
  };
  livestream: {
    enabled: boolean;
    youtubeUrl: string | null;
    embedUrl: string | null;
  };
}

function buildPublicUrl(slug: string): string {
  const { APP_URL } = getServerEnv();
  return `${new URL(APP_URL).origin}/w/${encodeURIComponent(slug)}`;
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

export async function getWebsiteSettings(weddingId: string): Promise<WebsiteSettingsData> {
  await connectDB();
  const Wedding = getWeddingModel();

  const wedding = await Wedding.findOne({ _id: new Types.ObjectId(weddingId), deletedAt: null })
    .select("website.slug website.theme website.isPublished website.welcomeMessage")
    .lean();
  if (!wedding) {
    throw notFoundError("Wedding workspace was not found.");
  }

  return {
    slug: wedding.website.slug,
    theme: wedding.website.theme,
    isPublished: wedding.website.isPublished,
    welcomeMessage: wedding.website.welcomeMessage ?? null,
    publicUrl: buildPublicUrl(wedding.website.slug),
  };
}

export async function updateWebsiteSettings(
  weddingId: string,
  input: UpdateWebsiteSettingsInput,
): Promise<WebsiteSettingsData> {
  await connectDB();
  const Wedding = getWeddingModel();

  const setFields: Record<string, unknown> = {};
  if (input.theme !== undefined) setFields["website.theme"] = input.theme;
  if (input.welcomeMessage !== undefined) {
    setFields["website.welcomeMessage"] = input.welcomeMessage;
  }
  if (input.isPublished !== undefined) setFields["website.isPublished"] = input.isPublished;

  const updated = await Wedding.findOneAndUpdate(
    { _id: new Types.ObjectId(weddingId), deletedAt: null },
    { $set: setFields },
    { returnDocument: "after", runValidators: true },
  )
    .select("website.slug website.theme website.isPublished website.welcomeMessage")
    .lean();

  if (!updated) {
    throw notFoundError("Wedding workspace was not found.");
  }

  return {
    slug: updated.website.slug,
    theme: updated.website.theme,
    isPublished: updated.website.isPublished,
    welcomeMessage: updated.website.welcomeMessage ?? null,
    publicUrl: buildPublicUrl(updated.website.slug),
  };
}

async function buildPublicWebsiteProjection(wedding: {
  _id: Types.ObjectId;
  brideName: string;
  groomName: string;
  title: string | null;
  description: string | null;
  weddingDate: string;
  timeZone: string;
  coverImageObjectKey: string | null;
  location: WeddingLocation;
  website: {
    slug: string;
    theme: WeddingTheme;
    welcomeMessage: string | null;
  };
  gallery: {
    isEnabled: boolean;
  };
  livestream?: {
    youtubeUrl: string | null;
    isEnabled: boolean;
  };
}): Promise<PublicWeddingWebsiteData> {
  const Event = getEventModel();
  const events = await Event.find({ weddingId: wedding._id, archivedAt: null })
    .select("name startsAt endsAt venueName address dressCode description coverImageObjectKey")
    .sort({ startsAt: 1, _id: 1 })
    .lean();

  const parsedStream =
    wedding.livestream?.isEnabled && wedding.livestream.youtubeUrl
      ? parseYouTubeUrl(wedding.livestream.youtubeUrl)
      : null;

  return {
    slug: wedding.website.slug,
    brideName: wedding.brideName,
    groomName: wedding.groomName,
    title: wedding.title ?? `${wedding.groomName} & ${wedding.brideName}`,
    description: wedding.description ?? null,
    weddingDate: wedding.weddingDate,
    timeZone: wedding.timeZone,
    location: formatLocationLabel(wedding.location),
    theme: wedding.website.theme,
    welcomeMessage: wedding.website.welcomeMessage ?? null,
    coverImageUrl: signCoverImageUrl(wedding.coverImageObjectKey, "w-1600,q-82"),
    events: events.map((event) => ({
      name: event.name,
      startsAt: event.startsAt.toISOString(),
      endsAt: event.endsAt ? event.endsAt.toISOString() : null,
      venueName: event.venueName,
      address: event.address,
      dressCode: event.dressCode,
      description: event.description,
      coverImageUrl: signCoverImageUrl(event.coverImageObjectKey, "w-1000,q-80"),
    })),
    gallery: {
      enabled: wedding.gallery.isEnabled,
    },
    livestream: parsedStream
      ? {
          enabled: true,
          youtubeUrl: parsedStream.watchUrl,
          embedUrl: parsedStream.embedUrl,
        }
      : {
          enabled: false,
          youtubeUrl: null,
          embedUrl: null,
        },
  };
}

export async function getPublicWeddingWebsite(
  rawSlug: string,
): Promise<PublicWeddingWebsiteData> {
  const parsed = weddingSlugSchema.safeParse(rawSlug);
  if (!parsed.success) {
    throw notFoundError("Wedding website was not found.");
  }

  await connectDB();
  const Wedding = getWeddingModel();

  const wedding = await Wedding.findOne({
    "website.slug": parsed.data,
    "website.isPublished": true,
    deletedAt: null,
  })
    .select(
      "brideName groomName title description weddingDate timeZone coverImageObjectKey location website.slug website.theme website.welcomeMessage gallery.isEnabled livestream.youtubeUrl livestream.isEnabled",
    )
    .lean();

  if (!wedding) {
    throw notFoundError("Wedding website was not found.");
  }

  return buildPublicWebsiteProjection(wedding);
}

export async function getWeddingWebsitePreview(
  weddingId: string,
): Promise<PublicWeddingWebsiteData> {
  await connectDB();
  const Wedding = getWeddingModel();

  const wedding = await Wedding.findOne({
    _id: new Types.ObjectId(weddingId),
    deletedAt: null,
  })
    .select(
      "brideName groomName title description weddingDate timeZone coverImageObjectKey location website.slug website.theme website.welcomeMessage gallery.isEnabled livestream.youtubeUrl livestream.isEnabled",
    )
    .lean();

  if (!wedding) {
    throw notFoundError("Wedding workspace was not found.");
  }

  return buildPublicWebsiteProjection(wedding);
}
