import { z } from "zod";
import { EVENT_TYPES } from "./models";

const isoDateTimeWithOffset = z.iso.datetime({
  offset: true,
  error: "Use an ISO date-time with timezone offset (e.g. 2027-02-12T10:30:00.000Z)",
});

const clearableText = (max: number) =>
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

export const createEventSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(1, "Event name is required")
      .max(120, "Event name must be 120 characters or fewer"),
    type: z.enum(EVENT_TYPES).nullable().optional(),
    startsAt: isoDateTimeWithOffset,
    endsAt: isoDateTimeWithOffset.nullable().optional(),
    venueName: clearableText(200),
    address: clearableText(300),
    description: clearableText(1000),
    dressCode: clearableText(160),
  })
  .strict()
  .refine(
    (data) => {
      if (!data.endsAt) return true;
      return new Date(data.endsAt).getTime() > new Date(data.startsAt).getTime();
    },
    {
      path: ["endsAt"],
      message: "End time must be after start time",
    },
  );

export const updateEventSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(1, "Event name is required")
      .max(120, "Event name must be 120 characters or fewer")
      .optional(),
    type: z.enum(EVENT_TYPES).nullable().optional(),
    startsAt: isoDateTimeWithOffset.optional(),
    endsAt: isoDateTimeWithOffset.nullable().optional(),
    venueName: clearableText(200),
    address: clearableText(300),
    description: clearableText(1000),
    dressCode: clearableText(160),
    expectedUpdatedAt: isoDateTimeWithOffset.optional(),
  })
  .strict()
  .refine(
    (data) => {
      const keys = Object.keys(data).filter((key) => key !== "expectedUpdatedAt");
      return keys.length > 0;
    },
    { message: "Provide at least one field to update" },
  );

export const listEventsQuerySchema = z.object({
  includeArchived: z
    .enum(["true", "false"])
    .optional()
    .transform((value) => value === "true"),
  from: isoDateTimeWithOffset.optional(),
  to: isoDateTimeWithOffset.optional(),
});

export type CreateEventInput = z.output<typeof createEventSchema>;
export type UpdateEventInput = z.output<typeof updateEventSchema>;
export type ListEventsQuery = z.output<typeof listEventsQuerySchema>;
