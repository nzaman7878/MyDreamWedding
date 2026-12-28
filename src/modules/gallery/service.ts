import "server-only";
import { Types } from "mongoose";
import QRCode from "qrcode";
import { getEventModel } from "@/modules/events/models";
import { getWeddingModel } from "@/modules/wedding/models";
import { connectDB } from "@/server/db/mongoose";
import { forbiddenError, invalidTokenError, notFoundError, validationError } from "@/server/http/errors";
import { type UpdateGallerySettingsInput } from "./schemas";
import {
  buildGallerySharePath,
  buildGalleryShareUrl,
  deriveGalleryToken,
  generateGalleryTokenSeed,
  hashGalleryToken,
} from "./tokens";

const QR_DARK_COLOR = "#243D32";
const QR_LIGHT_COLOR = "#FFFFFF";
const QR_MARGIN_MODULES = 4;

export interface GallerySettingsData {
  isEnabled: boolean;
  guestUploadsEnabled: boolean;
  galleryUrl: string;
  sharePath: string;
}

export interface PublicGalleryMetadata {
  wedding: {
    brideName: string;
    groomName: string;
    title: string | null;
    weddingDate: string;
    city: string | null;
  };
  guestUploadsEnabled: boolean;
  events: Array<{
    id: string;
    name: string;
    type: string | null;
  }>;
}

async function ensureGallerySeed(weddingId: string): Promise<{
  tokenSeed: string;
  isEnabled: boolean;
  guestUploadsEnabled: boolean;
}> {
  await connectDB();
  const Wedding = getWeddingModel();
  const weddingObjectId = new Types.ObjectId(weddingId);

  const wedding = await Wedding.findOne({ _id: weddingObjectId, deletedAt: null })
    .select("+gallery.tokenSeed gallery.isEnabled gallery.guestUploadsEnabled")
    .lean();

  if (!wedding) {
    throw notFoundError("Wedding workspace was not found.");
  }

  if (wedding.gallery.tokenSeed) {
    return {
      tokenSeed: wedding.gallery.tokenSeed,
      isEnabled: wedding.gallery.isEnabled,
      guestUploadsEnabled: Boolean(wedding.gallery.isEnabled && wedding.gallery.guestUploadsEnabled),
    };
  }

  // Upgrade pre-Phase-35 weddings that only have a legacy random tokenHash.
  const newSeed = generateGalleryTokenSeed();
  const derivedToken = deriveGalleryToken(weddingId, newSeed);
  const newHash = hashGalleryToken(derivedToken);

  const upgraded = await Wedding.findOneAndUpdate(
    { _id: weddingObjectId, deletedAt: null, "gallery.tokenSeed": null },
    {
      $set: {
        "gallery.tokenSeed": newSeed,
        "gallery.tokenHash": newHash,
      },
    },
    { returnDocument: "after" },
  )
    .select("+gallery.tokenSeed gallery.isEnabled gallery.guestUploadsEnabled")
    .lean();

  if (upgraded?.gallery.tokenSeed) {
    return {
      tokenSeed: upgraded.gallery.tokenSeed,
      isEnabled: upgraded.gallery.isEnabled,
      guestUploadsEnabled: Boolean(
        upgraded.gallery.isEnabled && upgraded.gallery.guestUploadsEnabled,
      ),
    };
  }

  // Another concurrent request provisioned the seed first — re-read cleanly.
  const refreshed = await Wedding.findOne({ _id: weddingObjectId, deletedAt: null })
    .select("+gallery.tokenSeed gallery.isEnabled gallery.guestUploadsEnabled")
    .lean();
  if (!refreshed || !refreshed.gallery.tokenSeed) {
    throw notFoundError("Wedding workspace was not found.");
  }
  return {
    tokenSeed: refreshed.gallery.tokenSeed,
    isEnabled: refreshed.gallery.isEnabled,
    guestUploadsEnabled: Boolean(
      refreshed.gallery.isEnabled && refreshed.gallery.guestUploadsEnabled,
    ),
  };
}

function toSettingsResponse(
  weddingId: string,
  state: { tokenSeed: string; isEnabled: boolean; guestUploadsEnabled: boolean },
): GallerySettingsData {
  const rawToken = deriveGalleryToken(weddingId, state.tokenSeed);
  return {
    isEnabled: state.isEnabled,
    guestUploadsEnabled: state.guestUploadsEnabled,
    galleryUrl: buildGalleryShareUrl(rawToken),
    sharePath: buildGallerySharePath(rawToken),
  };
}

export async function getGallerySettings(weddingId: string): Promise<GallerySettingsData> {
  const state = await ensureGallerySeed(weddingId);
  return toSettingsResponse(weddingId, state);
}

export async function updateGallerySettings(
  weddingId: string,
  input: UpdateGallerySettingsInput,
): Promise<GallerySettingsData> {
  const current = await ensureGallerySeed(weddingId);
  const Wedding = getWeddingModel();
  const weddingObjectId = new Types.ObjectId(weddingId);

  const nextEnabled = input.isEnabled !== undefined ? input.isEnabled : current.isEnabled;
  let nextGuestUploads =
    input.guestUploadsEnabled !== undefined
      ? input.guestUploadsEnabled
      : current.guestUploadsEnabled;

  if (!nextEnabled) {
    if (input.guestUploadsEnabled === true) {
      throw validationError(
        "Enable guest gallery viewing before allowing guest photo uploads",
        { guestUploadsEnabled: "Gallery viewing must be enabled first" },
      );
    }
    nextGuestUploads = false;
  }

  const updateFields: Record<string, unknown> = {
    "gallery.isEnabled": nextEnabled,
    "gallery.guestUploadsEnabled": nextGuestUploads,
  };

  if (input.rotateToken === true) {
    const newSeed = generateGalleryTokenSeed();
    const rawToken = deriveGalleryToken(weddingId, newSeed);
    updateFields["gallery.tokenSeed"] = newSeed;
    updateFields["gallery.tokenHash"] = hashGalleryToken(rawToken);
  }

  const updated = await Wedding.findOneAndUpdate(
    { _id: weddingObjectId, deletedAt: null },
    { $set: updateFields },
    { returnDocument: "after", runValidators: true },
  )
    .select("+gallery.tokenSeed gallery.isEnabled gallery.guestUploadsEnabled")
    .lean();

  if (!updated || !updated.gallery.tokenSeed) {
    throw notFoundError("Wedding workspace was not found.");
  }

  return toSettingsResponse(weddingId, {
    tokenSeed: updated.gallery.tokenSeed,
    isEnabled: updated.gallery.isEnabled,
    guestUploadsEnabled: Boolean(
      updated.gallery.isEnabled && updated.gallery.guestUploadsEnabled,
    ),
  });
}

export async function generateGalleryQrCode(
  weddingId: string,
  format: "svg" | "png",
): Promise<{ body: string | Buffer; contentType: string; fileName: string }> {
  const settings = await getGallerySettings(weddingId);

  if (format === "png") {
    const buffer = await QRCode.toBuffer(settings.galleryUrl, {
      type: "png",
      errorCorrectionLevel: "M",
      margin: QR_MARGIN_MODULES,
      width: 640,
      color: {
        dark: QR_DARK_COLOR,
        light: QR_LIGHT_COLOR,
      },
    });
    return {
      body: buffer,
      contentType: "image/png",
      fileName: "wedding-gallery-qr.png",
    };
  }

  const svg = await QRCode.toString(settings.galleryUrl, {
    type: "svg",
    errorCorrectionLevel: "M",
    margin: QR_MARGIN_MODULES,
    width: 640,
    color: {
      dark: QR_DARK_COLOR,
      light: QR_LIGHT_COLOR,
    },
  });
  return {
    body: svg,
    contentType: "image/svg+xml; charset=utf-8",
    fileName: "wedding-gallery-qr.svg",
  };
}

export async function getPublicGalleryMetadata(rawToken: string): Promise<PublicGalleryMetadata> {
  const trimmed = rawToken.trim();
  if (trimmed.length < 16 || trimmed.length > 256) {
    throw invalidTokenError("This gallery link is invalid or unavailable.");
  }

  await connectDB();
  const Wedding = getWeddingModel();
  const tokenHash = hashGalleryToken(trimmed);

  const wedding = await Wedding.findOne({ "gallery.tokenHash": tokenHash, deletedAt: null })
    .select(
      "_id brideName groomName title weddingDate location.city gallery.isEnabled gallery.guestUploadsEnabled",
    )
    .lean();

  if (!wedding) {
    throw invalidTokenError("This gallery link is invalid or unavailable.");
  }

  if (!wedding.gallery.isEnabled) {
    throw forbiddenError("This gallery is currently unavailable.");
  }

  const Event = getEventModel();
  const events = await Event.find({ weddingId: wedding._id, archivedAt: null })
    .sort({ startsAt: 1, _id: 1 })
    .select("_id name type")
    .lean();

  return {
    wedding: {
      brideName: wedding.brideName,
      groomName: wedding.groomName,
      title: wedding.title,
      weddingDate: wedding.weddingDate,
      city: wedding.location.city,
    },
    guestUploadsEnabled: Boolean(wedding.gallery.guestUploadsEnabled),
    events: events.map((ev) => ({
      id: ev._id.toString(),
      name: ev.name,
      type: ev.type,
    })),
  };
}
