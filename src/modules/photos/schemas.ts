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

export const listPhotosQuerySchema = z.object({
  limit: z
    .string()
    .trim()
    .optional()
    .transform((value, ctx) => {
      if (value === undefined) return 24;
      if (!/^\d+$/.test(value)) {
        ctx.addIssue({ code: "custom", message: "Limit must be a positive integer" });
        return z.NEVER;
      }
      const parsed = Number(value);
      if (!Number.isSafeInteger(parsed) || parsed < 1 || parsed > 48) {
        ctx.addIssue({ code: "custom", message: "Limit must be between 1 and 48" });
        return z.NEVER;
      }
      return parsed;
    }),
  eventId: z
    .string()
    .trim()
    .transform((value, ctx) => {
      if (value.length === 0) return undefined;
      if (value === "other") return "other" as const;
      const parsed = objectIdSchema.safeParse(value);
      if (!parsed.success) {
        ctx.addIssue({ code: "custom", message: "Invalid event filter" });
        return z.NEVER;
      }
      return parsed.data;
    })
    .optional(),
  cursor: z.string().trim().min(1).max(512).optional(),
});

export type IssuePhotoUploadInput = z.output<typeof issuePhotoUploadSchema>;
export type ConfirmPhotoUploadInput = z.output<typeof confirmPhotoUploadSchema>;
export type ListPhotosQuery = z.output<typeof listPhotosQuerySchema>;
