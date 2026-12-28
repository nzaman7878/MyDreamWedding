import "server-only";
import { Types } from "mongoose";
import { getEventModel } from "@/modules/events/models";
import { type WorkspaceContext } from "@/modules/wedding/access";
import { connectDB } from "@/server/db/mongoose";
import { conflictError, notFoundError, validationError } from "@/server/http/errors";
import { type CursorPagination } from "@/server/http/response";
import { enforceRateLimit } from "@/server/security/rate-limit";
import {
  SIGNED_URL_TTL_SECONDS,
  createImageKitUploadAuth,
  deleteImageKitFile,
  moveImageKitFile,
  signImageKitPrivateUrl,
  verifyStagedImageKitUpload,
} from "@/server/storage/imagekit";
import { type PhotoDocument, type PhotoUploaderType, getPhotoModel } from "./models";
import {
  type ConfirmPhotoUploadInput,
  type IssuePhotoUploadInput,
  type ListPhotosQuery,
} from "./schemas";

export const MEMBER_PHOTO_UPLOAD_LIMIT = 120;
export const WEDDING_PHOTO_UPLOAD_LIMIT = 600;
export const PHOTO_QUOTA_WINDOW_MS = 15 * 60 * 1000;
export const PHOTO_CONFIRM_GRACE_MS = 24 * 60 * 60 * 1000; // 24h post-expiry grace window

export interface IssuedPhotoUpload {
  photoId: string;
  publicKey: string;
  uploadUrl: string;
  token: string;
  expire: number;
  signature: string;
  folder: string;
  fileName: string;
  isPrivateFile: true;
  expiresAt: string;
}

export interface ConfirmedPhotoSummary {
  id: string;
  status: "READY";
  eventId: string | null;
  originalFilename: string;
  contentType: string;
  sizeBytes: number;
  width: number | null;
  height: number | null;
  url: string;
  confirmedAt: string;
}

function getParentFolder(filePath: string): string {
  const index = filePath.lastIndexOf("/");
  return index > 0 ? filePath.slice(0, index) : "/";
}

export function sanitizeFilename(raw: string): string {
  // Strip path separators and control characters so metadata stays clean for display/download.
  const base = raw.split(/[/\\]/).pop() ?? raw;
  return base.replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, 200) || "photo.jpg";
}

function toConfirmedPhotoSummary(doc: PhotoDocument): ConfirmedPhotoSummary {
  return {
    id: doc._id.toString(),
    status: "READY",
    eventId: doc.eventId ? doc.eventId.toString() : null,
    originalFilename: doc.originalFilename,
    contentType: doc.contentType,
    sizeBytes: doc.sizeBytes,
    width: doc.width,
    height: doc.height,
    url: signImageKitPrivateUrl({
      filePath: doc.objectKey,
      transformation: "w-1200,q-82",
    }),
    confirmedAt: (doc.confirmedAt ?? doc.updatedAt).toISOString(),
  };
}

export async function issueMemberPhotoUpload(
  context: Pick<WorkspaceContext, "weddingId" | "membershipId">,
  input: IssuePhotoUploadInput,
  now = new Date(),
): Promise<IssuedPhotoUpload> {
  await connectDB();
  const weddingObjectId = new Types.ObjectId(context.weddingId);
  let eventObjectId: Types.ObjectId | null = null;

  if (input.eventId) {
    const Event = getEventModel();
    eventObjectId = new Types.ObjectId(input.eventId);
    const activeEvent = await Event.exists({
      _id: eventObjectId,
      weddingId: weddingObjectId,
      archivedAt: null,
    });
    if (!activeEvent) {
      throw validationError("Invalid event selected", {
        eventId: "Select an active event from this wedding",
      });
    }
  }

  // Enforce member quota first, then wedding quota.
  await enforceRateLimit(
    {
      scope: "photos:upload:member",
      key: context.membershipId,
      limit: MEMBER_PHOTO_UPLOAD_LIMIT,
      windowMs: PHOTO_QUOTA_WINDOW_MS,
      now,
    },
    "You have reached the temporary upload limit. Please try again in a few minutes.",
  );
  await enforceRateLimit(
    {
      scope: "photos:upload:wedding",
      key: context.weddingId,
      limit: WEDDING_PHOTO_UPLOAD_LIMIT,
      windowMs: PHOTO_QUOTA_WINDOW_MS,
      now,
    },
    "This wedding workspace has reached its temporary upload limit. Please try again shortly.",
  );

  const auth = createImageKitUploadAuth({
    weddingId: context.weddingId,
    scope: "photos",
    mimeType: input.contentType,
    sizeBytes: input.sizeBytes,
    now,
  });

  // Independent final path preserves the staged filename after ImageKit /v1/files/move.
  const reservedObjectKey = `${auth.finalFolder}/${auth.fileName}`;
  const Photo = getPhotoModel();
  const created = await Photo.create({
    weddingId: weddingObjectId,
    eventId: eventObjectId,
    uploadedByType: "MEMBER",
    uploadedByMembershipId: new Types.ObjectId(context.membershipId),
    uploadedByName: null,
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

export async function confirmMemberPhotoUpload(
  weddingId: string,
  input: ConfirmPhotoUploadInput,
  now = new Date(),
): Promise<ConfirmedPhotoSummary> {
  await connectDB();
  const Photo = getPhotoModel();
  const weddingObjectId = new Types.ObjectId(weddingId);
  const photoObjectId = new Types.ObjectId(input.photoId);

  const photo = await Photo.findOne({ _id: photoObjectId, weddingId: weddingObjectId }).lean();
  if (!photo) {
    throw notFoundError("Photo upload record was not found.");
  }

  // Tombstone protection: late confirmation can never resurrect a deleted photo.
  if (photo.status === "DELETED") {
    throw conflictError("This photo has been deleted and cannot be restored.");
  }

  // Idempotent repeat confirmation for the exact same fileId.
  if (photo.status === "READY") {
    if (photo.imagekitFileId !== input.fileId) {
      throw conflictError("This photo upload has already been confirmed with a different file.");
    }
    return toConfirmedPhotoSummary(photo);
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

  // Atomic PENDING -> READY transition prevents races with deletion or duplicate confirms.
  const updated = await Photo.findOneAndUpdate(
    {
      _id: photoObjectId,
      weddingId: weddingObjectId,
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
    const latest = await Photo.findOne({ _id: photoObjectId, weddingId: weddingObjectId }).lean();
    if (!latest) {
      throw notFoundError("Photo upload record was not found.");
    }
    if (latest.status === "DELETED") {
      throw conflictError("This photo has been deleted and cannot be restored.");
    }
    if (latest.status === "READY" && latest.imagekitFileId === input.fileId) {
      return toConfirmedPhotoSummary(latest);
    }
    throw conflictError("This photo upload changed concurrently. Please refresh and try again.");
  }

  return toConfirmedPhotoSummary(updated);
}

export interface PhotoAlbumItem {
  id: string;
  eventId: string | null;
  eventName: string | null;
  eventArchived: boolean;
  uploadedByType: PhotoUploaderType;
  uploadedByName: string | null;
  originalFilename: string;
  contentType: string;
  sizeBytes: number;
  width: number | null;
  height: number | null;
  thumbnailUrl: string;
  viewUrl: string;
  createdAt: string;
}

interface EncodedPhotoCursor {
  c: string;
  id: string;
  f: string;
}

export function getEventFilterKey(eventId: string | "other" | undefined): string {
  if (eventId === undefined) return "all";
  return eventId;
}

export function encodePhotoCursor(
  doc: Pick<PhotoDocument, "_id" | "createdAt">,
  filterKey: string,
): string {
  const payload: EncodedPhotoCursor = {
    c: doc.createdAt.toISOString(),
    id: doc._id.toString(),
    f: filterKey,
  };
  return Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
}

export function decodePhotoCursor(
  cursor: string,
  expectedFilterKey: string,
): { createdAt: Date; id: Types.ObjectId } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(Buffer.from(cursor, "base64url").toString("utf8"));
  } catch {
    throw validationError("Invalid pagination cursor");
  }
  if (
    typeof parsed !== "object" ||
    parsed === null ||
    typeof (parsed as EncodedPhotoCursor).c !== "string" ||
    typeof (parsed as EncodedPhotoCursor).id !== "string" ||
    typeof (parsed as EncodedPhotoCursor).f !== "string"
  ) {
    throw validationError("Invalid pagination cursor");
  }

  const { c, id, f } = parsed as EncodedPhotoCursor;
  if (f !== expectedFilterKey) {
    throw validationError("Pagination cursor does not match the active album filter");
  }
  const createdAt = new Date(c);
  if (Number.isNaN(createdAt.getTime()) || !Types.ObjectId.isValid(id)) {
    throw validationError("Invalid pagination cursor");
  }
  return { createdAt, id: new Types.ObjectId(id) };
}

export async function listReadyPhotos(
  weddingId: string,
  query: ListPhotosQuery,
  now = new Date(),
): Promise<{ data: PhotoAlbumItem[]; pagination: CursorPagination }> {
  await connectDB();
  const Photo = getPhotoModel();
  const weddingObjectId = new Types.ObjectId(weddingId);
  const filterKey = getEventFilterKey(query.eventId);

  const filter: Record<string, unknown> = {
    weddingId: weddingObjectId,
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
    .lean();

  const hasMore = docs.length > query.limit;
  const pageDocs = hasMore ? docs.slice(0, query.limit) : docs;

  const uniqueEventIds = Array.from(
    new Set(pageDocs.map((d) => d.eventId?.toString()).filter((id): id is string => Boolean(id))),
  ).map((id) => new Types.ObjectId(id));

  const Event = getEventModel();
  const eventDocs =
    uniqueEventIds.length > 0
      ? await Event.find({ _id: { $in: uniqueEventIds }, weddingId: weddingObjectId })
          .select("_id name archivedAt")
          .lean()
      : [];
  const eventMap = new Map(eventDocs.map((e) => [e._id.toString(), e]));

  const data: PhotoAlbumItem[] = pageDocs.map((doc) => {
    const ev = doc.eventId ? eventMap.get(doc.eventId.toString()) : undefined;
    return {
      id: doc._id.toString(),
      eventId: doc.eventId ? doc.eventId.toString() : null,
      eventName: ev?.name ?? null,
      eventArchived: ev ? ev.archivedAt !== null : false,
      uploadedByType: doc.uploadedByType,
      uploadedByName: doc.uploadedByName,
      originalFilename: doc.originalFilename,
      contentType: doc.contentType,
      sizeBytes: doc.sizeBytes,
      width: doc.width,
      height: doc.height,
      thumbnailUrl: signImageKitPrivateUrl({
        filePath: doc.objectKey,
        transformation: "w-600,q-75",
        now,
      }),
      viewUrl: signImageKitPrivateUrl({
        filePath: doc.objectKey,
        transformation: "w-1600,q-85",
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

export async function getPhotoDownloadLink(
  weddingId: string,
  photoId: string,
  now = new Date(),
): Promise<{ downloadUrl: string; fileName: string; expiresAt: string }> {
  await connectDB();
  const Photo = getPhotoModel();

  const photo = await Photo.findOne({
    _id: new Types.ObjectId(photoId),
    weddingId: new Types.ObjectId(weddingId),
    status: "READY",
  })
    .select("objectKey originalFilename")
    .lean();

  if (!photo) {
    throw notFoundError("Photo was not found.");
  }

  const downloadUrl = signImageKitPrivateUrl({
    filePath: photo.objectKey,
    expireSeconds: SIGNED_URL_TTL_SECONDS,
    attachment: true,
    now,
  });

  return {
    downloadUrl,
    fileName: photo.originalFilename,
    expiresAt: new Date(now.getTime() + SIGNED_URL_TTL_SECONDS * 1000).toISOString(),
  };
}

export async function deletePhoto(
  weddingId: string,
  photoId: string,
  now = new Date(),
): Promise<void> {
  await connectDB();
  const Photo = getPhotoModel();
  const weddingObjectId = new Types.ObjectId(weddingId);
  const photoObjectId = new Types.ObjectId(photoId);

  const photo = await Photo.findOne({ _id: photoObjectId, weddingId: weddingObjectId })
    .select("status imagekitFileId")
    .lean();

  if (!photo) {
    throw notFoundError("Photo was not found.");
  }

  // Already tombstoned: treat repeat deletes as idempotent.
  if (photo.status === "DELETED") {
    return;
  }

  // Delete from ImageKit BEFORE updating metadata so storage failures preserve the record
  // and remain cleanly retryable (ImageKit 404 is treated as already removed).
  if (photo.imagekitFileId) {
    await deleteImageKitFile(photo.imagekitFileId);
  }

  // Retain a DELETED tombstone (never physically remove) so late confirmations cannot resurrect it.
  // Match imagekitFileId to avoid tombstoning if a concurrent confirmation attached a new file mid-delete.
  const tombstoned = await Photo.findOneAndUpdate(
    {
      _id: photoObjectId,
      weddingId: weddingObjectId,
      status: { $ne: "DELETED" as const },
      imagekitFileId: photo.imagekitFileId,
    },
    {
      $set: {
        status: "DELETED" as const,
        deletedAt: now,
      },
    },
    { returnDocument: "after" },
  ).lean();

  if (!tombstoned) {
    const latest = await Photo.findOne({ _id: photoObjectId, weddingId: weddingObjectId })
      .select("status imagekitFileId")
      .lean();
    if (!latest) {
      throw notFoundError("Photo was not found.");
    }
    if (latest.status === "DELETED") {
      return;
    }
    if (latest.imagekitFileId && latest.imagekitFileId !== photo.imagekitFileId) {
      throw conflictError("This photo finished uploading concurrently. Please retry deleting it.");
    }
    throw conflictError("This photo changed concurrently. Please try again.");
  }
}
