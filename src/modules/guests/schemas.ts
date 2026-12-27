import { z } from "zod";
import { objectIdSchema } from "@/server/validation/object-id";
import { RSVP_STATUSES } from "./models";

const PHONE_PATTERN = /^[0-9+\-().\s]+$/;

const clearableEmail = z
  .string()
  .trim()
  .max(254, "Email address is too long")
  .nullable()
  .optional()
  .transform((value, ctx) => {
    if (value === undefined) return undefined;
    if (value === null || value.length === 0) return null;
    const emailCheck = z.email().safeParse(value);
    if (!emailCheck.success) {
      ctx.addIssue({ code: "custom", message: "Enter a valid email address" });
      return z.NEVER;
    }
    return value;
  });

const clearablePhone = z
  .string()
  .trim()
  .max(40, "Phone number must be 40 characters or fewer")
  .nullable()
  .optional()
  .transform((value, ctx) => {
    if (value === undefined) return undefined;
    if (value === null || value.length === 0) return null;
    if (!PHONE_PATTERN.test(value)) {
      ctx.addIssue({
        code: "custom",
        message: "Use digits and common phone punctuation only",
      });
      return z.NEVER;
    }
    return value;
  });

const clearableNotes = z
  .string()
  .trim()
  .max(2000, "Notes must be 2000 characters or fewer")
  .nullable()
  .optional()
  .transform((value) => {
    if (value === undefined) return undefined;
    if (value === null || value.length === 0) return null;
    return value;
  });

const invitedEventIdsSchema = z
  .array(objectIdSchema)
  .max(100, "A guest can be invited to at most 100 events")
  .refine((ids) => new Set(ids).size === ids.length, "Duplicate events are not allowed");

const positiveInt = (label: string, defaultValue: number, max: number) =>
  z
    .string()
    .trim()
    .optional()
    .transform((value, ctx) => {
      if (value === undefined) return defaultValue;
      if (!/^\d+$/.test(value)) {
        ctx.addIssue({ code: "custom", message: `${label} must be a positive integer` });
        return z.NEVER;
      }
      const parsed = Number(value);
      if (!Number.isSafeInteger(parsed) || parsed < 1 || parsed > max) {
        ctx.addIssue({ code: "custom", message: `${label} must be between 1 and ${max}` });
        return z.NEVER;
      }
      return parsed;
    });

export const createGuestSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(1, "Guest name is required")
      .max(120, "Guest name must be 120 characters or fewer"),
    email: clearableEmail,
    phone: clearablePhone,
    maxGuests: z
      .number()
      .int("Maximum guests must be a whole number")
      .min(1, "Must allow at least 1 guest")
      .max(10000, "Maximum guests cannot exceed 10,000")
      .optional()
      .default(1),
    invitedEventIds: invitedEventIdsSchema.optional().default([]),
    notes: clearableNotes,
  })
  .strict();

export const updateGuestSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(1, "Guest name is required")
      .max(120, "Guest name must be 120 characters or fewer")
      .optional(),
    email: clearableEmail,
    phone: clearablePhone,
    maxGuests: z
      .number()
      .int("Maximum guests must be a whole number")
      .min(1, "Must allow at least 1 guest")
      .max(10000, "Maximum guests cannot exceed 10,000")
      .optional(),
    invitedEventIds: invitedEventIdsSchema.optional(),
    notes: clearableNotes,
    expectedVersion: z.number().int().min(0).optional(),
  })
  .strict()
  .refine(
    (data) => Object.keys(data).filter((key) => key !== "expectedVersion").length > 0,
    { message: "Provide at least one field to update" },
  );

export const listGuestsQuerySchema = z.object({
  page: positiveInt("Page", 1, 100_000),
  limit: positiveInt("Limit", 20, 100),
  search: z
    .string()
    .trim()
    .max(120, "Search query must be 120 characters or fewer")
    .optional(),
  rsvpStatus: z.enum(RSVP_STATUSES).optional(),
  eventId: objectIdSchema.optional(),
  invitationSent: z
    .enum(["true", "false"])
    .transform((value) => value === "true")
    .optional(),
});

export type CreateGuestInput = z.output<typeof createGuestSchema>;
export type UpdateGuestInput = z.output<typeof updateGuestSchema>;
export type ListGuestsQuery = z.output<typeof listGuestsQuerySchema>;
