import { z } from "zod";
import { WEDDING_THEMES } from "@/modules/wedding/models";

export const weddingSlugSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(3)
  .max(160)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);

export const updateWebsiteSettingsSchema = z
  .object({
    theme: z.enum(WEDDING_THEMES, { error: "Select Classic, Minimal, or Modern theme" }).optional(),
    welcomeMessage: z
      .string()
      .trim()
      .max(1000, "Welcome message must be 1000 characters or fewer")
      .nullable()
      .optional()
      .transform((value) => {
        if (value === undefined) return undefined;
        if (value === null || value.length === 0) return null;
        return value;
      }),
    isPublished: z.boolean().optional(),
  })
  .strict()
  .refine((data) => Object.keys(data).length > 0, {
    message: "Provide at least one website setting to update",
  });

export type UpdateWebsiteSettingsInput = z.output<typeof updateWebsiteSettingsSchema>;
