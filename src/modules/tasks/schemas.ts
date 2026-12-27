import { z } from "zod";
import { isValidObjectId, objectIdSchema } from "@/server/validation/object-id";
import { TASK_PRIORITIES, TASK_STATUSES } from "./models";

const isoDateTimeWithOffset = z.iso.datetime({
  offset: true,
  error: "Use an ISO date-time with timezone offset (e.g. 2027-02-12T00:00:00.000Z)",
});

const clearableDescription = z
  .string()
  .trim()
  .max(2000, "Description must be 2000 characters or fewer")
  .nullable()
  .optional()
  .transform((value) => {
    if (value === undefined) return undefined;
    if (value === null || value.length === 0) return null;
    return value;
  });

const eventOrNoneSchema = z
  .string()
  .trim()
  .refine((value) => value === "none" || isValidObjectId(value), "Must be a valid event ID or 'none'");

const assigneeOrNoneSchema = z
  .string()
  .trim()
  .refine(
    (value) => value === "none" || isValidObjectId(value),
    "Must be a valid membership ID or 'none'",
  );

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

export const createTaskSchema = z
  .object({
    title: z
      .string()
      .trim()
      .min(1, "Task title is required")
      .max(200, "Task title must be 200 characters or fewer"),
    description: clearableDescription,
    assignedMembershipId: objectIdSchema.nullable().optional(),
    eventId: objectIdSchema.nullable().optional(),
    dueDate: isoDateTimeWithOffset.nullable().optional(),
    priority: z.enum(TASK_PRIORITIES).optional().default("MEDIUM"),
    status: z.enum(TASK_STATUSES).optional().default("TODO"),
  })
  .strict();

export const updateTaskSchema = z
  .object({
    title: z
      .string()
      .trim()
      .min(1, "Task title is required")
      .max(200, "Task title must be 200 characters or fewer")
      .optional(),
    description: clearableDescription,
    assignedMembershipId: objectIdSchema.nullable().optional(),
    eventId: objectIdSchema.nullable().optional(),
    dueDate: isoDateTimeWithOffset.nullable().optional(),
    priority: z.enum(TASK_PRIORITIES).optional(),
    status: z.enum(TASK_STATUSES).optional(),
    expectedVersion: z.number().int().min(0).optional(),
  })
  .strict()
  .refine(
    (data) => Object.keys(data).filter((key) => key !== "expectedVersion").length > 0,
    { message: "Provide at least one field to update" },
  );

export const listTasksQuerySchema = z.object({
  page: positiveInt("Page", 1, 100_000),
  limit: positiveInt("Limit", 20, 100),
  status: z.enum(TASK_STATUSES).optional(),
  priority: z.enum(TASK_PRIORITIES).optional(),
  eventId: eventOrNoneSchema.optional(),
  assignedMembershipId: assigneeOrNoneSchema.optional(),
  mine: z
    .enum(["true", "false"])
    .optional()
    .transform((value) => value === "true"),
});

export type CreateTaskInput = z.output<typeof createTaskSchema>;
export type UpdateTaskInput = z.output<typeof updateTaskSchema>;
export type ListTasksQuery = z.output<typeof listTasksQuerySchema>;
