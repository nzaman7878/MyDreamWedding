import { z } from "zod";

const DATE_ONLY_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

function isValidCalendarDate(value: string): boolean {
  const match = DATE_ONLY_PATTERN.exec(value);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (year < 1900 || year > 2200 || month < 1 || month > 12 || day < 1 || day > 31) {
    return false;
  }
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

function isValidTimeZone(value: string): boolean {
  try {
    Intl.DateTimeFormat("en-IN", { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

const optionalTrimmed = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Must be ${max} characters or fewer`)
    .optional()
    .transform((value) => (value && value.length > 0 ? value : undefined));

export const weddingLocationSchema = z.object({
  formattedAddress: optionalTrimmed(300),
  city: z
    .string()
    .trim()
    .min(1, "Wedding city is required")
    .max(100, "City must be 100 characters or fewer"),
  state: optionalTrimmed(100),
  country: optionalTrimmed(100),
  latitude: z.number().min(-90).max(90).optional(),
  longitude: z.number().min(-180).max(180).optional(),
  googlePlaceId: optionalTrimmed(200),
});

export const createWeddingSchema = z.object({
  brideName: z
    .string()
    .trim()
    .min(1, "Bride's name is required")
    .max(100, "Bride's name must be 100 characters or fewer"),
  groomName: z
    .string()
    .trim()
    .min(1, "Groom's name is required")
    .max(100, "Groom's name must be 100 characters or fewer"),
  title: optionalTrimmed(160),
  description: optionalTrimmed(1000),
  weddingDate: z
    .string()
    .trim()
    .regex(DATE_ONLY_PATTERN, "Enter a valid date (YYYY-MM-DD)")
    .refine(isValidCalendarDate, "Enter a valid calendar date"),
  timeZone: z
    .string()
    .trim()
    .max(64)
    .optional()
    .transform((value) => (value && value.length > 0 ? value : "Asia/Kolkata"))
    .refine(isValidTimeZone, "Enter a valid timezone"),
  location: weddingLocationSchema,
});

const clearableTrimmed = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Must be ${max} characters or fewer`)
    .nullable()
    .optional()
    .transform((value) => {
      if (value === undefined) return undefined;
      if (value === null || value.length === 0) return null;
      return value;
    });

export const updateWeddingLocationSchema = z
  .object({
    formattedAddress: clearableTrimmed(300),
    city: z
      .string()
      .trim()
      .min(1, "Wedding city is required")
      .max(100, "City must be 100 characters or fewer")
      .optional(),
    state: clearableTrimmed(100),
    country: clearableTrimmed(100),
    latitude: z.number().min(-90).max(90).nullable().optional(),
    longitude: z.number().min(-180).max(180).nullable().optional(),
    googlePlaceId: clearableTrimmed(200),
  })
  .strict();

export const updateWeddingSchema = z
  .object({
    brideName: z
      .string()
      .trim()
      .min(1, "Bride's name is required")
      .max(100, "Bride's name must be 100 characters or fewer")
      .optional(),
    groomName: z
      .string()
      .trim()
      .min(1, "Groom's name is required")
      .max(100, "Groom's name must be 100 characters or fewer")
      .optional(),
    title: clearableTrimmed(160),
    description: clearableTrimmed(1000),
    weddingDate: z
      .string()
      .trim()
      .regex(DATE_ONLY_PATTERN, "Enter a valid date (YYYY-MM-DD)")
      .refine(isValidCalendarDate, "Enter a valid calendar date")
      .optional(),
    timeZone: z
      .string()
      .trim()
      .max(64)
      .refine(isValidTimeZone, "Enter a valid timezone")
      .optional(),
    location: updateWeddingLocationSchema.optional(),
  })
  .strict()
  .refine((data) => Object.keys(data).length > 0, {
    message: "Provide at least one field to update",
  });

export type CreateWeddingInput = z.output<typeof createWeddingSchema>;
export type UpdateWeddingInput = z.output<typeof updateWeddingSchema>;
