import "server-only";
import { type ClientSession, Types } from "mongoose";
import { connectDB } from "@/server/db/mongoose";
import { conflictError, notFoundError } from "@/server/http/errors";
import {
  deriveGalleryToken,
  generateGalleryTokenSeed,
  hashGalleryToken,
} from "@/modules/gallery/tokens";
import { generateToken } from "@/server/security/crypto";
import {
  type MembershipRole,
  type WeddingDocument,
  type WeddingLocation,
  type WeddingTheme,
  getWeddingMembershipModel,
  getWeddingModel,
} from "./models";
import { type CreateWeddingInput, type UpdateWeddingInput } from "./schemas";
import { buildBaseWeddingSlug, withSlugSuffix } from "./slug";

const MAX_SLUG_ATTEMPTS = 10;

export interface CreatedWeddingSummary {
  id: string;
  brideName: string;
  groomName: string;
  title: string | null;
  description: string | null;
  weddingDate: string;
  timeZone: string;
  location: WeddingLocation;
  website: {
    slug: string;
    theme: WeddingTheme;
    isPublished: boolean;
  };
}

export interface UserWeddingMembershipSummary {
  membership: {
    id: string;
    role: MembershipRole;
  } | null;
  wedding: {
    id: string;
    brideName: string;
    groomName: string;
    weddingDate: string;
  } | null;
}

function getDuplicateKeyField(error: unknown): string | null {
  if (typeof error !== "object" || error === null) return null;
  const candidate = error as { code?: unknown; keyPattern?: Record<string, unknown> };
  if (candidate.code !== 11000) return null;
  if (candidate.keyPattern && typeof candidate.keyPattern === "object") {
    return Object.keys(candidate.keyPattern)[0] ?? "";
  }
  return "";
}

async function resolveAvailableSlug(
  baseSlug: string,
  session: ClientSession,
  startAttempt: number,
): Promise<string> {
  const Wedding = getWeddingModel();
  for (let suffix = Math.max(1, startAttempt); suffix < startAttempt + 25; suffix += 1) {
    const candidate = withSlugSuffix(baseSlug, suffix);
    const exists = await Wedding.exists({ "website.slug": candidate }).session(session);
    if (!exists) {
      return candidate;
    }
  }
  return `${baseSlug}-${generateToken(16).slice(0, 8).toLowerCase()}`;
}

export async function createWeddingForUser(
  userId: string,
  input: CreateWeddingInput,
  now = new Date(),
): Promise<CreatedWeddingSummary> {
  const { connection } = await connectDB();
  const Wedding = getWeddingModel();
  const WeddingMembership = getWeddingMembershipModel();
  const userObjectId = new Types.ObjectId(userId);
  const baseSlug = buildBaseWeddingSlug(input.brideName, input.groomName, input.weddingDate);

  for (let attempt = 1; attempt <= MAX_SLUG_ATTEMPTS; attempt += 1) {
    try {
      const created = await connection.transaction(async (session) => {
        const existingMembership = await WeddingMembership.exists({
          userId: userObjectId,
        }).session(session);
        if (existingMembership) {
          throw conflictError(
            "You already belong to a wedding workspace.",
            "ALREADY_HAS_WEDDING",
          );
        }

        const slug = await resolveAvailableSlug(baseSlug, session, attempt);
        const weddingObjectId = new Types.ObjectId();
        const galleryTokenSeed = generateGalleryTokenSeed();
        const galleryTokenHash = hashGalleryToken(
          deriveGalleryToken(weddingObjectId.toString(), galleryTokenSeed),
        );

        const location: WeddingLocation = {
          formattedAddress: input.location.formattedAddress ?? input.location.city,
          city: input.location.city,
          state: input.location.state ?? null,
          country: input.location.country ?? "India",
          latitude: input.location.latitude ?? null,
          longitude: input.location.longitude ?? null,
          googlePlaceId: input.location.googlePlaceId ?? null,
        };

        const [wedding] = await Wedding.create(
          [
            {
              _id: weddingObjectId,
              brideName: input.brideName,
              groomName: input.groomName,
              title: input.title ?? null,
              description: input.description ?? null,
              weddingDate: input.weddingDate,
              timeZone: input.timeZone,
              location,
              website: {
                slug,
                theme: "CLASSIC",
                isPublished: false,
                welcomeMessage: null,
              },
              gallery: {
                tokenHash: galleryTokenHash,
                tokenSeed: galleryTokenSeed,
                isEnabled: false,
                guestUploadsEnabled: false,
              },
              livestream: {
                youtubeUrl: null,
                isEnabled: false,
              },
              createdByUserId: userObjectId,
              deletedAt: null,
            },
          ],
          { session },
        );

        if (!wedding) {
          throw new Error("Wedding document was not created");
        }

        await WeddingMembership.create(
          [
            {
              userId: userObjectId,
              weddingId: wedding._id,
              role: "ADMIN",
              joinedAt: now,
            },
          ],
          { session },
        );

        return {
          id: wedding._id.toString(),
          brideName: wedding.brideName,
          groomName: wedding.groomName,
          title: wedding.title,
          description: wedding.description,
          weddingDate: wedding.weddingDate,
          timeZone: wedding.timeZone,
          location: {
            formattedAddress: wedding.location.formattedAddress,
            city: wedding.location.city,
            state: wedding.location.state,
            country: wedding.location.country,
            latitude: wedding.location.latitude,
            longitude: wedding.location.longitude,
            googlePlaceId: wedding.location.googlePlaceId,
          },
          website: {
            slug: wedding.website.slug,
            theme: wedding.website.theme,
            isPublished: wedding.website.isPublished,
          },
        };
      });

      return created;
    } catch (error) {
      const duplicateField = getDuplicateKeyField(error);
      if (duplicateField === "userId") {
        throw conflictError(
          "You already belong to a wedding workspace.",
          "ALREADY_HAS_WEDDING",
        );
      }
      if (duplicateField === "website.slug" && attempt < MAX_SLUG_ATTEMPTS) {
        continue;
      }
      throw error;
    }
  }

  throw conflictError("Unable to generate a unique wedding website address. Please try again.");
}

export interface WeddingDetails {
  id: string;
  brideName: string;
  groomName: string;
  title: string | null;
  description: string | null;
  weddingDate: string;
  timeZone: string;
  location: WeddingLocation;
  website: {
    slug: string;
    theme: WeddingTheme;
    isPublished: boolean;
    welcomeMessage: string | null;
  };
  gallery: {
    isEnabled: boolean;
    guestUploadsEnabled: boolean;
  };
  livestream: {
    youtubeUrl: string | null;
    isEnabled: boolean;
  };
}

function toWeddingDetails(wedding: WeddingDocument): WeddingDetails {
  return {
    id: wedding._id.toString(),
    brideName: wedding.brideName,
    groomName: wedding.groomName,
    title: wedding.title,
    description: wedding.description,
    weddingDate: wedding.weddingDate,
    timeZone: wedding.timeZone,
    location: {
      formattedAddress: wedding.location.formattedAddress,
      city: wedding.location.city,
      state: wedding.location.state,
      country: wedding.location.country,
      latitude: wedding.location.latitude,
      longitude: wedding.location.longitude,
      googlePlaceId: wedding.location.googlePlaceId,
    },
    website: {
      slug: wedding.website.slug,
      theme: wedding.website.theme,
      isPublished: wedding.website.isPublished,
      welcomeMessage: wedding.website.welcomeMessage,
    },
    gallery: {
      isEnabled: wedding.gallery.isEnabled,
      guestUploadsEnabled: wedding.gallery.guestUploadsEnabled,
    },
    livestream: {
      youtubeUrl: wedding.livestream.youtubeUrl,
      isEnabled: wedding.livestream.isEnabled,
    },
  };
}

export async function getWeddingById(weddingId: string): Promise<WeddingDetails> {
  await connectDB();
  const Wedding = getWeddingModel();
  const wedding = await Wedding.findOne({
    _id: new Types.ObjectId(weddingId),
    deletedAt: null,
  }).lean();
  if (!wedding) {
    throw notFoundError("Wedding workspace was not found.");
  }
  return toWeddingDetails(wedding);
}

export async function updateWeddingById(
  weddingId: string,
  input: UpdateWeddingInput,
): Promise<WeddingDetails> {
  await connectDB();
  const Wedding = getWeddingModel();

  const updateFields: Record<string, unknown> = {};
  if (input.brideName !== undefined) updateFields.brideName = input.brideName;
  if (input.groomName !== undefined) updateFields.groomName = input.groomName;
  if (input.title !== undefined) updateFields.title = input.title;
  if (input.description !== undefined) updateFields.description = input.description;
  if (input.weddingDate !== undefined) updateFields.weddingDate = input.weddingDate;
  if (input.timeZone !== undefined) updateFields.timeZone = input.timeZone;

  if (input.location) {
    for (const [key, value] of Object.entries(input.location)) {
      if (value !== undefined) {
        updateFields[`location.${key}`] = value;
      }
    }
  }

  // website.slug, gallery.tokenHash, livestream, and ownership are intentionally excluded from updates.
  const updated = await Wedding.findOneAndUpdate(
    { _id: new Types.ObjectId(weddingId), deletedAt: null },
    { $set: updateFields },
    { returnDocument: "after", runValidators: true },
  ).lean();

  if (!updated) {
    throw notFoundError("Wedding workspace was not found.");
  }
  return toWeddingDetails(updated);
}

export async function getWeddingSummaryForUser(
  userId: string,
): Promise<UserWeddingMembershipSummary> {
  await connectDB();
  const WeddingMembership = getWeddingMembershipModel();
  const Wedding = getWeddingModel();

  const membership = await WeddingMembership.findOne({
    userId: new Types.ObjectId(userId),
  }).lean();
  if (!membership) {
    return { membership: null, wedding: null };
  }

  const wedding = await Wedding.findOne({
    _id: membership.weddingId,
    deletedAt: null,
  }).lean();
  if (!wedding) {
    return { membership: null, wedding: null };
  }

  return {
    membership: {
      id: membership._id.toString(),
      role: membership.role,
    },
    wedding: {
      id: wedding._id.toString(),
      brideName: wedding.brideName,
      groomName: wedding.groomName,
      weddingDate: wedding.weddingDate,
    },
  };
}
