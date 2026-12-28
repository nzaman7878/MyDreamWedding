import { z } from "zod";
import {
  ALLOWED_IMAGE_MIME_TYPES,
  MAX_IMAGE_BYTES,
  MIN_IMAGE_BYTES,
} from "@/server/storage/imagekit";
import { objectIdSchema } from "@/server/validation/object-id";

const clearableEventId = z
  .string()
  .trim()
  .nullable()
  .optional()
  .transform((value, ctx) => {
    if (value === undefined || value === null || value.length === 0) return null;
    const parsed = objectIdSchema.safeParse(value);
    if (!parsed.success) {
      ctx.addIssue({ code: "custom", message: "Select a valid event" });
      return z.NEVER;
    }
    return parsed.data;
  });

export const issuePhotoUploadSchema = z
  .object({
    eventId: clearableEventId,
    originalFilename: z
      .string()
      .trim()
      .min(1, "File name is required")
      .max(200, "File name must be 200 characters or fewer"),
    contentType: z.enum(ALLOWED_IMAGE_MIME_TYPES, {
      error: "Only JPEG, PNG, and WebP images are supported",
    }),
    sizeBytes: z
      .number()
      .int("File size must be a whole number of bytes")
      .min(MIN_IMAGE_BYTES, "Image file cannot be empty")
      .max(MAX_IMAGE_BYTES, "Image file must be 10 MiB or smaller"),
  })
  .strict();

export const confirmPhotoUploadSchema = z
  .object({
    photoId: objectIdSchema,
    fileId: z.string().trim().min(1, "Storage file ID is required").max(120),
  })
  .strict();

export type IssuePhotoUploadInput = z.output<typeof issuePhotoUploadSchema>;
export type ConfirmPhotoUploadInput = z.output<typeof confirmPhotoUploadSchema>;
