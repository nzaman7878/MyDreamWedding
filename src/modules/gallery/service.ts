import "server-only";
import { Types } from "mongoose";
import QRCode from "qrcode";
import { getEventModel } from "@/modules/events/models";
import { type PhotoDocument, getPhotoModel } from "@/modules/photos/models";
import { type ListPhotosQuery } from "@/modules/photos/schemas";
import {
  type IssuedPhotoUpload,
  PHOTO_CONFIRM_GRACE_MS,
  PHOTO_QUOTA_WINDOW_MS,
  WEDDING_PHOTO_UPLOAD_LIMIT,
  decodePhotoCursor,
  encodePhotoCursor,
  getEventFilterKey,
  sanitizeFilename,
} from "@/modules/photos/service";
import { getWeddingModel } from "@/modules/wedding/models";
import { connectDB } from "@/server/db/mongoose";
import {
  conflictError,
  forbiddenError,
  invalidTokenError,
  notFoundError,
  validationError,
} from "@/server/http/errors";
import { type CursorPagination } from "@/server/http/response";
import { enforceRateLimit } from "@/server/security/rate-limit";
import {
  createImageKitUploadAuth,
  moveImageKitFile,
  signImageKitPrivateUrl,
  verifyStagedImageKitUpload,
} from "@/server/storage/imagekit";
import {
  type ConfirmGuestPhotoUploadInput,
  type IssueGuestPhotoUploadInput,
  type UpdateGallerySettingsInput,
} from "./schemas";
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
export const PUBLIC_GALLERY_URL_TTL_SECONDS = 300; // 5 min short-lived guest read URLs
export const GUEST_PHOTO_IP_LIMIT = 40;
export const GUEST_PHOTO_TOKEN_LIMIT = 150;

export interface PublicGalleryPhotoItem {
  id: string;
  eventId: string | null;
  eventName: string | null;
  width: number | null;
  height: number | null;
  thumbnailUrl: string;
  viewUrl: string;
  createdAt: string;
}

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

async function resolveEnabledGalleryWedding(rawToken: string) {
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

  return wedding;
}

export async function getPublicGalleryMetadata(rawToken: string): Promise<PublicGalleryMetadata> {
  const wedding = await resolveEnabledGalleryWedding(rawToken);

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

export async function listPublicGalleryPhotos(
  rawToken: string,
  query: ListPhotosQuery,
  now = new Date(),
): Promise<{ data: PublicGalleryPhotoItem[]; pagination: CursorPagination }> {
  const wedding = await resolveEnabledGalleryWedding(rawToken);
  const Photo = getPhotoModel();
  const filterKey = getEventFilterKey(query.eventId);

  const filter: Record<string, unknown> = {
    weddingId: wedding._id,
    status: "READY",
  };
  if (query.eventId === "other") {
    filter.eventId = null;
  } else if (query.eventId) {
    filter.eventId = new Types.ObjectId(query.eventId);
  }

  if (query.cursor) {
    const decoded = decodePhotoCursor(query.cursor, filterKey);
    filter.$or = [
      { createdAt: { $lt: decoded.createdAt } },
      { createdAt: decoded.createdAt, _id: { $lt: decoded.id } },
    ];
  }

  const docs = await Photo.find(filter)
    .sort({ createdAt: -1, _id: -1 })
    .limit(query.limit + 1)
    .select("_id eventId objectKey width height createdAt")
    .lean();

  const hasMore = docs.length > query.limit;
  const pageDocs = hasMore ? docs.slice(0, query.limit) : docs;

  const uniqueEventIds = Array.from(
    new Set(pageDocs.map((d) => d.eventId?.toString()).filter((id): id is string => Boolean(id))),
  ).map((id) => new Types.ObjectId(id));

  const Event = getEventModel();
  const eventDocs =
    uniqueEventIds.length > 0
      ? await Event.find({ _id: { $in: uniqueEventIds }, weddingId: wedding._id })
          .select("_id name")
          .lean()
      : [];
  const eventMap = new Map(eventDocs.map((e) => [e._id.toString(), e.name]));

  const data: PublicGalleryPhotoItem[] = pageDocs.map((doc) => {
    const evId = doc.eventId ? doc.eventId.toString() : null;
    return {
      id: doc._id.toString(),
      eventId: evId,
      eventName: evId ? eventMap.get(evId) ?? null : null,
      width: doc.width,
      height: doc.height,
      thumbnailUrl: signImageKitPrivateUrl({
        filePath: doc.objectKey,
        transformation: "w-600,q-75",
        expireSeconds: PUBLIC_GALLERY_URL_TTL_SECONDS,
        now,
      }),
      viewUrl: signImageKitPrivateUrl({
        filePath: doc.objectKey,
        transformation: "w-1600,q-85",
        expireSeconds: PUBLIC_GALLERY_URL_TTL_SECONDS,
        now,
      }),
      createdAt: doc.createdAt.toISOString(),
    };
  });

  const lastDoc = pageDocs[pageDocs.length - 1];
  const nextCursor = hasMore && lastDoc ? encodePhotoCursor(lastDoc, filterKey) : null;

  return {
    data,
    pagination: { nextCursor },
  };
}

function getParentFolder(filePath: string): string {
  const index = filePath.lastIndexOf("/");
  return index > 0 ? filePath.slice(0, index) : "/";
}

async function resolveUploadEnabledGalleryWedding(rawToken: string) {
  const wedding = await resolveEnabledGalleryWedding(rawToken);
  if (!wedding.gallery.guestUploadsEnabled) {
    throw forbiddenError("Guest photo uploads are currently disabled for this gallery.");
  }
  return wedding;
}

function toPublicPhotoItem(
  doc: Pick<PhotoDocument, "_id" | "eventId" | "objectKey" | "width" | "height" | "createdAt">,
  eventName: string | null,
  now: Date,
): PublicGalleryPhotoItem {
  return {
    id: doc._id.toString(),
    eventId: doc.eventId ? doc.eventId.toString() : null,
    eventName,
    width: doc.width,
    height: doc.height,
    thumbnailUrl: signImageKitPrivateUrl({
      filePath: doc.objectKey,
      transformation: "w-600,q-75",
      expireSeconds: PUBLIC_GALLERY_URL_TTL_SECONDS,
      now,
    }),
    viewUrl: signImageKitPrivateUrl({
      filePath: doc.objectKey,
      transformation: "w-1600,q-85",
      expireSeconds: PUBLIC_GALLERY_URL_TTL_SECONDS,
      now,
    }),
    createdAt: doc.createdAt.toISOString(),
  };
}

export async function issueGuestPhotoUpload(
  rawToken: string,
  clientIpKey: string,
  input: IssueGuestPhotoUploadInput,
  now = new Date(),
): Promise<IssuedPhotoUpload> {
  const wedding = await resolveUploadEnabledGalleryWedding(rawToken);
  const weddingId = wedding._id.toString();
  let eventObjectId: Types.ObjectId | null = null;

  if (input.eventId) {
    const Event = getEventModel();
    eventObjectId = new Types.ObjectId(input.eventId);
    const activeEvent = await Event.exists({
      _id: eventObjectId,
      weddingId: wedding._id,
      archivedAt: null,
    });
    if (!activeEvent) {
      throw validationError("Invalid event selected", {
        eventId: "Select an active ceremony album",
      });
    }
  }

  // Enforce guest IP quota, gallery quota, and shared wedding quota.
  await enforceRateLimit(
    {
      scope: "photos:guest-upload:ip",
      key: clientIpKey,
      limit: GUEST_PHOTO_IP_LIMIT,
      windowMs: PHOTO_QUOTA_WINDOW_MS,
      now,
    },
    "You have reached the temporary guest upload limit. Please try again shortly.",
  );
  await enforceRateLimit(
    {
      scope: "photos:guest-upload:token",
      key: weddingId,
      limit: GUEST_PHOTO_TOKEN_LIMIT,
      windowMs: PHOTO_QUOTA_WINDOW_MS,
      now,
    },
    "This wedding gallery has reached its temporary guest upload limit. Please try again shortly.",
  );
  await enforceRateLimit(
    {
      scope: "photos:upload:wedding",
      key: weddingId,
      limit: WEDDING_PHOTO_UPLOAD_LIMIT,
      windowMs: PHOTO_QUOTA_WINDOW_MS,
      now,
    },
    "This wedding workspace has reached its temporary upload limit. Please try again shortly.",
  );

  const auth = createImageKitUploadAuth({
    weddingId,
    scope: "photos",
    mimeType: input.contentType,
    sizeBytes: input.sizeBytes,
    now,
  });

  const reservedObjectKey = `${auth.finalFolder}/${auth.fileName}`;
  const Photo = getPhotoModel();
  const created = await Photo.create({
    weddingId: wedding._id,
    eventId: eventObjectId,
    uploadedByType: "GUEST",
    uploadedByMembershipId: null,
    uploadedByName: input.uploadedByName ?? null,
    originalFilename: sanitizeFilename(input.originalFilename),
    contentType: input.contentType,
    sizeBytes: input.sizeBytes,
    uploadKey: auth.stagingPath,
    objectKey: reservedObjectKey,
    imagekitFileId: null,
    width: null,
    height: null,
    status: "PENDING",
    uploadExpiresAt: new Date(auth.expiresAt),
    confirmedAt: null,
    deletedAt: null,
  });

  return {
    photoId: created._id.toString(),
    publicKey: auth.publicKey,
    uploadUrl: auth.uploadUrl,
    token: auth.token,
    expire: auth.expire,
    signature: auth.signature,
    folder: auth.folder,
    fileName: auth.fileName,
    isPrivateFile: true,
    expiresAt: auth.expiresAt,
  };
}

export async function confirmGuestPhotoUpload(
  rawToken: string,
  input: ConfirmGuestPhotoUploadInput,
  now = new Date(),
): Promise<PublicGalleryPhotoItem> {
  // Re-verify that both gallery viewing AND guest uploads remain enabled at confirmation time.
  const wedding = await resolveUploadEnabledGalleryWedding(rawToken);
  const Photo = getPhotoModel();
  const photoObjectId = new Types.ObjectId(input.photoId);

  const photo = await Photo.findOne({
    _id: photoObjectId,
    weddingId: wedding._id,
    uploadedByType: "GUEST",
  }).lean();

  if (!photo) {
    throw notFoundError("Photo upload record was not found.");
  }

  if (photo.status === "DELETED") {
    throw conflictError("This photo has been removed and cannot be restored.");
  }

  const Event = getEventModel();
  const resolveEventName = async (eventId: Types.ObjectId | null): Promise<string | null> => {
    if (!eventId) return null;
    const ev = await Event.findOne({ _id: eventId, weddingId: wedding._id })
      .select("name")
      .lean();
    return ev?.name ?? null;
  };

  if (photo.status === "READY") {
    if (photo.imagekitFileId !== input.fileId) {
      throw conflictError("This photo upload has already been confirmed with a different file.");
    }
    return toPublicPhotoItem(photo, await resolveEventName(photo.eventId), now);
  }

  const verified = await verifyStagedImageKitUpload({
    fileId: input.fileId,
    expectedStagingPath: photo.uploadKey,
    expectedMimeType: photo.contentType,
    expectedSizeBytes: photo.sizeBytes,
    expiresAt: new Date(photo.uploadExpiresAt.getTime() + PHOTO_CONFIRM_GRACE_MS),
    now,
  });

  const finalFolder = getParentFolder(photo.objectKey);
  const movedPath = await moveImageKitFile(photo.uploadKey, finalFolder);

  // Re-check gallery flags right before committing PENDING -> READY in case toggled mid-request.
  const Wedding = getWeddingModel();
  const stillAllowed = await Wedding.exists({
    _id: wedding._id,
    deletedAt: null,
    "gallery.isEnabled": true,
    "gallery.guestUploadsEnabled": true,
  });
  if (!stillAllowed) {
    throw forbiddenError("Guest photo uploads are currently disabled for this gallery.");
  }

  const updated = await Photo.findOneAndUpdate(
    {
      _id: photoObjectId,
      weddingId: wedding._id,
      uploadedByType: "GUEST",
      status: "PENDING",
    },
    {
      $set: {
        status: "READY",
        objectKey: movedPath,
        imagekitFileId: input.fileId,
        width: verified.width,
        height: verified.height,
        confirmedAt: now,
      },
    },
    { returnDocument: "after" },
  ).lean();

  if (!updated) {
    const latest = await Photo.findOne({
      _id: photoObjectId,
      weddingId: wedding._id,
      uploadedByType: "GUEST",
    }).lean();
    if (!latest) {
      throw notFoundError("Photo upload record was not found.");
    }
    if (latest.status === "DELETED") {
      throw conflictError("This photo has been removed and cannot be restored.");
    }
    if (latest.status === "READY" && latest.imagekitFileId === input.fileId) {
      return toPublicPhotoItem(latest, await resolveEventName(latest.eventId), now);
    }
    throw conflictError("This photo upload changed concurrently. Please try again.");
  }

  return toPublicPhotoItem(updated, await resolveEventName(updated.eventId), now);
}
