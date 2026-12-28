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

export const updateGallerySettingsSchema = z
  .object({
    isEnabled: z.boolean().optional(),
    guestUploadsEnabled: z.boolean().optional(),
    rotateToken: z.boolean().optional(),
  })
  .strict()
  .refine(
    (value) =>
      value.isEnabled !== undefined ||
      value.guestUploadsEnabled !== undefined ||
      value.rotateToken === true,
    { message: "Provide at least one gallery setting to update" },
  );

export const qrFormatQuerySchema = z.object({
  format: z.enum(["svg", "png"]).default("svg"),
  inline: z.enum(["1"]).optional(),
});

export const issueGuestPhotoUploadSchema = z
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
    uploadedByName: z
      .string()
      .trim()
      .max(80, "Name must be 80 characters or fewer")
      .nullable()
      .optional()
      .transform((value) => (value && value.length > 0 ? value : null)),
  })
  .strict();

export const confirmGuestPhotoUploadSchema = z
  .object({
    photoId: objectIdSchema,
    fileId: z.string().trim().min(1, "Storage file ID is required").max(120),
  })
  .strict();

export type UpdateGallerySettingsInput = z.output<typeof updateGallerySettingsSchema>;
export type QrFormatQuery = z.output<typeof qrFormatQuerySchema>;
export type IssueGuestPhotoUploadInput = z.output<typeof issueGuestPhotoUploadSchema>;
export type ConfirmGuestPhotoUploadInput = z.output<typeof confirmGuestPhotoUploadSchema>;
