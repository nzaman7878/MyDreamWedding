import "server-only";
import mongoose, { type Model, Schema, type Types } from "mongoose";
import {
  ALLOWED_IMAGE_MIME_TYPES,
  type AllowedImageMimeType,
} from "@/server/storage/imagekit";

export const PHOTO_UPLOADER_TYPES = ["MEMBER", "GUEST"] as const;
export type PhotoUploaderType = (typeof PHOTO_UPLOADER_TYPES)[number];

export const PHOTO_STATUSES = ["PENDING", "READY", "DELETED"] as const;
export type PhotoStatus = (typeof PHOTO_STATUSES)[number];

export interface PhotoDocument {
  _id: Types.ObjectId;
  weddingId: Types.ObjectId;
  eventId: Types.ObjectId | null;
  uploadedByType: PhotoUploaderType;
  uploadedByMembershipId: Types.ObjectId | null;
  uploadedByName: string | null;
  originalFilename: string;
  contentType: AllowedImageMimeType;
  sizeBytes: number;
  uploadKey: string;
  objectKey: string;
  imagekitFileId: string | null;
  width: number | null;
  height: number | null;
  status: PhotoStatus;
  uploadExpiresAt: Date;
  confirmedAt: Date | null;
  deletedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const photoSchema = new Schema<PhotoDocument>(
  {
    weddingId: { type: Schema.Types.ObjectId, ref: "Wedding", required: true },
    eventId: { type: Schema.Types.ObjectId, ref: "Event", default: null },
    uploadedByType: { type: String, enum: PHOTO_UPLOADER_TYPES, required: true },
    uploadedByMembershipId: {
      type: Schema.Types.ObjectId,
      ref: "WeddingMembership",
      default: null,
    },
    uploadedByName: { type: String, trim: true, maxlength: 80, default: null },
    originalFilename: { type: String, required: true, trim: true, maxlength: 200 },
    contentType: { type: String, enum: ALLOWED_IMAGE_MIME_TYPES, required: true },
    sizeBytes: { type: Number, required: true, min: 1 },
    uploadKey: { type: String, required: true },
    objectKey: { type: String, required: true },
    imagekitFileId: { type: String, default: null },
    width: { type: Number, default: null },
    height: { type: Number, default: null },
    status: { type: String, enum: PHOTO_STATUSES, required: true, default: "PENDING" },
    uploadExpiresAt: { type: Date, required: true },
    confirmedAt: { type: Date, default: null },
    deletedAt: { type: Date, default: null },
  },
  { timestamps: true, collection: "photos" },
);

photoSchema.index({ uploadKey: 1 }, { unique: true });
photoSchema.index({ objectKey: 1 }, { unique: true });
photoSchema.index({ weddingId: 1, status: 1, createdAt: -1, _id: -1 });
photoSchema.index({ weddingId: 1, status: 1, eventId: 1, createdAt: -1, _id: -1 });

export function getPhotoModel(): Model<PhotoDocument> {
  return (
    (mongoose.models.Photo as Model<PhotoDocument> | undefined) ??
    mongoose.model<PhotoDocument>("Photo", photoSchema, "photos")
  );
}
