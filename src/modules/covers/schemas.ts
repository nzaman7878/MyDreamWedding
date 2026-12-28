import { z } from "zod";
import {
  ALLOWED_IMAGE_MIME_TYPES,
  MAX_IMAGE_BYTES,
  MIN_IMAGE_BYTES,
} from "@/server/storage/imagekit";
import { objectIdSchema } from "@/server/validation/object-id";
import { COVER_TARGET_TYPES } from "./models";

export const issueCoverUploadSchema = z
  .object({
    targetType: z.enum(COVER_TARGET_TYPES),
    eventId: objectIdSchema.optional(),
    mimeType: z.enum(ALLOWED_IMAGE_MIME_TYPES, {
      error: "Only JPEG, PNG, and WebP images are supported",
    }),
    sizeBytes: z
      .number()
      .int("File size must be a whole number of bytes")
      .min(MIN_IMAGE_BYTES, "Image file cannot be empty")
      .max(MAX_IMAGE_BYTES, "Image file must be 10 MiB or smaller"),
  })
  .strict()
  .superRefine((data, ctx) => {
    if (data.targetType === "EVENT" && !data.eventId) {
      ctx.addIssue({
        code: "custom",
        path: ["eventId"],
        message: "Provide eventId when uploading an event cover image",
      });
    }
    if (data.targetType === "WEDDING" && data.eventId !== undefined) {
      ctx.addIssue({
        code: "custom",
        path: ["eventId"],
        message: "Omit eventId when uploading a wedding cover image",
      });
    }
  });

export const confirmCoverUploadSchema = z
  .object({
    uploadId: objectIdSchema,
    fileId: z.string().trim().min(1, "Storage file ID is required").max(120),
  })
  .strict();

export type IssueCoverUploadInput = z.output<typeof issueCoverUploadSchema>;
export type ConfirmCoverUploadInput = z.output<typeof confirmCoverUploadSchema>;
