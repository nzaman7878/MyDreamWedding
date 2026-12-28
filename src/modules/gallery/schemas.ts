import { z } from "zod";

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

export type UpdateGallerySettingsInput = z.output<typeof updateGallerySettingsSchema>;
export type QrFormatQuery = z.output<typeof qrFormatQuerySchema>;
