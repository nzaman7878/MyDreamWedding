import "server-only";
import mongoose, { type Model, Schema, type Types } from "mongoose";
import {
  ALLOWED_IMAGE_MIME_TYPES,
  type AllowedImageMimeType,
} from "@/server/storage/imagekit";

export const COVER_TARGET_TYPES = ["WEDDING", "EVENT"] as const;
export type CoverTargetType = (typeof COVER_TARGET_TYPES)[number];

export interface CoverUploadDocument {
  _id: Types.ObjectId;
  weddingId: Types.ObjectId;
  targetType: CoverTargetType;
  eventId: Types.ObjectId | null;
  stagingPath: string;
  finalFolder: string;
  finalPath: string | null;
  mimeType: AllowedImageMimeType;
  sizeBytes: number;
  imagekitFileId: string | null;
  expiresAt: Date;
  confirmedAt: Date | null;
  ttlExpiresAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

const coverUploadSchema = new Schema<CoverUploadDocument>(
  {
    weddingId: { type: Schema.Types.ObjectId, ref: "Wedding", required: true },
    targetType: { type: String, enum: COVER_TARGET_TYPES, required: true },
    eventId: { type: Schema.Types.ObjectId, ref: "Event", default: null },
    stagingPath: { type: String, required: true },
    finalFolder: { type: String, required: true },
    finalPath: { type: String, default: null },
    mimeType: { type: String, enum: ALLOWED_IMAGE_MIME_TYPES, required: true },
    sizeBytes: { type: Number, required: true, min: 1 },
    imagekitFileId: { type: String, default: null },
    expiresAt: { type: Date, required: true },
    confirmedAt: { type: Date, default: null },
    // Clean up unconfirmed tickets automatically after 24 hours.
    ttlExpiresAt: { type: Date, required: true },
  },
  { timestamps: true, collection: "cover_uploads" },
);

coverUploadSchema.index({ weddingId: 1, targetType: 1, eventId: 1 });
coverUploadSchema.index({ ttlExpiresAt: 1 }, { expireAfterSeconds: 0 });

export function getCoverUploadModel(): Model<CoverUploadDocument> {
  return (
    (mongoose.models.CoverUpload as Model<CoverUploadDocument> | undefined) ??
    mongoose.model<CoverUploadDocument>("CoverUpload", coverUploadSchema, "cover_uploads")
  );
}
