import { z } from "zod";
import { parseYouTubeUrl } from "./youtube";

export const updateLivestreamSchema = z
  .object({
    youtubeUrl: z
      .string()
      .trim()
      .max(500, "YouTube URL must be 500 characters or fewer")
      .nullable()
      .optional()
      .transform((value, ctx) => {
        if (value === undefined) return undefined;
        if (value === null || value.length === 0) return null;
        const parsed = parseYouTubeUrl(value);
        if (!parsed) {
          ctx.addIssue({
            code: "custom",
            message: "Enter a valid YouTube video or livestream URL",
          });
          return z.NEVER;
        }
        return parsed.watchUrl;
      }),
    isEnabled: z.boolean().optional(),
  })
  .strict()
  .refine((data) => Object.keys(data).length > 0, {
    message: "Provide at least one livestream setting to update",
  });

export type UpdateLivestreamInput = z.output<typeof updateLivestreamSchema>;
