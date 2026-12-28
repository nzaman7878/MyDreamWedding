import "server-only";
import { Types } from "mongoose";
import { getEventModel } from "@/modules/events/models";
import { getWeddingModel } from "@/modules/wedding/models";
import { connectDB } from "@/server/db/mongoose";
import { conflictError, notFoundError } from "@/server/http/errors";
import {
  createImageKitUploadAuth,
  moveImageKitFile,
  signImageKitPrivateUrl,
  verifyStagedImageKitUpload,
} from "@/server/storage/imagekit";
import { type CoverTargetType, getCoverUploadModel } from "./models";
import { type ConfirmCoverUploadInput, type IssueCoverUploadInput } from "./schemas";

const TTL_GRACE_MS = 24 * 60 * 60 * 1000;

export interface IssuedCoverUpload {
  uploadId: string;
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

export interface ConfirmedCoverResult {
  targetType: CoverTargetType;
  eventId: string | null;
  coverImageUrl: string;
}

export function signCoverImageUrl(
  coverImageObjectKey: string | null | undefined,
  transformation = "w-1600,q-82",
): string | null {
  if (!coverImageObjectKey) return null;
  return signImageKitPrivateUrl({
    filePath: coverImageObjectKey,
    transformation,
  });
}

export async function issueCoverUpload(
  weddingId: string,
  input: IssueCoverUploadInput,
  now = new Date(),
): Promise<IssuedCoverUpload> {
  await connectDB();
  const weddingObjectId = new Types.ObjectId(weddingId);
  let eventObjectId: Types.ObjectId | null = null;

  if (input.targetType === "EVENT") {
    const Event = getEventModel();
    eventObjectId = new Types.ObjectId(input.eventId!);
    const exists = await Event.exists({
      _id: eventObjectId,
      weddingId: weddingObjectId,
      archivedAt: null,
    });
    if (!exists) {
      throw notFoundError("Active event was not found.");
    }
  } else {
    const Wedding = getWeddingModel();
    const exists = await Wedding.exists({ _id: weddingObjectId, deletedAt: null });
    if (!exists) {
      throw notFoundError("Wedding workspace was not found.");
    }
  }

  const auth = createImageKitUploadAuth({
    weddingId,
    scope: "covers",
    mimeType: input.mimeType,
    sizeBytes: input.sizeBytes,
    now,
  });

  const CoverUpload = getCoverUploadModel();
  const created = await CoverUpload.create({
    weddingId: weddingObjectId,
    targetType: input.targetType,
    eventId: eventObjectId,
    stagingPath: auth.stagingPath,
    finalFolder: auth.finalFolder,
    finalPath: null,
    mimeType: input.mimeType,
    sizeBytes: input.sizeBytes,
    imagekitFileId: null,
    expiresAt: new Date(auth.expiresAt),
    confirmedAt: null,
    ttlExpiresAt: new Date(now.getTime() + TTL_GRACE_MS),
  });

  return {
    uploadId: created._id.toString(),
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

export async function confirmCoverUpload(
  weddingId: string,
  input: ConfirmCoverUploadInput,
  now = new Date(),
): Promise<ConfirmedCoverResult> {
  await connectDB();
  const CoverUpload = getCoverUploadModel();
  const weddingObjectId = new Types.ObjectId(weddingId);

  const ticket = await CoverUpload.findOne({
    _id: new Types.ObjectId(input.uploadId),
    weddingId: weddingObjectId,
  }).lean();
  if (!ticket) {
    throw notFoundError("Cover upload authorization was not found.");
  }

  // Idempotent repeat confirmation for the exact same fileId
  if (ticket.confirmedAt !== null && ticket.finalPath) {
    if (ticket.imagekitFileId !== input.fileId) {
      throw conflictError("This upload authorization has already been used.");
    }
    return {
      targetType: ticket.targetType,
      eventId: ticket.eventId ? ticket.eventId.toString() : null,
      coverImageUrl: signCoverImageUrl(ticket.finalPath)!,
    };
  }

  // Verify ImageKit staged file metadata before moving — preserves old cover on any failure.
  await verifyStagedImageKitUpload({
    fileId: input.fileId,
    expectedStagingPath: ticket.stagingPath,
    expectedMimeType: ticket.mimeType,
    expectedSizeBytes: ticket.sizeBytes,
    expiresAt: ticket.expiresAt,
    now,
  });

  // Promote from staging to independent final private folder.
  const finalPath = await moveImageKitFile(ticket.stagingPath, ticket.finalFolder);

  // Persist cover reference only after promotion succeeds.
  if (ticket.targetType === "WEDDING") {
    const Wedding = getWeddingModel();
    const updatedWedding = await Wedding.findOneAndUpdate(
      { _id: weddingObjectId, deletedAt: null },
      { $set: { coverImageObjectKey: finalPath } },
      { returnDocument: "after" },
    ).lean();
    if (!updatedWedding) {
      throw notFoundError("Wedding workspace was not found.");
    }
  } else {
    const Event = getEventModel();
    const updatedEvent = await Event.findOneAndUpdate(
      {
        _id: ticket.eventId,
        weddingId: weddingObjectId,
        archivedAt: null,
      },
      { $set: { coverImageObjectKey: finalPath } },
      { returnDocument: "after" },
    ).lean();
    if (!updatedEvent) {
      throw notFoundError("Active event was not found.");
    }
  }

  await CoverUpload.updateOne(
    { _id: ticket._id, weddingId: weddingObjectId },
    {
      $set: {
        finalPath,
        imagekitFileId: input.fileId,
        confirmedAt: now,
      },
    },
  );

  return {
    targetType: ticket.targetType,
    eventId: ticket.eventId ? ticket.eventId.toString() : null,
    coverImageUrl: signCoverImageUrl(finalPath)!,
  };
}
